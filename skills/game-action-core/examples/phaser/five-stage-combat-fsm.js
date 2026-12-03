// FiveStageCombatFSM - Phaser / Browser ES Module Reference Implementation
// Implements all 14 core rules from the Action Kinematics & Capcom Craft specification:
// - Walk swing gradual turning (7.5/22.5 deg) vs Run/Sprint foot-plant torque turning (0 deg airborne)
// - Lead-foot grip reach (+12%) & High/Low guard stance transition frames (+6f..+12f)
// - 4 weapon weights (0.55x / 0.85x / 1.05x / 1.65x) x strict P1..P5 attack stages + kinetic chain
// - 7 diagonal slashes (top 1.35x max P4 -> right) & 2 side-swapping thrusts
// - 3-stage 3-dir Guard, 4-stage 7-dir Deflect (+ skip-P1 counter), 2-stage Deflected,
//   4-stage 8-dir Dodge (AOE penetrates E2, E4 light counter), 8-dir 2-step resettable Unguarded Hit
// - Rolling <= 18f/60f hitstop budget + post-hitstop knockback release.

export const CoreState = Object.freeze({
  IDLE: 'idle',
  P1_PREP: 'p1_prep',
  P2_WINDUP: 'p2_windup',
  P3_RELEASE: 'p3_release',
  P4_INERTIA_LOCK: 'p4_inertia_lock',
  P5_RECOVERY: 'p5_recovery',
  G1_RAISE: 'g1_raise',
  G2_HOLD: 'g2_hold',
  G3_END_STAGGER: 'g3_end_stagger',
  D1_PREP: 'd1_prep',
  D2_ACTIVE: 'd2_active',
  D3_STAGGER: 'd3_stagger',
  D4_RECOVERY: 'd4_recovery',
  B1_STAGGER: 'b1_stagger',
  B2_RECOVERY: 'b2_recovery',
  E1_PREP: 'e1_prep',
  E2_EVADE: 'e2_evade',
  E3_STAGGER: 'e3_stagger',
  E4_RECOVERY: 'e4_recovery',
  UNGUARDED_HIT: 'unguarded_hit',
});

export const FPS = 60;
export const FRAME_DT = 1 / FPS;
export const HITSTOP_BUDGET_PER_SEC = 18;
export const TOP_SLASH_P4_MULT = 1.35;
export const LEFT_FOOT_REACH_MULT = 1.12;

export const SLASH_DIAGONAL_END = Object.freeze({
  top: 'bottom',
  top_left: 'bottom_right',
  left: 'right',
  bottom_left: 'top_right',
  top_right: 'bottom_left',
  right: 'left',
  bottom_right: 'top_left',
});

export const OPPOSITE_8DIR = Object.freeze({
  front: 'back',
  back: 'front',
  left: 'right',
  right: 'left',
  front_left: 'back_right',
  back_right: 'front_left',
  front_right: 'back_left',
  back_left: 'front_right',
});

export function weaponProfile(wid) {
  switch (wid) {
    case 'dual_daggers':
      return { weight: 0.55, stanceShift: 6, p1: 5, p2: 5, p3: 4, p4Light: 4, p4Heavy: 10, p5Light: 6, p5Heavy: 14, guardCap: 35 };
    case 'sword_buckler':
      return { weight: 1.05, stanceShift: 9, p1: 8, p2: 8, p3: 5, p4Light: 7, p4Heavy: 16, p5Light: 9, p5Heavy: 18, guardCap: 85 };
    case 'zweihander':
      return { weight: 1.65, stanceShift: 12, p1: 12, p2: 14, p3: 7, p4Light: 10, p4Heavy: 24, p5Light: 12, p5Heavy: 26, guardCap: 70 };
    default:
      return { weight: 0.85, stanceShift: 8, p1: 7, p2: 7, p3: 5, p4Light: 6, p4Heavy: 14, p5Light: 8, p5Heavy: 16, guardCap: 55 };
  }
}

/** Walk turns gradually during airborne swing; Run/Sprint locks 0 deg airborne & torques on foot plant. */
export function computeTurnDelta(mode, targetStepDeg, isFootPlant, swingFracDt) {
  const perFootDeg = Math.abs(targetStepDeg) >= 45 ? 22.5 : 7.5;
  const sign = targetStepDeg < 0 ? -1 : 1;
  if (mode === 'walk') {
    return isFootPlant ? 0 : sign * perFootDeg * Math.max(0, Math.min(1, swingFracDt));
  }
  return isFootPlant ? sign * perFootDeg : 0;
}

export class FiveStageCombatFSM {
  constructor(weaponId = 'duel_sword') {
    this.weaponId = 'duel_sword';
    this.leadFoot = 'left';
    this.guardHeight = 'high';
    this.readySide = 'right';
    this.skillRating = 50;
    this.guardPowerCap = 55;
    this.setWeapon(weaponId);

    this.state = CoreState.IDLE;
    this.stateFrame = 0;
    this.phaseLen = 0;
    this.currentAttack = null;
    this.activeDir = 'front';
    this.deflectCounterWindow = 0;
    this.unguardedStepsDir = 'back';

    this._realClock = 0;
    this._frameAccum = 0;
    this.hitstopRemainFrames = 0;
    this._hitstopHistory = [];
    this._pendingKnockback = 0;
  }

  setWeapon(wid) {
    if (['dual_daggers', 'duel_sword', 'sword_buckler', 'zweihander'].includes(wid)) {
      this.weaponId = wid;
      this.guardPowerCap = weaponProfile(wid).guardCap;
    }
  }

  getEffectiveReachMult() {
    return this.leadFoot === 'left' ? LEFT_FOOT_REACH_MULT : 1.0;
  }

  getFrontGripHand() {
    return this.leadFoot === 'left' ? 'left' : 'right';
  }

  needsStanceTransition(direction) {
    const isHigh = ['top', 'top_left', 'top_right'].includes(direction);
    const isLow = ['bottom_left', 'bottom_right'].includes(direction);
    return (this.guardHeight === 'high' && isLow) || (this.guardHeight === 'low' && isHigh);
  }

  getKineticChainStage() {
    if (this.state !== CoreState.P3_RELEASE) return 'none';
    if (this.stateFrame < 2) return 'foot_drive';
    if (this.stateFrame < 4) return 'knee_hip_twist';
    if (this.stateFrame < 6) return 'lumbar_thorax_bend';
    if (this.stateFrame < 7) return 'shoulder_elbow_whip';
    return 'wrist_blade_peak';
  }

  startAttack(kind, direction, skipP1DeflectCounter = false) {
    if (
      this.state === CoreState.P4_INERTIA_LOCK ||
      [CoreState.D3_STAGGER, CoreState.E3_STAGGER, CoreState.B1_STAGGER, CoreState.G3_END_STAGGER, CoreState.UNGUARDED_HIT].includes(this.state)
    ) {
      return false;
    }
    if (this.state === CoreState.P5_RECOVERY) {
      const prevHeavy = this.currentAttack?.kind === 'heavy';
      if (prevHeavy && kind !== 'ultimate') return false;
    } else if (this.state === CoreState.E4_RECOVERY) {
      if (kind !== 'light') return false;
    } else if (this.state !== CoreState.IDLE && !(skipP1DeflectCounter && this.deflectCounterWindow > 0)) {
      return false;
    }

    const prof = weaponProfile(this.weaponId);
    const isHeavy = kind === 'heavy' || kind === 'ultimate';
    const skippedP1 = Boolean(skipP1DeflectCounter && this.deflectCounterWindow > 0);
    const shiftF = !skippedP1 && this.needsStanceTransition(direction) ? prof.stanceShift : 0;
    const baseP4 = isHeavy ? prof.p4Heavy : prof.p4Light;
    const p4Len = direction === 'top' ? Math.round(baseP4 * TOP_SLASH_P4_MULT) : baseP4;
    const endDir = SLASH_DIAGONAL_END[direction] ?? 'front';
    let recoverSide = 'right';
    if (direction === 'thrust_left') recoverSide = 'right';
    else if (direction === 'thrust_right') recoverSide = 'left';
    else if (direction === 'top') recoverSide = 'right';
    else recoverSide = endDir.includes('left') ? 'left' : 'right';

    this.currentAttack = {
      kind,
      direction,
      endDir,
      recoverSide,
      p1: prof.p1 + shiftF,
      p2: prof.p2,
      p3: prof.p3,
      p4: p4Len,
      p5: isHeavy ? prof.p5Heavy : prof.p5Light,
      skippedP1,
    };
    this.deflectCounterWindow = 0;
    this.stateFrame = 0;
    if (skippedP1) {
      this.state = CoreState.P2_WINDUP;
      this.phaseLen = this.currentAttack.p2;
    } else {
      this.state = CoreState.P1_PREP;
      this.phaseLen = this.currentAttack.p1;
    }
    return true;
  }

  startGuard(direction3) {
    if (this.state !== CoreState.IDLE) return false;
    if (!['left', 'right', 'front'].includes(direction3)) return false;
    this.activeDir = direction3;
    this.state = CoreState.G1_RAISE;
    this.stateFrame = 0;
    this.phaseLen = 5;
    return true;
  }

  releaseGuard() {
    if (this.state === CoreState.G2_HOLD) {
      this.state = CoreState.G3_END_STAGGER;
      this.stateFrame = 0;
      this.phaseLen = 10;
    }
  }

  startDeflect(direction7) {
    if (![CoreState.IDLE, CoreState.G3_END_STAGGER, CoreState.D4_RECOVERY, CoreState.B2_RECOVERY, CoreState.E4_RECOVERY].includes(this.state)) {
      return false;
    }
    if (!['top_left', 'left', 'bottom_left', 'top_right', 'right', 'bottom_right', 'front'].includes(direction7)) {
      return false;
    }
    this.activeDir = direction7;
    this.state = CoreState.D1_PREP;
    this.stateFrame = 0;
    this.phaseLen = 4;
    return true;
  }

  startDodge(direction8) {
    if (![CoreState.IDLE, CoreState.D4_RECOVERY].includes(this.state)) return false;
    if (!Object.prototype.hasOwnProperty.call(OPPOSITE_8DIR, direction8)) return false;
    this.activeDir = direction8;
    this.state = CoreState.E1_PREP;
    this.stateFrame = 0;
    this.phaseLen = 4;
    return true;
  }

  enterDeflectedState(pushDir) {
    this.activeDir = pushDir;
    this.state = CoreState.B1_STAGGER;
    this.stateFrame = 0;
    this.phaseLen = 14;
    this.currentAttack = null;
  }

  enterUnguardedHit(attackFromDir8) {
    this.unguardedStepsDir = OPPOSITE_8DIR[attackFromDir8] ?? 'back';
    this.state = CoreState.UNGUARDED_HIT;
    this.stateFrame = 0;
    this.phaseLen = 36;
    this.currentAttack = null;
  }

  resolveIncomingAttack(attackDir, attackerSkill, attackerPower, isAoe = false, knockbackPx = 8) {
    if (this.state === CoreState.UNGUARDED_HIT) {
      this.enterUnguardedHit(attackDir);
      return { outcome: 'unguarded_hit_reset', stepsBackDir: this.unguardedStepsDir, hitstop: this.triggerHitstop(4, knockbackPx) };
    }
    if (this.state === CoreState.E1_PREP) {
      this.enterUnguardedHit(attackDir);
      return { outcome: 'unguarded_hit_e1', stepsBackDir: this.unguardedStepsDir, hitstop: this.triggerHitstop(4, knockbackPx) };
    }
    if (this.state === CoreState.E2_EVADE) {
      if (isAoe) {
        this.enterUnguardedHit(attackDir);
        return { outcome: 'aoe_hit_through_dodge', stepsBackDir: this.unguardedStepsDir, hitstop: this.triggerHitstop(4, knockbackPx) };
      }
      return { outcome: 'evaded_physical', hitstop: 0 };
    }
    if (this.state === CoreState.G1_RAISE) {
      this.enterUnguardedHit(attackDir);
      return { outcome: 'unguarded_hit_g1', hitstop: this.triggerHitstop(4, knockbackPx) };
    }
    if (this.state === CoreState.G2_HOLD && !isAoe) {
      if (attackDir === this.activeDir && attackerPower <= this.guardPowerCap) {
        this.state = CoreState.IDLE;
        this.stateFrame = 0;
        return { outcome: 'guard_yield_zero_stagger', staggerFrames: 0, hitstop: this.triggerHitstop(4, 0) };
      }
      this.enterUnguardedHit(attackDir);
      return { outcome: 'guard_broken', hitstop: this.triggerHitstop(5, knockbackPx) };
    }
    if (this.state === CoreState.D2_ACTIVE && !isAoe) {
      const sameDir = attackDir === this.activeDir;
      if (attackerSkill > this.skillRating && attackerPower >= this.guardPowerCap * 1.4) {
        this.enterUnguardedHit(attackDir);
        return { outcome: 'deflect_crushed_unguarded', hitstop: this.triggerHitstop(6, knockbackPx) };
      }
      if (!sameDir || attackerSkill > this.skillRating) {
        this.state = CoreState.D3_STAGGER;
        this.stateFrame = 0;
        this.phaseLen = 16;
        return { outcome: 'deflect_outskilled_d3', hitstop: this.triggerHitstop(3, 2) };
      }
      this.state = CoreState.IDLE;
      this.stateFrame = 0;
      this.deflectCounterWindow = 18;
      return { outcome: 'deflected_sidestep_zero_stagger', enemyEntersB1: true, canSkipP1Counter: true, hitstop: this.triggerHitstop(6, 0) };
    }
    if (this.state === CoreState.B1_STAGGER) {
      this.enterUnguardedHit(attackDir);
      return { outcome: 'punished_in_b1', hitstop: this.triggerHitstop(5, knockbackPx) };
    }
    this.enterUnguardedHit(attackDir);
    return { outcome: 'unguarded_hit', stepsBackDir: this.unguardedStepsDir, hitstop: this.triggerHitstop(4, knockbackPx) };
  }

  triggerHitstop(requestedFrames, knockbackPx = 0) {
    if (requestedFrames <= 0) return 0;
    this._hitstopHistory = this._hitstopHistory.filter((h) => this._realClock - h.time <= 1.0);
    const used = this._hitstopHistory.reduce((acc, h) => acc + h.frames, 0);
    const granted = Math.min(requestedFrames, Math.max(0, HITSTOP_BUDGET_PER_SEC - used));
    if (granted <= 0) return 0;
    this.hitstopRemainFrames = Math.max(this.hitstopRemainFrames, granted);
    this._hitstopHistory.push({ time: this._realClock, frames: granted });
    this._pendingKnockback = Math.max(this._pendingKnockback, knockbackPx);
    return granted;
  }

  step(unscaledDt) {
    this._realClock += unscaledDt;
    const ev = { knockbackRelease: 0, kineticStage: 'none' };
    this._frameAccum += unscaledDt;
    while (this._frameAccum >= FRAME_DT - 1e-9) {
      this._frameAccum -= FRAME_DT;
      if (this.hitstopRemainFrames > 0) {
        this.hitstopRemainFrames -= 1;
        if (this.hitstopRemainFrames === 0 && this._pendingKnockback > 0) {
          ev.knockbackRelease = this._pendingKnockback;
          this._pendingKnockback = 0;
        }
        continue;
      }
      this._advanceFrame(ev);
    }
    return ev;
  }

  _advanceFrame(ev) {
    if (this.deflectCounterWindow > 0) this.deflectCounterWindow -= 1;
    if (this.state === CoreState.IDLE) return;
    this.stateFrame += 1;
    if (this.state === CoreState.P3_RELEASE) ev.kineticStage = this.getKineticChainStage();
    if (this.stateFrame < this.phaseLen) return;
    this.stateFrame = 0;
    switch (this.state) {
      case CoreState.P1_PREP:
        this.state = CoreState.P2_WINDUP; this.phaseLen = this.currentAttack.p2; break;
      case CoreState.P2_WINDUP:
        this.state = CoreState.P3_RELEASE; this.phaseLen = this.currentAttack.p3; break;
      case CoreState.P3_RELEASE:
        this.state = CoreState.P4_INERTIA_LOCK; this.phaseLen = this.currentAttack.p4; break;
      case CoreState.P4_INERTIA_LOCK:
        this.state = CoreState.P5_RECOVERY; this.phaseLen = this.currentAttack.p5; break;
      case CoreState.P5_RECOVERY:
        this.readySide = this.currentAttack?.recoverSide ?? 'right';
        this.currentAttack = null; this.state = CoreState.IDLE; break;
      case CoreState.G1_RAISE:
        this.state = CoreState.G2_HOLD; this.phaseLen = 999999; break;
      case CoreState.G3_END_STAGGER:
        this.state = CoreState.IDLE; break;
      case CoreState.D1_PREP:
        this.state = CoreState.D2_ACTIVE; this.phaseLen = 10; break;
      case CoreState.D2_ACTIVE:
        this.state = CoreState.D3_STAGGER; this.phaseLen = 14; break;
      case CoreState.D3_STAGGER:
        this.state = CoreState.D4_RECOVERY; this.phaseLen = 10; break;
      case CoreState.D4_RECOVERY:
        this.state = CoreState.IDLE; break;
      case CoreState.B1_STAGGER:
        this.state = CoreState.B2_RECOVERY; this.phaseLen = 14; break;
      case CoreState.B2_RECOVERY:
        this.state = CoreState.IDLE; break;
      case CoreState.E1_PREP:
        this.state = CoreState.E2_EVADE; this.phaseLen = 11; break;
      case CoreState.E2_EVADE:
        this.state = CoreState.E3_STAGGER; this.phaseLen = 8; break;
      case CoreState.E3_STAGGER:
        this.state = CoreState.E4_RECOVERY; this.phaseLen = 10; break;
      case CoreState.E4_RECOVERY:
        this.state = CoreState.IDLE; break;
      case CoreState.UNGUARDED_HIT:
        this.state = CoreState.IDLE; break;
    }
  }
}
