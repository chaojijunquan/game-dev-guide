// IsoArpgCombat - Phaser / 2D Canvas ES Module Reference Implementation
// Isometric Soulslike ARPG ("No Rest for the Wicked" style) 60fps combat state machine:
// - Tri-resource loop: Stamina (100, 36f delay -> 45/s), Focus (100, +35 on parry), Poise (60, 90f stagger x1.3 dmg, 240f regen)
// - 3-tier Encumbrance Dodge: light (16f), medium (26f), heavy (36f + f4..f12 shoulder barge 14 poise)
// - Light/Medium/Heavy weapon frame commitment (chainFrom / cancelFrom / hyperArmor / chargeAt..chargeMax / Rune Skills)
// - Block / Parry (5f weapon / 10f shield, parryWhiff >= 18f) / Unblockable red attacks
// - 7-channel 2D pixel hit-feel guardrails (<= 18f/60f hitstop budget, 1-2f target flash, post-hitstop knockback, <= 3px 2D shake, 10-12f buffer)

export const IsoState = Object.freeze({
  IDLE: 'idle',
  ATTACK: 'attack',
  CHARGE_HOLD: 'charge_hold',
  DODGE: 'dodge',
  PARRY_WINDOW: 'parry_window',
  BLOCK_HOLD: 'block_hold',
  PARRY_WHIFF: 'parry_whiff',
  GUARD_BROKEN: 'guard_broken',
  STAGGERED: 'staggered',
});

export const FPS = 60;
export const FRAME_DT = 1 / FPS;

export const MAX_STAMINA = 100;
export const STAMINA_REGEN_PER_SEC = 45;
export const STAMINA_REGEN_DELAY_FRAMES = 36;
export const STAMINA_EXHAUST_DELAY_FRAMES = 72;
export const MAX_FOCUS = 100;
export const PARRY_FOCUS_GAIN = 35;
export const MAX_POISE = 60;
export const POISE_STAGGER_FRAMES = 90;
export const POISE_STAGGER_DMG_MULT = 1.3;
export const POISE_REGEN_DELAY_FRAMES = 240;
export const POISE_REGEN_PER_SEC = 30;
export const GUARD_BREAK_STAGGER_FRAMES = 50;

export const HITSTOP_BUDGET_FRAMES_PER_SEC = 18;
export const MAX_SHAKE_PX = 3;

export function dodgeProfile(weightClass) {
  if (weightClass === 'light') {
    return { total: 16, iStart: 2, iEnd: 11, stamina: 14, actFrom: 12, bargeStart: 0, bargeEnd: 0, bargePoise: 0 };
  }
  if (weightClass === 'heavy') {
    return { total: 36, iStart: 4, iEnd: 13, stamina: 28, actFrom: 30, bargeStart: 4, bargeEnd: 12, bargePoise: 14 };
  }
  return { total: 26, iStart: 3, iEnd: 14, stamina: 20, actFrom: 20, bargeStart: 0, bargeEnd: 0, bargePoise: 0 };
}

export function defenseProfile(weightClass) {
  if (weightClass === 'light') return { mitigation: 0.60, stamCoeff: 1.6, parryWindow: 5, parryWhiff: 22 };
  if (weightClass === 'heavy') return { mitigation: 0.70, stamCoeff: 1.3, parryWindow: 5, parryWhiff: 30 };
  return { mitigation: 0.90, stamCoeff: 0.9, parryWindow: 10, parryWhiff: 18 };
}

export function weaponMoves(weightClass) {
  if (weightClass === 'light') {
    return {
      focusOnHit: 6,
      bufferFrames: 10,
      combo: [
        { name: 'dagger_l1', startup: 8, active: 3, recovery: 11, chainFrom: 14, cancelFrom: 16, stamina: 8, damage: 9, poise: 4, hitstop: 2, knockback: 2, trauma: 0.10, hyperArmor: false },
        { name: 'dagger_l2', startup: 7, active: 3, recovery: 11, chainFrom: 13, cancelFrom: 15, stamina: 8, damage: 9, poise: 4, hitstop: 2, knockback: 2, trauma: 0.10, hyperArmor: false },
        { name: 'dagger_l3', startup: 7, active: 5, recovery: 13, chainFrom: 15, cancelFrom: 18, stamina: 10, damage: 14, poise: 6, hitstop: 4, knockback: 3, trauma: 0.15, hyperArmor: false },
        { name: 'dagger_l4', startup: 11, active: 4, recovery: 22, chainFrom: 999, cancelFrom: 27, stamina: 12, damage: 16, poise: 10, hitstop: 4, knockback: 5, trauma: 0.22, hyperArmor: false },
      ],
      charged: { name: 'dagger_thrust', chargeAt: 6, chargeMax: 36, startup: 6, active: 5, recovery: 24, cancelFrom: 25, stamina: 22, damageMin: 26, damageMax: 40, poiseMin: 18, poiseMax: 28, hitstopMin: 5, hitstopMax: 7, knockback: 6, trauma: 0.30, hyperArmor: false },
      rune: { name: 'rune_shadow_strike', startup: 10, active: 12, recovery: 20, cancelFrom: 32, focusCost: 40, damage: 44, poise: 28, hitstop: 6, knockback: 8, trauma: 0.40, hyperArmor: false },
    };
  }
  if (weightClass === 'heavy') {
    return {
      focusOnHit: 15,
      bufferFrames: 12,
      combo: [
        { name: 'hammer_h1', startup: 20, active: 6, recovery: 27, chainFrom: 34, cancelFrom: 42, stamina: 22, damage: 30, poise: 25, hitstop: 6, knockback: 14, trauma: 0.50, hyperArmor: true, hyperArmorFrom: 12 },
        { name: 'hammer_h2', startup: 22, active: 6, recovery: 31, chainFrom: 999, cancelFrom: 46, stamina: 24, damage: 34, poise: 28, hitstop: 6, knockback: 16, trauma: 0.55, hyperArmor: true, hyperArmorFrom: 12 },
      ],
      charged: { name: 'hammer_slam', chargeAt: 10, chargeMax: 50, startup: 14, active: 6, recovery: 36, cancelFrom: 44, stamina: 34, damageMin: 55, damageMax: 80, poiseMin: 50, poiseMax: 70, hitstopMin: 8, hitstopMax: 10, knockback: 20, trauma: 0.70, hyperArmor: true, hyperArmorFrom: 8 },
      rune: { name: 'rune_ground_shatter', startup: 18, active: 8, recovery: 34, cancelFrom: 48, focusCost: 60, damage: 70, poise: 60, hitstop: 10, knockback: 22, trauma: 0.75, hyperArmor: true, hyperArmorFrom: 10 },
    };
  }
  return {
    focusOnHit: 9,
    bufferFrames: 10,
    combo: [
      { name: 'sword_m1', startup: 11, active: 4, recovery: 15, chainFrom: 18, cancelFrom: 22, stamina: 12, damage: 14, poise: 8, hitstop: 3, knockback: 6, trauma: 0.25, hyperArmor: false },
      { name: 'sword_m2', startup: 10, active: 4, recovery: 15, chainFrom: 17, cancelFrom: 21, stamina: 12, damage: 14, poise: 8, hitstop: 3, knockback: 6, trauma: 0.25, hyperArmor: false },
      { name: 'sword_m3', startup: 14, active: 5, recovery: 21, chainFrom: 999, cancelFrom: 31, stamina: 14, damage: 18, poise: 12, hitstop: 4, knockback: 9, trauma: 0.30, hyperArmor: false },
    ],
    charged: { name: 'sword_cleave', chargeAt: 8, chargeMax: 40, startup: 10, active: 5, recovery: 26, cancelFrom: 31, stamina: 26, damageMin: 30, damageMax: 46, poiseMin: 25, poiseMax: 40, hitstopMin: 6, hitstopMax: 8, knockback: 11, trauma: 0.45, hyperArmor: false },
    rune: { name: 'rune_shield_bash', startup: 12, active: 14, recovery: 24, cancelFrom: 38, focusCost: 50, damage: 24, poise: 45, hitstop: 6, knockback: 14, trauma: 0.45, hyperArmor: true, hyperArmorFrom: 8 },
  };
}

export class IsoArpgCombat {
  constructor(weightClass = 'medium') {
    this.weightClass = ['light', 'medium', 'heavy'].includes(weightClass) ? weightClass : 'medium';
    this.state = IsoState.IDLE;
    this.stateFrame = 0;
    this.currentMove = null;
    this.comboStep = 0;
    this.chargeFrames = 0;
    this.chargeHeld = false;
    this.blockHeld = false;

    this.stamina = MAX_STAMINA;
    this.staminaDelayFrames = 0;
    this.exhausted = false;
    this.focus = 0;
    this.poise = MAX_POISE;
    this.framesSincePoiseHit = POISE_REGEN_DELAY_FRAMES;
    this.staggerFramesLeft = 0;

    this._frameAccum = 0;
    this._realClock = 0;
    this._inputQueue = [];
    this.hitstopRemainFrames = 0;
    this._hitstopHistory = [];
    this._pendingKnockbackPx = 0;
    this.trauma = 0;
  }

  queueInput(actionName) {
    const buf = weaponMoves(this.weightClass).bufferFrames;
    this._inputQueue.push({ action: String(actionName), remainFrames: buf });
  }

  setChargeHeld(held) {
    this.chargeHeld = Boolean(held);
  }

  setBlockHeld(held) {
    const wasHeld = this.blockHeld;
    this.blockHeld = Boolean(held);
    if (this.blockHeld && !wasHeld) this.queueInput('parry_or_block');
  }

  isInvulnerable() {
    if (this.state !== IsoState.DODGE) return false;
    const d = dodgeProfile(this.weightClass);
    return this.stateFrame >= d.iStart && this.stateFrame <= d.iEnd;
  }

  isShoulderBargeActive() {
    if (this.state !== IsoState.DODGE || this.weightClass !== 'heavy') return false;
    const d = dodgeProfile(this.weightClass);
    return this.stateFrame >= d.bargeStart && this.stateFrame <= d.bargeEnd;
  }

  isParryActive() {
    if (this.state !== IsoState.PARRY_WINDOW) return false;
    return this.stateFrame >= 1 && this.stateFrame <= defenseProfile(this.weightClass).parryWindow;
  }

  hasHyperArmor() {
    if (this.state !== IsoState.ATTACK || !this.currentMove?.hyperArmor) return false;
    const fromF = Number(this.currentMove.hyperArmorFrom ?? 12);
    const endF = Number(this.currentMove.startup) + Number(this.currentMove.active);
    return this.stateFrame >= fromF && this.stateFrame <= endF;
  }

  triggerHitstop(requestedFrames, knockbackPx = 0, traumaAdd = 0) {
    this.trauma = Math.min(1, this.trauma + Math.max(0, traumaAdd));
    if (requestedFrames <= 0) return 0;
    this._pruneHitstopHistory();
    const used = this._hitstopHistory.reduce((acc, h) => acc + h.frames, 0);
    const granted = Math.min(requestedFrames, Math.max(0, HITSTOP_BUDGET_FRAMES_PER_SEC - used));
    if (granted <= 0) return 0;
    this.hitstopRemainFrames = Math.max(this.hitstopRemainFrames, granted);
    this._hitstopHistory.push({ time: this._realClock, frames: granted });
    this._pendingKnockbackPx = Math.max(this._pendingKnockbackPx, knockbackPx);
    return granted;
  }

  sample2dShakePx(noiseX, noiseY) {
    const amp = this.trauma * this.trauma * MAX_SHAKE_PX;
    return {
      x: Math.max(-MAX_SHAKE_PX, Math.min(MAX_SHAKE_PX, Math.round(noiseX * amp))),
      y: Math.max(-MAX_SHAKE_PX, Math.min(MAX_SHAKE_PX, Math.round(noiseY * amp))),
    };
  }

  step(unscaledDt) {
    this._realClock += unscaledDt;
    this.trauma = Math.max(0, this.trauma - 1.4 * unscaledDt);
    const events = {
      knockbackReleasePx: 0,
      moveStarted: '',
      activeHitFrame: false,
      shoulderBargePoise: 0,
      hitFlashFrames: 0,
    };

    const dtFrames = unscaledDt * FPS;
    this._inputQueue = this._inputQueue.filter((item) => {
      item.remainFrames -= dtFrames;
      return item.remainFrames > 0;
    });

    this._frameAccum += unscaledDt;
    while (this._frameAccum >= FRAME_DT - 1e-9) {
      this._frameAccum -= FRAME_DT;
      if (this.hitstopRemainFrames > 0) {
        this.hitstopRemainFrames -= 1;
        if (this.hitstopRemainFrames === 0 && this._pendingKnockbackPx > 0) {
          events.knockbackReleasePx = this._pendingKnockbackPx;
          this._pendingKnockbackPx = 0;
        }
        continue;
      }
      this._advanceOneFrame(events);
    }
    return events;
  }

  _spendStamina(amount) {
    this.stamina = Math.max(0, this.stamina - amount);
    if (this.stamina <= 0) {
      this.exhausted = true;
      this.staminaDelayFrames = STAMINA_EXHAUST_DELAY_FRAMES;
    } else {
      this.staminaDelayFrames = Math.max(this.staminaDelayFrames, STAMINA_REGEN_DELAY_FRAMES);
    }
  }

  _tickResources() {
    const busy = [IsoState.ATTACK, IsoState.CHARGE_HOLD, IsoState.DODGE, IsoState.PARRY_WINDOW, IsoState.BLOCK_HOLD].includes(this.state);
    if (!busy) {
      if (this.staminaDelayFrames > 0) {
        this.staminaDelayFrames -= 1;
      } else {
        this.exhausted = false;
        this.stamina = Math.min(MAX_STAMINA, this.stamina + STAMINA_REGEN_PER_SEC * FRAME_DT);
      }
    }
    this.framesSincePoiseHit += 1;
    if (this.framesSincePoiseHit >= POISE_REGEN_DELAY_FRAMES && this.state !== IsoState.STAGGERED) {
      this.poise = Math.min(MAX_POISE, this.poise + POISE_REGEN_PER_SEC * FRAME_DT);
    }
  }

  _advanceOneFrame(events) {
    this._tickResources();

    switch (this.state) {
      case IsoState.IDLE:
        this.comboStep = 0;
        this._tryConsumeInput(events, true, true);
        break;
      case IsoState.CHARGE_HOLD: {
        this.chargeFrames += 1;
        const ch = weaponMoves(this.weightClass).charged;
        if (!this.chargeHeld || this.chargeFrames >= ch.chargeMax) {
          this._releaseChargedAttack(events);
        }
        break;
      }
      case IsoState.ATTACK: {
        this.stateFrame += 1;
        const sF = this.currentMove.startup;
        const aF = this.currentMove.active;
        const totalF = sF + aF + this.currentMove.recovery;
        if (this.stateFrame > sF && this.stateFrame <= sF + aF) events.activeHitFrame = true;
        const canChain = this.stateFrame >= (this.currentMove.chainFrom ?? 999);
        const canCancel = this.stateFrame >= (this.currentMove.cancelFrom ?? 999);
        if ((canChain || canCancel) && this._tryConsumeInput(events, canChain, canCancel)) return;
        if (this.stateFrame >= totalF) {
          this.state = IsoState.IDLE;
          this.stateFrame = 0;
          this.currentMove = null;
          this.comboStep = 0;
          this._tryConsumeInput(events, true, true);
        }
        break;
      }
      case IsoState.DODGE: {
        this.stateFrame += 1;
        const d = dodgeProfile(this.weightClass);
        if (this.isShoulderBargeActive()) events.shoulderBargePoise = d.bargePoise;
        if (this.stateFrame >= d.actFrom && this._tryConsumeInput(events, true, true)) return;
        if (this.stateFrame >= d.total) {
          this.state = IsoState.IDLE;
          this.stateFrame = 0;
        }
        break;
      }
      case IsoState.PARRY_WINDOW: {
        this.stateFrame += 1;
        const def = defenseProfile(this.weightClass);
        if (this.stateFrame >= def.parryWindow) {
          this.state = this.blockHeld ? IsoState.BLOCK_HOLD : IsoState.PARRY_WHIFF;
          this.stateFrame = 0;
        }
        break;
      }
      case IsoState.BLOCK_HOLD:
        this.stateFrame += 1;
        if (!this.blockHeld) {
          this.state = IsoState.IDLE;
          this.stateFrame = 0;
        }
        break;
      case IsoState.PARRY_WHIFF:
        this.stateFrame += 1;
        if (this.stateFrame >= defenseProfile(this.weightClass).parryWhiff) {
          this.state = IsoState.IDLE;
          this.stateFrame = 0;
        }
        break;
      case IsoState.GUARD_BROKEN:
      case IsoState.STAGGERED:
        this.staggerFramesLeft -= 1;
        if (this.staggerFramesLeft <= 0) {
          this.state = IsoState.IDLE;
          this.stateFrame = 0;
          if (this.poise <= 0) this.poise = MAX_POISE;
        }
        break;
    }
  }

  _tryConsumeInput(events, allowAttack, allowDefenseOrDodge) {
    if (this._inputQueue.length === 0) return false;
    const act = this._inputQueue[0].action;

    if (act === 'dodge' && allowDefenseOrDodge) {
      const d = dodgeProfile(this.weightClass);
      if (this.exhausted || this.stamina < d.stamina) return false;
      this._inputQueue.shift();
      this._spendStamina(d.stamina);
      this.state = IsoState.DODGE;
      this.stateFrame = 0;
      this.currentMove = null;
      this.comboStep = 0;
      events.moveStarted = `dodge_${this.weightClass}`;
      return true;
    }
    if (act === 'parry_or_block' && allowDefenseOrDodge) {
      this._inputQueue.shift();
      this.state = IsoState.PARRY_WINDOW;
      this.stateFrame = 0;
      this.currentMove = null;
      this.comboStep = 0;
      events.moveStarted = 'parry';
      return true;
    }
    if (act === 'rune' && allowAttack) {
      const rune = weaponMoves(this.weightClass).rune;
      if (this.focus < rune.focusCost) return false;
      this._inputQueue.shift();
      this.focus = Math.max(0, this.focus - rune.focusCost);
      this.currentMove = { ...rune };
      this.state = IsoState.ATTACK;
      this.stateFrame = 0;
      this.comboStep = 0;
      events.moveStarted = rune.name;
      return true;
    }
    if (act === 'charge_attack' && allowAttack) {
      const ch = weaponMoves(this.weightClass).charged;
      if (this.exhausted || this.stamina < ch.stamina) return false;
      this._inputQueue.shift();
      this.chargeFrames = 0;
      this.chargeHeld = true;
      this.state = IsoState.CHARGE_HOLD;
      this.stateFrame = 0;
      events.moveStarted = 'charge_hold';
      return true;
    }
    if (act === 'attack' && allowAttack) {
      const combo = weaponMoves(this.weightClass).combo;
      const idx = Math.min(this.comboStep, combo.length - 1);
      const move = combo[idx];
      if (this.exhausted || this.stamina < move.stamina) return false;
      this._inputQueue.shift();
      this._spendStamina(move.stamina);
      this.currentMove = { ...move };
      this.state = IsoState.ATTACK;
      this.stateFrame = 0;
      this.comboStep = (idx + 1) % combo.length;
      events.moveStarted = move.name;
      return true;
    }
    return false;
  }

  _releaseChargedAttack(events) {
    const ch = weaponMoves(this.weightClass).charged;
    const ratio = Math.max(0, Math.min(1, (this.chargeFrames - ch.chargeAt) / Math.max(1, ch.chargeMax - ch.chargeAt)));
    this._spendStamina(ch.stamina);
    this.currentMove = {
      name: ch.name,
      startup: ch.startup,
      active: ch.active,
      recovery: ch.recovery,
      chainFrom: 999,
      cancelFrom: ch.cancelFrom,
      damage: ch.damageMin + (ch.damageMax - ch.damageMin) * ratio,
      poise: ch.poiseMin + (ch.poiseMax - ch.poiseMin) * ratio,
      hitstop: Math.round(ch.hitstopMin + (ch.hitstopMax - ch.hitstopMin) * ratio),
      knockback: ch.knockback,
      trauma: ch.trauma,
      hyperArmor: ch.hyperArmor,
      hyperArmorFrom: ch.hyperArmorFrom ?? 8,
    };
    this.state = IsoState.ATTACK;
    this.stateFrame = 0;
    events.moveStarted = ch.name;
  }

  onDealHit(isRune = false) {
    const gain = isRune ? 0 : weaponMoves(this.weightClass).focusOnHit;
    this.focus = Math.min(MAX_FOCUS, this.focus + gain);
    const hs = this.triggerHitstop(
      Number(this.currentMove?.hitstop ?? 2),
      Number(this.currentMove?.knockback ?? 2),
      Number(this.currentMove?.trauma ?? 0.1),
    );
    return {
      focusGained: gain,
      focus: this.focus,
      hitstopGranted: hs,
      hitFlashFrames: this.weightClass === 'light' ? 1 : 2,
    };
  }

  applyIncomingHit(rawDamage, poiseDamage, unblockable = false, knockbackPx = 6) {
    if (this.isInvulnerable()) {
      return { outcome: 'evaded_iframe', damageTaken: 0, staggered: false };
    }
    if (!unblockable && this.isParryActive()) {
      this.focus = Math.min(MAX_FOCUS, this.focus + PARRY_FOCUS_GAIN);
      const hs = this.triggerHitstop(6, 0, 0.45);
      this.state = IsoState.IDLE;
      this.stateFrame = 0;
      return {
        outcome: 'parried',
        damageTaken: 0,
        focusGained: PARRY_FOCUS_GAIN,
        focus: this.focus,
        enemyStaggerFrames: 48,
        enemyPoiseDamage: 30,
        hitstopGranted: hs,
        hitFlashFrames: 2,
      };
    }
    if (!unblockable && this.state === IsoState.BLOCK_HOLD) {
      const def = defenseProfile(this.weightClass);
      const stamCost = rawDamage * def.stamCoeff;
      this._spendStamina(stamCost);
      const dmgTaken = rawDamage * (1 - def.mitigation);
      const hsB = this.triggerHitstop(4, 4, 0.25);
      if (this.stamina <= 0) {
        this.state = IsoState.GUARD_BROKEN;
        this.stateFrame = 0;
        this.staggerFramesLeft = GUARD_BREAK_STAGGER_FRAMES;
        return { outcome: 'guard_broken', damageTaken: dmgTaken, staggered: true, hitstopGranted: hsB, hitFlashFrames: 2 };
      }
      return { outcome: 'blocked', damageTaken: dmgTaken, staminaCost: stamCost, staggered: false, hitstopGranted: hsB, hitFlashFrames: 1 };
    }

    const dmgMult = this.state === IsoState.STAGGERED ? POISE_STAGGER_DMG_MULT : 1.0;
    const finalDmg = rawDamage * dmgMult;
    this.framesSincePoiseHit = 0;
    this.poise = Math.max(0, this.poise - poiseDamage);
    const hsH = this.triggerHitstop(this.weightClass === 'light' ? 3 : 4, knockbackPx, 0.30);

    if (this.poise <= 0 && this.state !== IsoState.STAGGERED) {
      this.state = IsoState.STAGGERED;
      this.stateFrame = 0;
      this.staggerFramesLeft = POISE_STAGGER_FRAMES;
      this.currentMove = null;
      return { outcome: 'poise_broken', damageTaken: finalDmg, staggered: true, staggerFrames: POISE_STAGGER_FRAMES, hitstopGranted: hsH, hitFlashFrames: 2 };
    }
    if (this.hasHyperArmor()) {
      return { outcome: 'hyper_armor_trade', damageTaken: finalDmg, staggered: false, hitstopGranted: hsH, hitFlashFrames: 1 };
    }
    return { outcome: 'hit', damageTaken: finalDmg, staggered: false, hitstopGranted: hsH, hitFlashFrames: 2 };
  }

  _pruneHitstopHistory() {
    this._hitstopHistory = this._hitstopHistory.filter((h) => this._realClock - h.time <= 1.0);
  }
}
