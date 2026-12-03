// XianxiaSwordArray - Unity (C#) Reference Implementation
// Implements 1..36 instanced flying-sword formations (Liangyi Guard / Zhuxian Rain / Suoyao Cage),
// high-frequency hit-feel budget limiter (first sword 2f, rest 0f; <=300ms/s hitstop; <=3 flashes/s),
// cross-realm oppression shatter via perfect-dodge golden afterimages, and Fa Tian Xiang Di avatar FSM.
using System;
using System.Collections.Generic;

namespace GameDevGuide.ActionXianxia
{
    public enum SwordFormation
    {
        LiangyiGuard,
        ZhuxianRain,
        SuoyaoCage
    }

    public enum AvatarState
    {
        Normal,
        Transforming,
        GiantAvatar,
        Recovering
    }

    public readonly struct Vec3
    {
        public readonly float X;
        public readonly float Y;
        public readonly float Z;

        public Vec3(float x, float y, float z)
        {
            X = x;
            Y = y;
            Z = z;
        }
    }

    public sealed class HitFeedbackGrant
    {
        public int HitstopFrames;
        public float HitstopMs;
        public bool FullscreenFlash;
        public bool PlayAudio;
        public float PitchRatio = 1.0f;
        public float BgmDuckRatio = 1.0f;
        public int SubBassHz;
    }

    public sealed class PerfectDodgeResult
    {
        public bool Triggered;
        public bool Afterimage;
        public float AfterimageDurationS;
        public int DefianceStacks;
        public bool Shatter;
    }

    public sealed class XianxiaSwordArray
    {
        public const int MaxSwords = 36;
        public const float FrameMs = 1000.0f / 60.0f;
        public const float MaxHitstopMsPerSec = 300.0f;
        public const int MaxFlashesPerSec = 3;
        public const float AudioThrottleMs = 40.0f;

        private static readonly float[] PentatonicRatios = { 1.0f, 1.125f, 1.25f, 1.5f, 1.6667f, 2.0f };

        public int SwordCount { get; private set; }
        public SwordFormation Formation { get; private set; } = SwordFormation.LiangyiGuard;
        public float OrbitPhase { get; private set; }
        public bool VolleyFirstHitConsumed { get; private set; }

        public float OppressionGauge { get; set; }
        public int DefianceStacks { get; private set; }
        public float DefianceTimerS { get; private set; }
        public float ShatterTimerS { get; private set; }

        public AvatarState CurrentAvatarState { get; private set; } = AvatarState.Normal;
        public float AvatarTimerS { get; private set; }
        public float AvatarScale { get; private set; } = 1.0f;
        public float CameraArmMult { get; private set; } = 1.0f;
        public float StartupFrameMult { get; private set; } = 1.0f;

        private readonly Queue<(float tMs, float ms)> _hitstopWindow = new Queue<(float, float)>();
        private readonly Queue<float> _flashWindow = new Queue<float>();
        private float _lastSwordChimeMs = -9999.0f;
        private int _chimeIndex;

        public XianxiaSwordArray(int swordCount = MaxSwords)
        {
            SwordCount = Math.Max(1, Math.Min(MaxSwords, swordCount));
        }

        public void SetFormation(SwordFormation nextFormation)
        {
            Formation = nextFormation;
            VolleyFirstHitConsumed = false;
        }

        public Vec3[] StepFormationTransforms(float dtS, Vec3 ownerPos, Vec3 targetPos)
        {
            OrbitPhase += dtS * 2.8f;
            int n = Math.Max(1, Math.Min(MaxSwords, SwordCount));
            var positions = new Vec3[n];
            for (int i = 0; i < n; i++)
            {
                float angle = OrbitPhase + (float)(Math.PI * 2.0 * i / n);
                if (Formation == SwordFormation.LiangyiGuard)
                {
                    float ringR = (i % 2 == 0) ? 1.8f : 2.4f;
                    float dir = (i % 2 == 0) ? 1.0f : -1.0f;
                    float a = dir * angle;
                    positions[i] = new Vec3(
                        ownerPos.X + (float)Math.Cos(a) * ringR,
                        ownerPos.Y + 1.4f + (float)Math.Sin(a * 2.0f) * 0.25f,
                        ownerPos.Z + (float)Math.Sin(a) * ringR
                    );
                }
                else if (Formation == SwordFormation.ZhuxianRain)
                {
                    int ringIdx = i / 12;
                    float r = 1.5f + ringIdx * 1.4f;
                    positions[i] = new Vec3(
                        targetPos.X + (float)Math.Cos(angle) * r,
                        targetPos.Y + 6.0f - ringIdx * 0.8f,
                        targetPos.Z + (float)Math.Sin(angle) * r
                    );
                }
                else
                {
                    float shrink = 1.1f + 2.1f * (0.5f + 0.5f * (float)Math.Cos(OrbitPhase * 0.7f));
                    positions[i] = new Vec3(
                        targetPos.X + (float)Math.Cos(angle) * shrink,
                        targetPos.Y + 1.0f + (i % 6) * 0.35f,
                        targetPos.Z + (float)Math.Sin(angle) * shrink
                    );
                }
            }
            return positions;
        }

        private void PruneWindows(float nowMs)
        {
            while (_hitstopWindow.Count > 0 && (nowMs - _hitstopWindow.Peek().tMs) > 1000.0f)
            {
                _hitstopWindow.Dequeue();
            }
            while (_flashWindow.Count > 0 && (nowMs - _flashWindow.Peek()) > 1000.0f)
            {
                _flashWindow.Dequeue();
            }
        }

        public HitFeedbackGrant RequestHitFeedback(
            float nowMs,
            string kind,
            bool isPrimaryTarget,
            int reqFrames,
            bool reqFlash)
        {
            PruneWindows(nowMs);
            int grantedFrames = reqFrames;
            if (kind == "sword_volley")
            {
                if (isPrimaryTarget && !VolleyFirstHitConsumed)
                {
                    grantedFrames = Math.Min(reqFrames, 2);
                    VolleyFirstHitConsumed = true;
                }
                else
                {
                    grantedFrames = 0;
                }
            }

            float usedMs = 0.0f;
            foreach (var rec in _hitstopWindow)
            {
                usedMs += rec.ms;
            }
            float grantMs = grantedFrames * FrameMs;
            if (grantMs > 0.0f && (usedMs + grantMs) <= MaxHitstopMsPerSec)
            {
                _hitstopWindow.Enqueue((nowMs, grantMs));
            }
            else
            {
                grantedFrames = 0;
                grantMs = 0.0f;
            }

            bool flashAllowed = false;
            if (reqFlash && _flashWindow.Count < MaxFlashesPerSec)
            {
                _flashWindow.Enqueue(nowMs);
                flashAllowed = true;
            }

            bool playAudio = true;
            float pitchRatio = 1.0f;
            if (kind == "sword_volley")
            {
                if ((nowMs - _lastSwordChimeMs) < AudioThrottleMs)
                {
                    playAudio = false;
                }
                else
                {
                    _lastSwordChimeMs = nowMs;
                    pitchRatio = PentatonicRatios[_chimeIndex % PentatonicRatios.Length];
                    _chimeIndex++;
                }
            }

            return new HitFeedbackGrant
            {
                HitstopFrames = grantedFrames,
                HitstopMs = grantMs,
                FullscreenFlash = flashAllowed,
                PlayAudio = playAudio,
                PitchRatio = pitchRatio,
                BgmDuckRatio = (kind == "giant_avatar_palm" || kind == "fantian_seal") ? 0.35f : 1.0f,
                SubBassHz = (kind == "giant_avatar_palm") ? 55 : 0
            };
        }

        public PerfectDodgeResult OnPerfectDodge(float enemyAttackRemainingMs)
        {
            if (enemyAttackRemainingMs < 0.0f || enemyAttackRemainingMs > 100.0f)
            {
                return new PerfectDodgeResult();
            }
            OppressionGauge = Math.Max(0.0f, OppressionGauge - 35.0f);
            DefianceStacks = Math.Min(3, DefianceStacks + 1);
            DefianceTimerS = 10.0f;
            bool shatter = DefianceStacks >= 3;
            if (shatter)
            {
                ShatterTimerS = 8.0f;
            }
            return new PerfectDodgeResult
            {
                Triggered = true,
                Afterimage = true,
                AfterimageDurationS = 1.2f,
                DefianceStacks = DefianceStacks,
                Shatter = shatter
            };
        }

        public float ComputeCrossRealmMultiplier(float realmDelta)
        {
            float rawDr = Math.Min(0.75f, Math.Max(0.0f, realmDelta * 0.22f));
            if (ShatterTimerS > 0.0f)
            {
                return 1.25f;
            }
            float cancel = Math.Min(1.0f, DefianceStacks * 0.28f);
            float effDr = rawDr * (1.0f - cancel);
            float mult = 1.0f - effDr;
            return DefianceStacks >= 3 ? mult * 1.25f : mult;
        }

        public void ActivateGiantAvatar(float durationS = 20.0f)
        {
            CurrentAvatarState = AvatarState.Transforming;
            AvatarTimerS = durationS;
        }

        public void TickTimers(float dtS)
        {
            if (DefianceTimerS > 0.0f)
            {
                DefianceTimerS = Math.Max(0.0f, DefianceTimerS - dtS);
                if (DefianceTimerS == 0.0f)
                {
                    DefianceStacks = 0;
                }
            }
            if (ShatterTimerS > 0.0f)
            {
                ShatterTimerS = Math.Max(0.0f, ShatterTimerS - dtS);
            }

            switch (CurrentAvatarState)
            {
                case AvatarState.Transforming:
                    AvatarScale = Math.Min(2.8f, AvatarScale + dtS * 4.0f);
                    CameraArmMult = Math.Min(2.4f, CameraArmMult + dtS * 3.1f);
                    if (AvatarScale >= 2.8f)
                    {
                        CurrentAvatarState = AvatarState.GiantAvatar;
                        StartupFrameMult = 1.35f;
                    }
                    break;
                case AvatarState.GiantAvatar:
                    AvatarTimerS -= dtS;
                    if (AvatarTimerS <= 0.0f)
                    {
                        CurrentAvatarState = AvatarState.Recovering;
                    }
                    break;
                case AvatarState.Recovering:
                    AvatarScale = Math.Max(1.0f, AvatarScale - dtS * 4.0f);
                    CameraArmMult = Math.Max(1.0f, CameraArmMult - dtS * 3.1f);
                    if (AvatarScale <= 1.0f)
                    {
                        CurrentAvatarState = AvatarState.Normal;
                        StartupFrameMult = 1.0f;
                    }
                    break;
            }
        }
    }
}
