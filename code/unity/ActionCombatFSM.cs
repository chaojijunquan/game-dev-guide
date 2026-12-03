// ActionCombatFSM - Unity (C#) Reference Implementation
// Medieval Zweihander 5-state skeletal FSM (Attack / Quickstep & Tucked Roll / Half-Sword Block /
// 45-deg Deflect / Guard & Two-Stage Lethal Counter) + self-contained 7-channel 3D hit-feel closed loop.
// Note: Authored as engine-agnostic C# for Unity 6 / .NET; verify in an empty scene upon integration.
using System;
using System.Collections.Generic;

namespace GameDevGuide.ActionFantasy
{
    public enum CombatState
    {
        Idle,
        Startup,
        Active,
        Recovery,
        Quickstep,
        TuckedRoll,
        BlockHold,
        Deflect,
        LethalCounterPierce,
        LethalCounterExtract,
        Staggered
    }

    public sealed class MoveFrameData
    {
        public string Name = "zornhau";
        public int Startup = 16;
        public int Active = 5;
        public int Recovery = 20;
        public int CancelStart = 15;
        public int HipLeadFrames = 4;
        public int HitstopFrames = 3;
        public bool HasHyperArmor;
    }

    public sealed class HitFeedbackEvent
    {
        public string Tier = "light";
        public int HitstopFrames;
        public string CameraShakeMode = "3d_pitch_yaw_only";
        public double TraumaAdd;
        public bool FlashAllowed = true;
        public string FlashStyle = "brief_white_1_2f";
        public string SfxLayer = "flesh_slash";
        public double BgmDuckGain = 1.0;
    }

    public sealed class StepEvents
    {
        public bool KnockbackRelease;
        public double KnockbackMeters;
        public string MoveStarted = string.Empty;
        public bool ActiveHitFrame;
        public HitFeedbackEvent Feedback;
    }

    public sealed class IncomingHitResult
    {
        public string Outcome = "hit";
        public double DamageTaken;
        public double MitigationRatio;
        public double StaminaCost;
        public double SlideBackMeters;
        public double EnemyPoiseDamage;
        public bool EnemyExposedChest;
        public bool Staggered;
        public int HitstunFrames;
        public bool GuardCounterOpen;
        public bool LethalCounterOpen;
        public HitFeedbackEvent Feedback;
    }

    public sealed class ActionCombatFSM
    {
        public const double FrameDt = 1.0 / 60.0;
        public const double InputBufferSec = 0.120;

        public const int QuickstepTotalFrames = 20;
        public const int QuickstepIframeStart = 3;
        public const int QuickstepIframeEnd = 13;        // 11f i-frames
        public const int RollTotalFrames = 27;
        public const int RollIframeStart = 4;
        public const int RollIframeEnd = 16;             // 13f tucked roll i-frames

        public const double BlockDamageMitigation = 0.85;
        public const int BlockHitstopFrames = 4;
        public const double BlockSlideBackMeters = 0.45;
        public const int GuardCounterWindowFrames = 18;

        public const int DeflectStartupFrames = 4;
        public const int DeflectActiveFrames = 11;       // active f5..f15 inclusive
        public const int DeflectTotalFrames = 31;
        public const int DeflectHitstopFrames = 6;
        public const double DeflectPoiseDamage = 45.0;
        public const int LethalCounterWindowFrames = 30;

        public const int GuardCounterHitstopFrames = 7;
        public const int LethalPierceFrames = 10;
        public const int LethalPierceHitstopFrames = 4;
        public const int LethalExtractFrames = 14;
        public const int LethalExtractHitstopFrames = 10;

        public const double PoiseRegenDelaySec = 4.5;
        public const double HitstopBudgetPerSec = 0.300;
        public const int FlashBudgetPerSec = 3;

        private sealed class BufferedCommand
        {
            public string Action;
            public MoveFrameData Move;
            public double RemainSec;
        }

        private readonly List<BufferedCommand> _inputQueue = new List<BufferedCommand>();
        private readonly List<(double Time, double Dur)> _hitstopHistory = new List<(double, double)>();
        private readonly List<double> _flashHistory = new List<double>();

        public CombatState State { get; private set; } = CombatState.Idle;
        public int StateFrame { get; private set; }
        public MoveFrameData CurrentMove { get; private set; }
        public double HitstopRemainSec { get; private set; }
        public double MaxStamina { get; }
        public double Stamina { get; private set; }
        public double MaxPoise { get; }
        public double CurrentPoise { get; private set; }
        public double PoiseRegenPerSec { get; }
        public double TimeSinceLastHit { get; private set; } = 99.0;
        public int GuardCounterFramesLeft { get; private set; }
        public int LethalCounterFramesLeft { get; private set; }
        public int StaggerFramesLeft { get; private set; }
        public int ComboHitstunCount { get; private set; }
        public bool BlockHeld { get; private set; }

        private double _frameAccum;
        private double _realClock;
        private double _pendingKnockbackMeters;

        public ActionCombatFSM(double maxPoise = 80.0, double maxStamina = 100.0)
        {
            MaxPoise = Math.Max(1.0, maxPoise);
            CurrentPoise = MaxPoise;
            PoiseRegenPerSec = MaxPoise * 0.25;
            MaxStamina = Math.Max(1.0, maxStamina);
            Stamina = MaxStamina;
        }

        public static MoveFrameData ZweihanderMove(string moveId) => moveId switch
        {
            "zornhau" => new MoveFrameData { Name = "zornhau", Startup = 16, Active = 5, Recovery = 20, CancelStart = 15, HipLeadFrames = 4, HitstopFrames = 3 },
            "unterhau" => new MoveFrameData { Name = "unterhau", Startup = 14, Active = 5, Recovery = 18, CancelStart = 13, HipLeadFrames = 3, HitstopFrames = 3 },
            "sweep" => new MoveFrameData { Name = "sweep", Startup = 18, Active = 6, Recovery = 22, CancelStart = 16, HipLeadFrames = 4, HitstopFrames = 4 },
            "overhead_slam" => new MoveFrameData { Name = "overhead_slam", Startup = 34, Active = 7, Recovery = 32, CancelStart = 24, HipLeadFrames = 4, HitstopFrames = 7, HasHyperArmor = true },
            "guard_counter" => new MoveFrameData { Name = "guard_counter_360", Startup = 14, Active = 5, Recovery = 18, CancelStart = 14, HipLeadFrames = 3, HitstopFrames = GuardCounterHitstopFrames, HasHyperArmor = true },
            _ => new MoveFrameData { Name = moveId, Startup = 10, Active = 4, Recovery = 14, CancelStart = 10, HipLeadFrames = 3, HitstopFrames = 2 }
        };

        public void QueueInput(string actionName, MoveFrameData move = null)
        {
            _inputQueue.Add(new BufferedCommand { Action = actionName, Move = move, RemainSec = InputBufferSec });
        }

        public void SetBlockHeld(bool held)
        {
            BlockHeld = held;
            if (held && State == CombatState.Idle)
            {
                State = CombatState.BlockHold;
                StateFrame = 0;
            }
            else if (!held && State == CombatState.BlockHold)
            {
                State = CombatState.Idle;
                StateFrame = 0;
            }
        }

        public double TriggerHitstop(int frames60fps, bool isPrimaryTarget = true, double knockbackMeters = 0.35)
        {
            if (!isPrimaryTarget || frames60fps <= 0) return 0.0;
            PruneHistories();
            double used = 0.0;
            foreach (var h in _hitstopHistory) used += h.Dur;
            double reqSec = Math.Min(frames60fps * FrameDt, 10.0 * FrameDt);
            double granted = Math.Min(reqSec, Math.Max(0.0, HitstopBudgetPerSec - used));
            if (granted < FrameDt * 0.5) return 0.0;
            HitstopRemainSec = Math.Max(HitstopRemainSec, granted);
            _hitstopHistory.Add((_realClock, granted));
            _pendingKnockbackMeters = Math.Max(_pendingKnockbackMeters, knockbackMeters);
            return granted;
        }

        public bool AllowFlash()
        {
            PruneHistories();
            if (_flashHistory.Count >= FlashBudgetPerSec) return false;
            _flashHistory.Add(_realClock);
            return true;
        }

        public bool IsInvulnerable() =>
            (State == CombatState.Quickstep && StateFrame >= QuickstepIframeStart && StateFrame <= QuickstepIframeEnd) ||
            (State == CombatState.TuckedRoll && StateFrame >= RollIframeStart && StateFrame <= RollIframeEnd);

        public bool IsDeflectActive() =>
            State == CombatState.Deflect &&
            StateFrame > DeflectStartupFrames &&
            StateFrame <= (DeflectStartupFrames + DeflectActiveFrames);

        public bool IsBlocking() => State == CombatState.BlockHold;

        public bool HasHyperArmor()
        {
            if (CurrentMove == null || !CurrentMove.HasHyperArmor) return false;
            if (State == CombatState.Active) return true;
            return State == CombatState.Startup && StateFrame >= Math.Max(1, CurrentMove.Startup - 3);
        }

        public StepEvents Step(double unscaledDt)
        {
            _realClock += unscaledDt;
            var events = new StepEvents();

            for (int i = _inputQueue.Count - 1; i >= 0; i--)
            {
                _inputQueue[i].RemainSec -= unscaledDt;
                if (_inputQueue[i].RemainSec <= 0.0) _inputQueue.RemoveAt(i);
            }

            if (HitstopRemainSec > 0.0)
            {
                HitstopRemainSec = Math.Max(0.0, HitstopRemainSec - unscaledDt);
                if (HitstopRemainSec <= 1e-3)
                {
                    HitstopRemainSec = 0.0;
                    if (_pendingKnockbackMeters > 0.0)
                    {
                        events.KnockbackRelease = true;
                        events.KnockbackMeters = _pendingKnockbackMeters;
                        _pendingKnockbackMeters = 0.0;
                    }
                }
                return events;
            }

            TimeSinceLastHit += unscaledDt;
            if (TimeSinceLastHit >= PoiseRegenDelaySec && State != CombatState.Staggered)
            {
                CurrentPoise = Math.Min(MaxPoise, CurrentPoise + PoiseRegenPerSec * unscaledDt);
                ComboHitstunCount = 0;
            }

            _frameAccum += unscaledDt;
            while (_frameAccum >= FrameDt - 1e-9)
            {
                _frameAccum -= FrameDt;
                AdvanceOneFrame(events);
            }
            return events;
        }

        private void AdvanceOneFrame(StepEvents events)
        {
            if (GuardCounterFramesLeft > 0) GuardCounterFramesLeft--;
            if (LethalCounterFramesLeft > 0) LethalCounterFramesLeft--;

            switch (State)
            {
                case CombatState.Idle:
                    if (!TryConsumeBufferedInput(events) && BlockHeld)
                    {
                        State = CombatState.BlockHold;
                        StateFrame = 0;
                    }
                    break;
                case CombatState.BlockHold:
                    StateFrame++;
                    if (TryConsumeBufferedInput(events)) return;
                    if (!BlockHeld) { State = CombatState.Idle; StateFrame = 0; }
                    break;
                case CombatState.Startup:
                    StateFrame++;
                    if (StateFrame >= (CurrentMove?.Startup ?? 10))
                    {
                        State = CombatState.Active;
                        StateFrame = 0;
                        events.ActiveHitFrame = true;
                    }
                    break;
                case CombatState.Active:
                    StateFrame++;
                    events.ActiveHitFrame = true;
                    if (StateFrame >= (CurrentMove?.Active ?? 4))
                    {
                        State = CombatState.Recovery;
                        StateFrame = 0;
                    }
                    break;
                case CombatState.Recovery:
                    StateFrame++;
                    int cancelAt = CurrentMove?.CancelStart ?? 999;
                    if (StateFrame >= cancelAt && TryConsumeBufferedInput(events)) return;
                    if (StateFrame >= (CurrentMove?.Recovery ?? 14))
                    {
                        State = CombatState.Idle;
                        StateFrame = 0;
                        CurrentMove = null;
                        TryConsumeBufferedInput(events);
                    }
                    break;
                case CombatState.Quickstep:
                    StateFrame++;
                    if (StateFrame >= QuickstepTotalFrames - 3 && TryConsumeBufferedInput(events)) return;
                    if (StateFrame >= QuickstepTotalFrames) { State = CombatState.Idle; StateFrame = 0; }
                    break;
                case CombatState.TuckedRoll:
                    StateFrame++;
                    if (StateFrame >= RollTotalFrames - 4 && TryConsumeBufferedInput(events)) return;
                    if (StateFrame >= RollTotalFrames) { State = CombatState.Idle; StateFrame = 0; }
                    break;
                case CombatState.Deflect:
                    StateFrame++;
                    if (StateFrame >= DeflectTotalFrames) { State = CombatState.Idle; StateFrame = 0; }
                    break;
                case CombatState.LethalCounterPierce:
                    StateFrame++;
                    if (StateFrame == 4)
                    {
                        TriggerHitstop(LethalPierceHitstopFrames, true, 0.0);
                        events.Feedback = BuildFeedback("lethal_pierce", LethalPierceHitstopFrames, 0.40, "riposte_pierce", 0.35, true);
                    }
                    if (StateFrame >= LethalPierceFrames) { State = CombatState.LethalCounterExtract; StateFrame = 0; }
                    break;
                case CombatState.LethalCounterExtract:
                    StateFrame++;
                    if (StateFrame == 4)
                    {
                        TriggerHitstop(LethalExtractHitstopFrames, true, 1.35);
                        events.Feedback = BuildFeedback("lethal_extract", LethalExtractHitstopFrames, 0.95, "riposte_boom", 0.35, true);
                    }
                    if (StateFrame >= LethalExtractFrames) { State = CombatState.Idle; StateFrame = 0; CurrentMove = null; }
                    break;
                case CombatState.Staggered:
                    StaggerFramesLeft--;
                    if (StaggerFramesLeft <= 0)
                    {
                        State = CombatState.Idle;
                        StateFrame = 0;
                        CurrentPoise = MaxPoise;
                        ComboHitstunCount = 0;
                    }
                    break;
            }
        }

        private bool TryConsumeBufferedInput(StepEvents events)
        {
            if (_inputQueue.Count == 0) return false;
            var next = _inputQueue[0];
            _inputQueue.RemoveAt(0);
            if (next.Action == "quickstep")
            {
                State = CombatState.Quickstep; StateFrame = 0; CurrentMove = null;
                events.MoveStarted = "quickstep"; return true;
            }
            if (next.Action == "roll" || next.Action == "tucked_roll")
            {
                State = CombatState.TuckedRoll; StateFrame = 0; CurrentMove = null;
                events.MoveStarted = "tucked_roll"; return true;
            }
            if (next.Action == "deflect" || next.Action == "parry")
            {
                State = CombatState.Deflect; StateFrame = 0; CurrentMove = null;
                events.MoveStarted = "deflect"; return true;
            }
            if (next.Action == "lethal_counter" && LethalCounterFramesLeft > 0)
            {
                LethalCounterFramesLeft = 0;
                State = CombatState.LethalCounterPierce; StateFrame = 0;
                CurrentMove = new MoveFrameData { Name = "lethal_counter_2stage" };
                events.MoveStarted = "lethal_counter"; return true;
            }
            if (next.Action == "guard_counter" && GuardCounterFramesLeft > 0)
            {
                GuardCounterFramesLeft = 0;
                CurrentMove = ZweihanderMove("guard_counter");
                State = CombatState.Startup; StateFrame = 0;
                events.MoveStarted = "guard_counter"; return true;
            }
            MoveFrameData move = next.Move ?? (next.Action is "zornhau" or "unterhau" or "sweep" or "overhead_slam" ? ZweihanderMove(next.Action) : null);
            if (move != null)
            {
                CurrentMove = move; State = CombatState.Startup; StateFrame = 0;
                events.MoveStarted = move.Name; return true;
            }
            return false;
        }

        public IncomingHitResult ApplyIncomingHit(double rawDamage, double poiseDamage, int baseHitstunFrames, bool isLargeBoss = false)
        {
            if (IsInvulnerable()) return new IncomingHitResult { Outcome = "evaded_iframe" };

            if (IsDeflectActive())
            {
                LethalCounterFramesLeft = LethalCounterWindowFrames;
                TriggerHitstop(DeflectHitstopFrames, true, 0.0);
                return new IncomingHitResult
                {
                    Outcome = "deflected",
                    EnemyPoiseDamage = DeflectPoiseDamage,
                    EnemyExposedChest = true,
                    LethalCounterOpen = true,
                    Feedback = BuildFeedback("deflect", DeflectHitstopFrames, 0.52, "deflect_ring", 1.0, isLargeBoss)
                };
            }

            if (IsBlocking())
            {
                double stamCost = Math.Min(Stamina, Math.Max(12.0, poiseDamage * 0.65));
                Stamina = Math.Max(0.0, Stamina - stamCost);
                GuardCounterFramesLeft = GuardCounterWindowFrames;
                TriggerHitstop(BlockHitstopFrames, true, BlockSlideBackMeters);
                return new IncomingHitResult
                {
                    Outcome = "blocked_half_sword",
                    DamageTaken = rawDamage * (1.0 - BlockDamageMitigation),
                    MitigationRatio = BlockDamageMitigation,
                    StaminaCost = stamCost,
                    SlideBackMeters = BlockSlideBackMeters,
                    GuardCounterOpen = true,
                    Feedback = BuildFeedback("block", BlockHitstopFrames, 0.30, "block_clang", 1.0, isLargeBoss)
                };
            }

            TimeSinceLastHit = 0.0;
            double effDmg = poiseDamage / (HasHyperArmor() ? 1.5 : 1.0);
            CurrentPoise = Math.Max(0.0, CurrentPoise - effDmg);
            if (CurrentPoise <= 0.0)
            {
                State = CombatState.Staggered; StateFrame = 0; StaggerFramesLeft = 150; CurrentMove = null;
                return new IncomingHitResult { Outcome = "poise_broken", DamageTaken = rawDamage, Staggered = true, HitstunFrames = 150, LethalCounterOpen = true };
            }
            double decay = Math.Pow(0.85, ComboHitstunCount);
            ComboHitstunCount++;
            return new IncomingHitResult
            {
                Outcome = "hit",
                DamageTaken = rawDamage,
                HitstunFrames = Math.Max(1, (int)Math.Round(baseHitstunFrames * decay))
            };
        }

        private HitFeedbackEvent BuildFeedback(string tier, int hitstopFrames, double traumaAdd, string sfxLayer, double bgmDuckGain, bool isLargeBoss) =>
            new HitFeedbackEvent
            {
                Tier = tier,
                HitstopFrames = hitstopFrames,
                TraumaAdd = traumaAdd,
                FlashAllowed = AllowFlash(),
                FlashStyle = isLargeBoss ? "rim_side_light" : "brief_white_1_2f",
                SfxLayer = sfxLayer,
                BgmDuckGain = bgmDuckGain
            };

        private void PruneHistories()
        {
            _hitstopHistory.RemoveAll(h => _realClock - h.Time > 1.0);
            _flashHistory.RemoveAll(t => _realClock - t > 1.0);
        }
    }
}
