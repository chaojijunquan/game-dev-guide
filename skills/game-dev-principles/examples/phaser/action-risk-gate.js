// ActionRiskGate - Phaser / Browser ES Module Reference Implementation
// Follows the "risk & cost over hard ban" principle (canDo + riskOf two-layer gate).

export const GateCategory = Object.freeze({
  OK: 'ok',
  RULE_LIMIT: 'rule_limit',
  PHYSICAL_LIMIT: 'physical_limit',
  PRODUCER_LOCK: 'producer_lock',
});

/**
 * Layer 1: Only enforces the 3 legitimate hard limits (rule, physical, producer lock).
 */
export function canDo(actor, actionId, ctx = {}) {
  const apCost = Number(ctx.apCost ?? 0);
  if (Number(actor?.ap ?? 0) < apCost) {
    return {
      allowed: false,
      category: GateCategory.RULE_LIMIT,
      hardReason: `行动点不足（需要 ${apCost} AP）`,
    };
  }
  if (ctx.targetImmuneCreatureType) {
    return {
      allowed: false,
      category: GateCategory.RULE_LIMIT,
      hardReason: '目标生物类型不受该效果影响',
    };
  }
  if (ctx.blockedBySolidWall) {
    return {
      allowed: false,
      category: GateCategory.PHYSICAL_LIMIT,
      hardReason: '被实心障碍完全阻挡，物理上无法触及',
    };
  }
  if (ctx.producerHardLock) {
    return {
      allowed: false,
      category: GateCategory.PRODUCER_LOCK,
      hardReason: String(ctx.producerLockReason ?? '制作人定案硬限制'),
    };
  }
  return { allowed: true, category: GateCategory.OK, hardReason: '' };
}

/**
 * Layer 2: Converts soft restrictions into explicit probability, resource cost, and UI copy.
 */
export function riskOf(_actor, actionId, ctx = {}) {
  const nearbyEnemies = Array.isArray(ctx.nearbyEnemies) ? ctx.nearbyEnemies : [];
  const enemyCount = nearbyEnemies.length;
  const risk = {
    hasRisk: false,
    riskProb: 0,
    requiresConfirm: false,
    costs: {},
    threatSources: [],
    uiHint: '',
  };

  if (actionId === 'camp') {
    if (enemyCount > 0) {
      risk.hasRisk = true;
      risk.riskProb = 0.25;
      risk.requiresConfirm = true;
      risk.threatSources = nearbyEnemies.map(String);
      risk.uiHint = `警戒圈内有敌军（${risk.threatSources.join('、')}）：可强行扎营，但夜袭几率 +25%`;
    }
  } else if (actionId === 'short_rest' || actionId === 'long_rest') {
    const isLong = actionId === 'long_rest';
    let prob = 0;
    if (enemyCount > 0) {
      prob = Math.min(0.75, 0.30 + 0.10 * enemyCount);
      if (isLong) prob = Math.min(0.95, prob * 1.6);
      risk.threatSources = nearbyEnemies.map(String);
    } else if (isLong && ctx.inDungeon && !ctx.isSafeZone) {
      prob = 0.45;
      risk.threatSources = ['地城游荡怪'];
    }
    if (prob > 0) {
      risk.hasRisk = true;
      risk.riskProb = prob;
      risk.requiresConfirm = true;
      risk.uiHint = `可以休息，但被发现/遇敌几率 ${Math.round(prob * 100)}%（来源：${risk.threatSources.join('、')}）`;
    }
  } else if (actionId === 'march') {
    const deficitHours = Number(ctx.restDeficitHours ?? 0);
    const hasForage = ctx.hasForage !== false;
    const hints = [];
    if (deficitHours > 0) {
      const moraleLoss = Math.max(4, deficitHours * 2);
      risk.hasRisk = true;
      risk.requiresConfirm = true;
      risk.costs.morale = -moraleLoss;
      hints.push(`未休整足够（缺 ${deficitHours} 小时）：士气 -${moraleLoss}`);
    }
    if (!hasForage) {
      risk.hasRisk = true;
      risk.costs.moveSpeedMult = 0.65;
      hints.push('缺少草料：车队减速，骑手需下马牵行');
    }
    risk.uiHint = hints.join('；');
  } else if (actionId === 'aoe_cast') {
    const alliesInArea = Array.isArray(ctx.alliesInArea) ? ctx.alliesInArea : [];
    if (alliesInArea.length > 0) {
      risk.hasRisk = true;
      risk.requiresConfirm = true;
      risk.threatSources = alliesInArea.map(String);
      risk.uiHint = `范围内包含友军（${risk.threatSources.join('、')}），再次点击确认施放`;
    }
  } else if (actionId === 'attack_ally') {
    risk.hasRisk = true;
    risk.requiresConfirm = true;
    risk.costs = { honor: -10, affinity: -20 };
    risk.uiHint = '允许攻击友军，但会导致荣誉 -10、好感 -20';
  }

  return risk;
}

export function evaluateActionGate(actor, actionId, ctx = {}) {
  const gate = canDo(actor, actionId, ctx);
  const risk = gate.allowed
    ? riskOf(actor, actionId, ctx)
    : { hasRisk: false, riskProb: 0, requiresConfirm: false, costs: {}, threatSources: [], uiHint: '' };
  return { ...gate, ...risk };
}
