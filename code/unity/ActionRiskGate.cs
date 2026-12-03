// ActionRiskGate - Unity (C#) Reference Implementation
// Follows the "risk & cost over hard ban" principle (CanDo + RiskOf two-layer gate).
// Note: Authored as engine-agnostic C# for Unity 6 / .NET; verify in an empty scene upon integration.
using System;
using System.Collections.Generic;

namespace GameDevGuide.Principles
{
    public enum GateCategory
    {
        Ok,
        RuleLimit,
        PhysicalLimit,
        ProducerLock
    }

    public sealed class ActionContext
    {
        public int ApCost;
        public bool TargetImmuneCreatureType;
        public bool BlockedBySolidWall;
        public bool ProducerHardLock;
        public string ProducerLockReason = "制作人定案硬限制";
        public List<string> NearbyEnemies = new List<string>();
        public List<string> AlliesInArea = new List<string>();
        public bool InDungeon;
        public bool IsSafeZone;
        public int RestDeficitHours;
        public bool HasForage = true;
    }

    public sealed class GateResult
    {
        public bool Allowed = true;
        public GateCategory Category = GateCategory.Ok;
        public string HardReason = string.Empty;
    }

    public sealed class RiskAssessment
    {
        public bool HasRisk;
        public float RiskProb;
        public bool RequiresConfirm;
        public Dictionary<string, float> Costs = new Dictionary<string, float>();
        public List<string> ThreatSources = new List<string>();
        public string UiHint = string.Empty;
    }

    public sealed class ActionGateEvaluation
    {
        public GateResult Gate;
        public RiskAssessment Risk;
    }

    public static class ActionRiskGate
    {
        /// <summary>
        /// Layer 1: Only enforces the 3 legitimate hard limits (rule, physical, producer lock).
        /// </summary>
        public static GateResult CanDo(int actorAp, string actionId, ActionContext ctx)
        {
            ctx ??= new ActionContext();
            if (actorAp < ctx.ApCost)
            {
                return new GateResult
                {
                    Allowed = false,
                    Category = GateCategory.RuleLimit,
                    HardReason = $"行动点不足（需要 {ctx.ApCost} AP）"
                };
            }
            if (ctx.TargetImmuneCreatureType)
            {
                return new GateResult
                {
                    Allowed = false,
                    Category = GateCategory.RuleLimit,
                    HardReason = "目标生物类型不受该效果影响"
                };
            }
            if (ctx.BlockedBySolidWall)
            {
                return new GateResult
                {
                    Allowed = false,
                    Category = GateCategory.PhysicalLimit,
                    HardReason = "被实心障碍完全阻挡，物理上无法触及"
                };
            }
            if (ctx.ProducerHardLock)
            {
                return new GateResult
                {
                    Allowed = false,
                    Category = GateCategory.ProducerLock,
                    HardReason = ctx.ProducerLockReason
                };
            }
            return new GateResult();
        }

        /// <summary>
        /// Layer 2: Converts soft restrictions into explicit probability, resource cost, and UI copy.
        /// </summary>
        public static RiskAssessment RiskOf(string actionId, ActionContext ctx)
        {
            ctx ??= new ActionContext();
            var risk = new RiskAssessment();
            int enemyCount = ctx.NearbyEnemies?.Count ?? 0;

            switch (actionId)
            {
                case "camp":
                    if (enemyCount > 0)
                    {
                        risk.HasRisk = true;
                        risk.RiskProb = 0.25f;
                        risk.RequiresConfirm = true;
                        risk.ThreatSources.AddRange(ctx.NearbyEnemies);
                        risk.UiHint = $"警戒圈内有敌军（{string.Join("、", risk.ThreatSources)}）：可强行扎营，但夜袭几率 +25%";
                    }
                    break;

                case "short_rest":
                case "long_rest":
                    bool isLong = actionId == "long_rest";
                    float prob = 0f;
                    if (enemyCount > 0)
                    {
                        prob = Math.Min(0.75f, 0.30f + 0.10f * enemyCount);
                        if (isLong) prob = Math.Min(0.95f, prob * 1.6f);
                        risk.ThreatSources.AddRange(ctx.NearbyEnemies);
                    }
                    else if (isLong && ctx.InDungeon && !ctx.IsSafeZone)
                    {
                        prob = 0.45f;
                        risk.ThreatSources.Add("地城游荡怪");
                    }
                    if (prob > 0f)
                    {
                        risk.HasRisk = true;
                        risk.RiskProb = prob;
                        risk.RequiresConfirm = true;
                        risk.UiHint = $"可以休息，但被发现/遇敌几率 {Math.Round(prob * 100f)}%（来源：{string.Join("、", risk.ThreatSources)}）";
                    }
                    break;

                case "march":
                    var hints = new List<string>();
                    if (ctx.RestDeficitHours > 0)
                    {
                        int moraleLoss = Math.Max(4, ctx.RestDeficitHours * 2);
                        risk.HasRisk = true;
                        risk.RequiresConfirm = true;
                        risk.Costs["morale"] = -moraleLoss;
                        hints.Add($"未休整足够（缺 {ctx.RestDeficitHours} 小时）：士气 -{moraleLoss}");
                    }
                    if (!ctx.HasForage)
                    {
                        risk.HasRisk = true;
                        risk.Costs["move_speed_mult"] = 0.65f;
                        hints.Add("缺少草料：车队减速，骑手需下马牵行");
                    }
                    risk.UiHint = string.Join("；", hints);
                    break;

                case "aoe_cast":
                    if (ctx.AlliesInArea != null && ctx.AlliesInArea.Count > 0)
                    {
                        risk.HasRisk = true;
                        risk.RequiresConfirm = true;
                        risk.ThreatSources.AddRange(ctx.AlliesInArea);
                        risk.UiHint = $"范围内包含友军（{string.Join("、", risk.ThreatSources)}），再次点击确认施放";
                    }
                    break;

                case "attack_ally":
                    risk.HasRisk = true;
                    risk.RequiresConfirm = true;
                    risk.Costs["honor"] = -10f;
                    risk.Costs["affinity"] = -20f;
                    risk.UiHint = "允许攻击友军，但会导致荣誉 -10、好感 -20";
                    break;
            }

            return risk;
        }

        public static ActionGateEvaluation Evaluate(int actorAp, string actionId, ActionContext ctx)
        {
            var gate = CanDo(actorAp, actionId, ctx);
            var risk = gate.Allowed ? RiskOf(actionId, ctx) : new RiskAssessment();
            return new ActionGateEvaluation { Gate = gate, Risk = risk };
        }
    }
}
