// ActionCombatFSM - Phaser / Browser ES Module Reference Implementation
// Medieval Zweihander 5-state skeletal FSM (Attack / Quickstep & Tucked Roll / Half-Sword Block /
// 45-deg Deflect / Guard & Two-Stage Lethal Counter) + self-contained 7-channel 3D hit-feel closed loop.

export const CombatState = Object.freeze({
  IDLE: 'idle',
  STARTUP: 'startup',
  ACTIVE: 'active',
  RECOVERY: 'recovery',
  QUICKSTEP: 'quickstep',
  TUCKED_ROLL: 'tucked_roll',
  BLOCK_HOLD: 'block_hold',
  DEFLECT: 'deflect',
  LETHAL_COUNTER_PIERCE: 'lethal_counter_pierce',
  LETHAL_COUNTER_EXTRACT: 'lethal_counter_extract',
  STAGGERED: 'staggered',
});

export const FRAME_DT = 1 / 60;
export const INPUT_BUFFER_SEC = 0.120;

// Dodge: 11f quickstep (f3..f13) & 13f tucked roll (f4..f16, no stiff plank flip)
export const QUICKSTEP_TOTAL_FRAMES = 20;
export const QUICKSTEP_IFRAME_START = 3;
export const QUICKSTEP_IFRAME_END = 13;
export const ROLL_TOTAL_FRAMES = 27;
export const ROLL_IFRAME_START = 4;
export const ROLL_IFRAME_END = 16;

// Half-sword Block & 45-deg Deflect
export const BLOCK_DAMAGE_MITIGATION = 0.85;
export const BLOCK_HITSTOP_FRAMES = 4;
export const BLOCK_SLIDE_BACK_METERS = 0.45;
export const GUARD_COUNTER_WINDOW_FRAMES = 18;

export const DEFLECT_STARTUP_FRAMES = 4;
export const DEFLECT_ACTIVE_FRAMES = 11; // active f5..f15 inclusive
export const DEFLECT_TOTAL_FRAMES = 31;
export const DEFLECT_HITSTOP_FRAMES = 6;
export const DEFLECT_POISE_DAMAGE = 45;
export const LETHAL_COUNTER_WINDOW_FRAMES = 30;

// Two-stage Lethal Counter & Guard Counter
export const GUARD_COUNTER_HITSTOP_FRAMES = 7;
export const LETHAL_PIERCE_FRAMES = 10;
export const LETHAL_PIERCE_HITSTOP_FRAMES = 4;
export const LETHAL_EXTRACT_FRAMES = 14;
export const LETHAL_EXTRACT_HITSTOP_FRAMES = 10;

// Poise & 7-channel hit-feel hard guardrails
export const POISE_REGEN_DELAY_SEC = 4.5;
export const HITSTOP_BUDGET_PER_SEC = 0.300;
export const FLASH_BUDGET_PER_SEC = 3;

export function zweihanderMove(moveId) {
  switch (moveId) {
    case 'zornhau':
      return { name: 'zornhau', startup: 16, active: 5, recovery: 20, cancelStart: 15, hipLeadFrames: 4, hitstop: 3, hasHyperArmor: false };
    case 'unterhau':
      return { name: 'unterhau', startup: 14, active: 5, recovery: 18, cancelStart: 13, hipLeadFrames: 3, hitstop: 3, hasHyperArmor: false };
    case 'sweep':
      return { name: 'sweep', startup: 18, active: 6, recovery: 22, cancelStart: 16, hipLeadFrames: 4, hitstop: 4, hasHyperArmor: false };
    case 'overhead_slam':
      return { name: 'overhead_slam', startup: 34, active: 7, recovery: 32, cancelStart: 24, hipLeadFrames: 4, hitstop: 7, hasHyperArmor: true };
    case 'guard_counter':
      return { name: 'guard_counter_360', startup: 14, active: 5, recovery: 18, cancelStart: 14, hipLeadFrames: 3, hitstop: GUARD_COUNTER_HITSTOP_FRAMES, hasHyperArmor: true };
    default:
      return { name: String(moveId), startup: 10, active: 4, recovery: 14, cancelStart: 10, hipLeadFrames: 3, hitstop: 2, hasHyperArmor: false };
  }
}

export class ActionCombatFSM {
  constructor(maxPoise = 80, maxStamina = 100) {
    this.state = CombatState.IDLE;
    this.stateFrame = 0;
    this.currentMove = null;
    this._frameAccum = 0;

    this._inputQueue = [];
    this.hitstopRemainSec = 0;
    this._hitstopHistory = [];
    this._flashHistory = [];
    this._realClock = 0;
    this._pendingKnockbackMeters = 0;

    this.maxStamina = Math.max(1, Number(maxStamina));
    this.stamina = this.maxStamina;
    this.maxPoise = Math.max(1, Number(maxPoise));
    this.currentPoise = this.maxPoise;
    this.poiseRegenPerSec = this.maxPoise * 0.25;
    this.timeSinceLastHit = 99;
    this.guardCounterFramesLeft = 0;
    this.lethalCounterFramesLeft = 0;
    this.staggerFramesLeft = 0;
    this.comboHitstunCount = 0;
    this.blockHeld = false;
  }

  /** Input buffer always runs on unscaled real time so hitstop never drops inputs. */
  queueInput(actionName, moveDef = null) {
    this._inputQueue.push({
      action: String(actionName),
      move: moveDef,
      remainSec: INPUT_BUFFER_SEC,
    });
  }

  setBlockHeld(held) {
    this.blockHeld = Boolean(held);
    if (this.blockHeld && this.state === CombatState.IDLE) {
      this.state = CombatState.BLOCK_HOLD;
      this.stateFrame = 0;
    } else if (!this.blockHeld && this.state === CombatState.BLOCK_HOLD) {
      this.state = CombatState.IDLE;
      this.stateFrame = 0;
    }
  }

  /** Grants hitstop under the rolling 1s <= 300ms guardrail; non-primary AOE skips hitstop. */
  triggerHitstop(frames60fps, isPrimaryTarget = true, knockbackMeters = 0.35) {
    if (!isPrimaryTarget || frames60fps <= 0) return 0;
    this._pruneHistories();
    const used = this._hitstopHistory.reduce((acc, x) => acc + x.dur, 0);
    const reqSec = Math.min(frames60fps * FRAME_DT, 10 * FRAME_DT);
    const granted = Math.min(reqSec, Math.max(0, HITSTOP_BUDGET_PER_SEC - used));
    if (granted < FRAME_DT * 0.5) return 0;
    this.hitstopRemainSec = Math.max(this.hitstopRemainSec, granted);
    this._hitstopHistory.push({ time: this._realClock, dur: granted });
    this._pendingKnockbackMeters = Math.max(this._pendingKnockbackMeters, knockbackMeters);
    return granted;
  }

  allowFlash() {
    this._pruneHistories();
    if (this._flashHistory.length >= FLASH_BUDGET_PER_SEC) return false;
    this._flashHistory.push(this._realClock);
    return true;
  }

  isInvulnerable() {
    if (this.state === CombatState.QUICKSTEP) {
      return this.stateFrame >= QUICKSTEP_IFRAME_START && this.stateFrame <= QUICKSTEP_IFRAME_END;
    }
    if (this.state === CombatState.TUCKED_ROLL) {
      return this.stateFrame >= ROLL_IFRAME_START && this.stateFrame <= ROLL_IFRAME_END;
    }
    return false;
  }

  isDeflectActive() {
    return (
      this.state === CombatState.DEFLECT &&
      this.stateFrame > DEFLECT_STARTUP_FRAMES &&
      this.stateFrame <= DEFLECT_STARTUP_FRAMES + DEFLECT_ACTIVE_FRAMES
    );
  }

  isBlocking() {
    return this.state === CombatState.BLOCK_HOLD;
  }

  hasHyperArmor() {
    if (!this.currentMove?.hasHyperArmor) return false;
    if (this.state === CombatState.ACTIVE) return true;
    const startup = Number(this.currentMove.startup ?? 10);
    return this.state === CombatState.STARTUP && this.stateFrame >= Math.max(1, startup - 3);
  }

  step(unscaledDt) {
    this._realClock += unscaledDt;
    const events = {
      knockbackRelease: false,
      knockbackMeters: 0,
      moveStarted: '',
      activeHitFrame: false,
      feedbackEvent: null,
    };

    // 1. Tick real-time input buffer (NEVER frozen by hitstop)
    this._inputQueue = this._inputQueue.filter((item) => {
      item.remainSec -= unscaledDt;
      return item.remainSec > 0;
    });

    // 2. Tick real-time hitstop; release knockback / block slide-back on first post-hitstop frame
    if (this.hitstopRemainSec > 0) {
      this.hitstopRemainSec = Math.max(0, this.hitstopRemainSec - unscaledDt);
      if (this.hitstopRemainSec <= 1e-3) {
        this.hitstopRemainSec = 0;
        if (this._pendingKnockbackMeters > 0) {
          events.knockbackRelease = true;
          events.knockbackMeters = this._pendingKnockbackMeters;
          this._pendingKnockbackMeters = 0;
        }
      }
      return events;
    }

    // 3. Poise recovery after 4.5s hit-free break
    this.timeSinceLastHit += unscaledDt;
    if (this.timeSinceLastHit >= POISE_REGEN_DELAY_SEC && this.state !== CombatState.STAGGERED) {
      this.currentPoise = Math.min(this.maxPoise, this.currentPoise + this.poiseRegenPerSec * unscaledDt);
      this.comboHitstunCount = 0;
    }

    // 4. Fixed 60fps frame step
    this._frameAccum += unscaledDt;
    while (this._frameAccum >= FRAME_DT - 1e-9) {
      this._frameAccum -= FRAME_DT;
      this._advanceOneFrame(events);
    }
    return events;
  }

  _advanceOneFrame(events) {
    if (this.guardCounterFramesLeft > 0) this.guardCounterFramesLeft -= 1;
    if (this.lethalCounterFramesLeft > 0) this.lethalCounterFramesLeft -= 1;

    switch (this.state) {
      case CombatState.IDLE:
        if (!this._tryConsumeBufferedInput(events) && this.blockHeld) {
          this.state = CombatState.BLOCK_HOLD;
          this.stateFrame = 0;
        }
        break;
      case CombatState.BLOCK_HOLD:
        this.stateFrame += 1;
        if (this._tryConsumeBufferedInput(events)) return;
        if (!this.blockHeld) {
          this.state = CombatState.IDLE;
          this.stateFrame = 0;
        }
        break;
      case CombatState.STARTUP:
        this.stateFrame += 1;
        if (this.stateFrame >= Number(this.currentMove?.startup ?? 10)) {
          this.state = CombatState.ACTIVE;
          this.stateFrame = 0;
          events.activeHitFrame = true;
        }
        break;
      case CombatState.ACTIVE:
        this.stateFrame += 1;
        events.activeHitFrame = true;
        if (this.stateFrame >= Number(this.currentMove?.active ?? 4)) {
          this.state = CombatState.RECOVERY;
          this.stateFrame = 0;
        }
        break;
      case CombatState.RECOVERY: {
        this.stateFrame += 1;
        const cancelAt = Number(this.currentMove?.cancelStart ?? 999);
        if (this.stateFrame >= cancelAt && this._tryConsumeBufferedInput(events)) return;
        if (this.stateFrame >= Number(this.currentMove?.recovery ?? 14)) {
          this.state = CombatState.IDLE;
          this.stateFrame = 0;
          this.currentMove = null;
          this._tryConsumeBufferedInput(events);
        }
        break;
      }
      case CombatState.QUICKSTEP:
        this.stateFrame += 1;
        if (this.stateFrame >= QUICKSTEP_TOTAL_FRAMES - 3 && this._tryConsumeBufferedInput(events)) return;
        if (this.stateFrame >= QUICKSTEP_TOTAL_FRAMES) {
          this.state = CombatState.IDLE;
          this.stateFrame = 0;
        }
        break;
      case CombatState.TUCKED_ROLL:
        this.stateFrame += 1;
        if (this.stateFrame >= ROLL_TOTAL_FRAMES - 4 && this._tryConsumeBufferedInput(events)) return;
        if (this.stateFrame >= ROLL_TOTAL_FRAMES) {
          this.state = CombatState.IDLE;
          this.stateFrame = 0;
        }
        break;
      case CombatState.DEFLECT:
        this.stateFrame += 1;
        if (this.stateFrame >= DEFLECT_TOTAL_FRAMES) {
          this.state = CombatState.IDLE;
          this.stateFrame = 0;
        }
        break;
      case CombatState.LETHAL_COUNTER_PIERCE:
        this.stateFrame += 1;
        if (this.stateFrame === 4) {
          this.triggerHitstop(LETHAL_PIERCE_HITSTOP_FRAMES, true, 0);
          events.feedbackEvent = this._buildFeedback('lethal_pierce', LETHAL_PIERCE_HITSTOP_FRAMES, 0.40, 'riposte_pierce', 0.35, true);
        }
        if (this.stateFrame >= LETHAL_PIERCE_FRAMES) {
          this.state = CombatState.LETHAL_COUNTER_EXTRACT;
          this.stateFrame = 0;
        }
        break;
      case CombatState.LETHAL_COUNTER_EXTRACT:
        this.stateFrame += 1;
        if (this.stateFrame === 4) {
          this.triggerHitstop(LETHAL_EXTRACT_HITSTOP_FRAMES, true, 1.35);
          events.feedbackEvent = this._buildFeedback('lethal_extract', LETHAL_EXTRACT_HITSTOP_FRAMES, 0.95, 'riposte_boom', 0.35, true);
        }
        if (this.stateFrame >= LETHAL_EXTRACT_FRAMES) {
          this.state = CombatState.IDLE;
          this.stateFrame = 0;
          this.currentMove = null;
        }
        break;
      case CombatState.STAGGERED:
        this.staggerFramesLeft -= 1;
        if (this.staggerFramesLeft <= 0) {
          this.state = CombatState.IDLE;
          this.stateFrame = 0;
          this.currentPoise = this.maxPoise;
          this.comboHitstunCount = 0;
        }
        break;
    }
  }

  _tryConsumeBufferedInput(events) {
    if (this._inputQueue.length === 0) return false;
    const nextCmd = this._inputQueue.shift();
    if (nextCmd.action === 'quickstep') {
      this.state = CombatState.QUICKSTEP;
      this.stateFrame = 0;
      this.currentMove = null;
      events.moveStarted = 'quickstep';
      return true;
    }
    if (nextCmd.action === 'roll' || nextCmd.action === 'tucked_roll') {
      this.state = CombatState.TUCKED_ROLL;
      this.stateFrame = 0;
      this.currentMove = null;
      events.moveStarted = 'tucked_roll';
      return true;
    }
    if (nextCmd.action === 'deflect' || nextCmd.action === 'parry') {
      this.state = CombatState.DEFLECT;
      this.stateFrame = 0;
      this.currentMove = null;
      events.moveStarted = 'deflect';
      return true;
    }
    if (nextCmd.action === 'lethal_counter' && this.lethalCounterFramesLeft > 0) {
      this.lethalCounterFramesLeft = 0;
      this.state = CombatState.LETHAL_COUNTER_PIERCE;
      this.stateFrame = 0;
      this.currentMove = { name: 'lethal_counter_2stage' };
      events.moveStarted = 'lethal_counter';
      return true;
    }
    if (nextCmd.action === 'guard_counter' && this.guardCounterFramesLeft > 0) {
      this.guardCounterFramesLeft = 0;
      this.currentMove = zweihanderMove('guard_counter');
      this.state = CombatState.STARTUP;
      this.stateFrame = 0;
      events.moveStarted = 'guard_counter';
      return true;
    }
    const move = nextCmd.move ?? (['zornhau', 'unterhau', 'sweep', 'overhead_slam'].includes(nextCmd.action) ? zweihanderMove(nextCmd.action) : null);
    if (move) {
      this.currentMove = move;
      this.state = CombatState.STARTUP;
      this.stateFrame = 0;
      events.moveStarted = String(move.name ?? nextCmd.action);
      return true;
    }
    return false;
  }

  applyIncomingHit(rawDamage, poiseDamage, baseHitstunFrames, isLargeBoss = false) {
    if (this.isInvulnerable()) {
      return { outcome: 'evaded_iframe', damageTaken: 0, staminaCost: 0, staggered: false };
    }
    if (this.isDeflectActive()) {
      this.lethalCounterFramesLeft = LETHAL_COUNTER_WINDOW_FRAMES;
      this.triggerHitstop(DEFLECT_HITSTOP_FRAMES, true, 0);
      return {
        outcome: 'deflected',
        damageTaken: 0,
        staminaCost: 0,
        enemyPoiseDamage: DEFLECT_POISE_DAMAGE,
        enemyExposedChest: true,
        lethalCounterOpen: true,
        feedback: this._buildFeedback('deflect', DEFLECT_HITSTOP_FRAMES, 0.52, 'deflect_ring', 1.0, isLargeBoss),
      };
    }
    if (this.isBlocking()) {
      const stamCost = Math.min(this.stamina, Math.max(12, poiseDamage * 0.65));
      this.stamina = Math.max(0, this.stamina - stamCost);
      this.guardCounterFramesLeft = GUARD_COUNTER_WINDOW_FRAMES;
      this.triggerHitstop(BLOCK_HITSTOP_FRAMES, true, BLOCK_SLIDE_BACK_METERS);
      return {
        outcome: 'blocked_half_sword',
        damageTaken: rawDamage * (1 - BLOCK_DAMAGE_MITIGATION),
        mitigationRatio: BLOCK_DAMAGE_MITIGATION,
        staminaCost: stamCost,
        slideBackMeters: BLOCK_SLIDE_BACK_METERS,
        guardCounterOpen: true,
        feedback: this._buildFeedback('block', BLOCK_HITSTOP_FRAMES, 0.30, 'block_clang', 1.0, isLargeBoss),
      };
    }
    this.timeSinceLastHit = 0;
    const effPoiseDmg = poiseDamage / (this.hasHyperArmor() ? 1.5 : 1.0);
    this.currentPoise = Math.max(0, this.currentPoise - effPoiseDmg);
    if (this.currentPoise <= 0) {
      this.state = CombatState.STAGGERED;
      this.stateFrame = 0;
      this.staggerFramesLeft = 150;
      this.currentMove = null;
      return { outcome: 'poise_broken', damageTaken: rawDamage, staggered: true, hitstunFrames: 150, lethalCounterOpen: true };
    }
    const decay = Math.pow(0.85, this.comboHitstunCount);
    this.comboHitstunCount += 1;
    const finalHitstun = Math.max(1, Math.round(baseHitstunFrames * decay));
    return { outcome: 'hit', damageTaken: rawDamage, staggered: false, hitstunFrames: finalHitstun };
  }

  _buildFeedback(tier, hitstopFrames, traumaAdd, sfxLayer, bgmDuckGain, isLargeBoss) {
    return {
      tier,
      hitstopFrames,
      cameraShakeMode: '3d_pitch_yaw_only',
      traumaAdd,
      flashAllowed: this.allowFlash(),
      flashStyle: isLargeBoss ? 'rim_side_light' : 'brief_white_1_2f',
      sfxLayer,
      bgmDuckGain,
    };
  }

  _pruneHistories() {
    this._hitstopHistory = this._hitstopHistory.filter((x) => this._realClock - x.time <= 1.0);
    this._flashHistory = this._flashHistory.filter((t) => this._realClock - t <= 1.0);
  }
}
