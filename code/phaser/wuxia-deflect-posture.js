// wuxia-deflect-posture.js —— 武侠瞬发弹反/连按衰减 + 太极卸势 + 白蓝红克制 + 气血联动架势
// 本模块为纯 ES Module 逻辑层，可在浏览器与 Node.js 环境直接运行验证。

export const WUXIA_CONSTANTS = Object.freeze({
  FPS: 60,
  SPAM_DECAY_WINDOW_SEC: 0.40,
  DECAY_LADDER_FRAMES: Object.freeze([12, 6, 3]), // 0.4s 内空按衰减：12f -> 6f -> 3f
  SEETHROUGH_WINDOW_SEC: 8 / 60,                  // 轻连段切手「识破」前 8f
  INPUT_BUFFER_SEC: 0.12,                         // 120ms 真实时间输入缓冲
  HITSTOP_BUDGET_SEC_PER_SEC: 0.30,               // 1s 滚动顿帧上限 300ms
  PITCH_STEP_CENTS: 40,
  PITCH_MAX_CENTS: 240,
});

/** 气血-真气架势恢复倍率：半血（<=50%）恢复减半。 */
export function postureRecoveryMult(hpRatio) {
  const r = Math.max(0, Math.min(1, Number(hpRatio) || 0));
  if (r > 0.75) return 1.00;
  if (r > 0.50) return 0.75;
  if (r > 0.25) return 0.50;
  return 0.25;
}

/** 太极卸势化劲：切向偏转来袭冲量（65°-85°），自损架势为 0 并借力反震。 */
export function taijiRedirectImpulse(vx, vy, angleDeg = 75, transfer = 0.65) {
  const rad = (angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const rx = vx * cos - vy * sin;
  const ry = vx * sin + vy * cos;
  const mag = Math.hypot(vx, vy);
  return {
    redirectVec: { x: Math.round(rx * 1000) / 1000, y: Math.round(ry * 1000) / 1000 },
    selfPostureDamage: 0,
    counterImpulse: Math.round(mag * transfer * 1000) / 1000,
    hitstopFrames: 4,
  };
}

/** 白光普攻 > 红光振刀 > 蓝霸体蓄力 > 白光普攻（零支配策略三角克制）。 */
export function resolveCounterTriangle(playerMove, enemyMove) {
  if (playerMove === enemyMove) return { result: 'clash_draw', hitstopFrames: 2, disarm: false };
  if (playerMove === 'white' && enemyMove === 'red') return { result: 'win_interrupt_parry', hitstopFrames: 3, disarm: false };
  if (playerMove === 'blue' && enemyMove === 'white') return { result: 'win_armor_crush', hitstopFrames: 5, disarm: false };
  if (playerMove === 'red' && enemyMove === 'blue') return { result: 'win_disarm_riposte', hitstopFrames: 9, disarm: true };
  return { result: 'lose', hitstopFrames: 4, disarm: playerMove === 'blue' && enemyMove === 'red' };
}

export class WuxiaDeflectPosture {
  constructor({ hpRatio = 1.0, maxPosture = 100 } = {}) {
    this.hpRatio = hpRatio;
    this.posture = 0;
    this.maxPosture = maxPosture;
    this.isGuarding = false;
    this.deflectChain = 0;

    this._realClock = 0;
    this._emptyPressTimes = [];
    this._deflectActiveUntil = -1;
    this._deflectConsumed = false;
    this._seethroughUntil = -1;
    this._bufferedAction = '';
    this._bufferedUntil = -1;
    this._hitstopHistory = [];
  }

  /** 真实时间步进（顿帧期间传入 unscaledDt，保证输入缓冲与顿帧预算不冻结）。 */
  tickRealtime(unscaledDt, postureRecoverRate = 12) {
    const dt = Math.max(0, Number(unscaledDt) || 0);
    this._realClock += dt;
    this._pruneWindows();
    if (this.posture > 0 && this.posture < this.maxPosture) {
      const mult = postureRecoveryMult(this.hpRatio) * (this.isGuarding ? 1.8 : 1.0);
      this.posture = Math.max(0, this.posture - postureRecoverRate * mult * dt);
    }
  }

  /** 1f 瞬发弹反按键：0.4s 内连续空按按 12f -> 6f -> 3f 衰减。 */
  pressDeflect() {
    this._pruneWindows();
    const ladder = WUXIA_CONSTANTS.DECAY_LADDER_FRAMES;
    const winFrames = ladder[Math.min(this._emptyPressTimes.length, ladder.length - 1)];
    this._deflectActiveUntil = this._realClock + winFrames / WUXIA_CONSTANTS.FPS;
    this._deflectConsumed = false;
    this._emptyPressTimes.push(this._realClock);
    this.isGuarding = true;
    return winFrames;
  }

  /** 轻连段取消窗内派生切手「识破」（前 8f 有效）。 */
  triggerSeethrough() {
    this._seethroughUntil = this._realClock + WUXIA_CONSTANTS.SEETHROUGH_WINDOW_SEC;
  }

  bufferAction(actionName) {
    this._bufferedAction = String(actionName || '');
    this._bufferedUntil = this._realClock + WUXIA_CONSTANTS.INPUT_BUFFER_SEC;
  }

  consumeBufferedAction() {
    if (!this._bufferedAction || this._realClock > this._bufferedUntil) {
      this._bufferedAction = '';
      return '';
    }
    const out = this._bufferedAction;
    this._bufferedAction = '';
    return out;
  }

  resolveIncomingHit(postureDmg, { isHeavyBreak = false } = {}) {
    if (this._realClock <= this._seethroughUntil) {
      this._seethroughUntil = -1;
      return {
        outcome: 'seethrough',
        hitstopFrames: this.grantHitstopFrames(8),
        pitchCents: 120,
        enemyPostureDmg: postureDmg * 1.8,
        trauma: 0.75,
      };
    }

    if (this._realClock <= this._deflectActiveUntil && !this._deflectConsumed) {
      this._deflectConsumed = true;
      if (this._emptyPressTimes.length > 0) this._emptyPressTimes.pop();
      this.deflectChain += 1;
      const pitchCents = Math.min(
        WUXIA_CONSTANTS.PITCH_MAX_CENTS,
        (this.deflectChain - 1) * WUXIA_CONSTANTS.PITCH_STEP_CENTS
      );
      const hs = this.grantHitstopFrames(isHeavyBreak ? 9 : 2);
      this.posture = Math.min(this.maxPosture * 0.95, this.posture + postureDmg * 0.25);
      return {
        outcome: 'perfect_deflect',
        hitstopFrames: hs,
        pitchCents,
        enemyPostureDmg: postureDmg * 1.15,
        trauma: isHeavyBreak ? 0.85 : 0.25,
      };
    }

    this.deflectChain = 0;
    this.posture += postureDmg * (this.isGuarding ? 0.75 : 1.25);
    const broken = this.posture >= this.maxPosture;
    return {
      outcome: broken ? 'guard_break' : (this.isGuarding ? 'block' : 'hit'),
      hitstopFrames: this.grantHitstopFrames(broken ? 8 : 3),
      pitchCents: 0,
      trauma: broken ? 0.75 : 0.35,
    };
  }

  /** 1s 滑动顿帧预算门阀（<=300ms/s）。 */
  grantHitstopFrames(requestedFrames) {
    this._pruneWindows();
    const usedSec = this._hitstopHistory.reduce((s, it) => s + it.dur, 0);
    const remainSec = Math.max(0, WUXIA_CONSTANTS.HITSTOP_BUDGET_SEC_PER_SEC - usedSec);
    const reqSec = Math.max(0, requestedFrames) / WUXIA_CONSTANTS.FPS;
    const grantedFrames = Math.floor(Math.min(reqSec, remainSec) * WUXIA_CONSTANTS.FPS + 1e-4);
    if (grantedFrames > 0) {
      this._hitstopHistory.push({ t: this._realClock, dur: grantedFrames / WUXIA_CONSTANTS.FPS });
    }
    return grantedFrames;
  }

  _pruneWindows() {
    this._emptyPressTimes = this._emptyPressTimes.filter(
      (t) => this._realClock - t <= WUXIA_CONSTANTS.SPAM_DECAY_WINDOW_SEC
    );
    this._hitstopHistory = this._hitstopHistory.filter((it) => this._realClock - it.t < 1.0);
  }
}
