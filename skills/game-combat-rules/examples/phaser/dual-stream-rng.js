// DualStreamRng - Phaser / Browser ES Module Reference Implementation
// Strictly isolates battle rule randomness (rng_rule) from visual/VFX randomness (rng_fx).
// Uses deterministic 32-bit xorshift identical across Godot / Phaser / Unity / Python.

const FALLBACK_SEED = 0x6d2b79f5;
const FX_SALT = 0x9e3779b9;

function sanitizeSeed(seedVal) {
  const s = (Number(seedVal) >>> 0);
  return s === 0 ? FALLBACK_SEED : s;
}

function xorshift32(state) {
  let x = state >>> 0;
  x = (x ^ ((x << 13) >>> 0)) >>> 0;
  x = (x ^ (x >>> 17)) >>> 0;
  x = (x ^ ((x << 5) >>> 0)) >>> 0;
  return x === 0 ? FALLBACK_SEED : x;
}

export class DualStreamRng {
  constructor(battleSeed, fxSeed = null) {
    this.ruleState = FALLBACK_SEED;
    this.fxState = FALLBACK_SEED;
    this.ruleDrawCount = 0;
    this.fxDrawCount = 0;
    this.reset(battleSeed, fxSeed);
  }

  reset(battleSeed, fxSeed = null) {
    this.ruleState = sanitizeSeed(battleSeed);
    const derivedFx = fxSeed === null || fxSeed === undefined ? ((Number(battleSeed) ^ FX_SALT) >>> 0) : fxSeed;
    this.fxState = sanitizeSeed(derivedFx);
    this.ruleDrawCount = 0;
    this.fxDrawCount = 0;
  }

  // --- Rule Stream (ONLY for combat logic, initiative, hit/crit, AI, loot) ---

  ruleNextU32() {
    this.ruleState = xorshift32(this.ruleState);
    this.ruleDrawCount += 1;
    return this.ruleState;
  }

  ruleNextFloat() {
    return this.ruleNextU32() / 4294967296.0;
  }

  ruleInt(minVal, maxVal) {
    if (maxVal <= minVal) return minVal;
    const span = maxVal - minVal + 1;
    return minVal + (this.ruleNextU32() % span);
  }

  ruleRollDie(sides) {
    return this.ruleInt(1, Math.max(1, sides));
  }

  ruleRollDice(count, sides) {
    let total = 0;
    for (let i = 0; i < Math.max(0, count); i += 1) {
      total += this.ruleRollDie(sides);
    }
    return total;
  }

  // --- FX Stream (ONLY for particles, blood decals, shake noise, lightning jitter) ---

  fxNextU32() {
    this.fxState = xorshift32(this.fxState);
    this.fxDrawCount += 1;
    return this.fxState;
  }

  fxNextFloat() {
    return this.fxNextU32() / 4294967296.0;
  }

  fxRange(minVal, maxVal) {
    return minVal + (maxVal - minVal) * this.fxNextFloat();
  }

  fxInt(minVal, maxVal) {
    if (maxVal <= minVal) return minVal;
    const span = maxVal - minVal + 1;
    return minVal + (this.fxNextU32() % span);
  }

  snapshotRuleState() {
    return { state: this.ruleState, draws: this.ruleDrawCount };
  }

  restoreRuleState(snap) {
    this.ruleState = sanitizeSeed(snap?.state ?? FALLBACK_SEED);
    this.ruleDrawCount = Number(snap?.draws ?? 0);
  }
}
