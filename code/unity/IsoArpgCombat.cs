// IsoArpgCombat - Unity (C#) Reference Implementation
// Isometric Soulslike ARPG ("No Rest for the Wicked" style) 60fps combat state machine:
// - Tri-resource loop: Stamina (100, 36f delay -> 45/s), Focus (100, +35 on parry), Poise (60, 90f stagger x1.3 dmg, 240f regen)
// - 3-tier Encumbrance Dodge: light (16f), medium (26f), heavy (36f + f4..f12 shoulder barge 14 poise)
// - Light/Medium/Heavy weapon frame commitment (chainFrom / cancelFrom / hyperArmor / chargeAt..chargeMax / Rune Skills)
// - Block / Parry (5f weapon / 10f shield, parryWhiff >= 18f) / Unblockable red attacks
// - 7-channel 2D pixel hit-feel guardrails (<= 18f/60f hitstop budget, 1-2f target flash, post-hitstop knockback, <= 3px 2D shake, 10-12f buffer)
// Note: Authored as engine-agnostic C# for Unity 6 / .NET; verify in an empty scene upon integration.
using System;
using System.Collections.Generic;

namespace GameDevGuide.ActionIsoArpg
{
    public enum WeightClass { Light, Medium, Heavy }

    public enum IsoState
    {
        Idle,
        Attack,
        ChargeHold,
        Dodge,
        ParryWindow,
        BlockHold,
        ParryWhiff,
        GuardBroken,
        Staggered
    }

    public sealed class DodgeProfile
    {
        public int Total;
        public int IStart;
        public int IEnd;
        public double Stamina;
        public int ActFrom;
        public int BargeStart;
        public int BargeEnd;
        public double BargePoise;
    }

    public sealed class DefenseProfile
    {
        public double Mitigation;
        public double StamCoeff;
        public int ParryWindow;
        public int ParryWhiff;
    }

    public sealed class IsoMoveData
    {
        public string Name = string.Empty;
        public int Startup;
        public int Active;
        public int Recovery;
        public int ChainFrom = 999;
        public int CancelFrom = 999;
        public double Stamina;
        public double FocusCost;
        public double Damage;
        public double Poise;
        public int Hitstop;
        public double Knockback;
        public double Trauma;
        public bool HyperArmor;
        public int HyperArmorFrom = 12;
    }

    public sealed class IsoStepEvents
    {
        public double KnockbackReleasePx;
        public string MoveStarted = string.Empty;
        public bool ActiveHitFrame;
        public double ShoulderBargePoise;
        public int HitFlashFrames;
    }

    public sealed class IsoDealHitResult
    {
        public double FocusGained;
        public double Focus;
        public int HitstopGranted;
        public int HitFlashFrames;
    }

    public sealed class IsoIncomingHitResult
    {
        public string Outcome = "hit";
        public double DamageTaken;
        public double StaminaCost;
        public double FocusGained;
        public double Focus;
        public bool Staggered;
        public int StaggerFrames;
        public int EnemyStaggerFrames;
        public double EnemyPoiseDamage;
        public int HitstopGranted;
        public int HitFlashFrames;
    }

    public sealed class IsoArpgCombat
    {
        public const double Fps = 60.0;
        public const double FrameDt = 1.0 / 60.0;

        public const double MaxStamina = 100.0;
        public const double StaminaRegenPerSec = 45.0;
        public const int StaminaRegenDelayFrames = 36;
        public const int StaminaExhaustDelayFrames = 72;
        public const double MaxFocus = 100.0;
        public const double ParryFocusGain = 35.0;
        public const double MaxPoise = 60.0;
        public const int PoiseStaggerFrames = 90;
        public const double PoiseStaggerDmgMult = 1.3;
        public const int PoiseRegenDelayFrames = 240;
        public const double PoiseRegenPerSec = 30.0;
        public const int GuardBreakStaggerFrames = 50;

        public const int HitstopBudgetFramesPerSec = 18;
        public const int MaxShakePx = 3;

        private sealed class BufferedInput
        {
            public string Action;
            public double RemainFrames;
        }

        private readonly List<BufferedInput> _inputQueue = new List<BufferedInput>();
        private readonly List<(double Time, int Frames)> _hitstopHistory = new List<(double, int)>();

        public WeightClass Weight { get; private set; }
        public IsoState State { get; private set; } = IsoState.Idle;
        public int StateFrame { get; private set; }
        public IsoMoveData CurrentMove { get; private set; }
        public int ComboStep { get; private set; }
        public int ChargeFrames { get; private set; }
        public bool ChargeHeld { get; set; }
        public bool BlockHeld { get; private set; }

        public double Stamina { get; private set; } = MaxStamina;
        public int StaminaDelayFrames { get; private set; }
        public bool Exhausted { get; private set; }
        public double Focus { get; private set; }
        public double Poise { get; private set; } = MaxPoise;
        public int FramesSincePoiseHit { get; private set; } = PoiseRegenDelayFrames;
        public int StaggerFramesLeft { get; private set; }
        public int HitstopRemainFrames { get; private set; }
        public double Trauma { get; private set; }

        private double _frameAccum;
        private double _realClock;
        private double _pendingKnockbackPx;

        public IsoArpgCombat(WeightClass weight = WeightClass.Medium)
        {
            Weight = weight;
        }

        public static DodgeProfile GetDodgeProfile(WeightClass w) => w switch
        {
            WeightClass.Light => new DodgeProfile { Total = 16, IStart = 2, IEnd = 11, Stamina = 14, ActFrom = 12 },
            WeightClass.Heavy => new DodgeProfile { Total = 36, IStart = 4, IEnd = 13, Stamina = 28, ActFrom = 30, BargeStart = 4, BargeEnd = 12, BargePoise = 14 },
            _ => new DodgeProfile { Total = 26, IStart = 3, IEnd = 14, Stamina = 20, ActFrom = 20 }
        };

        public static DefenseProfile GetDefenseProfile(WeightClass w) => w switch
        {
            WeightClass.Light => new DefenseProfile { Mitigation = 0.60, StamCoeff = 1.6, ParryWindow = 5, ParryWhiff = 22 },
            WeightClass.Heavy => new DefenseProfile { Mitigation = 0.70, StamCoeff = 1.3, ParryWindow = 5, ParryWhiff = 30 },
            _ => new DefenseProfile { Mitigation = 0.90, StamCoeff = 0.9, ParryWindow = 10, ParryWhiff = 18 }
        };

        public static int GetBufferFrames(WeightClass w) => w == WeightClass.Heavy ? 12 : 10;
        public static double GetFocusOnHit(WeightClass w) => w == WeightClass.Light ? 6.0 : (w == WeightClass.Heavy ? 15.0 : 9.0);

        public static IsoMoveData[] GetComboMoves(WeightClass w) => w switch
        {
            WeightClass.Light => new[]
            {
                new IsoMoveData { Name = "dagger_l1", Startup = 8, Active = 3, Recovery = 11, ChainFrom = 14, CancelFrom = 16, Stamina = 8, Damage = 9, Poise = 4, Hitstop = 2, Knockback = 2, Trauma = 0.10 },
                new IsoMoveData { Name = "dagger_l2", Startup = 7, Active = 3, Recovery = 11, ChainFrom = 13, CancelFrom = 15, Stamina = 8, Damage = 9, Poise = 4, Hitstop = 2, Knockback = 2, Trauma = 0.10 },
                new IsoMoveData { Name = "dagger_l3", Startup = 7, Active = 5, Recovery = 13, ChainFrom = 15, CancelFrom = 18, Stamina = 10, Damage = 14, Poise = 6, Hitstop = 4, Knockback = 3, Trauma = 0.15 },
                new IsoMoveData { Name = "dagger_l4", Startup = 11, Active = 4, Recovery = 22, ChainFrom = 999, CancelFrom = 27, Stamina = 12, Damage = 16, Poise = 10, Hitstop = 4, Knockback = 5, Trauma = 0.22 }
            },
            WeightClass.Heavy => new[]
            {
                new IsoMoveData { Name = "hammer_h1", Startup = 20, Active = 6, Recovery = 27, ChainFrom = 34, CancelFrom = 42, Stamina = 22, Damage = 30, Poise = 25, Hitstop = 6, Knockback = 14, Trauma = 0.50, HyperArmor = true, HyperArmorFrom = 12 },
                new IsoMoveData { Name = "hammer_h2", Startup = 22, Active = 6, Recovery = 31, ChainFrom = 999, CancelFrom = 46, Stamina = 24, Damage = 34, Poise = 28, Hitstop = 6, Knockback = 16, Trauma = 0.55, HyperArmor = true, HyperArmorFrom = 12 }
            },
            _ => new[]
            {
                new IsoMoveData { Name = "sword_m1", Startup = 11, Active = 4, Recovery = 15, ChainFrom = 18, CancelFrom = 22, Stamina = 12, Damage = 14, Poise = 8, Hitstop = 3, Knockback = 6, Trauma = 0.25 },
                new IsoMoveData { Name = "sword_m2", Startup = 10, Active = 4, Recovery = 15, ChainFrom = 17, CancelFrom = 21, Stamina = 12, Damage = 14, Poise = 8, Hitstop = 3, Knockback = 6, Trauma = 0.25 },
                new IsoMoveData { Name = "sword_m3", Startup = 14, Active = 5, Recovery = 21, ChainFrom = 999, CancelFrom = 31, Stamina = 14, Damage = 18, Poise = 12, Hitstop = 4, Knockback = 9, Trauma = 0.30 }
            }
        };

        public static IsoMoveData GetRuneMove(WeightClass w) => w switch
        {
            WeightClass.Light => new IsoMoveData { Name = "rune_shadow_strike", Startup = 10, Active = 12, Recovery = 20, CancelFrom = 32, FocusCost = 40, Damage = 44, Poise = 28, Hitstop = 6, Knockback = 8, Trauma = 0.40 },
            WeightClass.Heavy => new IsoMoveData { Name = "rune_ground_shatter", Startup = 18, Active = 8, Recovery = 34, CancelFrom = 48, FocusCost = 60, Damage = 70, Poise = 60, Hitstop = 10, Knockback = 22, Trauma = 0.75, HyperArmor = true, HyperArmorFrom = 10 },
            _ => new IsoMoveData { Name = "rune_shield_bash", Startup = 12, Active = 14, Recovery = 24, CancelFrom = 38, FocusCost = 50, Damage = 24, Poise = 45, Hitstop = 6, Knockback = 14, Trauma = 0.45, HyperArmor = true, HyperArmorFrom = 8 }
        };

        public void QueueInput(string actionName)
        {
            _inputQueue.Add(new BufferedInput { Action = actionName, RemainFrames = GetBufferFrames(Weight) });
        }

        public void SetBlockHeld(bool held)
        {
            bool wasHeld = BlockHeld;
            BlockHeld = held;
            if (held && !wasHeld) QueueInput("parry_or_block");
        }

        public bool IsInvulnerable()
        {
            if (State != IsoState.Dodge) return false;
            var d = GetDodgeProfile(Weight);
            return StateFrame >= d.IStart && StateFrame <= d.IEnd;
        }

        public bool IsShoulderBargeActive()
        {
            if (State != IsoState.Dodge || Weight != WeightClass.Heavy) return false;
            var d = GetDodgeProfile(Weight);
            return StateFrame >= d.BargeStart && StateFrame <= d.BargeEnd;
        }

        public bool IsParryActive() =>
            State == IsoState.ParryWindow && StateFrame >= 1 && StateFrame <= GetDefenseProfile(Weight).ParryWindow;

        public bool HasHyperArmor() =>
            State == IsoState.Attack && CurrentMove != null && CurrentMove.HyperArmor &&
            StateFrame >= CurrentMove.HyperArmorFrom && StateFrame <= (CurrentMove.Startup + CurrentMove.Active);

        public int TriggerHitstop(int requestedFrames, double knockbackPx = 0.0, double traumaAdd = 0.0)
        {
            Trauma = Math.Min(1.0, Trauma + Math.Max(0.0, traumaAdd));
            if (requestedFrames <= 0) return 0;
            PruneHitstopHistory();
            int used = 0;
            foreach (var h in _hitstopHistory) used += h.Frames;
            int granted = Math.Min(requestedFrames, Math.Max(0, HitstopBudgetFramesPerSec - used));
            if (granted <= 0) return 0;
            HitstopRemainFrames = Math.Max(HitstopRemainFrames, granted);
            _hitstopHistory.Add((_realClock, granted));
            _pendingKnockbackPx = Math.Max(_pendingKnockbackPx, knockbackPx);
            return granted;
        }

        public (int X, int Y) Sample2dShakePx(double noiseX, double noiseY)
        {
            double amp = Trauma * Trauma * MaxShakePx;
            return (
                Math.Clamp((int)Math.Round(noiseX * amp), -MaxShakePx, MaxShakePx),
                Math.Clamp((int)Math.Round(noiseY * amp), -MaxShakePx, MaxShakePx)
            );
        }

        public IsoStepEvents Step(double unscaledDt)
        {
            _realClock += unscaledDt;
            Trauma = Math.Max(0.0, Trauma - 1.4 * unscaledDt);
            var events = new IsoStepEvents();

            double dtFrames = unscaledDt * Fps;
            for (int i = _inputQueue.Count - 1; i >= 0; i--)
            {
                _inputQueue[i].RemainFrames -= dtFrames;
                if (_inputQueue[i].RemainFrames <= 0.0) _inputQueue.RemoveAt(i);
            }

            _frameAccum += unscaledDt;
            while (_frameAccum >= FrameDt - 1e-9)
            {
                _frameAccum -= FrameDt;
                if (HitstopRemainFrames > 0)
                {
                    HitstopRemainFrames--;
                    if (HitstopRemainFrames == 0 && _pendingKnockbackPx > 0.0)
                    {
                        events.KnockbackReleasePx = _pendingKnockbackPx;
                        _pendingKnockbackPx = 0.0;
                    }
                    continue;
                }
                AdvanceOneFrame(events);
            }
            return events;
        }

        private void SpendStamina(double amount)
        {
            Stamina = Math.Max(0.0, Stamina - amount);
            if (Stamina <= 0.0)
            {
                Exhausted = true;
                StaminaDelayFrames = StaminaExhaustDelayFrames;
            }
            else
            {
                StaminaDelayFrames = Math.Max(StaminaDelayFrames, StaminaRegenDelayFrames);
            }
        }

        private void TickResources()
        {
            bool busy = State is IsoState.Attack or IsoState.ChargeHold or IsoState.Dodge or IsoState.ParryWindow or IsoState.BlockHold;
            if (!busy)
            {
                if (StaminaDelayFrames > 0) StaminaDelayFrames--;
                else
                {
                    Exhausted = false;
                    Stamina = Math.Min(MaxStamina, Stamina + StaminaRegenPerSec * FrameDt);
                }
            }
            FramesSincePoiseHit++;
            if (FramesSincePoiseHit >= PoiseRegenDelayFrames && State != IsoState.Staggered)
            {
                Poise = Math.Min(MaxPoise, Poise + PoiseRegenPerSec * FrameDt);
            }
        }

        private void AdvanceOneFrame(IsoStepEvents events)
        {
            TickResources();

            switch (State)
            {
                case IsoState.Idle:
                    ComboStep = 0;
                    TryConsumeInput(events, true, true);
                    break;
                case IsoState.ChargeHold:
                    ChargeFrames++;
                    int maxCharge = Weight == WeightClass.Light ? 36 : (Weight == WeightClass.Heavy ? 50 : 40);
                    if (!ChargeHeld || ChargeFrames >= maxCharge) ReleaseChargedAttack(events);
                    break;
                case IsoState.Attack:
                    StateFrame++;
                    int sF = CurrentMove.Startup;
                    int aF = CurrentMove.Active;
                    int totalF = sF + aF + CurrentMove.Recovery;
                    if (StateFrame > sF && StateFrame <= sF + aF) events.ActiveHitFrame = true;
                    bool canChain = StateFrame >= CurrentMove.ChainFrom;
                    bool canCancel = StateFrame >= CurrentMove.CancelFrom;
                    if ((canChain || canCancel) && TryConsumeInput(events, canChain, canCancel)) return;
                    if (StateFrame >= totalF)
                    {
                        State = IsoState.Idle; StateFrame = 0; CurrentMove = null; ComboStep = 0;
                        TryConsumeInput(events, true, true);
                    }
                    break;
                case IsoState.Dodge:
                    StateFrame++;
                    var d = GetDodgeProfile(Weight);
                    if (IsShoulderBargeActive()) events.ShoulderBargePoise = d.BargePoise;
                    if (StateFrame >= d.ActFrom && TryConsumeInput(events, true, true)) return;
                    if (StateFrame >= d.Total) { State = IsoState.Idle; StateFrame = 0; }
                    break;
                case IsoState.ParryWindow:
                    StateFrame++;
                    if (StateFrame >= GetDefenseProfile(Weight).ParryWindow)
                    {
                        State = BlockHeld ? IsoState.BlockHold : IsoState.ParryWhiff;
                        StateFrame = 0;
                    }
                    break;
                case IsoState.BlockHold:
                    StateFrame++;
                    if (!BlockHeld) { State = IsoState.Idle; StateFrame = 0; }
                    break;
                case IsoState.ParryWhiff:
                    StateFrame++;
                    if (StateFrame >= GetDefenseProfile(Weight).ParryWhiff) { State = IsoState.Idle; StateFrame = 0; }
                    break;
                case IsoState.GuardBroken:
                case IsoState.Staggered:
                    StaggerFramesLeft--;
                    if (StaggerFramesLeft <= 0)
                    {
                        State = IsoState.Idle; StateFrame = 0;
                        if (Poise <= 0.0) Poise = MaxPoise;
                    }
                    break;
            }
        }

        private bool TryConsumeInput(IsoStepEvents events, bool allowAttack, bool allowDefenseOrDodge)
        {
            if (_inputQueue.Count == 0) return false;
            string act = _inputQueue[0].Action;

            if (act == "dodge" && allowDefenseOrDodge)
            {
                var d = GetDodgeProfile(Weight);
                if (Exhausted || Stamina < d.Stamina) return false;
                _inputQueue.RemoveAt(0);
                SpendStamina(d.Stamina);
                State = IsoState.Dodge; StateFrame = 0; CurrentMove = null; ComboStep = 0;
                events.MoveStarted = $"dodge_{Weight.ToString().ToLowerInvariant()}";
                return true;
            }
            if (act == "parry_or_block" && allowDefenseOrDodge)
            {
                _inputQueue.RemoveAt(0);
                State = IsoState.ParryWindow; StateFrame = 0; CurrentMove = null; ComboStep = 0;
                events.MoveStarted = "parry";
                return true;
            }
            if (act == "rune" && allowAttack)
            {
                var rune = GetRuneMove(Weight);
                if (Focus < rune.FocusCost) return false;
                _inputQueue.RemoveAt(0);
                Focus = Math.Max(0.0, Focus - rune.FocusCost);
                CurrentMove = rune; State = IsoState.Attack; StateFrame = 0; ComboStep = 0;
                events.MoveStarted = rune.Name;
                return true;
            }
            if (act == "charge_attack" && allowAttack)
            {
                double stam = Weight == WeightClass.Light ? 22.0 : (Weight == WeightClass.Heavy ? 34.0 : 26.0);
                if (Exhausted || Stamina < stam) return false;
                _inputQueue.RemoveAt(0);
                ChargeFrames = 0; ChargeHeld = true; State = IsoState.ChargeHold; StateFrame = 0;
                events.MoveStarted = "charge_hold";
                return true;
            }
            if (act == "attack" && allowAttack)
            {
                var combo = GetComboMoves(Weight);
                int idx = Math.Min(ComboStep, combo.Length - 1);
                var move = combo[idx];
                if (Exhausted || Stamina < move.Stamina) return false;
                _inputQueue.RemoveAt(0);
                SpendStamina(move.Stamina);
                CurrentMove = move; State = IsoState.Attack; StateFrame = 0;
                ComboStep = (idx + 1) % combo.Length;
                events.MoveStarted = move.Name;
                return true;
            }
            return false;
        }

        private void ReleaseChargedAttack(IsoStepEvents events)
        {
            double chargeAt = Weight == WeightClass.Light ? 6.0 : (Weight == WeightClass.Heavy ? 10.0 : 8.0);
            double chargeMax = Weight == WeightClass.Light ? 36.0 : (Weight == WeightClass.Heavy ? 50.0 : 40.0);
            double r = Math.Clamp((ChargeFrames - chargeAt) / Math.Max(1.0, chargeMax - chargeAt), 0.0, 1.0);
            double stam = Weight == WeightClass.Light ? 22.0 : (Weight == WeightClass.Heavy ? 34.0 : 26.0);
            SpendStamina(stam);

            CurrentMove = Weight switch
            {
                WeightClass.Light => new IsoMoveData { Name = "dagger_thrust", Startup = 6, Active = 5, Recovery = 24, CancelFrom = 25, Damage = 26 + 14 * r, Poise = 18 + 10 * r, Hitstop = (int)Math.Round(5 + 2 * r), Knockback = 6, Trauma = 0.30 },
                WeightClass.Heavy => new IsoMoveData { Name = "hammer_slam", Startup = 14, Active = 6, Recovery = 36, CancelFrom = 44, Damage = 55 + 25 * r, Poise = 50 + 20 * r, Hitstop = (int)Math.Round(8 + 2 * r), Knockback = 20, Trauma = 0.70, HyperArmor = true, HyperArmorFrom = 8 },
                _ => new IsoMoveData { Name = "sword_cleave", Startup = 10, Active = 5, Recovery = 26, CancelFrom = 31, Damage = 30 + 16 * r, Poise = 25 + 15 * r, Hitstop = (int)Math.Round(6 + 2 * r), Knockback = 11, Trauma = 0.45 }
            };
            State = IsoState.Attack; StateFrame = 0;
            events.MoveStarted = CurrentMove.Name;
        }

        public IsoDealHitResult OnDealHit(bool isRune = false)
        {
            double gain = isRune ? 0.0 : GetFocusOnHit(Weight);
            Focus = Math.Min(MaxFocus, Focus + gain);
            int hs = TriggerHitstop(CurrentMove?.Hitstop ?? 2, CurrentMove?.Knockback ?? 2.0, CurrentMove?.Trauma ?? 0.1);
            return new IsoDealHitResult
            {
                FocusGained = gain,
                Focus = Focus,
                HitstopGranted = hs,
                HitFlashFrames = Weight == WeightClass.Light ? 1 : 2
            };
        }

        public IsoIncomingHitResult ApplyIncomingHit(double rawDamage, double poiseDamage, bool unblockable = false, double knockbackPx = 6.0)
        {
            if (IsInvulnerable()) return new IsoIncomingHitResult { Outcome = "evaded_iframe" };

            if (!unblockable && IsParryActive())
            {
                Focus = Math.Min(MaxFocus, Focus + ParryFocusGain);
                int hs = TriggerHitstop(6, 0.0, 0.45);
                State = IsoState.Idle; StateFrame = 0;
                return new IsoIncomingHitResult
                {
                    Outcome = "parried",
                    FocusGained = ParryFocusGain,
                    Focus = Focus,
                    EnemyStaggerFrames = 48,
                    EnemyPoiseDamage = 30.0,
                    HitstopGranted = hs,
                    HitFlashFrames = 2
                };
            }

            if (!unblockable && State == IsoState.BlockHold)
            {
                var def = GetDefenseProfile(Weight);
                double stamCost = rawDamage * def.StamCoeff;
                SpendStamina(stamCost);
                double dmgTaken = rawDamage * (1.0 - def.Mitigation);
                int hsB = TriggerHitstop(4, 4.0, 0.25);
                if (Stamina <= 0.0)
                {
                    State = IsoState.GuardBroken; StateFrame = 0; StaggerFramesLeft = GuardBreakStaggerFrames;
                    return new IsoIncomingHitResult { Outcome = "guard_broken", DamageTaken = dmgTaken, Staggered = true, HitstopGranted = hsB, HitFlashFrames = 2 };
                }
                return new IsoIncomingHitResult { Outcome = "blocked", DamageTaken = dmgTaken, StaminaCost = stamCost, HitstopGranted = hsB, HitFlashFrames = 1 };
            }

            double finalDmg = rawDamage * (State == IsoState.Staggered ? PoiseStaggerDmgMult : 1.0);
            FramesSincePoiseHit = 0;
            Poise = Math.Max(0.0, Poise - poiseDamage);
            int hsH = TriggerHitstop(Weight == WeightClass.Light ? 3 : 4, knockbackPx, 0.30);

            if (Poise <= 0.0 && State != IsoState.Staggered)
            {
                State = IsoState.Staggered; StateFrame = 0; StaggerFramesLeft = PoiseStaggerFrames; CurrentMove = null;
                return new IsoIncomingHitResult { Outcome = "poise_broken", DamageTaken = finalDmg, Staggered = true, StaggerFrames = PoiseStaggerFrames, HitstopGranted = hsH, HitFlashFrames = 2 };
            }
            if (HasHyperArmor())
            {
                return new IsoIncomingHitResult { Outcome = "hyper_armor_trade", DamageTaken = finalDmg, HitstopGranted = hsH, HitFlashFrames = 1 };
            }
            return new IsoIncomingHitResult { Outcome = "hit", DamageTaken = finalDmg, HitstopGranted = hsH, HitFlashFrames = 2 };
        }

        private void PruneHitstopHistory()
        {
            _hitstopHistory.RemoveAll(h => _realClock - h.Time > 1.0);
        }
    }
}
