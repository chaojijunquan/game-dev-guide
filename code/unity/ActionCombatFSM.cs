// ActionCombatFSM - Unity (C#) Reference Implementation
// Implements 60fps Startup/Active/Recovery/Cancel FSM, 120ms unscaled real-time input buffer,
// 13f roll i-frames (from f4), 6f+12f buckler parry, 18f guard counter, 4.5s poise recovery,
// hitstun decay against infinite stunlock, and rolling 300ms/s hitstop budget.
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
        Roll,
        Parry,
        Staggered
    }

    public sealed class MoveFrameData
    {
        public string Name = "attack";
        public int Startup = 10;
        public int Active = 4;
        public int Recovery = 14;
        public int CancelStart = 10;
        public bool HasHyperArmor;
    }

    public sealed class StepEvents
    {
        public bool KnockbackRelease;
        public string MoveStarted = string.Empty;
        public bool ActiveHitFrame;
    }

    public sealed class IncomingHitResult
    {
        public string Outcome = "hit";
        public bool Staggered;
        public int HitstunFrames;
        public bool RiposteOpen;
    }

    public sealed class ActionCombatFSM
    {
        public const double FrameDt = 1.0 / 60.0;
        public const double InputBufferSec = 0.120;
        public const int RollTotalFrames = 27;
        public const int RollIframeStart = 4;
        public const int RollIframeEnd = 16;          // 13f i-frames (f4..f16 inclusive)
        public const int ParryStartupFrames = 6;
        public const int ParryActiveFrames = 12;      // active f7..f18 inclusive
        public const int ParryTotalFrames = 36;
        public const int GuardCounterWindowFrames = 18;
        public const double PoiseRegenDelaySec = 4.5;
        public const double HitstopBudgetPerSec = 0.300;

        private sealed class BufferedCommand
        {
            public string Action;
            public MoveFrameData Move;
            public double RemainSec;
        }

        private readonly List<BufferedCommand> _inputQueue = new List<BufferedCommand>();
        private readonly List<(double Time, double Dur)> _hitstopHistory = new List<(double, double)>();

        public CombatState State { get; private set; } = CombatState.Idle;
        public int StateFrame { get; private set; }
        public MoveFrameData CurrentMove { get; private set; }
        public double HitstopRemainSec { get; private set; }
        public double MaxPoise { get; }
        public double CurrentPoise { get; private set; }
        public double PoiseRegenPerSec { get; }
        public double TimeSinceLastHit { get; private set; } = 99.0;
        public int GuardCounterFramesLeft { get; private set; }
        public int StaggerFramesLeft { get; private set; }
        public int ComboHitstunCount { get; private set; }

        private double _frameAccum;
        private double _realClock;
        private bool _pendingKnockback;

        public ActionCombatFSM(double maxPoise = 80.0)
        {
            MaxPoise = Math.Max(1.0, maxPoise);
            CurrentPoise = MaxPoise;
            PoiseRegenPerSec = MaxPoise * 0.25;
        }

        public void QueueInput(string actionName, MoveFrameData move = null)
        {
            _inputQueue.Add(new BufferedCommand
            {
                Action = actionName,
                Move = move,
                RemainSec = InputBufferSec
            });
        }

        public double TriggerHitstop(int frames60fps, bool isPrimaryTarget = true)
        {
            if (!isPrimaryTarget || frames60fps <= 0) return 0.0;
            PruneHitstopHistory();
            double used = 0.0;
            foreach (var h in _hitstopHistory) used += h.Dur;
            double reqSec = Math.Min(frames60fps * FrameDt, 10.0 * FrameDt);
            double remaining = Math.Max(0.0, HitstopBudgetPerSec - used);
            double granted = Math.Min(reqSec, remaining);
            if (granted < FrameDt * 0.5) return 0.0;
            HitstopRemainSec = Math.Max(HitstopRemainSec, granted);
            _hitstopHistory.Add((_realClock, granted));
            _pendingKnockback = true;
            return granted;
        }

        public bool IsInvulnerable() =>
            State == CombatState.Roll && StateFrame >= RollIframeStart && StateFrame <= RollIframeEnd;

        public bool IsParryActive() =>
            State == CombatState.Parry &&
            StateFrame > ParryStartupFrames &&
            StateFrame <= (ParryStartupFrames + ParryActiveFrames);

        public bool HasHyperArmor()
        {
            if (CurrentMove == null || !CurrentMove.HasHyperArmor) return false;
            if (State == CombatState.Active) return true;
            return State == CombatState.Startup && StateFrame >= Math.Max(1, CurrentMove.Startup - 3);
        }

        public void NotifyGuardBlock() => GuardCounterFramesLeft = GuardCounterWindowFrames;

        public StepEvents Step(double unscaledDt)
        {
            _realClock += unscaledDt;
            var events = new StepEvents();

            // 1. Tick input buffer in real time (NEVER frozen by hitstop)
            for (int i = _inputQueue.Count - 1; i >= 0; i--)
            {
                _inputQueue[i].RemainSec -= unscaledDt;
                if (_inputQueue[i].RemainSec <= 0.0) _inputQueue.RemoveAt(i);
            }

            // 2. Tick real-time hitstop with 1e-3 tolerance; release knockback on first post-hitstop frame
            if (HitstopRemainSec > 0.0)
            {
                HitstopRemainSec = Math.Max(0.0, HitstopRemainSec - unscaledDt);
                if (HitstopRemainSec <= 1e-3)
                {
                    HitstopRemainSec = 0.0;
                    if (_pendingKnockback)
                    {
                        _pendingKnockback = false;
                        events.KnockbackRelease = true;
                    }
                }
                return events;
            }

            // 3. Poise recovery after 4.5s hit-free break
            TimeSinceLastHit += unscaledDt;
            if (TimeSinceLastHit >= PoiseRegenDelaySec && State != CombatState.Staggered)
            {
                CurrentPoise = Math.Min(MaxPoise, CurrentPoise + PoiseRegenPerSec * unscaledDt);
                ComboHitstunCount = 0;
            }

            // 4. Fixed 60fps frame step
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

            switch (State)
            {
                case CombatState.Idle:
                    TryConsumeBufferedInput(events);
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
                case CombatState.Roll:
                    StateFrame++;
                    if (StateFrame >= RollTotalFrames - 4 && TryConsumeBufferedInput(events)) return;
                    if (StateFrame >= RollTotalFrames)
                    {
                        State = CombatState.Idle;
                        StateFrame = 0;
                    }
                    break;
                case CombatState.Parry:
                    StateFrame++;
                    if (StateFrame >= ParryTotalFrames)
                    {
                        State = CombatState.Idle;
                        StateFrame = 0;
                    }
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
            if (next.Action == "roll")
            {
                State = CombatState.Roll;
                StateFrame = 0;
                CurrentMove = null;
                events.MoveStarted = "roll";
                return true;
            }
            if (next.Action == "parry")
            {
                State = CombatState.Parry;
                StateFrame = 0;
                CurrentMove = null;
                events.MoveStarted = "parry";
                return true;
            }
            if (next.Action == "guard_counter" && GuardCounterFramesLeft > 0)
            {
                GuardCounterFramesLeft = 0;
                CurrentMove = new MoveFrameData
                {
                    Name = "guard_counter",
                    Startup = 14,
                    Active = 5,
                    Recovery = 18,
                    CancelStart = 14,
                    HasHyperArmor = true
                };
                State = CombatState.Startup;
                StateFrame = 0;
                events.MoveStarted = "guard_counter";
                return true;
            }
            if (next.Move != null)
            {
                CurrentMove = next.Move;
                State = CombatState.Startup;
                StateFrame = 0;
                events.MoveStarted = next.Move.Name;
                return true;
            }
            return false;
        }

        public IncomingHitResult ApplyIncomingHit(double poiseDamage, int baseHitstunFrames)
        {
            if (IsInvulnerable())
            {
                return new IncomingHitResult { Outcome = "evaded_iframe" };
            }
            if (IsParryActive())
            {
                return new IncomingHitResult { Outcome = "parried", RiposteOpen = true };
            }
            TimeSinceLastHit = 0.0;
            double effDmg = poiseDamage / (HasHyperArmor() ? 1.5 : 1.0);
            CurrentPoise = Math.Max(0.0, CurrentPoise - effDmg);
            if (CurrentPoise <= 0.0)
            {
                State = CombatState.Staggered;
                StateFrame = 0;
                StaggerFramesLeft = 150; // 2.5s riposte window
                CurrentMove = null;
                return new IncomingHitResult
                {
                    Outcome = "poise_broken",
                    Staggered = true,
                    HitstunFrames = 150,
                    RiposteOpen = true
                };
            }
            double decay = Math.Pow(0.85, ComboHitstunCount);
            ComboHitstunCount++;
            int finalHitstun = Math.Max(1, (int)Math.Round(baseHitstunFrames * decay));
            return new IncomingHitResult { Outcome = "hit", HitstunFrames = finalHitstun };
        }

        private void PruneHitstopHistory()
        {
            _hitstopHistory.RemoveAll(h => _realClock - h.Time > 1.0);
        }
    }
}
