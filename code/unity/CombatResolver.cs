// CombatResolver - Unity (C#) Reference Implementation
// Implements orthogonal AC + 3-layer armor + penetration/shred + itemized physical/magic split
// + double-confirm crits + balanced dice + bonus compression.
using System;
using System.Collections.Generic;

namespace GameDevGuide.Combat
{
    public sealed class BalancedDiceTracker
    {
        public int AttackStreak { get; private set; }
        public int SaveStreak { get; private set; }
        public bool Enabled { get; set; } = true;

        public int GetAttackMod() => Enabled ? -AttackStreak : 0;

        public void RecordAttack(bool hit)
        {
            if (!Enabled) return;
            AttackStreak = hit
                ? (AttackStreak > 0 ? AttackStreak + 1 : 1)
                : (AttackStreak < 0 ? AttackStreak - 1 : -1);
        }
    }

    public sealed class DamageInput
    {
        public double RawPhysical;
        public double PenetrationRate;
        public double ShredRate;
        public double GlobalWearMult = 1.0;
        public double OuterArmor;
        public double ShieldArmor;
        public bool RaisingShield;
        public double PartArmor;
        public double SkinArmor;
        public double HeavyMasteryBonus;
        public double FlatSkinReduction;
        public double RawElemental;
        public double ElementalResist;
        public double MagicResist;
    }

    public sealed class ArmorWearBreakdown
    {
        public double Outer;
        public double Shield;
        public double Part;
        public double Skin;
        public double Total => Outer + Shield + Part + Skin;
    }

    public sealed class DamageBreakdown
    {
        public double EffectiveArmor;
        public double PhysicalFinal;
        public double ElementalFinal;
        public double TotalFinal;
        public double PhysicalAbsorbedRatio;
        public ArmorWearBreakdown ArmorWear;
        public string LogLine;
    }

    public sealed class AttackRequest
    {
        public int AdvantageSources;
        public int DisadvantageSources;
        public int AttackBonus;
        public int TargetAc = 10;
        public int CritThreshold = 20;
        public string DefaultPart = "chest";
        public DamageInput Damage = new DamageInput();
    }

    public sealed class AttackResolution
    {
        public bool Hit;
        public bool Crit;
        public int D20;
        public string HitPart = string.Empty;
        public DamageBreakdown Damage;
    }

    public static class CombatResolver
    {
        public const double ElementalResistCap = 0.75;
        public const double MagicResistCap = 0.50;
        public const double ArmorReductionRate = 0.10;

        public static int AttrModifier(int score) => (int)Math.Floor((score - 10) / 2.0);

        public static (int EffectiveBonus, int ResourceDiscount, int ExcessConverted) CompressDamageBonuses(
            IEnumerable<int> rawBonuses, int baseResourceCost)
        {
            int effective = 0;
            int excess = 0;
            foreach (int v in rawBonuses)
            {
                if (v > 2)
                {
                    effective += 2;
                    excess += v - 2;
                }
                else
                {
                    effective += v;
                }
            }
            int discount = excess >= 4 ? 2 : (excess >= 1 ? 1 : 0);
            discount = Math.Min(discount, (int)Math.Floor(baseResourceCost * 0.5));
            return (effective, discount, excess);
        }

        public static DamageBreakdown ComputeDamageBreakdown(DamageInput p)
        {
            double rawPhys = Math.Max(0.0, p.RawPhysical);
            double penRate = Math.Clamp(p.PenetrationRate, 0.0, 0.95);
            double shredRate = Math.Max(0.0, p.ShredRate);
            double outer = Math.Max(0.0, p.OuterArmor);
            double shield = Math.Max(0.0, p.ShieldArmor);
            double part = Math.Max(0.0, p.PartArmor);
            double skin = Math.Max(0.0, p.SkinArmor);

            double effShield = shield * (p.RaisingShield ? 2.0 : 1.0);
            double effArmor = outer + effShield + part + skin;

            // Heavy armor mastery reduces ONLY the non-penetrating portion.
            double physRed = effArmor * ArmorReductionRate + Math.Max(0.0, p.HeavyMasteryBonus);
            double penPart = rawPhys * penRate;
            double blockedPart = Math.Max(0.0, rawPhys * (1.0 - penRate) - physRed);
            double physFinal = Math.Max(0.0, penPart + blockedPart - Math.Max(0.0, p.FlatSkinReduction));

            // Deduct armor wear strictly in order: outer -> shield -> part -> skin.
            double rem = rawPhys * shredRate * p.GlobalWearMult;
            var wear = new ArmorWearBreakdown();
            wear.Outer = Math.Min(outer, rem); rem -= wear.Outer;
            wear.Shield = Math.Min(shield, rem); rem -= wear.Shield;
            wear.Part = Math.Min(part, rem); rem -= wear.Part;
            wear.Skin = Math.Min(skin, rem);

            double rawElem = Math.Max(0.0, p.RawElemental);
            double elemRes = Math.Clamp(p.ElementalResist, 0.0, ElementalResistCap);
            double magicRes = Math.Clamp(p.MagicResist, 0.0, MagicResistCap);
            double combinedMit = 1.0 - (1.0 - elemRes) * (1.0 - magicRes);
            double elemFinal = Math.Max(0.0, rawElem * (1.0 - combinedMit));

            double totalFinal = physFinal + elemFinal;
            double absorbed = rawPhys > 0.0 ? (1.0 - physFinal / rawPhys) : 0.0;

            return new DamageBreakdown
            {
                EffectiveArmor = effArmor,
                PhysicalFinal = physFinal,
                ElementalFinal = elemFinal,
                TotalFinal = totalFinal,
                PhysicalAbsorbedRatio = absorbed,
                ArmorWear = wear,
                LogLine = $"物理 {physFinal:F1} + 元素 {elemFinal:F1} = 总伤 {totalFinal:F1}（破甲 {wear.Total:F1}）"
            };
        }

        public static AttackResolution ResolveAttack(DualStreamRng rng, BalancedDiceTracker tracker, AttackRequest atk)
        {
            int rollMode = (atk.AdvantageSources > 0 && atk.DisadvantageSources == 0) ? 1
                : (atk.DisadvantageSources > 0 && atk.AdvantageSources == 0) ? -1 : 0;

            int r1 = rng.RuleRollDie(20);
            int d20 = r1;
            if (rollMode != 0)
            {
                int r2 = rng.RuleRollDie(20);
                d20 = rollMode > 0 ? Math.Max(r1, r2) : Math.Min(r1, r2);
            }

            int adjusted = Math.Clamp(d20 + (tracker?.GetAttackMod() ?? 0), 1, 20);
            if (adjusted == 1)
            {
                tracker?.RecordAttack(false);
                return new AttackResolution { Hit = false, Crit = false, D20 = adjusted };
            }

            bool isHit = adjusted >= atk.CritThreshold || (adjusted + atk.AttackBonus) >= atk.TargetAc;
            tracker?.RecordAttack(isHit);
            if (!isHit)
            {
                return new AttackResolution { Hit = false, Crit = false, D20 = adjusted };
            }

            bool isCrit = false;
            if (adjusted >= atk.CritThreshold)
            {
                int confirm = rng.RuleRollDie(20);
                isCrit = (confirm + atk.AttackBonus) >= atk.TargetAc;
            }

            var dmgIn = new DamageInput
            {
                RawPhysical = atk.Damage.RawPhysical * (isCrit ? 1.5 : 1.0),
                PenetrationRate = atk.Damage.PenetrationRate,
                ShredRate = atk.Damage.ShredRate,
                GlobalWearMult = atk.Damage.GlobalWearMult,
                OuterArmor = atk.Damage.OuterArmor,
                ShieldArmor = atk.Damage.ShieldArmor,
                RaisingShield = atk.Damage.RaisingShield,
                PartArmor = atk.Damage.PartArmor,
                SkinArmor = atk.Damage.SkinArmor,
                HeavyMasteryBonus = atk.Damage.HeavyMasteryBonus,
                FlatSkinReduction = atk.Damage.FlatSkinReduction,
                RawElemental = atk.Damage.RawElemental * (isCrit ? 1.5 : 1.0),
                ElementalResist = atk.Damage.ElementalResist,
                MagicResist = atk.Damage.MagicResist
            };

            return new AttackResolution
            {
                Hit = true,
                Crit = isCrit,
                D20 = adjusted,
                HitPart = isCrit ? "head" : atk.DefaultPart,
                Damage = ComputeDamageBreakdown(dmgIn)
            };
        }
    }
}
