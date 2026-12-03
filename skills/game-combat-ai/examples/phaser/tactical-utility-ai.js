// TacticalUtilityAI - Phaser / Browser ES Module Reference Implementation
// Implements utility scoring, melee sprint/wait-or-push gates, ranged 3-personality disadvantage
// clearing, 5-level anti-air fallback, and BG3-style concurrent playback grouping (max 20).

export const MAX_GROUP_SIZE = 20;
export const MAX_CONSECUTIVE_WAITS = 2;
export const MAX_STONES_PER_TURN = 3;

export function scoreAttackAction(skill, target, ctx = {}) {
  if (skill?.isAoe && Number(ctx.alliesHit ?? 0) > 0) {
    return -1e9;
  }

  const hitChance = Math.min(1, Math.max(0, Number(ctx.hitChance ?? 0.5)));
  const expectedDmg = Math.max(0, Number(ctx.expectedDamage ?? 0));
  const bonusVal = Number(ctx.extraDamageBonus ?? 0);
  const stunFail = Math.min(1, Math.max(0, Number(ctx.stunSaveFailRate ?? 0)));
  const debuffFail = Math.min(1, Math.max(0, Number(ctx.debuffSaveFailRate ?? 0)));

  let score = hitChance * (expectedDmg + bonusVal) + 8.0 * hitChance * stunFail + 4.0 * hitChance * debuffFail;

  const hp = Math.max(1, Number(target?.hp ?? 1));
  const maxHp = Math.max(hp, Number(target?.maxHp ?? hp));
  if (expectedDmg >= hp) score *= 1.9;
  else if (expectedDmg >= 0.6 * maxHp) score *= 1.25;

  const missingRatio = Math.min(1, Math.max(0, 1 - hp / maxHp));
  score *= 1 + 0.5 * missingRatio;

  if (target?.isCaster) score *= 1.25;
  else if (target?.isRanged) score *= 1.15;

  if (ctx.tauntedByTarget && Number(ctx.distance ?? 99) <= 6) score *= 3.0;

  if (skill?.isAoe) {
    const extraEnemies = Math.max(0, Number(ctx.enemiesHit ?? 1) - 1);
    score *= 1 + 0.6 * extraEnemies;
  }
  return score;
}

export function scoreMeleeTile(baseActionScore, alliesAdjacent, otherEnemies, oppAttacks, steps) {
  const flankMult = 1 + 0.25 * Math.min(2, Math.max(0, alliesAdjacent));
  return baseActionScore * flankMult - 6.0 * otherEnemies - 8.0 * oppAttacks - 0.3 * steps;
}

export function shouldSprint(actor, ctx = {}) {
  const highValue = Boolean(
    ctx.canCrippleOrKill || ctx.targetIsRangedOrCaster || ctx.canFlank || ctx.allyAlreadyEngaged,
  );
  if (!highValue) return false;
  if (Number(ctx.otherEnemiesAtDest ?? 0) >= 2) return false;
  const staminaAfter = Number(actor?.stamina ?? 0) - Number(ctx.sprintStaminaCost ?? 10);
  const minFloor = Math.max(15, Number(actor?.maxStamina ?? 100) * 0.20);
  return staminaAfter >= minFloor;
}

export function shouldWaitInsteadOfPush(ctx = {}) {
  return Boolean(
    (ctx.hasMeleeCapability ?? true) &&
      ctx.enemyIsMostlyMelee &&
      !ctx.underRangedFire &&
      !ctx.outnumbersEnemy &&
      !ctx.alreadyEngaged &&
      Number(ctx.consecutiveWaits ?? 0) < MAX_CONSECUTIVE_WAITS,
  );
}

export function chooseRangedPlan(actor, ctx = {}) {
  const personality = String(actor?.rangedPersonality ?? 'guarded');
  const currentEv = Number(ctx.currentExpectedDamage ?? 0);
  const bestMoveEv = Number(ctx.bestMoveExpectedDamage ?? 0);
  const hasDisadv = Boolean(ctx.hasDisadvantage ?? false);
  const canMoveAndShoot = Boolean(ctx.canMoveAndShoot ?? false);
  const meleeThreats = Number(ctx.enemyMeleeCanReach ?? 0);
  const frontlineCovered = Boolean(ctx.frontlineCovered ?? false);

  let allowedToAdvance = false;
  if (personality === 'bold') allowedToAdvance = meleeThreats < 2;
  else if (personality === 'guarded') allowedToAdvance = frontlineCovered;

  if (allowedToAdvance && bestMoveEv >= currentEv * 1.10 && currentEv > 0) {
    if (canMoveAndShoot) {
      return { action: 'move_then_shoot', reason: '前移消除劣势（期望伤害提升 ≥10%）' };
    }
    return { action: 'shoot_then_reposition', reason: '本回合 AP 不足先走后射，先开火再占优位' };
  }
  if (hasDisadv && allowedToAdvance && !canMoveAndShoot) {
    return { action: 'shoot_then_reposition', reason: '先射击再用剩余 AP 逼近消除劣势' };
  }
  return { action: 'hold_and_shoot', reason: '原地安全输出' };
}

export function resolveAntiAirFallback(actor, ctx = {}) {
  if (ctx.hasReachableGroundEnemy) {
    return { action: 'attack_ground_enemy', reason: '优先转火地面可达目标' };
  }
  if (actor?.hasBackupRangedWeapon) {
    return { action: 'swap_to_backup_ranged', reason: '切换备用远程武器对空输出' };
  }
  const stonesUsed = Number(actor?.stonesThrownThisTurn ?? 0);
  if (Number(ctx.nearestAirDistance ?? 99) <= 4 && stonesUsed < MAX_STONES_PER_TURN && Number(actor?.ap ?? 0) >= 4) {
    return { action: 'throw_stone', reason: '近战对空降级：投掷石块' };
  }
  if (ctx.airEnemyIsRangedOrCaster && ctx.coverTileAvailable) {
    return { action: 'retreat_to_cover', reason: '躲入树下或墙边掩体规避空中远程' };
  }
  return { action: 'brace_guard', reason: '原地严阵以待（AC +1）' };
}

export function buildConcurrentGroups(initiativeUnits) {
  const groups = [];
  let i = 0;
  const n = initiativeUnits.length;
  while (i < n) {
    const u = initiativeUnits[i];
    if (u.incapacitated) {
      i += 1;
      continue;
    }
    if (u.isPlayer || u.isBoss) {
      groups.push([u]);
      i += 1;
      continue;
    }
    const faction = String(u.faction ?? 'enemy');
    const batch = [u];
    let j = i + 1;
    while (j < n && batch.length < MAX_GROUP_SIZE) {
      const nxt = initiativeUnits[j];
      if (nxt.incapacitated) {
        j += 1;
        continue;
      }
      if (nxt.isPlayer || nxt.isBoss || String(nxt.faction ?? '') !== faction) {
        break;
      }
      batch.push(nxt);
      j += 1;
    }
    groups.push(batch);
    i = j;
  }
  return groups;
}
