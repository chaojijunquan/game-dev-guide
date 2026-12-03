// XianxiaSwordArray - Phaser / 2D Canvas Browser ES Module Reference Implementation
// Implements 1..36 instanced flying-sword formations (Liangyi Guard / Zhuxian Rain / Suoyao Cage),
// high-frequency hit-feel budget limiter (first sword 2f, rest 0f; <=300ms/s hitstop; <=3 flashes/s),
// cross-realm oppression shatter via perfect-dodge golden afterimages, and Fa Tian Xiang Di avatar FSM.

export const Formation = Object.freeze({
  LIANGYI_GUARD: 'liangyi_guard',
  ZHUXIAN_RAIN: 'zhuxian_rain',
  SUOYAO_CAGE: 'suoyao_cage',
});

export const AvatarState = Object.freeze({
  NORMAL: 'normal',
  TRANSFORMING: 'transforming',
  GIANT_AVATAR: 'giant_avatar',
  RECOVERING: 'recovering',
});

export const MAX_SWORDS = 36;
export const FRAME_MS = 1000 / 60;
export const MAX_HITSTOP_MS_PER_SEC = 300;
export const MAX_FLASHES_PER_SEC = 3;
export const AUDIO_THROTTLE_MS = 40;
export const PENTATONIC_RATIOS = Object.freeze([1.0, 9 / 8, 5 / 4, 3 / 2, 5 / 3, 2.0]);

export class XianxiaSwordArray {
  constructor(swordCount = 36) {
    this.swordCount = Math.max(1, Math.min(MAX_SWORDS, swordCount));
    this.formation = Formation.LIANGYI_GUARD;
    this.orbitPhase = 0;
    this.volleyFirstHitConsumed = false;

    this._hitstopWindow = [];
    this._flashWindow = [];
    this._lastSwordChimeMs = -9999;
    this._chimeIndex = 0;

    this.oppressionGauge = 0;
    this.defianceStacks = 0;
    this.defianceTimerS = 0;
    this.shatterTimerS = 0;

    this.avatarState = AvatarState.NORMAL;
    this.avatarTimerS = 0;
    this.avatarScale = 1.0;
    this.cameraArmMult = 1.0;
    this.startupFrameMult = 1.0;
  }

  setFormation(nextFormation) {
    this.formation = nextFormation;
    this.volleyFirstHitConsumed = false;
  }

  stepFormationTransforms(dtS, ownerPos, targetPos) {
    this.orbitPhase += dtS * 2.8;
    const n = Math.max(1, Math.min(MAX_SWORDS, this.swordCount));
    const out = new Array(n);
    for (let i = 0; i < n; i += 1) {
      const angle = this.orbitPhase + (Math.PI * 2 * i) / n;
      if (this.formation === Formation.LIANGYI_GUARD) {
        const ringR = i % 2 === 0 ? 1.8 : 2.4;
        const dir = i % 2 === 0 ? 1 : -1;
        const a = dir * angle;
        out[i] = {
          x: ownerPos.x + Math.cos(a) * ringR,
          y: ownerPos.y + 1.4 + Math.sin(a * 2) * 0.25,
          z: ownerPos.z + Math.sin(a) * ringR,
        };
      } else if (this.formation === Formation.ZHUXIAN_RAIN) {
        const ringIdx = Math.floor(i / 12);
        const r = 1.5 + ringIdx * 1.4;
        out[i] = {
          x: targetPos.x + Math.cos(angle) * r,
          y: targetPos.y + 6.0 - ringIdx * 0.8,
          z: targetPos.z + Math.sin(angle) * r,
        };
      } else {
        const shrink = 1.1 + 2.1 * (0.5 + 0.5 * Math.cos(this.orbitPhase * 0.7));
        out[i] = {
          x: targetPos.x + Math.cos(angle) * shrink,
          y: targetPos.y + 1.0 + (i % 6) * 0.35,
          z: targetPos.z + Math.sin(angle) * shrink,
        };
      }
    }
    return out;
  }

  _pruneWindows(nowMs) {
    while (this._hitstopWindow.length > 0 && nowMs - this._hitstopWindow[0].t > 1000) {
      this._hitstopWindow.shift();
    }
    while (this._flashWindow.length > 0 && nowMs - this._flashWindow[0] > 1000) {
      this._flashWindow.shift();
    }
  }

  requestHitFeedback(nowMs, kind, isPrimaryTarget, reqFrames, reqFlash) {
    this._pruneWindows(nowMs);
    let grantedFrames = reqFrames;
    if (kind === 'sword_volley') {
      if (isPrimaryTarget && !this.volleyFirstHitConsumed) {
        grantedFrames = Math.min(reqFrames, 2);
        this.volleyFirstHitConsumed = true;
      } else {
        grantedFrames = 0;
      }
    }

    const usedMs = this._hitstopWindow.reduce((acc, rec) => acc + rec.ms, 0);
    let grantMs = grantedFrames * FRAME_MS;
    if (grantMs > 0 && usedMs + grantMs <= MAX_HITSTOP_MS_PER_SEC) {
      this._hitstopWindow.push({ t: nowMs, ms: grantMs });
    } else {
      grantedFrames = 0;
      grantMs = 0;
    }

    let flashAllowed = false;
    if (reqFlash && this._flashWindow.length < MAX_FLASHES_PER_SEC) {
      this._flashWindow.push(nowMs);
      flashAllowed = true;
    }

    let playAudio = true;
    let pitchRatio = 1.0;
    if (kind === 'sword_volley') {
      if (nowMs - this._lastSwordChimeMs < AUDIO_THROTTLE_MS) {
        playAudio = false;
      } else {
        this._lastSwordChimeMs = nowMs;
        pitchRatio = PENTATONIC_RATIOS[this._chimeIndex % PENTATONIC_RATIOS.length];
        this._chimeIndex += 1;
      }
    }

    const bgmDuckRatio = kind === 'giant_avatar_palm' || kind === 'fantian_seal' ? 0.35 : 1.0;
    return {
      hitstopFrames: grantedFrames,
      hitstopMs: Number(grantMs.toFixed(2)),
      fullscreenFlash: flashAllowed,
      playAudio,
      pitchRatio,
      bgmDuckRatio,
      subBassHz: kind === 'giant_avatar_palm' ? 55 : 0,
    };
  }

  onPerfectDodge(enemyAttackRemainingMs) {
    if (enemyAttackRemainingMs < 0 || enemyAttackRemainingMs > 100) {
      return { triggered: false, afterimage: false, shatter: false };
    }
    this.oppressionGauge = Math.max(0, this.oppressionGauge - 35);
    this.defianceStacks = Math.min(3, this.defianceStacks + 1);
    this.defianceTimerS = 10.0;
    const shatter = this.defianceStacks >= 3;
    if (shatter) {
      this.shatterTimerS = 8.0;
    }
    return {
      triggered: true,
      afterimage: true,
      afterimageDurationS: 1.2,
      defianceStacks: this.defianceStacks,
      shatter,
    };
  }

  computeCrossRealmMultiplier(realmDelta) {
    const rawDr = Math.min(0.75, Math.max(0, realmDelta * 0.22));
    if (this.shatterTimerS > 0) {
      return 1.25;
    }
    const cancel = Math.min(1.0, this.defianceStacks * 0.28);
    const effDr = rawDr * (1.0 - cancel);
    const mult = 1.0 - effDr;
    return this.defianceStacks >= 3 ? mult * 1.25 : mult;
  }

  activateGiantAvatar(durationS = 20.0) {
    this.avatarState = AvatarState.TRANSFORMING;
    this.avatarTimerS = durationS;
  }

  tickTimers(dtS) {
    if (this.defianceTimerS > 0) {
      this.defianceTimerS = Math.max(0, this.defianceTimerS - dtS);
      if (this.defianceTimerS === 0) {
        this.defianceStacks = 0;
      }
    }
    if (this.shatterTimerS > 0) {
      this.shatterTimerS = Math.max(0, this.shatterTimerS - dtS);
    }

    if (this.avatarState === AvatarState.TRANSFORMING) {
      this.avatarScale = Math.min(2.8, this.avatarScale + dtS * 4.0);
      this.cameraArmMult = Math.min(2.4, this.cameraArmMult + dtS * 3.1);
      if (this.avatarScale >= 2.8) {
        this.avatarState = AvatarState.GIANT_AVATAR;
        this.startupFrameMult = 1.35;
      }
    } else if (this.avatarState === AvatarState.GIANT_AVATAR) {
      this.avatarTimerS -= dtS;
      if (this.avatarTimerS <= 0) {
        this.avatarState = AvatarState.RECOVERING;
      }
    } else if (this.avatarState === AvatarState.RECOVERING) {
      this.avatarScale = Math.max(1.0, this.avatarScale - dtS * 4.0);
      this.cameraArmMult = Math.max(1.0, this.cameraArmMult - dtS * 3.1);
      if (this.avatarScale <= 1.0) {
        this.avatarState = AvatarState.NORMAL;
        this.startupFrameMult = 1.0;
      }
    }
  }
}
