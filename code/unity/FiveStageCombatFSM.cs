// FiveStageCombatFSM - Unity (C#) Reference Implementation
// Implements all 14 core rules from the Action Kinematics & Capcom Craft specification:
// - Walk swing gradual turning (7.5/22.5 deg) vs Run/Sprint foot-plant torque turning (0 deg airborne)
// - Lead-foot grip reach (+12%) & High/Low guard stance transition frames (+6f..+12f)
// - 4 weapon weights (0.55x / 0.85x / 1.05x / 1.65x) x strict P1..P5 attack stages + kinetic chain
// - 7 diagonal slashes (top 1.35x max P4 -> right) & 2 side-swapping thrusts
// - 3-stage 3-dir Guard, 4-stage 7-dir Deflect (+ skip-P1 counter), 2-stage Deflected,
//   4-stage 8-dir Dodge (AOE penetrates E2, E4 light counter), 8-dir 2-step resettable Unguarded Hit
// - Rolling <= 18f/60f hitstop budget + post-hitstop knockback release.
// Note: Authored as engine-agnostic C# for Unity 6 / .NET; verify in an empty scene upon integration.
using System;
using System.Collections.Generic;

namespace GameDevGuide.ActionCore
{
    public enum CoreState
    {
        Idle,
        P1Prep, P2Windup, P3Release, P4InertiaLock, P5Recovery,
        G1Raise, G2Hold, G3EndStagger,
        D1Prep, D2Active, D3Stagger, D4Recovery,
        B1Stagger, B2Recovery,
        E1Prep, E2Evade, E3Stagger, E4Recovery,
        UnguardedHit
    }

    public sealed class WeaponSpec
    {
        public double Weight;
        public int StanceShift;
        public int P1;
        public int P2;
        public int P3;
        public int P4Light;
        public int P4Heavy;
        public int P5Light;
        public int P5Heavy;
        public double GuardCap;
    }

    public sealed class ActiveAttackPlan
    {
        public string Kind = "light";
        public string Direction = "top_right";
        public string EndDir = "bottom_left";
        public string RecoverSide = "left";
        public int P1, P2, P3, P4, P5;
        public bool SkippedP1;
    }

    public sealed class IncomingResolution
    {
        public string Outcome = "unguarded_hit";
        public string StepsBackDir = "back";
        public bool EnemyEntersB1;
        public bool CanSkipP1Counter;
        public int Hitstop;
    }

    public sealed class StepResult
    {
        public double KnockbackRelease;
        public string KineticStage = "none";
    }

    public sealed class FiveStageCombatFSM
    {
        public const double FrameDt = 1.0 / 60.0;
        public const int HitstopBudgetPerSec = 18;
        public const double TopSlashP4Mult = 1.35;
        public const double LeftFootReachMult = 1.12;

        private static readonly Dictionary<string, string> SlashDiagonalEnd = new Dictionary<string, string>
        {
            ["top"] = "bottom", ["top_left"] = "bottom_right", ["left"] = "right",
            ["bottom_left"] = "top_right", ["top_right"] = "bottom_left",
            ["right"] = "left", ["bottom_right"] = "top_left"
        };

        private static readonly Dictionary<string, string> Opposite8Dir = new Dictionary<string, string>
        {
            ["front"] = "back", ["back"] = "front", ["left"] = "right", ["right"] = "left",
            ["front_left"] = "back_right", ["back_right"] = "front_left",
            ["front_right"] = "back_left", ["back_left"] = "front_right"
        };

        private static readonly HashSet<string> DeflectDirs = new HashSet<string>
        {
            "top_left", "left", "bottom_left", "top_right", "right", "bottom_right", "front"
        };

        public string WeaponId { get; private set; } = "duel_sword";
        public string LeadFoot { get; set; } = "left";
        public string GuardHeight { get; set; } = "high";
        public string ReadySide { get; private set; } = "right";
        public double SkillRating { get; set; } = 50.0;
        public double GuardPowerCap { get; private set; } = 55.0;

        public CoreState State { get; private set; } = CoreState.Idle;
        public int StateFrame { get; private set; }
        public int PhaseLen { get; private set; }
        public ActiveAttackPlan CurrentAttack { get; private set; }
        public string ActiveDir { get; private set; } = "front";
        public int DeflectCounterWindow { get; private set; }
        public string UnguardedStepsDir { get; private set; } = "back";
        public int HitstopRemainFrames { get; private set; }

        private double _realClock;
        private double _frameAccum;
        private double _pendingKnockback;
        private readonly List<(double Time, int Frames)> _hitstopHistory = new List<(double, int)>();

        public FiveStageCombatFSM(string weaponId = "duel_sword")
        {
            SetWeapon(weaponId);
        }

        public void SetWeapon(string weaponId)
        {
            if (weaponId is "dual_daggers" or "duel_sword" or "sword_buckler" or "zweihander")
            {
                WeaponId = weaponId;
                GuardPowerCap = GetWeaponSpec(weaponId).GuardCap;
            }
        }

        public static WeaponSpec GetWeaponSpec(string wid) => wid switch
        {
            "dual_daggers" => new WeaponSpec { Weight = 0.55, StanceShift = 6, P1 = 5, P2 = 5, P3 = 4, P4Light = 4, P4Heavy = 10, P5Light = 6, P5Heavy = 14, GuardCap = 35 },
            "sword_buckler" => new WeaponSpec { Weight = 1.05, StanceShift = 9, P1 = 8, P2 = 8, P3 = 5, P4Light = 7, P4Heavy = 16, P5Light = 9, P5Heavy = 18, GuardCap = 85 },
            "zweihander" => new WeaponSpec { Weight = 1.65, StanceShift = 12, P1 = 12, P2 = 14, P3 = 7, P4Light = 10, P4Heavy = 24, P5Light = 12, P5Heavy = 26, GuardCap = 70 },
            _ => new WeaponSpec { Weight = 0.85, StanceShift = 8, P1 = 7, P2 = 7, P3 = 5, P4Light = 6, P4Heavy = 14, P5Light = 8, P5Heavy = 16, GuardCap = 55 }
        };

        /// <summary>Walk turns gradually during airborne swing; Run/Sprint locks 0 deg airborne & torques on foot plant.</summary>
        public static double ComputeTurnDelta(string mode, double targetStepDeg, bool isFootPlant, double swingFracDt)
        {
            double perFoot = Math.Abs(targetStepDeg) >= 45.0 ? 22.5 : 7.5;
            double sign = targetStepDeg < 0.0 ? -1.0 : 1.0;
            if (mode == "walk") return isFootPlant ? 0.0 : sign * perFoot * Math.Clamp(swingFracDt, 0.0, 1.0);
            return isFootPlant ? sign * perFoot : 0.0;
        }

        public double GetEffectiveReachMult() => LeadFoot == "left" ? LeftFootReachMult : 1.0;
        public string GetFrontGripHand() => LeadFoot == "left" ? "left" : "right";

        public bool NeedsStanceTransition(string direction)
        {
            bool isHigh = direction is "top" or "top_left" or "top_right";
            bool isLow = direction is "bottom_left" or "bottom_right";
            return (GuardHeight == "high" && isLow) || (GuardHeight == "low" && isHigh);
        }

        public string GetKineticChainStage()
        {
            if (State != CoreState.P3Release) return "none";
            if (StateFrame < 2) return "foot_drive";
            if (StateFrame < 4) return "knee_hip_twist";
            if (StateFrame < 6) return "lumbar_thorax_bend";
            if (StateFrame < 7) return "shoulder_elbow_whip";
            return "wrist_blade_peak";
        }

        public bool StartAttack(string kind, string direction, bool skipP1DeflectCounter = false)
        {
            if (State is CoreState.P4InertiaLock or CoreState.D3Stagger or CoreState.E3Stagger or CoreState.B1Stagger or CoreState.G3EndStagger or CoreState.UnguardedHit)
                return false;
            if (State == CoreState.P5Recovery)
            {
                bool prevHeavy = CurrentAttack?.Kind == "heavy";
                if (prevHeavy && kind != "ultimate") return false;
            }
            else if (State == CoreState.E4Recovery)
            {
                if (kind != "light") return false;
            }
            else if (State != CoreState.Idle && !(skipP1DeflectCounter && DeflectCounterWindow > 0))
            {
                return false;
            }

            var spec = GetWeaponSpec(WeaponId);
            bool isHeavy = kind is "heavy" or "ultimate";
            bool skippedP1 = skipP1DeflectCounter && DeflectCounterWindow > 0;
            int shiftF = (!skippedP1 && NeedsStanceTransition(direction)) ? spec.StanceShift : 0;
            int baseP4 = isHeavy ? spec.P4Heavy : spec.P4Light;
            int p4Len = direction == "top" ? (int)Math.Round(baseP4 * TopSlashP4Mult) : baseP4;
            string endDir = SlashDiagonalEnd.TryGetValue(direction, out var ed) ? ed : "front";
            string recSide = direction switch
            {
                "thrust_left" => "right",
                "thrust_right" => "left",
                "top" => "right",
                _ => endDir.Contains("left") ? "left" : "right"
            };

            CurrentAttack = new ActiveAttackPlan
            {
                Kind = kind, Direction = direction, EndDir = endDir, RecoverSide = recSide,
                P1 = spec.P1 + shiftF, P2 = spec.P2, P3 = spec.P3, P4 = p4Len,
                P5 = isHeavy ? spec.P5Heavy : spec.P5Light, SkippedP1 = skippedP1
            };
            DeflectCounterWindow = 0;
            StateFrame = 0;
            if (skippedP1) { State = CoreState.P2Windup; PhaseLen = CurrentAttack.P2; }
            else { State = CoreState.P1Prep; PhaseLen = CurrentAttack.P1; }
            return true;
        }

        public bool StartGuard(string direction3)
        {
            if (State != CoreState.Idle || direction3 is not ("left" or "right" or "front")) return false;
            ActiveDir = direction3; State = CoreState.G1Raise; StateFrame = 0; PhaseLen = 5;
            return true;
        }

        public void ReleaseGuard()
        {
            if (State == CoreState.G2Hold) { State = CoreState.G3EndStagger; StateFrame = 0; PhaseLen = 10; }
        }

        public bool StartDeflect(string direction7)
        {
            if (State is not (CoreState.Idle or CoreState.G3EndStagger or CoreState.D4Recovery or CoreState.B2Recovery or CoreState.E4Recovery))
                return false;
            if (!DeflectDirs.Contains(direction7)) return false;
            ActiveDir = direction7; State = CoreState.D1Prep; StateFrame = 0; PhaseLen = 4;
            return true;
        }

        public bool StartDodge(string direction8)
        {
            if (State is not (CoreState.Idle or CoreState.D4Recovery) || !Opposite8Dir.ContainsKey(direction8))
                return false;
            ActiveDir = direction8; State = CoreState.E1Prep; StateFrame = 0; PhaseLen = 4;
            return true;
        }

        public void EnterDeflectedState(string pushDir)
        {
            ActiveDir = pushDir; State = CoreState.B1Stagger; StateFrame = 0; PhaseLen = 14; CurrentAttack = null;
        }

        public void EnterUnguardedHit(string attackFromDir8)
        {
            UnguardedStepsDir = Opposite8Dir.TryGetValue(attackFromDir8, out var opp) ? opp : "back";
            State = CoreState.UnguardedHit; StateFrame = 0; PhaseLen = 36; CurrentAttack = null;
        }

        public IncomingResolution ResolveIncomingAttack(string attackDir, double attackerSkill, double attackerPower, bool isAoe = false, double knockbackPx = 8.0)
        {
            if (State == CoreState.UnguardedHit)
            {
                EnterUnguardedHit(attackDir);
                return new IncomingResolution { Outcome = "unguarded_hit_reset", StepsBackDir = UnguardedStepsDir, Hitstop = TriggerHitstop(4, knockbackPx) };
            }
            if (State == CoreState.E1Prep)
            {
                EnterUnguardedHit(attackDir);
                return new IncomingResolution { Outcome = "unguarded_hit_e1", StepsBackDir = UnguardedStepsDir, Hitstop = TriggerHitstop(4, knockbackPx) };
            }
            if (State == CoreState.E2Evade)
            {
                if (isAoe)
                {
                    EnterUnguardedHit(attackDir);
                    return new IncomingResolution { Outcome = "aoe_hit_through_dodge", StepsBackDir = UnguardedStepsDir, Hitstop = TriggerHitstop(4, knockbackPx) };
                }
                return new IncomingResolution { Outcome = "evaded_physical" };
            }
            if (State == CoreState.G1Raise)
            {
                EnterUnguardedHit(attackDir);
                return new IncomingResolution { Outcome = "unguarded_hit_g1", Hitstop = TriggerHitstop(4, knockbackPx) };
            }
            if (State == CoreState.G2Hold && !isAoe)
            {
                if (attackDir == ActiveDir && attackerPower <= GuardPowerCap)
                {
                    State = CoreState.Idle; StateFrame = 0;
                    return new IncomingResolution { Outcome = "guard_yield_zero_stagger", Hitstop = TriggerHitstop(4, 0.0) };
                }
                EnterUnguardedHit(attackDir);
                return new IncomingResolution { Outcome = "guard_broken", Hitstop = TriggerHitstop(5, knockbackPx) };
            }
            if (State == CoreState.D2Active && !isAoe)
            {
                bool sameDir = attackDir == ActiveDir;
                if (attackerSkill > SkillRating && attackerPower >= GuardPowerCap * 1.4)
                {
                    EnterUnguardedHit(attackDir);
                    return new IncomingResolution { Outcome = "deflect_crushed_unguarded", Hitstop = TriggerHitstop(6, knockbackPx) };
                }
                if (!sameDir || attackerSkill > SkillRating)
                {
                    State = CoreState.D3Stagger; StateFrame = 0; PhaseLen = 16;
                    return new IncomingResolution { Outcome = "deflect_outskilled_d3", Hitstop = TriggerHitstop(3, 2.0) };
                }
                State = CoreState.Idle; StateFrame = 0; DeflectCounterWindow = 18;
                return new IncomingResolution { Outcome = "deflected_sidestep_zero_stagger", EnemyEntersB1 = true, CanSkipP1Counter = true, Hitstop = TriggerHitstop(6, 0.0) };
            }
            if (State == CoreState.B1Stagger)
            {
                EnterUnguardedHit(attackDir);
                return new IncomingResolution { Outcome = "punished_in_b1", Hitstop = TriggerHitstop(5, knockbackPx) };
            }
            EnterUnguardedHit(attackDir);
            return new IncomingResolution { Outcome = "unguarded_hit", StepsBackDir = UnguardedStepsDir, Hitstop = TriggerHitstop(4, knockbackPx) };
        }

        public int TriggerHitstop(int requestedFrames, double knockbackPx = 0.0)
        {
            if (requestedFrames <= 0) return 0;
            _hitstopHistory.RemoveAll(h => _realClock - h.Time > 1.0);
            int used = 0;
            foreach (var h in _hitstopHistory) used += h.Frames;
            int granted = Math.Min(requestedFrames, Math.Max(0, HitstopBudgetPerSec - used));
            if (granted <= 0) return 0;
            HitstopRemainFrames = Math.Max(HitstopRemainFrames, granted);
            _hitstopHistory.Add((_realClock, granted));
            _pendingKnockback = Math.Max(_pendingKnockback, knockbackPx);
            return granted;
        }

        public StepResult Step(double unscaledDt)
        {
            _realClock += unscaledDt;
            var res = new StepResult();
            _frameAccum += unscaledDt;
            while (_frameAccum >= FrameDt - 1e-9)
            {
                _frameAccum -= FrameDt;
                if (HitstopRemainFrames > 0)
                {
                    HitstopRemainFrames--;
                    if (HitstopRemainFrames == 0 && _pendingKnockback > 0.0)
                    {
                        res.KnockbackRelease = _pendingKnockback;
                        _pendingKnockback = 0.0;
                    }
                    continue;
                }
                AdvanceFrame(res);
            }
            return res;
        }

        private void AdvanceFrame(StepResult res)
        {
            if (DeflectCounterWindow > 0) DeflectCounterWindow--;
            if (State == CoreState.Idle) return;
            StateFrame++;
            if (State == CoreState.P3Release) res.KineticStage = GetKineticChainStage();
            if (StateFrame < PhaseLen) return;
            StateFrame = 0;
            switch (State)
            {
                case CoreState.P1Prep: State = CoreState.P2Windup; PhaseLen = CurrentAttack.P2; break;
                case CoreState.P2Windup: State = CoreState.P3Release; PhaseLen = CurrentAttack.P3; break;
                case CoreState.P3Release: State = CoreState.P4InertiaLock; PhaseLen = CurrentAttack.P4; break;
                case CoreState.P4InertiaLock: State = CoreState.P5Recovery; PhaseLen = CurrentAttack.P5; break;
                case CoreState.P5Recovery: ReadySide = CurrentAttack?.RecoverSide ?? "right"; CurrentAttack = null; State = CoreState.Idle; break;
                case CoreState.G1Raise: State = CoreState.G2Hold; PhaseLen = 999999; break;
                case CoreState.G3EndStagger: State = CoreState.Idle; break;
                case CoreState.D1Prep: State = CoreState.D2Active; PhaseLen = 10; break;
                case CoreState.D2Active: State = CoreState.D3Stagger; PhaseLen = 14; break;
                case CoreState.D3Stagger: State = CoreState.D4Recovery; PhaseLen = 10; break;
                case CoreState.D4Recovery: State = CoreState.Idle; break;
                case CoreState.B1Stagger: State = CoreState.B2Recovery; PhaseLen = 14; break;
                case CoreState.B2Recovery: State = CoreState.Idle; break;
                case CoreState.E1Prep: State = CoreState.E2Evade; PhaseLen = 11; break;
                case CoreState.E2Evade: State = CoreState.E3Stagger; PhaseLen = 8; break;
                case CoreState.E3Stagger: State = CoreState.E4Recovery; PhaseLen = 10; break;
                case CoreState.E4Recovery: State = CoreState.Idle; break;
                case CoreState.UnguardedHit: State = CoreState.Idle; break;
            }
        }
    }
}
