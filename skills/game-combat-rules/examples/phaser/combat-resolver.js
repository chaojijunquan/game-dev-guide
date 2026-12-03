// CombatResolver - Phaser / Browser ES Module Reference Implementation
// Implements orthogonal AC + 3-layer armor + penetration/shred + itemized physical/magic split
// + double-confirm crits + balanced dice + bonus compression.

export const ELEMENTAL_RESIST_CAP = 0.75;
export const MAGIC_RESIST_CAP = 0.50;
export const ARMOR_REDUCTION_RATE = 0.10;

export class BalancedDiceTracker {
  constructor(enabled = true) {
    this.attackStreak = 0;
    this.saveStreak = 0;
    this.enabled = enabled;
  }

  getAttackMod() {
    return this.enabled ? -this.attackStreak : 0;
  }

  recordAttack(hit) {
    if (!this.enabled) return;
    if (hit) {
      this.attackStreak = this.attackStreak > 0 ? this.attackStreak + 1 : 1;
    } else {
      this.attackStreak = this.attackStreak < 0 ? this.attackStreak - 1 : -1;
    }
  }
}

export function attrModifier(score) {
  return Math.floor((score - 10) / 2);
}

export function compressDamageBonuses(rawBonuses, baseResourceCost) {
  let effectiveBonus = 0;
  let excessTotal = 0;
  for (const b of rawBonuses) {
    const v = Math.trunc(b);
    if (v > 2) {
      effectiveBonus += 2;
      excessTotal += v - 2;
    } else {
      effectiveBonus += v;
    }
  }
  let discount = 0;
  if (excessTotal >= 4) discount = 2;
  else if (excessTotal >= 1) discount = 1;
  discount = Math.min(discount, Math.floor(baseResourceCost * 0.5));
  return { effectiveBonus, resourceDiscount: discount, excessConverted: excessTotal };
}

export function computeDamageBreakdown(params = {}) {
  const rawPhys = Math.max(0, Number(params.rawPhysical ?? 0));
  const penRate = Math.min(0.95, Math.max(0, Number(params.penetrationRate ?? 0)));
  const shredRate = Math.max(0, Number(params.shredRate ?? 0));
  const wearMult = Number(params.globalWearMult ?? 1.0);

  const outerArmor = Math.max(0, Number(params.outerArmor ?? 0));
  const shieldArmor = Math.max(0, Number(params.shieldArmor ?? 0));
  const raisingShield = Boolean(params.raisingShield ?? false);
  const partArmor = Math.max(0, Number(params.partArmor ?? 0));
  const skinArmor = Math.max(0, Number(params.skinArmor ?? 0));
  const heavyMastery = Math.max(0, Number(params.heavyMasteryBonus ?? 0));
  const flatSkinRed = Math.max(0, Number(params.flatSkinReduction ?? 0));

  const effectiveShield = shieldArmor * (raisingShield ? 2.0 : 1.0);
  const effectiveArmor = outerArmor + effectiveShield + partArmor + skinArmor;

  // Heavy armor mastery applies ONLY to non-penetrating damage.
  const physReduction = effectiveArmor * ARMOR_REDUCTION_RATE + heavyMastery;
  const penPart = rawPhys * penRate;
  const blockedPart = Math.max(0, rawPhys * (1 - penRate) - physReduction);
  const physFinal = Math.max(0, penPart + blockedPart - flatSkinRed);

  // Armor wear deducts strictly in order: outer -> shield -> part -> skin.
  let wearRemaining = rawPhys * shredRate * wearMult;
  const wearOuter = Math.min(outerArmor, wearRemaining);
  wearRemaining -= wearOuter;
  const wearShield = Math.min(shieldArmor, wearRemaining);
  wearRemaining -= wearShield;
  const wearPart = Math.min(partArmor, wearRemaining);
  wearRemaining -= wearPart;
  const wearSkin = Math.min(skinArmor, wearRemaining);
  const wearTotal = wearOuter + wearShield + wearPart + wearSkin;

  // Magic / elemental bypasses physical armor and uses multiplicative capped resistance.
  const rawElem = Math.max(0, Number(params.rawElemental ?? 0));
  const elemRes = Math.min(ELEMENTAL_RESIST_CAP, Math.max(0, Number(params.elementalResist ?? 0)));
  const magicRes = Math.min(MAGIC_RESIST_CAP, Math.max(0, Number(params.magicResist ?? 0)));
  const combinedMit = 1 - (1 - elemRes) * (1 - magicRes);
  const elemFinal = Math.max(0, rawElem * (1 - combinedMit));

  const totalFinal = physFinal + elemFinal;
  const absorbedRatio = rawPhys > 0 ? 1 - physFinal / rawPhys : 0;

  return {
    effectiveArmor,
    physicalFinal: physFinal,
    elementalFinal: elemFinal,
    totalFinal,
    physicalAbsorbedRatio: absorbedRatio,
    armorWear: {
      outer: wearOuter,
      shield: wearShield,
      part: wearPart,
      skin: wearSkin,
      total: wearTotal,
    },
    logLine: `物理 ${physFinal.toFixed(1)} + 元素 ${elemFinal.toFixed(1)} = 总伤 ${totalFinal.toFixed(1)}（破甲 ${wearTotal.toFixed(1)}）`,
  };
}

export function resolveAttack(rng, tracker, atk) {
  const adv = Number(atk.advantageSources ?? 0);
  const disadv = Number(atk.disadvantageSources ?? 0);
  const rollMode = adv > 0 && disadv === 0 ? 1 : disadv > 0 && adv === 0 ? -1 : 0;

  const r1 = rng.ruleRollDie(20);
  let d20 = r1;
  if (rollMode !== 0) {
    const r2 = rng.ruleRollDie(20);
    d20 = rollMode > 0 ? Math.max(r1, r2) : Math.min(r1, r2);
  }

  const balMod = tracker ? tracker.getAttackMod() : 0;
  const adjustedD20 = Math.min(20, Math.max(1, d20 + balMod));
  const attackBonus = Number(atk.attackBonus ?? 0);
  const targetAc = Number(atk.targetAc ?? 10);
  const critMin = Number(atk.critThreshold ?? 20);

  if (adjustedD20 === 1) {
    tracker?.recordAttack(false);
    return { hit: false, crit: false, d20: adjustedD20, damage: null };
  }

  const isHit = adjustedD20 >= critMin || adjustedD20 + attackBonus >= targetAc;
  tracker?.recordAttack(isHit);
  if (!isHit) {
    return { hit: false, crit: false, d20: adjustedD20, damage: null };
  }

  let isCrit = false;
  if (adjustedD20 >= critMin) {
    const confirmRoll = rng.ruleRollDie(20);
    isCrit = confirmRoll + attackBonus >= targetAc;
  }

  const dmgParams = { ...(atk.damageParams ?? {}) };
  if (isCrit) {
    dmgParams.rawPhysical = Number(dmgParams.rawPhysical ?? 0) * 1.5;
    dmgParams.rawElemental = Number(dmgParams.rawElemental ?? 0) * 1.5;
  }

  const damage = computeDamageBreakdown(dmgParams);
  const hitPart = isCrit ? 'head' : String(atk.defaultPart ?? 'chest');
  return { hit: true, crit: isCrit, d20: adjustedD20, hitPart, damage };
}
