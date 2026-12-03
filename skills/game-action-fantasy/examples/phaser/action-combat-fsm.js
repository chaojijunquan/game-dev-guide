// ActionCombatFSM - Phaser / Browser ES Module Reference Implementation
// Implements 60fps Startup/Active/Recovery/Cancel FSM, 120ms unscaled real-time input buffer,
// 13f roll i-frames (from f4), 6f+12f buckler parry, 18f guard counter, 4.5s poise recovery,
// hitstun decay against infinite stunlock, and rolling 300ms/s hitstop budget.

export const CombatState = Object.freeze({
  IDLE: 'idle',
  STARTUP: 'startup',
  ACTIVE: 'active',
  RECOVERY: 'recovery',
  ROLL: 'roll',
  PARRY: 'parry',
  STAGGERED: 'staggered',
});

export const FRAME_DT = 1 / 60;
export const INPUT_BUFFER_SEC = 0.120;
export const ROLL_TOTAL_FRAMES = 27;
export const ROLL_IFRAME_START = 4;
export const ROLL_IFRAME_END = 16; // 13f i-frames (f4..f16 inclusive)
export const PARRY_STARTUP_FRAMES = 6;
export const PARRY_ACTIVE_FRAMES = 12; // active f7..f18 inclusive
export const PARRY_TOTAL_FRAMES = 36;
export const GUARD_COUNTER_WINDOW_FRAMES = 18;
export const POISE_REGEN_DELAY_SEC = 4.5;
export const HITSTOP_BUDGET_PER_SEC = 0.300;

export class ActionCombatFSM {
  constructor(maxPoise = 80) {
    this.state = CombatState.IDLE;
    this.stateFrame = 0;
    this.currentMove = null;
    this._frameAccum = 0;

    this._inputQueue = [];
    this.hitstopRemainSec = 0;
    this._hitstopHistory = [];
    this._realClock = 0;
    this._pendingKnockback = false;

    this.maxPoise = Math.max(1, Number(maxPoise));
    this.currentPoise = this.maxPoise;
    this.poiseRegenPerSec = this.maxPoise * 0.25;
    this.timeSinceLastHit = 99;
    this.guardCounterFramesLeft = 0;
    this.staggerFramesLeft = 0;
    this.comboHitstunCount = 0;
  }

  /** Input buffer always runs on real unscaled time so hitstop never drops inputs. */
  queueInput(actionName, moveDef = null) {
    this._inputQueue.push({
      action: String(actionName),
      move: moveDef,
      remainSec: INPUT_BUFFER_SEC,
    });
  }

  /** Grants hitstop within the rolling 1s <= 300ms guardrail; non-primary AOE targets skip hitstop. */
  triggerHitstop(frames60fps, isPrimaryTarget = true) {
    if (!isPrimaryTarget || frames60fps <= 0) return 0;
    this._pruneHitstopHistory();
    const used = this._hitstopHistory.reduce((acc, x) => acc + x.dur, 0);
    const reqSec = Math.min(frames60fps * FRAME_DT, 10 * FRAME_DT);
    const remainingBudget = Math.max(0, HITSTOP_BUDGET_PER_SEC - used);
    const granted = Math.min(reqSec, remainingBudget);
    if (granted < FRAME_DT * 0.5) return 0;
    this.hitstopRemainSec = Math.max(this.hitstopRemainSec, granted);
    this._hitstopHistory.push({ time: this._realClock, dur: granted });
    this._pendingKnockback = true;
    return granted;
  }

  isInvulnerable() {
    return this.state === CombatState.ROLL && this.stateFrame >= ROLL_IFRAME_START && this.stateFrame <= ROLL_IFRAME_END;
  }

  isParryActive() {
    return (
      this.state === CombatState.PARRY &&
      this.stateFrame > PARRY_STARTUP_FRAMES &&
      this.stateFrame <= PARRY_STARTUP_FRAMES + PARRY_ACTIVE_FRAMES
    );
  }

  hasHyperArmor() {
    if (!this.currentMove?.hasHyperArmor) return false;
    if (this.state === CombatState.ACTIVE) return true;
    const startup = Number(this.currentMove.startup ?? 10);
    return this.state === CombatState.STARTUP && this.stateFrame >= Math.max(1, startup - 3);
  }

  notifyGuardBlock() {
    this.guardCounterFramesLeft = GUARD_COUNTER_WINDOW_FRAMES;
  }

  step(unscaledDt) {
    this._realClock += unscaledDt;
    const events = {
      knockbackRelease: false,
      moveStarted: '',
      activeHitFrame: false,
    };

    // 1. Tick real-time input buffer (NEVER frozen by hitstop)
    this._inputQueue = this._inputQueue.filter((item) => {
      item.remainSec -= unscaledDt;
      return item.remainSec > 0;
    });

    // 2. Tick real-time hitstop with 1e-3 float tolerance; release knockback on first post-hitstop frame
    if (this.hitstopRemainSec > 0) {
      this.hitstopRemainSec = Math.max(0, this.hitstopRemainSec - unscaledDt);
      if (this.hitstopRemainSec <= 1e-3) {
        this.hitstopRemainSec = 0;
        if (this._pendingKnockback) {
          this._pendingKnockback = false;
          events.knockbackRelease = true;
        }
      }
      return events;
    }

    // 3. Poise recovery after 4.5s without taking poise damage
    this.timeSinceLastHit += unscaledDt;
    if (this.timeSinceLastHit >= POISE_REGEN_DELAY_SEC && this.state !== CombatState.STAGGERED) {
      this.currentPoise = Math.min(this.maxPoise, this.currentPoise + this.poiseRegenPerSec * unscaledDt);
      this.comboHitstunCount = 0;
    }

    // 4. Fixed 60fps combat frame step
    this._frameAccum += unscaledDt;
    while (this._frameAccum >= FRAME_DT - 1e-9) {
      this._frameAccum -= FRAME_DT;
      this._advanceOneFrame(events);
    }
    return events;
  }

  _advanceOneFrame(events) {
    if (this.guardCounterFramesLeft > 0) this.guardCounterFramesLeft -= 1;

    switch (this.state) {
      case CombatState.IDLE:
        this._tryConsumeBufferedInput(events);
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
      case CombatState.ROLL:
        this.stateFrame += 1;
        if (this.stateFrame >= ROLL_TOTAL_FRAMES - 4 && this._tryConsumeBufferedInput(events)) return;
        if (this.stateFrame >= ROLL_TOTAL_FRAMES) {
          this.state = CombatState.IDLE;
          this.stateFrame = 0;
        }
        break;
      case CombatState.PARRY:
        this.stateFrame += 1;
        if (this.stateFrame >= PARRY_TOTAL_FRAMES) {
          this.state = CombatState.IDLE;
          this.stateFrame = 0;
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
    if (nextCmd.action === 'roll') {
      this.state = CombatState.ROLL;
      this.stateFrame = 0;
      this.currentMove = null;
      events.moveStarted = 'roll';
      return true;
    }
    if (nextCmd.action === 'parry') {
      this.state = CombatState.PARRY;
      this.stateFrame = 0;
      this.currentMove = null;
      events.moveStarted = 'parry';
      return true;
    }
    if (nextCmd.action === 'guard_counter' && this.guardCounterFramesLeft > 0) {
      this.guardCounterFramesLeft = 0;
      this.currentMove = { name: 'guard_counter', startup: 14, active: 5, recovery: 18, cancelStart: 14, hasHyperArmor: true };
      this.state = CombatState.STARTUP;
      this.stateFrame = 0;
      events.moveStarted = 'guard_counter';
      return true;
    }
    if (nextCmd.move) {
      this.currentMove = nextCmd.move;
      this.state = CombatState.STARTUP;
      this.stateFrame = 0;
      events.moveStarted = String(nextCmd.move.name ?? nextCmd.action);
      return true;
    }
    return false;
  }

  applyIncomingHit(poiseDamage, baseHitstunFrames) {
    if (this.isInvulnerable()) {
      return { outcome: 'evaded_iframe', staggered: false, hitstunFrames: 0 };
    }
    if (this.isParryActive()) {
      return { outcome: 'parried', staggered: false, hitstunFrames: 0, riposteOpen: true };
    }
    this.timeSinceLastHit = 0;
    const effPoiseDmg = poiseDamage / (this.hasHyperArmor() ? 1.5 : 1.0);
    this.currentPoise = Math.max(0, this.currentPoise - effPoiseDmg);
    if (this.currentPoise <= 0) {
      this.state = CombatState.STAGGERED;
      this.stateFrame = 0;
      this.staggerFramesLeft = 150; // 2.5s riposte window
      this.currentMove = null;
      return { outcome: 'poise_broken', staggered: true, hitstunFrames: 150, riposteOpen: true };
    }
    const decay = Math.pow(0.85, this.comboHitstunCount);
    this.comboHitstunCount += 1;
    const finalHitstun = Math.max(1, Math.round(baseHitstunFrames * decay));
    return { outcome: 'hit', staggered: false, hitstunFrames: finalHitstun };
  }

  _pruneHitstopHistory() {
    this._hitstopHistory = this._hitstopHistory.filter((x) => this._realClock - x.time <= 1.0);
  }
}
