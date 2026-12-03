// TacticalUtilityAI - Unity (C#) Reference Implementation
// Implements utility scoring, melee sprint/wait-or-push gates, ranged 3-personality disadvantage
// clearing, 5-level anti-air fallback, and BG3-style concurrent playback grouping (max 20).
using System;
using System.Collections.Generic;

namespace GameDevGuide.AI
{
    public enum RangedPersonality { Bold, Guarded, Cautious }

    public sealed class ActionEvalContext
    {
        public bool IsAoe;
        public int AlliesHit;
        public int EnemiesHit = 1;
        public double HitChance = 0.5;
        public double ExpectedDamage;
        public double ExtraDamageBonus;
        public double StunSaveFailRate;
        public double DebuffSaveFailRate;
        public double TargetHp = 10.0;
        public double TargetMaxHp = 10.0;
        public bool TargetIsCaster;
        public bool TargetIsRanged;
        public bool TauntedByTarget;
        public int Distance = 1;
    }

    public sealed class InitiativeUnit
    {
        public string Id = string.Empty;
        public string Faction = "enemy";
        public bool IsPlayer;
        public bool IsBoss;
        public bool Incapacitated;
    }

    public static class TacticalUtilityAI
    {
        public const int MaxGroupSize = 20;
        public const int MaxConsecutiveWaits = 2;
        public const int MaxStonesPerTurn = 3;

        public static double ScoreAttackAction(ActionEvalContext ctx)
        {
            if (ctx.IsAoe && ctx.AlliesHit > 0) return -1e9;

            double hit = Math.Clamp(ctx.HitChance, 0.0, 1.0);
            double dmg = Math.Max(0.0, ctx.ExpectedDamage);
            double score = hit * (dmg + ctx.ExtraDamageBonus)
                         + 8.0 * hit * Math.Clamp(ctx.StunSaveFailRate, 0.0, 1.0)
                         + 4.0 * hit * Math.Clamp(ctx.DebuffSaveFailRate, 0.0, 1.0);

            double hp = Math.Max(1.0, ctx.TargetHp);
            double maxHp = Math.Max(hp, ctx.TargetMaxHp);
            if (dmg >= hp) score *= 1.9;
            else if (dmg >= 0.6 * maxHp) score *= 1.25;

            score *= 1.0 + 0.5 * Math.Clamp(1.0 - hp / maxHp, 0.0, 1.0);

            if (ctx.TargetIsCaster) score *= 1.25;
            else if (ctx.TargetIsRanged) score *= 1.15;

            if (ctx.TauntedByTarget && ctx.Distance <= 6) score *= 3.0;

            if (ctx.IsAoe)
            {
                int extra = Math.Max(0, ctx.EnemiesHit - 1);
                score *= 1.0 + 0.6 * extra;
            }
            return score;
        }

        public static double ScoreMeleeTile(
            double baseActionScore, int alliesAdjacent, int otherEnemies, int oppAttacks, int steps)
        {
            double flankMult = 1.0 + 0.25 * Math.Min(2, Math.Max(0, alliesAdjacent));
            return baseActionScore * flankMult - 6.0 * otherEnemies - 8.0 * oppAttacks - 0.3 * steps;
        }

        public static bool ShouldSprint(
            double stamina, double maxStamina, double sprintCost,
            bool canCrippleOrKill, bool targetIsRangedOrCaster, bool canFlank, bool allyEngaged,
            int otherEnemiesAtDest)
        {
            if (!(canCrippleOrKill || targetIsRangedOrCaster || canFlank || allyEngaged)) return false;
            if (otherEnemiesAtDest >= 2) return false;
            double floor = Math.Max(15.0, maxStamina * 0.20);
            return (stamina - sprintCost) >= floor;
        }

        public static bool ShouldWaitInsteadOfPush(
            bool hasMelee, bool enemyMostlyMelee, bool underRangedFire,
            bool outnumbersEnemy, bool alreadyEngaged, int consecutiveWaits)
        {
            return hasMelee
                && enemyMostlyMelee
                && !underRangedFire
                && !outnumbersEnemy
                && !alreadyEngaged
                && consecutiveWaits < MaxConsecutiveWaits;
        }

        public static (string Action, string Reason) ChooseRangedPlan(
            RangedPersonality personality, double currentEv, double bestMoveEv,
            bool hasDisadvantage, bool canMoveAndShoot, int enemyMeleeCanReach, bool frontlineCovered)
        {
            bool allowed = personality switch
            {
                RangedPersonality.Bold => enemyMeleeCanReach < 2,
                RangedPersonality.Guarded => frontlineCovered,
                _ => false
            };

            if (allowed && bestMoveEv >= currentEv * 1.10 && currentEv > 0.0)
            {
                return canMoveAndShoot
                    ? ("move_then_shoot", "前移消除劣势（期望伤害提升 ≥10%）")
                    : ("shoot_then_reposition", "本回合 AP 不足先走后射，先开火再占优位");
            }
            if (hasDisadvantage && allowed && !canMoveAndShoot)
            {
                return ("shoot_then_reposition", "先射击再用剩余 AP 逼近消除劣势");
            }
            return ("hold_and_shoot", "原地安全输出");
        }

        public static (string Action, string Reason) ResolveAntiAirFallback(
            bool hasReachableGroundEnemy, bool hasBackupRangedWeapon,
            int nearestAirDistance, int stonesThrownThisTurn, int currentAp,
            bool airEnemyIsRangedOrCaster, bool coverTileAvailable)
        {
            if (hasReachableGroundEnemy) return ("attack_ground_enemy", "优先转火地面可达目标");
            if (hasBackupRangedWeapon) return ("swap_to_backup_ranged", "切换备用远程武器对空输出");
            if (nearestAirDistance <= 4 && stonesThrownThisTurn < MaxStonesPerTurn && currentAp >= 4)
            {
                return ("throw_stone", "近战对空降级：投掷石块");
            }
            if (airEnemyIsRangedOrCaster && coverTileAvailable)
            {
                return ("retreat_to_cover", "躲入树下或墙边掩体规避空中远程");
            }
            return ("brace_guard", "原地严阵以待（AC +1）");
        }

        public static List<List<InitiativeUnit>> BuildConcurrentGroups(IReadOnlyList<InitiativeUnit> initiativeUnits)
        {
            var groups = new List<List<InitiativeUnit>>();
            int i = 0;
            int n = initiativeUnits.Count;
            while (i < n)
            {
                var u = initiativeUnits[i];
                if (u.Incapacitated) { i++; continue; }
                if (u.IsPlayer || u.IsBoss)
                {
                    groups.Add(new List<InitiativeUnit> { u });
                    i++;
                    continue;
                }
                var batch = new List<InitiativeUnit> { u };
                int j = i + 1;
                while (j < n && batch.Count < MaxGroupSize)
                {
                    var nxt = initiativeUnits[j];
                    if (nxt.Incapacitated) { j++; continue; }
                    if (nxt.IsPlayer || nxt.IsBoss || nxt.Faction != u.Faction) break;
                    batch.Add(nxt);
                    j++;
                }
                groups.Add(batch);
                i = j;
            }
            return groups;
        }
    }
}
