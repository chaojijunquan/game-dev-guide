import * as THREE from '../vendor/three.module.min.js';
import {
  loadCombatAssets,
  createStudioEnvMap,
  spawnFighter,
  SwordTrailRibbon,
  GhostAfterimagePool,
  showFileProtocolNotice,
} from './rig_loader.js';

// =========================================================================
// 1. 常量与 60fps 中世纪大剑动作帧规格（原生内聚七通道打击感）
// =========================================================================
const FRAME_DT = 1 / 60;
const ARENA_RADIUS = 8.4;
const INPUT_BUFFER_MS = 120;
const HITSTOP_BUDGET_MS_PER_SEC = 300;
const FLASH_LIMIT_PER_SEC = 3;
const AUTO_LOOP_DURATION = 6.4;

const PLAYER_MOVES = {
  zornhau: {
    id: 'zornhau',
    name: 'I式 · 右肩斜劈 Zornhau',
    clip: 'Sword_Regular_A',
    recClip: 'Sword_Regular_A_Rec',
    startup: 14, active: 5, recovery: 18, cancelAt: 24,
    dmg: 240, poise: 26, hitstopF: 3, reach: 3.6, trauma: 0.34,
    sound: 'cleave', trailStart: 10, trailEnd: 23,
  },
  unterhau: {
    id: 'unterhau',
    name: 'II式 · 回身逆撩 Unterhau',
    clip: 'Sword_Regular_B',
    recClip: 'Sword_Regular_B_Rec',
    startup: 13, active: 5, recovery: 19, cancelAt: 23,
    dmg: 275, poise: 30, hitstopF: 4, reach: 3.65, trauma: 0.42,
    sound: 'cleave', trailStart: 9, trailEnd: 23,
  },
  wechselhau: {
    id: 'wechselhau',
    name: 'III式 · 踏步重横扫 Wechselhau',
    clip: 'Sword_Regular_C',
    startup: 16, active: 6, recovery: 22, cancelAt: 32,
    dmg: 350, poise: 38, hitstopF: 5, reach: 3.85, trauma: 0.56,
    sound: 'heavyCleave', trailStart: 11, trailEnd: 27,
  },
  overhead: {
    id: 'overhead',
    name: '蓄力过顶重劈 · 霸体裂地',
    clip: 'Sword_Heavy_Combo',
    startAt: 0.0,
    startup: 24, active: 6, recovery: 28, cancelAt: 48,
    specialKind: 'armor', specialStart: 8, specialEnd: 24,
    dmg: 620, poise: 68, hitstopF: 7, reach: 4.1, trauma: 0.84,
    sound: 'heavyCleave', groundCrack: true, trailStart: 16, trailEnd: 34,
  },
  quickstep: {
    id: 'quickstep',
    name: '垫步侧滑 Quickstep',
    clip: 'Slide_Start',
    startup: 3, active: 11, recovery: 8,
    specialKind: 'iframe', specialStart: 3, specialEnd: 14,
  },
  roll: {
    id: 'roll',
    name: '团身斜肩翻滚 Roll',
    clip: 'Roll',
    startup: 4, active: 13, recovery: 11,
    specialKind: 'iframe', specialStart: 4, specialEnd: 17,
  },
  deflect: {
    id: 'deflect',
    name: '45° 斜剑精准偏斜 Deflect',
    clip: 'Sword_Regular_A',
    startAt: 0.14,
    timeScale: 1.55,
    startup: 4, active: 11, recovery: 14,
    specialKind: 'deflect', specialStart: 4, specialEnd: 15,
    trailStart: 3, trailEnd: 16,
  },
  guard_counter: {
    id: 'guard_counter',
    name: '360° 满月防御反击 Guard Counter',
    clip: 'Sword_Heavy_Combo',
    startAt: 0.42,
    timeScale: 1.38,
    startup: 14, active: 6, recovery: 22, cancelAt: 34,
    dmg: 540, poise: 65, hitstopF: 7, reach: 4.05, trauma: 0.78,
    sound: 'heavyCleave', spin360: true, trailStart: 10, trailEnd: 26,
  },
  riposte: {
    id: 'riposte',
    name: '两段式贯胸拔剑致命处决 Riposte',
    clip1: 'Sword_Dash',
    clip2: 'Sword_Attack',
    startup: 14, active: 26, recovery: 26,
    dmg1: 420, dmg2: 1260, totalDmg: 1680,
    hitstop1F: 4, hitstop2F: 10,
  },
};

const ENEMY_MOVES = {
  cleave: {
    id: 'cleave',
    label: '暗黑重剑斜劈（可格挡/偏斜）',
    clip: 'Sword_Regular_A',
    startup: 24, active: 6, recovery: 26,
    dmg: 195, range: 4.0, danger: false,
  },
  overhead: {
    id: 'overhead',
    label: '【危技】暗黑熔火重劈',
    clip: 'Sword_Heavy_Combo',
    startup: 30, active: 6, recovery: 30,
    dmg: 270, range: 4.2, danger: true,
  },
  sweep: {
    id: 'sweep',
    label: '暗黑重剑横扫（可偏斜荡刃）',
    clip: 'Sword_Regular_C',
    startup: 24, active: 6, recovery: 26,
    dmg: 185, range: 4.05, danger: false,
  },
};

// =========================================================================
// 2. 确定性 PRNG 与数学工具
// =========================================================================
function createRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function lerpAngle(a, b, t) {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

function easeOutCubic(t) {
  const u = 1 - clamp(t, 0, 1);
  return 1 - u * u * u;
}

// =========================================================================
// 3. 程序化法线/颜色地板纹理、脚底柔和阴影、裂地贴花与十字偏斜火花
// =========================================================================
function createFloorTextures() {
  const size = 512;
  const tiles = 4;
  const step = size / tiles;
  const rng = createRng(104729);

  // Albedo
  const cv = document.createElement('canvas');
  cv.width = size;
  cv.height = size;
  const ctx = cv.getContext('2d');

  // Normal map (tangent space: neutral = 128,128,255)
  const ncv = document.createElement('canvas');
  ncv.width = size;
  ncv.height = size;
  const nctx = ncv.getContext('2d');
  nctx.fillStyle = 'rgb(128,128,255)';
  nctx.fillRect(0, 0, size, size);

  for (let gy = 0; gy < tiles; gy++) {
    for (let gx = 0; gx < tiles; gx++) {
      const dark = (gx + gy) % 2 === 0;
      const base = dark ? [34, 42, 58] : [54, 62, 82];
      ctx.fillStyle = `rgb(${base[0]},${base[1]},${base[2]})`;
      ctx.fillRect(gx * step, gy * step, step, step);
      ctx.strokeStyle = dark ? 'rgba(105,126,168,0.22)' : 'rgba(182,198,232,0.22)';
      ctx.lineWidth = 3;
      ctx.strokeRect(gx * step + 5, gy * step + 5, step - 10, step - 10);

      for (let i = 0; i < 40; i++) {
        const px = gx * step + 6 + rng() * (step - 12);
        const py = gy * step + 6 + rng() * (step - 12);
        const delta = (rng() - 0.5) * 26;
        ctx.fillStyle = `rgba(${clamp(base[0] + delta, 15, 130)},${clamp(base[1] + delta, 15, 140)},${clamp(base[2] + delta, 20, 165)},0.25)`;
        ctx.fillRect(px, py, 4 + rng() * 14, 2 + rng() * 7);
        // 微凹凸法线噪点
        const nx = Math.floor(118 + rng() * 20);
        const ny = Math.floor(118 + rng() * 20);
        nctx.fillStyle = `rgb(${nx},${ny},248)`;
        nctx.fillRect(px, py, 6 + rng() * 12, 4 + rng() * 8);
      }

      // 砖块四边倒角法线斜坡
      const x0 = gx * step;
      const y0 = gy * step;
      nctx.fillStyle = 'rgb(128,185,235)';
      nctx.fillRect(x0 + 3, y0 + 2, step - 6, 4);
      nctx.fillStyle = 'rgb(128,72,235)';
      nctx.fillRect(x0 + 3, y0 + step - 6, step - 6, 4);
      nctx.fillStyle = 'rgb(72,128,235)';
      nctx.fillRect(x0 + 2, y0 + 3, 4, step - 6);
      nctx.fillStyle = 'rgb(185,128,235)';
      nctx.fillRect(x0 + step - 6, y0 + 3, 4, step - 6);
    }
  }

  ctx.strokeStyle = '#0e1320';
  ctx.lineWidth = 4;
  for (let i = 0; i <= tiles; i++) {
    ctx.beginPath();
    ctx.moveTo(i * step, 0);
    ctx.lineTo(i * step, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i * step);
    ctx.lineTo(size, i * step);
    ctx.stroke();
  }

  const map = new THREE.CanvasTexture(cv);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(5, 5);
  map.colorSpace = THREE.SRGBColorSpace;

  const normalMap = new THREE.CanvasTexture(ncv);
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.repeat.set(5, 5);

  return { map, normalMap };
}

function createRuneCircleTexture(primaryHex, glowHex) {
  const size = 512;
  const cv = document.createElement('canvas');
  cv.width = size;
  cv.height = size;
  const ctx = cv.getContext('2d');
  const c = size / 2;
  ctx.save();
  ctx.translate(c, c);
  const grad = ctx.createRadialGradient(0, 0, 14, 0, 0, 236);
  grad.addColorStop(0, glowHex);
  grad.addColorStop(0.65, 'rgba(0,0,0,0)');
  grad.addColorStop(0.88, glowHex);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, 240, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = primaryHex;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(0, 0, 222, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(0, 0, 184, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, 118, 0, Math.PI * 2);
  ctx.stroke();
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 184, Math.sin(a) * 184);
    ctx.lineTo(Math.cos(a) * 222, Math.sin(a) * 222);
    ctx.stroke();
  }
  ctx.restore();
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCrackDecalTexture() {
  const size = 512;
  const cv = document.createElement('canvas');
  cv.width = size;
  cv.height = size;
  const ctx = cv.getContext('2d');
  const rng = createRng(7719);
  ctx.save();
  ctx.translate(256, 256);
  const g = ctx.createRadialGradient(0, 0, 6, 0, 0, 185);
  g.addColorStop(0, 'rgba(255,190,82,0.88)');
  g.addColorStop(0.2, 'rgba(16,12,8,0.88)');
  g.addColorStop(0.55, 'rgba(10,12,18,0.34)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, 188, 0, Math.PI * 2);
  ctx.fill();
  for (let i = 0; i < 14; i++) {
    let ang = (i / 14) * Math.PI * 2 + (rng() - 0.5) * 0.28;
    let r = 10;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    for (let seg = 0; seg < 6; seg++) {
      r += 24 + rng() * 18;
      ang += (rng() - 0.5) * 0.25;
      ctx.lineTo(Math.cos(ang) * r, Math.sin(ang) * r);
    }
    ctx.strokeStyle = 'rgba(8,10,16,0.92)';
    ctx.lineWidth = 5.5 - (i % 3);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,176,72,0.65)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }
  ctx.restore();
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createContactShadowTexture() {
  const cv = document.createElement('canvas');
  cv.width = 128;
  cv.height = 128;
  const ctx = cv.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
  g.addColorStop(0, 'rgba(4,6,12,0.68)');
  g.addColorStop(0.55, 'rgba(4,6,12,0.32)');
  g.addColorStop(1, 'rgba(4,6,12,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createStarFlareTexture(coreColor, rayColor) {
  const size = 256;
  const cv = document.createElement('canvas');
  cv.width = size;
  cv.height = size;
  const ctx = cv.getContext('2d');
  const c = size / 2;
  ctx.save();
  ctx.translate(c, c);

  // 柔和发光核心
  const halo = ctx.createRadialGradient(0, 0, 2, 0, 0, 118);
  halo.addColorStop(0, coreColor);
  halo.addColorStop(0.18, rayColor);
  halo.addColorStop(0.5, 'rgba(0,0,0,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, 118, 0, Math.PI * 2);
  ctx.fill();

  // 4 道锐利收尖星芒光束（类魂/只狼弹反星芒质感）
  for (let i = 0; i < 4; i++) {
    ctx.save();
    ctx.rotate((i * Math.PI) / 2);
    const lg = ctx.createLinearGradient(0, 0, 122, 0);
    lg.addColorStop(0, coreColor);
    lg.addColorStop(0.35, rayColor);
    lg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = lg;
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(124, 0);
    ctx.lineTo(0, 10);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// =========================================================================
// 4. 通道 5：Web Audio 四套差异化合成波形 + 拔剑 40–70Hz 低频轰鸣压 BGM 35%
// =========================================================================
class CombatAudio {
  constructor() {
    this.enabled = false;
    this.ctx = null;
    this.master = null;
    this.ambientGain = null;
    this.noiseBuf = null;
  }

  toggle() {
    this.enabled = !this.enabled;
    if (this.enabled) {
      this._ensureInit();
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      if (this.master && this.ctx) this.master.gain.setTargetAtTime(0.68, this.ctx.currentTime, 0.03);
    } else if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.03);
    }
    return this.enabled;
  }

  _ensureInit() {
    if (this.ctx) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    this.ctx = new AudioCtx();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.68;
    this.master.connect(this.ctx.destination);

    const len = this.ctx.sampleRate * 0.6;
    this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = this.noiseBuf.getChannelData(0);
    let s = 1234567;
    for (let i = 0; i < len; i++) {
      s = (s * 16807) % 2147483647;
      data[i] = (s / 2147483647) * 2 - 1;
    }

    const drone = this.ctx.createOscillator();
    drone.type = 'triangle';
    drone.frequency.value = 56;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 145;
    this.ambientGain = this.ctx.createGain();
    this.ambientGain.gain.value = 0.16;
    drone.connect(lp);
    lp.connect(this.ambientGain);
    this.ambientGain.connect(this.master);
    drone.start();
  }

  _duckAmbient(targetRatio, releaseSec) {
    if (!this.ambientGain || !this.ctx) return;
    const t = this.ctx.currentTime;
    this.ambientGain.gain.cancelScheduledValues(t);
    this.ambientGain.gain.setValueAtTime(this.ambientGain.gain.value, t);
    this.ambientGain.gain.linearRampToValueAtTime(0.16 * targetRatio, t + 0.018);
    this.ambientGain.gain.linearRampToValueAtTime(0.16, t + releaseSec);
  }

  play(kind) {
    if (!this.enabled || !this.ctx || !this.master) return;
    const t = this.ctx.currentTime;

    if (kind === 'swing') {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(520, t);
      bp.frequency.exponentialRampToValueAtTime(160, t + 0.17);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.18, t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      src.connect(bp);
      bp.connect(g);
      g.connect(this.master);
      src.start(t);
      src.stop(t + 0.19);
      return;
    }

    if (kind === 'cleave' || kind === 'heavyCleave') {
      const heavy = kind === 'heavyCleave';
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(heavy ? 148 : 205, t);
      osc.frequency.exponentialRampToValueAtTime(heavy ? 42 : 66, t + (heavy ? 0.25 : 0.13));
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(heavy ? 580 : 880, t);
      lp.frequency.exponentialRampToValueAtTime(130, t + 0.22);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(heavy ? 0.42 : 0.27, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + (heavy ? 0.28 : 0.15));
      osc.connect(lp);
      lp.connect(g);
      g.connect(this.master);
      osc.start(t);
      osc.stop(t + 0.3);

      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = heavy ? 1050 : 1550;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(heavy ? 0.26 : 0.16, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      src.connect(hp);
      hp.connect(ng);
      ng.connect(this.master);
      src.start(t);
      src.stop(t + 0.16);
      if (heavy) this._duckAmbient(0.55, 0.28);
      return;
    }

    if (kind === 'halfblock') {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(185, t);
      osc.frequency.exponentialRampToValueAtTime(76, t + 0.18);
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 460;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.45, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
      osc.connect(lp);
      lp.connect(g);
      g.connect(this.master);
      osc.start(t);
      osc.stop(t + 0.22);
      this._duckAmbient(0.62, 0.22);
      return;
    }

    if (kind === 'deflect') {
      const slide = this.ctx.createOscillator();
      slide.type = 'sawtooth';
      slide.frequency.setValueAtTime(920, t);
      slide.frequency.exponentialRampToValueAtTime(1640, t + 0.14);
      const sbp = this.ctx.createBiquadFilter();
      sbp.type = 'bandpass';
      sbp.frequency.value = 1800;
      sbp.Q.value = 4.5;
      const sg = this.ctx.createGain();
      sg.gain.setValueAtTime(0.24, t);
      sg.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      slide.connect(sbp);
      sbp.connect(sg);
      sg.connect(this.master);
      slide.start(t);
      slide.stop(t + 0.24);

      [1320, 2140, 3290].forEach((freq, idx) => {
        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t);
        osc.frequency.exponentialRampToValueAtTime(freq * 0.985, t + 0.52);
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.25 / (idx + 1), t);
        g.gain.exponentialRampToValueAtTime(0.0008, t + 0.52 - idx * 0.09);
        osc.connect(g);
        g.connect(this.master);
        osc.start(t);
        osc.stop(t + 0.54);
      });
      this._duckAmbient(0.42, 0.34);
      return;
    }

    if (kind === 'riposteImpale') {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(280, t);
      osc.frequency.exponentialRampToValueAtTime(62, t + 0.16);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.36, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      osc.connect(g);
      g.connect(this.master);
      osc.start(t);
      osc.stop(t + 0.2);
      return;
    }

    if (kind === 'riposteExtract') {
      const sub = this.ctx.createOscillator();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(70, t);
      sub.frequency.exponentialRampToValueAtTime(40, t + 0.38);
      const sg = this.ctx.createGain();
      sg.gain.setValueAtTime(0.62, t);
      sg.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
      sub.connect(sg);
      sg.connect(this.master);
      sub.start(t);
      sub.stop(t + 0.44);
      this._duckAmbient(0.65, 0.48);
      return;
    }

    if (kind === 'dodge') {
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(440, t);
      osc.frequency.exponentialRampToValueAtTime(840, t + 0.13);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.14, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      osc.connect(g);
      g.connect(this.master);
      osc.start(t);
      osc.stop(t + 0.15);
    }
  }
}

// =========================================================================
// 5. 哥特圣殿 CC0 GLB 舞台（Arch×4 / Candelabrum_tall×4 / Banner×4 / 法线石砖）
// =========================================================================
function placeGroundedGlb(srcModel, targetHeight, tintHex = null, metalness = null, roughness = null) {
  if (!srcModel) return null;
  const wrapper = new THREE.Group();
  const clone = srcModel.clone(true);
  clone.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(clone);
  const size = new THREE.Vector3();
  box.getSize(size);
  const scale = targetHeight / Math.max(size.y, 0.001);
  clone.scale.multiplyScalar(scale);
  clone.updateMatrixWorld(true);

  const box2 = new THREE.Box3().setFromObject(clone);
  const center2 = new THREE.Vector3();
  box2.getCenter(center2);
  clone.position.set(-center2.x, -box2.min.y, -center2.z);

  clone.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true;
    o.receiveShadow = true;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const next = mats.map((m) => {
      const c = m ? m.clone() : new THREE.MeshStandardMaterial();
      if (tintHex !== null && c.color) c.color.setHex(tintHex);
      if (metalness !== null && 'metalness' in c) c.metalness = metalness;
      if (roughness !== null && 'roughness' in c) c.roughness = roughness;
      if ('envMapIntensity' in c) c.envMapIntensity = 1.25;
      return c;
    });
    o.material = Array.isArray(o.material) ? next : next[0];
  });

  wrapper.add(clone);
  return wrapper;
}

function buildGothicCathedralStage(scene, assets) {
  scene.background = new THREE.Color(0x0c101d);
  scene.fog = new THREE.FogExp2(0x0d1222, 0.024);

  // 冷暖双侧轮廓光 + 圣光顶灯（适配 Three.js 物理光照强度 + PMREM 环境反射）
  const hemi = new THREE.HemisphereLight(0x9ab8ff, 0x2c201a, 1.15);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight(0xffe1b5, 2.55);
  keyLight.position.set(6.5, 13.5, 7.5);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.near = 2;
  keyLight.shadow.camera.far = 32;
  const d = 10.5;
  keyLight.shadow.camera.left = -d;
  keyLight.shadow.camera.right = d;
  keyLight.shadow.camera.top = d;
  keyLight.shadow.camera.bottom = -d;
  keyLight.shadow.bias = -0.0005;
  scene.add(keyLight);

  const coolRim = new THREE.DirectionalLight(0x66b8ff, 1.55);
  coolRim.position.set(-8.5, 6.5, -7.5);
  scene.add(coolRim);

  const warmRim = new THREE.DirectionalLight(0xff8e42, 0.95);
  warmRim.position.set(8.0, 4.2, -6.5);
  scene.add(warmRim);

  // 通道 1 局部受击侧光 + 技能点光
  const hitRimLight = new THREE.PointLight(0xffd27d, 0, 8.5, 1.4);
  scene.add(hitRimLight);

  const fxLight = new THREE.PointLight(0xffb454, 0, 12, 1.4);
  scene.add(fxLight);

  // 带法线纹理的哥特棋盘石砖圆台
  const { map: floorMap, normalMap: floorNormal } = createFloorTextures();
  const floor = new THREE.Mesh(
    new THREE.CylinderGeometry(14.5, 15.2, 0.6, 48),
    new THREE.MeshStandardMaterial({
      map: floorMap,
      normalMap: floorNormal,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughness: 0.68,
      metalness: 0.18,
      envMapIntensity: 1.15,
    })
  );
  floor.position.y = -0.3;
  floor.receiveShadow = true;
  scene.add(floor);

  const arenaRing = new THREE.Mesh(
    new THREE.TorusGeometry(ARENA_RADIUS + 0.15, 0.13, 12, 64),
    new THREE.MeshStandardMaterial({ color: 0x8b7246, roughness: 0.36, metalness: 0.78 })
  );
  arenaRing.rotation.x = Math.PI / 2;
  arenaRing.position.y = 0.03;
  scene.add(arenaRing);

  const sanctumDisc = new THREE.Mesh(
    new THREE.PlaneGeometry(6.8, 6.8),
    new THREE.MeshBasicMaterial({
      map: createRuneCircleTexture('#f4c867', 'rgba(244,200,103,0.16)'),
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  sanctumDisc.rotation.x = -Math.PI / 2;
  sanctumDisc.position.y = 0.014;
  scene.add(sanctumDisc);

  let glbPropCount = 0;

  // 1) Arch.glb × 4 环形哥特石拱回廊
  const archAngles = [-Math.PI * 0.76, -Math.PI * 0.26, Math.PI * 0.26, Math.PI * 0.76];
  for (const ang of archAngles) {
    const arch = placeGroundedGlb(assets.models.Arch, 6.4, 0x6f7a92, 0.12, 0.82);
    if (arch) {
      const r = 8.9;
      arch.position.set(Math.sin(ang) * r, 0, Math.cos(ang) * r);
      arch.lookAt(0, 0, 0);
      scene.add(arch);
      glbPropCount++;
    }
  }

  // 2) Banner.glb × 4 哥特纹章战旗
  const bannerAngles = [-Math.PI * 0.92, -Math.PI * 0.52, Math.PI * 0.52, Math.PI * 0.92];
  for (const ang of bannerAngles) {
    const banner = placeGroundedGlb(assets.models.Banner, 3.6, 0x9c2034, 0.18, 0.72);
    if (banner) {
      const r = 8.3;
      banner.position.set(Math.sin(ang) * r, 0, Math.cos(ang) * r);
      banner.lookAt(0, 0, 0);
      scene.add(banner);
      glbPropCount++;
    }
  }

  // 3) Candelabrum_tall.glb × 4 摇曳暖火点光源高烛台
  const torches = [];
  const candCoords = [
    [-4.8, -3.5],
    [4.8, -3.5],
    [-5.4, 2.8],
    [5.4, 2.8],
  ];
  candCoords.forEach(([cx, cz], idx) => {
    const cand = placeGroundedGlb(assets.models.Candelabrum_tall, 2.15, 0xb89658, 0.78, 0.34);
    const holder = new THREE.Group();
    holder.position.set(cx, 0, cz);
    if (cand) {
      holder.add(cand);
      glbPropCount++;
    }

    // 三簇精巧摇曳烛火（对齐高烛台三分支）+ 暖橙点光源
    const flameGroup = new THREE.Group();
    flameGroup.position.y = 2.16;
    const candleOffsets = [
      [0, 0.08, 0, 1.0],
      [-0.22, -0.02, 0.04, 0.78],
      [0.22, -0.02, -0.04, 0.78],
    ];
    candleOffsets.forEach(([ox, oy, oz, sc]) => {
      const fo = new THREE.Mesh(
        new THREE.ConeGeometry(0.068 * sc, 0.24 * sc, 7),
        new THREE.MeshBasicMaterial({
          color: 0xff8628,
          transparent: true,
          opacity: 0.9,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      fo.position.set(ox, oy, oz);
      flameGroup.add(fo);

      const fi = new THREE.Mesh(
        new THREE.ConeGeometry(0.034 * sc, 0.14 * sc, 6),
        new THREE.MeshBasicMaterial({
          color: 0xfff5be,
          transparent: true,
          opacity: 0.96,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      fi.position.set(ox, oy - 0.02, oz);
      flameGroup.add(fi);
    });
    holder.add(flameGroup);

    const light = new THREE.PointLight(0xff923c, 11.5, 15, 1.5);
    light.position.y = 2.45;
    holder.add(light);

    scene.add(holder);
    torches.push({ light, flameOuter: flameGroup, flameInner: flameGroup, phase: idx * 1.9 + 0.4 });
  });

  // 4) Rock1/Rock2.glb 圣殿碎石点缀
  const rng = createRng(9931);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.18;
    const rad = 7.4 + rng() * 2.5;
    const rockSrc = i % 2 === 0 ? assets.models.Rock1 : assets.models.Rock2;
    const rock = placeGroundedGlb(rockSrc, 0.42 + rng() * 0.45, 0x4b5368, 0.1, 0.88);
    if (rock) {
      rock.position.set(Math.cos(a) * rad, 0, Math.sin(a) * rad);
      rock.rotation.y = rng() * Math.PI * 2;
      scene.add(rock);
      glbPropCount++;
    }
  }

  // 斜射哥特圣光柱 + 漂浮尘埃微粒
  const rayMat = new THREE.MeshBasicMaterial({
    color: 0x9cd2ff,
    transparent: true,
    opacity: 0.048,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  for (let r = 0; r < 3; r++) {
    const ray = new THREE.Mesh(new THREE.ConeGeometry(2.4, 14, 16, 1, true), rayMat);
    ray.position.set(-2.2 + r * 2.4, 5.2, -3.4 - r * 1.2);
    ray.rotation.set(0.24, 0, -0.2);
    scene.add(ray);
  }

  const moteCount = 65;
  const motePositions = new Float32Array(moteCount * 3);
  for (let i = 0; i < moteCount; i++) {
    motePositions[i * 3] = (rng() - 0.5) * 16;
    motePositions[i * 3 + 1] = 0.4 + rng() * 7.5;
    motePositions[i * 3 + 2] = (rng() - 0.5) * 16;
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePositions, 3));
  const motes = new THREE.Points(
    moteGeo,
    new THREE.PointsMaterial({
      color: 0xffd78c,
      size: 0.095,
      transparent: true,
      opacity: 0.52,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  scene.add(motes);

  return { torches, hitRimLight, fxLight, sanctumDisc, motes, motePositions, glbPropCount };
}

// =========================================================================
// 6. 粒子碎石/十字偏斜火花/裂地贴花/飘字池
// =========================================================================
function createVfxPools(scene, rng) {
  const sparks = [];
  const sparkGeo = new THREE.OctahedronGeometry(0.088, 0);
  for (let i = 0; i < 150; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffd26b,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(sparkGeo, mat);
    mesh.visible = false;
    scene.add(mesh);
    sparks.push({ mesh, mat, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.5, gravity: 14, baseScale: 1, stretch: 1 });
  }
  let sIdx = 0;

  const rings = [];
  const ringGeo = new THREE.TorusGeometry(1.0, 0.042, 8, 36);
  for (let i = 0; i < 12; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffe478,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(ringGeo, mat);
    mesh.visible = false;
    scene.add(mesh);
    rings.push({ mesh, mat, life: 0, maxLife: 0.4, maxRadius: 3.0 });
  }
  let rIdx = 0;

  // 金白十字偏斜星芒光晕（⑤ 45° 斜剑偏斜专属锐利镜头光晕）
  const cfMat = new THREE.MeshBasicMaterial({
    map: createStarFlareTexture('rgba(255,255,240,1)', 'rgba(255,220,110,0.85)'),
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const crossFlash = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 3.2), cfMat);
  crossFlash.visible = false;
  scene.add(crossFlash);
  let crossFlashLife = 0;

  const crackMat = new THREE.MeshBasicMaterial({
    map: createCrackDecalTexture(),
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const crackMesh = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 4.2), crackMat);
  crackMesh.rotation.x = -Math.PI / 2;
  crackMesh.position.y = 0.026;
  crackMesh.visible = false;
  scene.add(crackMesh);
  let crackLife = 0;

  return {
    burstSparks(point, count, colorHex, speed = 7.5, spreadY = 5.0, scale = 1.0, dirBias = null, stretch = 1.0) {
      for (let i = 0; i < count; i++) {
        const sp = sparks[sIdx];
        sIdx = (sIdx + 1) % sparks.length;
        const a = rng() * Math.PI * 2;
        const spd = speed * (0.45 + rng() * 0.9);
        sp.mesh.position.set(
          point.x + (rng() - 0.5) * 0.22,
          Math.max(0.08, point.y + (rng() - 0.5) * 0.22),
          point.z + (rng() - 0.5) * 0.22
        );
        if (dirBias) {
          sp.vx = dirBias.x * spd + (rng() - 0.5) * speed * 0.5;
          sp.vy = dirBias.y * spd + (rng() - 0.2) * spreadY;
          sp.vz = dirBias.z * spd + (rng() - 0.5) * speed * 0.5;
        } else {
          sp.vx = Math.cos(a) * spd;
          sp.vy = 1.2 + rng() * spreadY;
          sp.vz = Math.sin(a) * spd;
        }
        sp.life = 0.3 + rng() * 0.36;
        sp.maxLife = sp.life;
        sp.gravity = stretch > 1.5 ? 7.5 : 14.0;
        sp.baseScale = scale * (0.65 + rng() * 0.9);
        sp.stretch = stretch;
        sp.mat.color.setHex(colorHex);
        sp.mat.opacity = 1;
        sp.mesh.visible = true;
      }
    },
    spawnDust(point, count) {
      for (let i = 0; i < count; i++) {
        const sp = sparks[sIdx];
        sIdx = (sIdx + 1) % sparks.length;
        const a = rng() * Math.PI * 2;
        sp.mesh.position.set(point.x + (rng() - 0.5) * 0.18, 0.08, point.z + (rng() - 0.5) * 0.18);
        sp.vx = Math.cos(a) * (0.7 + rng() * 1.3);
        sp.vy = 0.55 + rng() * 1.05;
        sp.vz = Math.sin(a) * (0.7 + rng() * 1.3);
        sp.life = 0.36 + rng() * 0.22;
        sp.maxLife = sp.life;
        sp.gravity = 1.1;
        sp.baseScale = 1.6 + rng() * 0.85;
        sp.stretch = 1.0;
        sp.mat.color.setHex(0xd4deee);
        sp.mat.opacity = 0.52;
        sp.mesh.visible = true;
      }
    },
    spawnRing(point, colorHex, maxRadius = 3.2, rotX = Math.PI / 2, rotY = 0, maxLife = 0.4) {
      const r = rings[rIdx];
      rIdx = (rIdx + 1) % rings.length;
      r.mesh.position.copy(point);
      r.mesh.rotation.set(rotX, rotY, 0);
      r.maxRadius = maxRadius;
      r.life = maxLife;
      r.maxLife = maxLife;
      r.mat.color.setHex(colorHex);
      r.mat.opacity = 0.85;
      r.mesh.scale.setScalar(0.25);
      r.mesh.visible = true;
    },
    spawnCrossFlash(point, camera) {
      crossFlash.position.copy(point);
      if (camera) crossFlash.lookAt(camera.position);
      crossFlash.rotateZ(Math.PI / 4);
      crossFlash.scale.setScalar(0.5);
      crossFlash.visible = true;
      cfMat.opacity = 1;
      crossFlashLife = 0.26;
    },
    spawnGroundCrack(point) {
      crackMesh.position.set(point.x, 0.026, point.z);
      crackMesh.rotation.z = rng() * Math.PI * 2;
      crackMesh.visible = true;
      crackMat.opacity = 0.94;
      crackLife = 2.6;
    },
    update(dt) {
      for (let i = 0; i < sparks.length; i++) {
        const sp = sparks[i];
        if (sp.life <= 0) continue;
        sp.life -= dt;
        if (sp.life <= 0) {
          sp.mesh.visible = false;
          continue;
        }
        sp.vy -= sp.gravity * dt;
        sp.mesh.position.x += sp.vx * dt;
        sp.mesh.position.y += sp.vy * dt;
        sp.mesh.position.z += sp.vz * dt;
        if (sp.mesh.position.y < 0.06) {
          sp.mesh.position.y = 0.06;
          sp.vy *= -0.4;
          sp.vx *= 0.72;
          sp.vz *= 0.72;
        }
        sp.mesh.rotation.x += dt * 8;
        sp.mesh.rotation.y += dt * 6;
        const ratio = sp.life / sp.maxLife;
        sp.mat.opacity = ratio;
        const s = sp.baseScale * (0.35 + ratio * 0.8);
        sp.mesh.scale.set(s, s * sp.stretch, s);
      }
      for (let i = 0; i < rings.length; i++) {
        const r = rings[i];
        if (r.life <= 0) continue;
        r.life -= dt;
        if (r.life <= 0) {
          r.mesh.visible = false;
          continue;
        }
        const t = 1 - r.life / r.maxLife;
        r.mesh.scale.setScalar(0.25 + easeOutCubic(t) * r.maxRadius);
        r.mat.opacity = (1 - t) * 0.85;
      }
      if (crossFlashLife > 0) {
        crossFlashLife = Math.max(0, crossFlashLife - dt);
        const u = 1 - crossFlashLife / 0.26;
        crossFlash.scale.setScalar(0.5 + easeOutCubic(u) * 1.15);
        cfMat.opacity = Math.max(0, 1 - u);
        if (crossFlashLife <= 0) crossFlash.visible = false;
      }
      if (crackLife > 0) {
        crackLife = Math.max(0, crackLife - dt);
        crackMat.opacity = clamp(crackLife / 1.2, 0, 0.94);
        if (crackLife <= 0) crackMesh.visible = false;
      }
    },
    clear() {
      sparks.forEach((sp) => { sp.life = 0; sp.mesh.visible = false; });
      rings.forEach((r) => { r.life = 0; r.mesh.visible = false; });
      crossFlashLife = 0;
      crossFlash.visible = false;
      crackLife = 0;
      crackMesh.visible = false;
    },
  };
}

class DamageNumberPool {
  constructor(containerEl) {
    this.pool = [];
    this.cursor = 0;
    this.tmp = new THREE.Vector3();
    for (let i = 0; i < 24; i++) {
      const el = document.createElement('div');
      el.className = 'dmg-num normal';
      containerEl.appendChild(el);
      this.pool.push({ el, worldPos: new THREE.Vector3(), vy: 1.4, life: 0, maxLife: 0.95 });
    }
  }
  spawn(worldPos, text, cssClass = 'normal', maxLife = 0.9) {
    const it = this.pool[this.cursor];
    this.cursor = (this.cursor + 1) % this.pool.length;
    it.worldPos.copy(worldPos);
    it.vy = cssClass === 'crit' ? 1.45 : 1.25;
    it.life = maxLife;
    it.maxLife = maxLife;
    it.el.textContent = text;
    it.el.className = `dmg-num ${cssClass}`;
    it.el.style.display = 'block';
    it.el.style.opacity = '1';
  }
  update(dt, camera, w, h) {
    for (let i = 0; i < this.pool.length; i++) {
      const it = this.pool[i];
      if (it.life <= 0) continue;
      it.life -= dt;
      if (it.life <= 0) {
        it.el.style.display = 'none';
        continue;
      }
      it.worldPos.y += it.vy * dt;
      it.vy *= Math.pow(0.3, dt);
      this.tmp.copy(it.worldPos).project(camera);
      if (this.tmp.z > 1) {
        it.el.style.display = 'none';
        continue;
      }
      const sx = (this.tmp.x * 0.5 + 0.5) * w;
      const sy = (-this.tmp.y * 0.5 + 0.5) * h;
      const p = 1 - it.life / it.maxLife;
      const sc = p < 0.14 ? 0.72 + (p / 0.14) * 0.45 : 1.17 - (p - 0.14) * 0.25;
      const alpha = p > 0.66 ? Math.max(0, 1 - (p - 0.66) / 0.34) : 1;
      it.el.style.opacity = alpha.toFixed(3);
      it.el.style.transform = `translate3d(${sx.toFixed(1)}px,${sy.toFixed(1)}px,0) translate(-50%,-50%) scale(${sc.toFixed(2)})`;
    }
  }
  clear() {
    this.pool.forEach((it) => { it.life = 0; it.el.style.display = 'none'; });
  }
}

// =========================================================================
// 7. 七通道 FeedbackDirector（驱动真实蒙皮 AnimationMixer 顿帧与侧光提亮）
// =========================================================================
class FeedbackDirector {
  constructor(audio, playerFighter, enemyFighter, hitRimLight, fxLight) {
    this.audio = audio;
    this.playerFighter = playerFighter;
    this.enemyFighter = enemyFighter;
    this.hitRimLight = hitRimLight;
    this.fxLight = fxLight;
    this.reset();
  }

  reset() {
    this.simTime = 0;
    this.hitstopRemaining = 0;
    this.hitstopHistory = [];
    this.flashTimestamps = [];
    this.trauma = 0;
    this.pitchKickDeg = 0;
    this.shakePitchDeg = 0;
    this.shakeYawDeg = 0;
    this.fovPulse = 0;
    this.cinematicZoom = 0;
    this.cinematicRollDeg = 0;
    this.rimTimer = 0;
    this.rimHex = 0xffd27d;
    this.fxLightTimer = 0;
    this.pendingImpulses = [];
    this.inputBuffer = [];
    this.bufferHits = 0;
    this.lastCallout = { main: '', sub: '', timer: 0 };
    this.hitRimLight.intensity = 0;
    this.fxLight.intensity = 0;
    this.enemyFighter.setRimFlash(0x000000, 0);
    this.playerFighter.runner.setHitstop(false);
    this.enemyFighter.runner.setHitstop(false);
  }

  pushInput(action) {
    this.inputBuffer.push({ action, timeMs: this.simTime * 1000 });
    if (this.inputBuffer.length > 6) this.inputBuffer.shift();
  }

  consumeInput(allowed) {
    const nowMs = this.simTime * 1000;
    this.inputBuffer = this.inputBuffer.filter((it) => nowMs - it.timeMs <= INPUT_BUFFER_MS);
    for (let i = 0; i < this.inputBuffer.length; i++) {
      if (allowed.includes(this.inputBuffer[i].action)) {
        const picked = this.inputBuffer.splice(i, 1)[0];
        if (nowMs - picked.timeMs >= 8) this.bufferHits += 1;
        return picked.action;
      }
    }
    return null;
  }

  requestHitstop(frames) {
    const reqMs = frames * FRAME_DT * 1000;
    this._prune();
    const availMs = Math.max(0, HITSTOP_BUDGET_MS_PER_SEC - this.getHitstopBudgetUsedMs());
    const grantedMs = Math.min(reqMs, availMs);
    if (grantedMs > 4) {
      const sec = grantedMs / 1000;
      if (sec > this.hitstopRemaining) this.hitstopRemaining = sec;
      this.hitstopHistory.push({ t: this.simTime, ms: grantedMs });
    }
    return grantedMs;
  }

  getHitstopBudgetUsedMs() {
    let sum = 0;
    for (let i = 0; i < this.hitstopHistory.length; i++) sum += this.hitstopHistory[i].ms;
    return Math.min(HITSTOP_BUDGET_MS_PER_SEC, sum);
  }

  triggerEnemyRim(hitPoint, colorHex) {
    this._prune();
    this.rimHex = colorHex;
    if (this.flashTimestamps.length < FLASH_LIMIT_PER_SEC) {
      this.flashTimestamps.push(this.simTime);
      this.rimTimer = 0.16;
      this.hitRimLight.color.setHex(colorHex);
      this.hitRimLight.position.set(hitPoint.x + 1.1, Math.max(1.2, hitPoint.y + 0.4), hitPoint.z + 1.1);
      this.hitRimLight.intensity = 14.0;
    } else {
      this.rimTimer = Math.max(this.rimTimer, 0.08);
      this.hitRimLight.intensity = Math.min(this.hitRimLight.intensity, 4.0);
    }
  }

  triggerFxLight(point, colorHex, intensity = 16.0, duration = 0.24) {
    this.fxLight.color.setHex(colorHex);
    this.fxLight.position.set(point.x, Math.max(0.8, point.y), point.z);
    this.fxLight.intensity = intensity;
    this.fxLightTimer = duration;
  }

  addTrauma(amount, fovKick = 0, pitchKick = 0) {
    this.trauma = clamp(this.trauma + amount, 0, 1);
    if (fovKick > this.fovPulse) this.fovPulse = fovKick;
    if (Math.abs(pitchKick) > Math.abs(this.pitchKickDeg)) this.pitchKickDeg = pitchKick;
  }

  queuePostHitstop(fn) {
    if (this.hitstopRemaining > 0.001) this.pendingImpulses.push(fn);
    else fn();
  }

  callout(main, sub, duration = 1.45) {
    this.lastCallout.main = main;
    this.lastCallout.sub = sub;
    this.lastCallout.timer = duration;
  }

  _prune() {
    const cut = this.simTime - 1.0;
    while (this.hitstopHistory.length && this.hitstopHistory[0].t < cut) this.hitstopHistory.shift();
    while (this.flashTimestamps.length && this.flashTimestamps[0] < cut) this.flashTimestamps.shift();
  }

  stepRealTime(dt) {
    this.simTime += dt;
    this._prune();
    const nowMs = this.simTime * 1000;
    this.inputBuffer = this.inputBuffer.filter((it) => nowMs - it.timeMs <= INPUT_BUFFER_MS);

    const wasFrozen = this.hitstopRemaining > 0;
    if (this.hitstopRemaining > 0) this.hitstopRemaining = Math.max(0, this.hitstopRemaining - dt);
    const isFrozen = this.hitstopRemaining > 0;

    // 骨骼顶点级真实顿帧（mixer.timeScale = 0.02）
    this.playerFighter.runner.setHitstop(isFrozen);
    this.enemyFighter.runner.setHitstop(isFrozen);

    if (wasFrozen && !isFrozen && this.pendingImpulses.length > 0) {
      const list = this.pendingImpulses.splice(0);
      for (let i = 0; i < list.length; i++) list[i]();
    }

    this.trauma = Math.max(0, this.trauma - dt * 2.2);
    const shake = this.trauma * this.trauma;
    const n1 = Math.sin(this.simTime * 54.0) * 0.65 + Math.cos(this.simTime * 87.3) * 0.35;
    const n2 = Math.cos(this.simTime * 48.7) * 0.65 + Math.sin(this.simTime * 79.1) * 0.35;
    this.pitchKickDeg *= Math.pow(0.03, dt);
    this.shakePitchDeg = shake * 2.6 * n1 + this.pitchKickDeg;
    this.shakeYawDeg = shake * 3.1 * n2;
    this.fovPulse = Math.max(0, this.fovPulse - dt * 8.0);

    if (this.rimTimer > 0) {
      this.rimTimer = Math.max(0, this.rimTimer - dt);
      const k = this.rimTimer / 0.16;
      this.hitRimLight.intensity = k * 14.0;
      this.enemyFighter.setRimFlash(this.rimHex, k * 0.28);
    } else {
      this.hitRimLight.intensity = 0;
      this.enemyFighter.setRimFlash(0x000000, 0);
    }

    if (this.fxLightTimer > 0) {
      this.fxLightTimer = Math.max(0, this.fxLightTimer - dt);
      this.fxLight.intensity = Math.max(0, this.fxLight.intensity * Math.pow(0.05, dt));
    } else {
      this.fxLight.intensity = 0;
    }

    if (this.lastCallout.timer > 0) this.lastCallout.timer = Math.max(0, this.lastCallout.timer - dt);
    return isFrozen;
  }
}

// =========================================================================
// 8. 剑与魔法真蒙皮 3D 动作实验室主类
// =========================================================================
class FantasySkinnedActionLab {
  constructor() {
    const params = new URLSearchParams(window.location.search);
    this.isAutoSceneParam = params.get('autoscene') === '1';

    this.canvas = document.getElementById('glCanvas');
    this.viewportWrap = document.getElementById('viewportWrap');
    this.loadingMask = document.getElementById('loadingMask');
    this.dom = {
      modeBadge: document.getElementById('modeBadge'),
      speedBadge: document.getElementById('speedBadge'),
      bossStateTag: document.getElementById('bossStateTag'),
      bossHpTrail: document.getElementById('bossHpTrail'),
      bossHpFill: document.getElementById('bossHpFill'),
      bossHpText: document.getElementById('bossHpText'),
      bossPoiseFill: document.getElementById('bossPoiseFill'),
      bossPoiseText: document.getElementById('bossPoiseText'),
      bossStatusPills: document.getElementById('bossStatusPills'),
      playerStyleLabel: document.getElementById('playerStyleLabel'),
      playerHpTrail: document.getElementById('playerHpTrail'),
      playerHpFill: document.getElementById('playerHpFill'),
      playerHpText: document.getElementById('playerHpText'),
      playerStFill: document.getElementById('playerStFill'),
      playerFlags: document.getElementById('playerFlags'),
      calloutBanner: document.getElementById('calloutBanner'),
      calloutMain: document.getElementById('calloutMain'),
      calloutSub: document.getElementById('calloutSub'),
      ikStatusBox: document.getElementById('ikStatusBox'),
      frameActionName: document.getElementById('frameActionName'),
      framePhaseLabel: document.getElementById('framePhaseLabel'),
      frameCounter: document.getElementById('frameCounter'),
      fbStartup: document.getElementById('fbStartup'),
      fbActive: document.getElementById('fbActive'),
      fbRecovery: document.getElementById('fbRecovery'),
      fbSpecial: document.getElementById('fbSpecial'),
      fbCursor: document.getElementById('fbCursor'),
      fpsLabel: document.getElementById('fpsLabel'),
      mHitstop: document.getElementById('mHitstop'),
      mBudget: document.getElementById('mBudget'),
      mTrauma: document.getElementById('mTrauma'),
      mBuffer: document.getElementById('mBuffer'),
      mFlash: document.getElementById('mFlash'),
      mIkState: document.getElementById('mIkState'),
      autoDemoBtn: document.getElementById('autoDemoBtn'),
      sfxToggle: document.getElementById('sfxToggle'),
      themeToggle: document.getElementById('themeToggle'),
      modeDuelBtn: document.getElementById('modeDuelBtn'),
      modeInspectBtn: document.getElementById('modeInspectBtn'),
      slowMoBtn: document.getElementById('slowMoBtn'),
      enchSteelBtn: document.getElementById('enchSteelBtn'),
      enchFireBtn: document.getElementById('enchFireBtn'),
      enchIceBtn: document.getElementById('enchIceBtn'),
    };

    // 预挂载未就绪占位，等 GLB 全部加载并渲染首帧后再置 ready = true
    window.ACTION_DEMO = {
      ready: false,
      loopSec: AUTO_LOOP_DURATION,
      step: () => {},
      getDebugStats: () => ({ ready: false, skinnedMeshCount: 0, clipName: '' }),
    };

    this.rng = createRng(20261205);
    this.audio = new CombatAudio();

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.scene.environment = createStudioEnvMap(this.renderer, 'fantasy');

    this.camera = new THREE.PerspectiveCamera(44, 16 / 9.1, 0.1, 80);
    this.cameraBaseFov = 44;
    this.camPos = new THREE.Vector3(0, 2.8, 6.2);
    this.camLook = new THREE.Vector3(0, 1.15, 0);

    this.orbitYaw = 0;
    this.orbitPitchDeg = 18;
    this.orbitDist = 6.2;
    this.isDraggingOrbit = false;
    this.dragLastX = 0;
    this.dragLastY = 0;

    this.keys = {};
    this.rmbHold = false;
    this.inspectMode = false;
    this.timeScale = 1.0;
    this.autoDemoActive = this.isAutoSceneParam;
    this.autoClock = 0;
    this.autoStepFlags = {};
    this.activeDemoScript = null;
    this._fpsFrames = 0;
    this._fpsTimer = 0;
    this._displayFps = 60;
    this._tmpMid = new THREE.Vector3();
    this._tmpTip = new THREE.Vector3();
  }

  async init() {
    if (showFileProtocolNotice(document.body, 'https://chaojijunquan.github.io/game-dev-guide/demo/action-fantasy-3d.html')) {
      if (this.loadingMask) this.loadingMask.classList.add('hidden');
      return;
    }

    this.assets = await loadCombatAssets('./assets/models');
    this.env = buildGothicCathedralStage(this.scene, this.assets);

    // 1) 主角：圣堂银钢红金重剑骑士（Helmet1 + ShoulderPads + Armor_Metal + 动态红金披风 + 2.2m Claymore）
    this.playerFighter = spawnFighter(this.assets, {
      bodyColor: 0x3b4863,
      bodyMetalness: 0.62,
      bodyRoughness: 0.34,
      accentColor: 0xc8263b,
      helmet: 'Helmet1',
      helmetTint: 0xdbe5f6,
      shoulders: 'ShoulderPads',
      shouldersTint: 0xcad6ec,
      armor: 'Armor_Metal',
      armorTint: 0xd4dfef,
      capeColor: 0x7c1424,
      weapon: 'Claymore',
      weaponLength: 2.15,
      weaponTint: 0xe6eefc,
      scale: 1.0,
      initialClip: 'Sword_Idle',
    });
    this.scene.add(this.playerFighter.root);

    // 主角红金披风底边金饰与金光高韧霸体环
    this.hyperArmorMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.62, 0.76, 1.85, 18, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xffbe3d,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.hyperArmorMesh.position.y = 0.98;
    this.playerFighter.root.add(this.hyperArmorMesh);

    // 2) 对手：黑曜熔火暗黑重剑骑士（Helmet3 + ShoulderPads + Armor_Black + 暗金熔火重剑）
    this.enemyFighter = spawnFighter(this.assets, {
      bodyColor: 0x1b202d,
      bodyMetalness: 0.68,
      bodyRoughness: 0.34,
      accentColor: 0xff3b4e,
      helmet: 'Helmet3',
      helmetTint: 0x2c3242,
      shoulders: 'ShoulderPads',
      shouldersTint: 0x262c3b,
      armor: 'Armor_Black',
      armorTint: 0x202533,
      capeColor: 0x3c0c18,
      weapon: 'Claymore',
      weaponLength: 2.22,
      weaponTint: 0x4b424c,
      weaponEmissive: 0xff3c1f,
      weaponEmissiveIntensity: 0.42,
      scale: 1.06,
      initialClip: 'Sword_Idle',
    });
    this.scene.add(this.enemyFighter.root);

    // 对手胸口处决靶心环 & 危技红光星芒
    this.riposteHalo = new THREE.Mesh(
      new THREE.RingGeometry(0.24, 0.34, 24),
      new THREE.MeshBasicMaterial({
        color: 0xffe872,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.riposteHalo.position.set(0, 1.24, 0.36);
    this.enemyFighter.root.add(this.riposteHalo);

    this.dangerStarMat = new THREE.MeshBasicMaterial({
      map: createStarFlareTexture('rgba(255,235,235,1)', 'rgba(255,48,74,0.88)'),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.dangerStar = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 2.3), this.dangerStarMat);
    this.dangerStar.position.set(0, 2.05, 0.25);
    this.enemyFighter.root.add(this.dangerStar);

    // 双角色脚底柔和阴影盘
    const shadowTex = createContactShadowTexture();
    const makeShadowDisc = () => {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(1.55, 1.55),
        new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.85, depthWrite: false })
      );
      m.rotation.x = -Math.PI / 2;
      m.position.y = 0.018;
      sceneAdd(this.scene, m);
      return m;
    };
    const sceneAdd = (sc, obj) => sc.add(obj);
    this.playerShadow = makeShadowDisc();
    this.enemyShadow = makeShadowDisc();

    // 收集主角 Claymore 材质用于实时火/冰/纯钢附魔
    this.playerWeaponMats = [];
    this.playerFighter.weaponGroup.traverse((o) => {
      if (!o.isMesh) return;
      const ms = Array.isArray(o.material) ? o.material : [o.material];
      ms.forEach((m) => { if (m && m.emissive) this.playerWeaponMats.push(m); });
    });

    // Catmull-Rom 刀光丝带 + 真 3D 蒙皮姿态烘焙残影池
    this.playerRibbon = new SwordTrailRibbon(this.scene, {
      maxSamples: 14,
      subdivisions: 3,
      lifetime: 0.22,
      color: 0xf4d47c,
      tipColor: 0xffffff,
    });
    this.enemyRibbon = new SwordTrailRibbon(this.scene, {
      maxSamples: 14,
      subdivisions: 3,
      lifetime: 0.22,
      color: 0xff3b4e,
      tipColor: 0xffc088,
    });
    this.ghostPool = new GhostAfterimagePool(this.scene, 10);
    this.vfx = createVfxPools(this.scene, this.rng);
    this.dmgPool = new DamageNumberPool(document.getElementById('dmgPool'));
    this.feedback = new FeedbackDirector(
      this.audio,
      this.playerFighter,
      this.enemyFighter,
      this.env.hitRimLight,
      this.env.fxLight
    );

    this.skinnedMeshCount = (this.playerFighter.skinnedMeshes?.length || 0) + (this.enemyFighter.skinnedMeshes?.length || 0);

    this.resetCombat(this.isAutoSceneParam);
    this._bindUI();
    this._resize();
    window.addEventListener('resize', () => this._resize());

    // 同步首帧渲染并隐藏加载蒙层
    this._syncFighterTransforms(0.016);
    this._updateCamera(0);
    this.renderer.render(this.scene, this.camera);
    this._syncHUD();
    if (this.loadingMask) this.loadingMask.classList.add('hidden');

    // 全部 GLB 加载完且首帧渲染后，正式置 ready = true！
    window.ACTION_DEMO = {
      ready: true,
      loopSec: AUTO_LOOP_DURATION,
      step: (dtSec) => this.deterministicStep(dtSec),
      reset: () => {
        this.resetCombat(true);
        this._syncFighterTransforms(0.016);
        this._updateCamera(0);
        this.renderer.render(this.scene, this.camera);
        this._syncHUD();
      },
      getDebugStats: () => ({
        ready: true,
        skinnedMeshCount: this.skinnedMeshCount,
        glbPropCount: this.env.glbPropCount,
        clipName: this.playerFighter.runner.currentName,
        enemyClipName: this.enemyFighter.runner.currentName,
        autoClock: Number(this.autoClock.toFixed(3)),
        playerState: this.player.state,
        playerAction: this.player.actionDef ? this.player.actionDef.id : this.player.state,
        enemyState: this.enemy.state,
        enemyHp: Math.round(this.enemy.hp),
        enemyPoise: Math.round(this.enemy.poise),
        hitstopMs: Math.round(this.feedback.hitstopRemaining * 1000),
        budgetMs: Math.round(this.feedback.getHitstopBudgetUsedMs()),
        timeScale: this.timeScale,
      }),
    };

    if (!this.isAutoSceneParam) {
      this._lastRaf = performance.now();
      const loop = (now) => {
        const dt = Math.min(0.05, Math.max(0.001, (now - this._lastRaf) / 1000));
        this._lastRaf = now;
        this._fpsFrames++;
        this._fpsTimer += dt;
        if (this._fpsTimer >= 0.4) {
          this._displayFps = Math.round(this._fpsFrames / this._fpsTimer);
          this._fpsFrames = 0;
          this._fpsTimer = 0;
        }
        this._advanceFixed(dt);
        requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
    }
  }

  _resize() {
    const rect = this.viewportWrap.getBoundingClientRect();
    this.vpWidth = Math.max(320, Math.floor(rect.width));
    this.vpHeight = Math.max(240, Math.floor(rect.height));
    this.renderer.setSize(this.vpWidth, this.vpHeight, false);
    this.camera.aspect = this.vpWidth / this.vpHeight;
    this.camera.updateProjectionMatrix();
  }

  resetCombat(autoMode = this.autoDemoActive) {
    this.rng = createRng(20261205);
    this.feedback.reset();
    this.playerRibbon.clear();
    this.enemyRibbon.clear();
    this.ghostPool.clear();
    this.vfx.clear();
    this.dmgPool.clear();

    this.autoDemoActive = !!autoMode;
    this.autoClock = 0;
    this.autoStepFlags = {};
    this.activeDemoScript = null;

    this.player = {
      pos: new THREE.Vector3(-1.35, 0, 0.28),
      facing: Math.atan2(1.35 - -1.35, -0.28 - 0.28),
      spinOffsetY: 0,
      hp: 1000,
      maxHp: 1000,
      hpTrail: 1000,
      hpTrailHold: 0,
      stamina: 100,
      maxStamina: 100,
      enchant: 'steel',
      state: 'idle',
      actionDef: null,
      actionFrame: 0,
      actionTime: 0,
      comboIdx: 0,
      comboResetTimer: 0,
      hitDealt: false,
      stage1Done: false,
      stage2Done: false,
      stage2ClipPlayed: false,
      guardCounterWindow: 0,
      deflectRiposteWindow: 0,
      blockSlideTimer: 0,
      blockSlideDir: new THREE.Vector3(-1, 0, 0),
      blockRecoilTimer: 0,
      dodgeDir: new THREE.Vector3(0, 0, 1),
      dodgedThisUse: false,
      ghostTimer: 0,
      forceHoldBlock: false,
      isMoving: false,
    };

    this.enemy = {
      pos: new THREE.Vector3(1.35, 0, -0.28),
      facing: Math.atan2(-1.35 - 1.35, 0.28 - -0.28),
      hp: 5000,
      maxHp: 5000,
      hpTrail: 5000,
      hpTrailHold: 0,
      poise: 100,
      maxPoise: 100,
      poiseRegenDelay: 0,
      state: 'idle',
      moveDef: null,
      moveFrame: 0,
      moveTime: 0,
      hitDealt: false,
      aiCooldown: 1.1,
      aiPattern: 0,
      deflectedTimer: 0,
      staggerTimer: 0,
      downTimer: 0,
      layToIdleTimer: 0,
      recoilTimer: 0,
      impaledTimer: 0,
      burnStack: 0,
      burnTick: 0,
      frostStack: 0,
      frostTimer: 0,
      _crackDone: false,
    };

    this.playerFighter.runner.play('Sword_Idle', { fade: 0.05, loop: true, forceRestart: true });
    this.enemyFighter.runner.play('Sword_Idle', { fade: 0.05, loop: true, forceRestart: true });
    this.setEnchant('steel', true);
    this._updateModeButtons();
  }

  setEnchant(ench, silent = false) {
    this.player.enchant = ench;
    for (const m of this.playerWeaponMats) {
      if (ench === 'fire') {
        m.emissive.setHex(0xff5214);
        m.emissiveIntensity = 0.85;
      } else if (ench === 'ice') {
        m.emissive.setHex(0x22c8ff);
        m.emissiveIntensity = 0.85;
      } else {
        m.emissive.setHex(0x000000);
        m.emissiveIntensity = 0;
      }
    }
    this.dom.enchSteelBtn.classList.toggle('active', ench === 'steel');
    this.dom.enchFireBtn.classList.toggle('active', ench === 'fire');
    this.dom.enchIceBtn.classList.toggle('active', ench === 'ice');
    if (!silent) {
      const lbl = ench === 'fire' ? '🔥 烈焰大剑附魔' : ench === 'ice' ? '❄️ 霜冻大剑附魔' : '⚔ 回归纯钢本刃';
      this.feedback.callout(lbl, '2.2m 真 3D Claymore 剑刃附魔与刀光丝带已切换', 1.15);
    }
  }

  _updateModeButtons() {
    this.dom.autoDemoBtn.classList.toggle('demo-on', this.autoDemoActive);
    this.dom.autoDemoBtn.textContent = this.autoDemoActive ? '⏸ 停止 6.4s 演武' : '▶ 6.4s 全套剑术演武';
    this.dom.modeDuelBtn.classList.toggle('active', !this.inspectMode);
    this.dom.modeInspectBtn.classList.toggle('active', this.inspectMode);
    this.dom.slowMoBtn.classList.toggle('slow-on', this.timeScale < 0.9);
    this.dom.slowMoBtn.textContent = this.timeScale < 0.9 ? '⏱ 0.35× 慢放中' : '⏱ 0.35× 慢动作';
    this.dom.speedBadge.textContent = this.timeScale < 0.9 ? '0.35× 逐帧慢放' : '1.0× 原速';
    this.dom.modeBadge.textContent = this.isAutoSceneParam
      ? 'GIF 6.4s 录帧 (?autoscene=1)'
      : this.autoDemoActive
        ? '6.4s 剑术演武中'
        : this.inspectMode
          ? '🎬 动作检视台'
          : '⚔ 实战自由对决';
  }

  _bindUI() {
    const exitAuto = () => {
      if (this.autoDemoActive && !this.isAutoSceneParam) {
        this.autoDemoActive = false;
        this._updateModeButtons();
      }
    };

    window.addEventListener('keydown', (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      const k = e.key.toLowerCase();
      if ([' ', 'w', 'a', 's', 'd', 'j', 'k', 'f', 'r', 'l', 'shift'].includes(k)) {
        if (k === ' ') e.preventDefault();
        exitAuto();
        this.activeDemoScript = null;
      }
      this.keys[k] = true;
      if (e.repeat) return;
      if (k === 'j') this.feedback.pushInput('light');
      else if (k === 'k') this.feedback.pushInput('heavy');
      else if (k === 'f') this.feedback.pushInput('deflect');
      else if (k === 'shift') this.feedback.pushInput('quickstep');
      else if (k === ' ') this.feedback.pushInput('roll');
      else if (k === 'r') this.feedback.pushInput('riposte');
    });

    window.addEventListener('keyup', (e) => {
      this.keys[e.key.toLowerCase()] = false;
    });

    this.viewportWrap.addEventListener('contextmenu', (e) => e.preventDefault());
    this.viewportWrap.addEventListener('mousedown', (e) => {
      if (e.button === 0) {
        this.isDraggingOrbit = true;
        this.dragLastX = e.clientX;
        this.dragLastY = e.clientY;
        this.viewportWrap.classList.add('dragging');
      } else if (e.button === 2) {
        exitAuto();
        this.activeDemoScript = null;
        this.rmbHold = true;
      }
    });
    window.addEventListener('mousemove', (e) => {
      if (!this.isDraggingOrbit) return;
      const dx = e.clientX - this.dragLastX;
      const dy = e.clientY - this.dragLastY;
      this.dragLastX = e.clientX;
      this.dragLastY = e.clientY;
      this.orbitYaw -= dx * 0.0085;
      this.orbitPitchDeg = clamp(this.orbitPitchDeg + dy * 0.25, 8, 52);
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) {
        this.isDraggingOrbit = false;
        this.viewportWrap.classList.remove('dragging');
      } else if (e.button === 2) {
        this.rmbHold = false;
      }
    });
    this.viewportWrap.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.orbitDist = clamp(this.orbitDist + Math.sign(e.deltaY) * 0.42, 4.0, 10.8);
    }, { passive: false });

    document.querySelectorAll('#demoGrid .demo-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        exitAuto();
        this.playSingleShowcase(btn.dataset.demo);
        document.querySelectorAll('#demoGrid .demo-btn').forEach((b) => b.classList.toggle('playing', b === btn));
      });
    });

    this.dom.modeDuelBtn.addEventListener('click', () => {
      exitAuto();
      this.inspectMode = false;
      this._updateModeButtons();
    });
    this.dom.modeInspectBtn.addEventListener('click', () => {
      exitAuto();
      this.inspectMode = true;
      this._updateModeButtons();
      this.feedback.callout('🎬 已切至动作检视台', '黑曜骑士待命配合喂招，可配 0.35× 慢放与左键 360° 环绕', 1.4);
    });
    this.dom.slowMoBtn.addEventListener('click', () => {
      this.timeScale = this.timeScale < 0.9 ? 1.0 : 0.35;
      this.playerFighter.runner.setSlowMo(this.timeScale);
      this.enemyFighter.runner.setSlowMo(this.timeScale);
      this._updateModeButtons();
    });
    document.getElementById('resetCamBtn').addEventListener('click', () => {
      this.orbitYaw = 0;
      this.orbitPitchDeg = 18;
      this.orbitDist = 6.2;
    });

    this.dom.enchSteelBtn.addEventListener('click', () => this.setEnchant('steel'));
    this.dom.enchFireBtn.addEventListener('click', () => this.setEnchant('fire'));
    this.dom.enchIceBtn.addEventListener('click', () => this.setEnchant('ice'));

    this.dom.autoDemoBtn.addEventListener('click', () => {
      if (this.isAutoSceneParam) return;
      this.autoDemoActive = !this.autoDemoActive;
      if (this.autoDemoActive) this.resetCombat(true);
      else this._updateModeButtons();
    });
    document.getElementById('resetBtn').addEventListener('click', () => this.resetCombat(this.autoDemoActive));
    this.dom.sfxToggle.addEventListener('click', () => {
      const on = this.audio.toggle();
      this.dom.sfxToggle.classList.toggle('on', on);
      this.dom.sfxToggle.textContent = on ? '🔊 音效: 开' : '🔇 音效: 关';
    });
    this.dom.themeToggle.addEventListener('click', () => {
      const isLight = document.body.classList.toggle('light');
      document.body.classList.toggle('dark', !isLight);
      this.dom.themeToggle.textContent = isLight ? '🌙 深色主题' : '☀ 浅色主题';
    });
  }

  // =========================================================================
  // 9. 8 个一键单播演示与 6.4s 确定性演武剧本
  // =========================================================================
  playSingleShowcase(kind) {
    const p = this.player;
    const e = this.enemy;
    p.pos.set(-1.32, 0, 0.24);
    e.pos.set(1.32, 0, -0.24);
    this._faceTowards(p, e.pos);
    this._faceTowards(e, p.pos);
    p.state = 'idle';
    p.actionDef = null;
    p.spinOffsetY = 0;
    p.forceHoldBlock = false;
    p.blockSlideTimer = 0;
    e.state = 'idle';
    e.moveDef = null;
    e.deflectedTimer = 0;
    e.staggerTimer = 0;
    e.downTimer = 0;
    e.layToIdleTimer = 0;
    e.impaledTimer = 0;
    this.playerRibbon.clear();
    this.enemyRibbon.clear();
    this.enemyFighter.runner.play('Sword_Idle', { fade: 0.08, loop: true });

    this.activeDemoScript = { kind, t: 0, flags: {} };

    if (kind === 'combo3') {
      this._startPlayerMove('zornhau');
      this.feedback.callout('① 大剑三连斩演示', 'Sword_Regular_A / B / C 真实骨骼连斩 + Catmull-Rom 刀光', 1.8);
    } else if (kind === 'overhead') {
      this._startPlayerMove('overhead');
      this.feedback.callout('② 蓄力过顶重劈演示', 'Sword_Heavy_Combo 8–24f 金光霸体 → 7f 重顿帧裂地碎石', 1.8);
    } else if (kind === 'quickstep') {
      this._forceEnemyMove('overhead');
      this.feedback.callout('③A 11f 垫步侧滑演示', 'Slide_Start + 真 3D 蒙皮姿态冷蓝残影极限避开重劈', 1.6);
    } else if (kind === 'roll') {
      this._forceEnemyMove('sweep');
      this.feedback.callout('③B 13f 团身翻滚演示', '真实 Roll 蒙皮翻滚 + 冷蓝残影无伤穿过横扫', 1.6);
    } else if (kind === 'halfblock') {
      p.forceHoldBlock = true;
      p.state = 'block';
      this.playerFighter.runner.play('Sword_Block', { fade: 0.06, loop: true });
      this._forceEnemyMove('cleave');
      this.feedback.callout('④ 持续格挡滑退演示', 'Sword_Block 接重劈 → Hit_Chest 缓冲 + 4f 顿帧双轨火星滑退 0.45m', 1.8);
    } else if (kind === 'deflect') {
      this._forceEnemyMove('sweep');
      this.feedback.callout('⑤ 45° 斜剑偏斜荡刃演示', '快起手 Sword_Regular_A 迎刃 → 6f 十字火花震入敌方大硬直！', 1.8);
    } else if (kind === 'guard_counter') {
      p.forceHoldBlock = true;
      p.state = 'block';
      this.playerFighter.runner.play('Sword_Block', { fade: 0.06, loop: true });
      this._forceEnemyMove('cleave');
      this.feedback.callout('⑥ 360° 格挡防御反击演示', '格挡滑退后借势爆发 Sword_Heavy_Combo 满月回旋重斩 (7f)', 1.8);
    } else if (kind === 'riposte') {
      this._forceEnemyMove('sweep');
      this.feedback.callout('⑦ 两段式贯胸拔剑处决演示', 'Sword_Dash 贯胸 4f 定格 → Sword_Attack 拔剑 10f 终结倒地起身！', 2.2);
    }
  }

  _stepSingleShowcase(dt) {
    const sc = this.activeDemoScript;
    if (!sc) return;
    sc.t += dt;
    const once = (key, at, fn) => {
      if (sc.t >= at && !sc.flags[key]) {
        sc.flags[key] = true;
        fn();
      }
    };

    if (sc.kind === 'combo3') {
      once('hit2', 0.42, () => this._startPlayerMove('unterhau'));
      once('hit3', 0.84, () => this._startPlayerMove('wechselhau'));
      once('end', 1.75, () => { this.activeDemoScript = null; });
    } else if (sc.kind === 'overhead') {
      once('end', 1.35, () => { this.activeDemoScript = null; });
    } else if (sc.kind === 'quickstep') {
      once('qs', 0.36, () => this._startDodge('quickstep', new THREE.Vector3(0.28, 0, 0.96).normalize()));
      once('end', 1.35, () => { this.activeDemoScript = null; });
    } else if (sc.kind === 'roll') {
      once('rl', 0.28, () => this._startDodge('roll', new THREE.Vector3(0.62, 0, 0.78).normalize()));
      once('end', 1.35, () => { this.activeDemoScript = null; });
    } else if (sc.kind === 'halfblock') {
      once('release', 1.25, () => {
        this.player.forceHoldBlock = false;
        this.activeDemoScript = null;
      });
    } else if (sc.kind === 'deflect') {
      once('df', 0.29, () => this._startPlayerMove('deflect'));
      once('end', 1.65, () => { this.activeDemoScript = null; });
    } else if (sc.kind === 'guard_counter') {
      once('gc', 0.56, () => {
        this.player.forceHoldBlock = false;
        this._startPlayerMove('guard_counter');
      });
      once('end', 1.75, () => { this.activeDemoScript = null; });
    } else if (sc.kind === 'riposte') {
      once('df', 0.29, () => this._startPlayerMove('deflect'));
      once('rp', 0.68, () => this._startPlayerMove('riposte'));
      once('end', 2.4, () => { this.activeDemoScript = null; });
    }
  }

  // 6.4s 确定性全 7 招演武循环（供 ?autoscene=1 与 record_gifs.py 录制 96f @ 15fps）
  _driveAutoChoreography(dt) {
    this.autoClock += dt;
    if (this.autoClock >= AUTO_LOOP_DURATION) {
      this.resetCombat(true);
      return;
    }
    const t = this.autoClock;
    const once = (id, at, fn) => {
      if (t >= at && !this.autoStepFlags[id]) {
        this.autoStepFlags[id] = true;
        fn();
      }
    };

    // Act 1: 大剑斜劈 Zornhau → 回身逆撩 Unterhau
    once('act1_a', 0.02, () => {
      this.player.pos.set(-1.28, 0, 0.22);
      this.enemy.pos.set(1.28, 0, -0.22);
      this._faceTowards(this.player, this.enemy.pos);
      this._faceTowards(this.enemy, this.player.pos);
      this._startPlayerMove('zornhau');
      this.feedback.callout('① 圣堂大剑连斩 · Zornhau / Unterhau', '65 骨真实蒙皮骨骼 + Catmull-Rom 刀光丝带', 1.0);
    });
    once('act1_b', 0.44, () => {
      this._faceTowards(this.player, this.enemy.pos);
      this._startPlayerMove('unterhau');
    });

    // Act 2: 黑曜重劈 → 主角 11f 垫步侧滑（Slide_Start + 真蒙皮冷蓝残影）
    once('act2_e', 1.02, () => {
      this.player.pos.set(-1.38, 0, 0.24);
      this.enemy.pos.set(1.38, 0, -0.24);
      this._faceTowards(this.player, this.enemy.pos);
      this._forceEnemyMove('overhead');
    });
    once('act2_q', 1.38, () => {
      this._startDodge('quickstep', new THREE.Vector3(0.32, 0, 0.94).normalize());
    });

    // Act 3: 持续格挡（Sword_Block 接重劈滑退 0.45m）→ 360° 满月防御反击
    once('act3_b', 2.02, () => {
      this.player.pos.set(-1.28, 0, 0.22);
      this.enemy.pos.set(1.28, 0, -0.22);
      this._faceTowards(this.player, this.enemy.pos);
      this.player.forceHoldBlock = true;
      this.player.state = 'block';
      this.playerFighter.runner.play('Sword_Block', { fade: 0.05, loop: true });
      this._forceEnemyMove('cleave');
    });
    once('act3_gc', 2.58, () => {
      this.player.forceHoldBlock = false;
      this._startPlayerMove('guard_counter');
    });

    // Act 4: 黑曜横扫 → 45° 斜剑精准偏斜（6f 顿帧 + 金白十字火花 + 震入敌方大硬直）
    once('act4_e', 3.42, () => {
      this.player.pos.set(-1.32, 0, 0.22);
      this.enemy.pos.set(1.32, 0, -0.22);
      this._faceTowards(this.player, this.enemy.pos);
      this._forceEnemyMove('sweep');
    });
    once('act4_df', 3.71, () => {
      this._startPlayerMove('deflect');
    });

    // Act 5: 两段式贯胸拔剑致命处决（Sword_Dash 4f ➔ Sword_Attack 10f + 敌方倒地再 LayToIdle 起身）
    once('act5_rp', 4.22, () => {
      this._faceTowards(this.player, this.enemy.pos);
      this._startPlayerMove('riposte');
    });
  }

  deterministicStep(dtSec) {
    const clamped = clamp(Number(dtSec) || FRAME_DT, 0.001, 0.25);
    this._advanceFixed(clamped);
  }

  _advanceFixed(rawDt) {
    const dt = rawDt * (this.isAutoSceneParam ? 1.0 : this.timeScale);
    const steps = Math.max(1, Math.round(rawDt / FRAME_DT));
    const subRawDt = rawDt / steps;
    const subSimDt = dt / steps;

    for (let i = 0; i < steps; i++) {
      this._stepOneTick(subRawDt, subSimDt);
    }
    this._syncFighterTransforms(dt);
    this._updateCamera(rawDt);
    this.renderer.render(this.scene, this.camera);
    this.dmgPool.update(rawDt, this.camera, this.vpWidth || 880, this.vpHeight || 500);
    this._syncHUD();
  }

  _stepOneTick(rawDt, simDt) {
    this._updateEnvironment(simDt);
    const isFrozen = this.feedback.stepRealTime(rawDt);

    // 即使顿帧也推进 AnimationMixer（其内部已置为 0.02× 实现顶点级微颤冻结！）
    this.playerFighter.runner.update(rawDt);
    this.enemyFighter.runner.update(rawDt);

    if (this.autoDemoActive && !isFrozen) {
      this._driveAutoChoreography(simDt);
    } else if (this.activeDemoScript && !isFrozen) {
      this._stepSingleShowcase(simDt);
    }

    if (!isFrozen) {
      this._updatePlayer(simDt);
      this._updateEnemy(simDt);
      this.vfx.update(simDt);
      this.ghostPool.update(simDt);
    }

    this._updateTrailBar(this.enemy, rawDt);
    this._updateTrailBar(this.player, rawDt);
  }

  _updateTrailBar(ent, dt) {
    if (ent.hpTrailHold > 0) ent.hpTrailHold = Math.max(0, ent.hpTrailHold - dt);
    else if (ent.hpTrail > ent.hp) ent.hpTrail = Math.max(ent.hp, ent.hpTrail - ent.maxHp * 0.44 * dt);
    else ent.hpTrail = ent.hp;
  }

  _updateEnvironment(dt) {
    const t = this.feedback.simTime;
    for (let i = 0; i < this.env.torches.length; i++) {
      const tc = this.env.torches[i];
      const fl = 0.86 + Math.sin(t * 11.4 + tc.phase) * 0.1 + Math.cos(t * 19.3 + tc.phase) * 0.06;
      tc.light.intensity = 11.5 * fl;
      tc.flameOuter.scale.set(0.92 + (fl - 0.86), 0.9 + (fl - 0.84) * 1.35, 0.92 + (fl - 0.86));
      tc.flameInner.scale.set(0.95, 0.92 + (fl - 0.84) * 1.15, 0.95);
    }
    this.env.sanctumDisc.rotation.z += dt * 0.05;
    const arr = this.env.motePositions;
    for (let i = 0; i < arr.length; i += 3) {
      arr[i + 1] += dt * 0.28;
      if (arr[i + 1] > 7.8) arr[i + 1] = 0.4;
    }
    this.env.motes.geometry.attributes.position.needsUpdate = true;
  }

  _faceTowards(actor, targetPos) {
    actor.facing = Math.atan2(targetPos.x - actor.pos.x, targetPos.z - actor.pos.z);
  }

  // =========================================================================
  // 10. 主角动作状态机与骨骼剪辑调度
  // =========================================================================
  _updatePlayer(dt) {
    const p = this.player;
    const e = this.enemy;

    p.stamina = Math.min(p.maxStamina, p.stamina + (p.state === 'idle' ? 28 : p.state === 'block' ? 5 : 8) * dt);
    if (p.guardCounterWindow > 0) p.guardCounterWindow = Math.max(0, p.guardCounterWindow - dt);
    if (p.deflectRiposteWindow > 0) p.deflectRiposteWindow = Math.max(0, p.deflectRiposteWindow - dt);
    if (p.comboResetTimer > 0) {
      p.comboResetTimer = Math.max(0, p.comboResetTimer - dt);
      if (p.comboResetTimer === 0) p.comboIdx = 0;
    }

    if (p.blockRecoilTimer > 0) {
      p.blockRecoilTimer = Math.max(0, p.blockRecoilTimer - dt);
      if (p.blockRecoilTimer <= 0 && p.state === 'block') {
        this.playerFighter.runner.play('Sword_Block', { fade: 0.08, loop: true });
      }
    }

    // 格挡受击 0.45m 双轨火星与白烟滑退
    if (p.blockSlideTimer > 0) {
      p.blockSlideTimer = Math.max(0, p.blockSlideTimer - dt);
      const slideSpeed = 2.05 * (p.blockSlideTimer / 0.24);
      p.pos.addScaledVector(p.blockSlideDir, slideSpeed * dt);
      const perpX = -p.blockSlideDir.z * 0.22;
      const perpZ = p.blockSlideDir.x * 0.22;
      const footL = new THREE.Vector3(p.pos.x + perpX, 0.08, p.pos.z + perpZ);
      const footR = new THREE.Vector3(p.pos.x - perpX, 0.08, p.pos.z - perpZ);
      this.vfx.spawnDust(footL, 1);
      this.vfx.spawnDust(footR, 1);
      if (this.rng() > 0.3) {
        this.vfx.burstSparks(footL, 1, 0xffaa44, 2.8, 1.4, 0.55);
        this.vfx.burstSparks(footR, 1, 0xffaa44, 2.8, 1.4, 0.55);
      }
    }

    const wantBlock = p.forceHoldBlock || this.keys.l || this.rmbHold;
    p.isMoving = false;

    if (p.state === 'block') {
      this._faceTowards(p, e.pos);
      if (!this.autoDemoActive && !this.activeDemoScript) {
        const buf = this.feedback.consumeInput(['heavy', 'deflect', 'quickstep', 'roll', 'riposte']);
        if (buf === 'heavy' && p.guardCounterWindow > 0) {
          this._startPlayerMove('guard_counter');
          return;
        }
        if (buf && buf !== 'heavy') {
          this._executePlayerInput(buf);
          return;
        }
      }
      if (!wantBlock && p.blockSlideTimer <= 0) {
        p.state = 'idle';
        this.playerFighter.runner.play('Sword_Idle', { fade: 0.12, loop: true });
      }
    } else if (p.state !== 'idle') {
      p.actionTime += dt;
      p.actionFrame = p.actionTime / FRAME_DT;
      const def = p.actionDef;
      const totalF = def.startup + def.active + def.recovery;

      if (p.state === 'quickstep') {
        const spd = p.actionFrame < 14 ? 7.2 : 1.6;
        p.pos.addScaledVector(p.dodgeDir, spd * dt);
        this._faceTowards(p, e.pos);
        if (p.actionFrame >= def.specialStart && p.actionFrame <= def.specialEnd) {
          p.ghostTimer -= dt;
          if (p.ghostTimer <= 0) {
            this.ghostPool.spawn(this.playerFighter, { color: 0x72e8ff, opacity: 0.58, duration: 0.44 });
            p.ghostTimer = 0.055;
          }
        }
      } else if (p.state === 'roll') {
        const spd = p.actionFrame < 17 ? 6.4 : 1.4;
        p.pos.addScaledVector(p.dodgeDir, spd * dt);
        p.facing = Math.atan2(p.dodgeDir.x, p.dodgeDir.z);
        if (p.actionFrame >= def.specialStart && p.actionFrame <= def.specialEnd) {
          p.ghostTimer -= dt;
          if (p.ghostTimer <= 0) {
            this.ghostPool.spawn(this.playerFighter, { color: 0x62dcff, opacity: 0.54, duration: 0.42 });
            p.ghostTimer = 0.06;
          }
        }
      } else if (p.state === 'deflect') {
        this._faceTowards(p, e.pos);
        if (p.actionFrame < 10 && p.pos.distanceTo(e.pos) > 1.75) {
          p.pos.x += Math.sin(p.facing) * 2.5 * dt;
          p.pos.z += Math.cos(p.facing) * 2.5 * dt;
        }
      } else if (p.state === 'attack') {
        const desired = Math.atan2(e.pos.x - p.pos.x, e.pos.z - p.pos.z);
        if (p.actionFrame < def.startup) {
          p.facing = lerpAngle(p.facing, desired, clamp(dt * 12, 0, 1));
          const lunge = def.id === 'overhead' ? 3.0 : def.id === 'guard_counter' ? 3.4 : 2.1;
          if (p.pos.distanceTo(e.pos) > 2.05) {
            p.pos.x += Math.sin(p.facing) * lunge * dt;
            p.pos.z += Math.cos(p.facing) * lunge * dt;
          }
        }
        if (def.spin360) {
          if (p.actionFrame >= def.startup && p.actionFrame <= def.startup + def.active + 6) {
            const u = clamp((p.actionFrame - def.startup) / (def.active + 6), 0, 1);
            p.spinOffsetY = easeOutCubic(u) * Math.PI * 2;
          } else {
            p.spinOffsetY = 0;
          }
        }
        if (!p.hitDealt && p.actionFrame >= def.startup && p.actionFrame <= def.startup + def.active) {
          this._resolvePlayerStrike(def);
        }
      } else if (p.state === 'riposte') {
        this._faceTowards(p, e.pos);
        const dist = p.pos.distanceTo(e.pos);
        if (p.actionFrame < 14 && dist > 1.78) {
          p.pos.x += Math.sin(p.facing) * 7.2 * dt;
          p.pos.z += Math.cos(p.facing) * 7.2 * dt;
        }
        if (!p.stage1Done && p.actionFrame >= 14) {
          p.stage1Done = true;
          this._resolveRiposteStage1();
        }
        if (!p.stage2ClipPlayed && p.actionFrame >= 32) {
          p.stage2ClipPlayed = true;
          this.playerFighter.runner.play(def.clip2, {
            fade: 0.06,
            loop: false,
            targetDuration: 34 * FRAME_DT,
            forceRestart: true,
          });
        }
        if (!p.stage2Done && p.actionFrame >= 38) {
          p.stage2Done = true;
          this._resolveRiposteStage2();
        }
        if (p.actionFrame >= 38 && p.actionFrame < 48) {
          p.pos.x -= Math.sin(p.facing) * 2.2 * dt;
          p.pos.z -= Math.cos(p.facing) * 2.2 * dt;
        }
      }

      const canCancel = def.cancelAt ? p.actionFrame >= def.cancelAt : p.actionFrame >= totalF - 3;
      if (canCancel && !this.autoDemoActive && !this.activeDemoScript) {
        const buf = this.feedback.consumeInput(['riposte', 'deflect', 'quickstep', 'roll', 'heavy', 'light']);
        if (buf) {
          this._executePlayerInput(buf);
          return;
        }
      }

      if (p.actionFrame >= totalF) {
        p.spinOffsetY = 0;
        p.state = wantBlock ? 'block' : 'idle';
        p.actionDef = null;
        p.actionFrame = 0;
        p.actionTime = 0;
        this.playerFighter.runner.play(wantBlock ? 'Sword_Block' : 'Sword_Idle', { fade: 0.14, loop: true });
      }
    }

    if (p.state === 'idle') {
      if (wantBlock) {
        p.state = 'block';
        this._faceTowards(p, e.pos);
        this.playerFighter.runner.play('Sword_Block', { fade: 0.08, loop: true });
      } else {
        if (!this.autoDemoActive && !this.activeDemoScript) {
          const buf = this.feedback.consumeInput(['riposte', 'deflect', 'quickstep', 'roll', 'heavy', 'light']);
          if (buf) {
            this._executePlayerInput(buf);
            return;
          }
        }
        let mx = 0;
        let mz = 0;
        if (!this.autoDemoActive && !this.activeDemoScript) {
          if (this.keys.w) mz -= 1;
          if (this.keys.s) mz += 1;
          if (this.keys.a) mx -= 1;
          if (this.keys.d) mx += 1;
        }
        const len = Math.hypot(mx, mz);
        if (len > 0.01) {
          p.isMoving = true;
          mx /= len;
          mz /= len;
          p.pos.x += mx * 4.6 * dt;
          p.pos.z += mz * 4.6 * dt;
          p.facing = lerpAngle(p.facing, Math.atan2(mx, mz), clamp(dt * 12, 0, 1));
          this.playerFighter.runner.play('Jog_Fwd_Loop', { fade: 0.14, loop: true });
        } else {
          const desired = Math.atan2(e.pos.x - p.pos.x, e.pos.z - p.pos.z);
          p.facing = lerpAngle(p.facing, desired, clamp(dt * 6, 0, 1));
          this.playerFighter.runner.play('Sword_Idle', { fade: 0.16, loop: true });
        }
      }
    }

    this._clampToArena(p.pos);
    this._separateActors();
  }

  _executePlayerInput(act) {
    const p = this.player;
    const e = this.enemy;
    if (act === 'riposte') {
      if (e.state === 'deflected' || e.state === 'staggered' || p.deflectRiposteWindow > 0) {
        this._startPlayerMove('riposte');
      } else {
        this.feedback.callout('需先偏斜荡刃或破韧', '按 F 45°斜剑偏斜震入大硬直，或点⑦一键演示！', 1.15);
      }
      return;
    }
    if (act === 'quickstep' || act === 'roll') {
      let dx = 0;
      let dz = 0;
      if (this.keys.w) dz -= 1;
      if (this.keys.s) dz += 1;
      if (this.keys.a) dx -= 1;
      if (this.keys.d) dx += 1;
      let dir;
      if (Math.hypot(dx, dz) > 0.01) dir = new THREE.Vector3(dx, 0, dz).normalize();
      else if (act === 'quickstep') dir = new THREE.Vector3(-Math.cos(p.facing), 0, Math.sin(p.facing));
      else dir = new THREE.Vector3(Math.sin(p.facing), 0, Math.cos(p.facing));
      this._startDodge(act, dir);
      return;
    }
    if (act === 'deflect') {
      this._startPlayerMove('deflect');
      return;
    }
    if (act === 'heavy') {
      if (p.guardCounterWindow > 0) {
        p.guardCounterWindow = 0;
        this._startPlayerMove('guard_counter');
      } else {
        this._startPlayerMove('overhead');
      }
      return;
    }
    if (act === 'light') {
      if ((e.state === 'deflected' || e.state === 'staggered') && p.pos.distanceTo(e.pos) < 3.6) {
        this._startPlayerMove('riposte');
        return;
      }
      const seq = ['zornhau', 'unterhau', 'wechselhau'];
      const moveId = seq[p.comboIdx % 3];
      p.comboIdx = (p.comboIdx + 1) % 3;
      p.comboResetTimer = 1.25;
      this._startPlayerMove(moveId);
    }
  }

  _startDodge(kind, dir) {
    const p = this.player;
    const def = PLAYER_MOVES[kind];
    p.state = kind;
    p.actionDef = def;
    p.actionFrame = 0;
    p.actionTime = 0;
    p.spinOffsetY = 0;
    p.dodgeDir.copy(dir);
    p.dodgedThisUse = false;
    p.ghostTimer = 0;
    p.stamina = Math.max(0, p.stamina - (kind === 'quickstep' ? 14 : 18));
    this.playerFighter.runner.play(def.clip, {
      fade: 0.05,
      loop: false,
      targetDuration: (def.startup + def.active + def.recovery) * FRAME_DT,
      forceRestart: true,
    });
    this.audio.play('swing');
  }

  _startPlayerMove(moveId) {
    const p = this.player;
    const def = PLAYER_MOVES[moveId];
    if (!def) return;
    p.state = moveId === 'deflect' ? 'deflect' : moveId === 'riposte' ? 'riposte' : 'attack';
    p.actionDef = def;
    p.actionFrame = 0;
    p.actionTime = 0;
    p.spinOffsetY = 0;
    p.hitDealt = false;
    p.stage1Done = false;
    p.stage2Done = false;
    p.stage2ClipPlayed = false;
    p.stamina = Math.max(0, p.stamina - (moveId === 'deflect' ? 0 : moveId === 'overhead' ? 24 : 14));

    const totalSec = (def.startup + def.active + def.recovery) * FRAME_DT;
    if (moveId === 'riposte') {
      this.playerFighter.runner.play(def.clip1, {
        fade: 0.06,
        loop: false,
        targetDuration: 32 * FRAME_DT,
        forceRestart: true,
      });
    } else {
      this.playerFighter.runner.play(def.clip, {
        fade: moveId === 'deflect' ? 0.04 : 0.08,
        loop: false,
        startAt: def.startAt || 0,
        timeScale: def.timeScale || undefined,
        targetDuration: def.timeScale ? null : totalSec,
        forceRestart: true,
      });
    }
    this.audio.play('swing');
  }

  _resolvePlayerStrike(def) {
    const p = this.player;
    const e = this.enemy;
    const dist = p.pos.distanceTo(e.pos);
    p.hitDealt = true;

    if (def.groundCrack) {
      const slamPt = new THREE.Vector3(
        p.pos.x + Math.sin(p.facing) * 1.9,
        0.08,
        p.pos.z + Math.cos(p.facing) * 1.9
      );
      this.vfx.spawnGroundCrack(slamPt);
      this.vfx.spawnRing(slamPt, 0xffb84a, 3.8, Math.PI / 2, 0, 0.45);
      this.vfx.burstSparks(slamPt, 24, 0xffaa38, 7.6, 6.2, 1.15);
      this.vfx.spawnDust(slamPt, 12);
    }

    if (dist > def.reach) return;

    const hitPt = new THREE.Vector3(lerp(p.pos.x, e.pos.x, 0.65), 1.32, lerp(p.pos.z, e.pos.z, 0.65));
    let dmg = def.dmg;
    let col = def.id === 'guard_counter' ? 0xff9238 : def.id === 'overhead' ? 0xffcb57 : 0xffe48c;
    let cls = def.hitstopF >= 7 ? 'crit' : def.hitstopF >= 5 ? 'heavy' : 'normal';

    if (p.enchant === 'fire') {
      col = 0xff7b28;
      cls = 'fire';
      e.burnStack = Math.min(100, e.burnStack + 35);
    } else if (p.enchant === 'ice') {
      col = 0x62ecff;
      cls = 'ice';
      e.frostStack = Math.min(100, e.frostStack + 35);
      e.frostTimer = 5.0;
    }

    this._damageEnemy(
      dmg,
      def.poise,
      hitPt,
      col,
      def.hitstopF,
      def.trauma,
      cls,
      def.id === 'guard_counter' ? `${dmg} 360°防反!` : `${dmg}`,
      def.id === 'overhead' ? 2.4 : 0
    );
    this.audio.play(def.sound || 'cleave');

    if (def.id === 'guard_counter') {
      this.feedback.queuePostHitstop(() => {
        this.vfx.spawnRing(new THREE.Vector3(p.pos.x, 1.12, p.pos.z), 0xffa838, 3.8, Math.PI / 2, 0, 0.44);
        this.vfx.spawnRing(new THREE.Vector3(p.pos.x, 1.16, p.pos.z), 0xff4c5e, 3.2, Math.PI / 2, 0, 0.38);
      });
      this.feedback.callout('🔥 360° 满月防御反击 · 7f 重顿帧！', 'Sword_Heavy_Combo 满月回旋重斩 · 巨额削韧', 1.45);
    }
  }

  _resolveRiposteStage1() {
    const e = this.enemy;
    const impalePt = new THREE.Vector3(e.pos.x, 1.28, e.pos.z);
    e.state = 'impaled';
    e.impaledTimer = 0.85;
    e.moveDef = null;
    this.enemyFighter.runner.play('Hit_Chest', { fade: 0.05, loop: false, clamp: true, forceRestart: true });

    this.feedback.requestHitstop(PLAYER_MOVES.riposte.hitstop1F);
    this.feedback.triggerEnemyRim(impalePt, 0xff6238);
    this.feedback.triggerFxLight(impalePt, 0xff8c38, 18.0, 0.28);
    this.feedback.addTrauma(0.5, 1.8, -1.6);
    this.audio.play('riposteImpale');
    this.dmgPool.spawn(new THREE.Vector3(impalePt.x, impalePt.y + 0.45, impalePt.z), `${PLAYER_MOVES.riposte.dmg1} 贯胸定格!`, 'heavy', 0.78);
    this.vfx.burstSparks(impalePt, 22, 0xff4638, 6.4, 4.5, 1.0);
    this.feedback.callout('⚔️ 一拍 · Sword_Dash 贯胸定格 (4f)', '暗黑骑士受击 Hit_Chest · 蓄势拔剑终结！', 1.0);
  }

  _resolveRiposteStage2() {
    const p = this.player;
    const e = this.enemy;
    const pt = new THREE.Vector3(e.pos.x, 1.38, e.pos.z);

    this._damageEnemy(
      PLAYER_MOVES.riposte.totalDmg,
      0,
      pt,
      0xffae38,
      PLAYER_MOVES.riposte.hitstop2F,
      0.96,
      'crit',
      `${PLAYER_MOVES.riposte.totalDmg} RIPOSTE!`,
      -2.6,
      true
    );
    this.feedback.addTrauma(0.45, 3.4, -2.2);
    this.feedback.triggerFxLight(pt, 0xffb842, 22.0, 0.44);
    this.audio.play('riposteExtract');
    this.feedback.callout('💀 二拍 · Sword_Attack 拔剑爆血 (10f 终结顿帧)', '40–70Hz 低频轰鸣压 BGM 35% + 敌方倒地再 LayToIdle 起身！', 1.85);

    const pushDir = new THREE.Vector3().subVectors(e.pos, p.pos).setY(0).normalize();
    this.feedback.queuePostHitstop(() => {
      e.pos.addScaledVector(pushDir, 1.35);
      this._clampToArena(e.pos);
      e.state = 'down';
      e.downTimer = 0.85;
      e.poise = e.maxPoise;
      e.impaledTimer = 0;
      e.deflectedTimer = 0;
      e.aiCooldown = 1.4;
      this.enemyFighter.runner.play('Death01', { fade: 0.06, loop: false, clamp: true, forceRestart: true });
      this.vfx.spawnRing(pt, 0xffe46b, 4.5, Math.PI / 2, 0, 0.52);
      this.vfx.spawnRing(pt, 0xff5842, 3.6, 0.4, 0.6, 0.46);
      this.vfx.burstSparks(pt, 42, 0xffaa38, 11.2, 7.6, 1.25);
      this.vfx.burstSparks(pt, 20, 0xff3b54, 8.8, 5.8, 1.05);
    });
  }

  _damageEnemy(dmg, poiseDmg, hitPoint, colorHex, hitstopF, trauma, cssClass, labelText, pitchKick = 0, skipRecoilClip = false) {
    const e = this.enemy;
    e.hp = Math.max(0, e.hp - dmg);
    e.hpTrailHold = 0.26;
    if (e.hp <= 0) {
      e.hp = e.maxHp;
      e.hpTrail = e.maxHp;
      this.feedback.callout('🏆 黑曜重剑骑士已击破！', '圣殿自动刷新血量以便继续连段实测', 1.6);
    }

    let brokePoise = false;
    if (e.state !== 'staggered' && e.state !== 'deflected' && e.state !== 'impaled' && e.state !== 'down' && poiseDmg > 0) {
      e.poise = Math.max(0, e.poise - poiseDmg);
      e.poiseRegenDelay = 3.2;
      if (e.poise <= 0) brokePoise = true;
    }

    this.feedback.triggerEnemyRim(hitPoint, colorHex);
    this.feedback.requestHitstop(hitstopF);
    this.feedback.addTrauma(trauma, hitstopF >= 7 ? 2.4 : 0.75, pitchKick);
    this.dmgPool.spawn(hitPoint, labelText, cssClass, cssClass === 'crit' ? 1.25 : 0.88);

    const kbDir = new THREE.Vector3().subVectors(e.pos, this.player.pos).setY(0);
    if (kbDir.lengthSq() < 0.001) kbDir.set(1, 0, 0);
    kbDir.normalize();
    const kbStr = hitstopF >= 7 ? 0.72 : hitstopF >= 5 ? 0.42 : 0.2;

    this.feedback.queuePostHitstop(() => {
      e.pos.addScaledVector(kbDir, kbStr);
      this._clampToArena(e.pos);
      this.vfx.burstSparks(hitPoint, hitstopF >= 7 ? 28 : 14, colorHex, hitstopF >= 7 ? 9.2 : 6.2, 5.4, hitstopF >= 7 ? 1.15 : 0.85);
      if (brokePoise) {
        e.state = 'staggered';
        e.moveDef = null;
        e.staggerTimer = 3.0;
        this.player.deflectRiposteWindow = 3.0;
        this.enemyFighter.runner.play('Idle_Shield_Break', { fade: 0.08, loop: false, clamp: true, forceRestart: true });
        this.feedback.callout('💥 破韧大硬直 STAGGERED!', '敌方陷入 Idle_Shield_Break · 按 R 发动两段贯胸处决！', 1.7);
      } else if (!skipRecoilClip && e.state === 'idle') {
        e.recoilTimer = 0.28;
        this.enemyFighter.runner.play('Hit_Chest', { fade: 0.05, loop: false, forceRestart: true });
      }
    });
  }

  // =========================================================================
  // 11. 黑曜熔火暗黑重剑骑士 AI 与 攻防判定
  // =========================================================================
  _forceEnemyMove(moveId) {
    const e = this.enemy;
    const def = ENEMY_MOVES[moveId] || ENEMY_MOVES.cleave;
    e.state = 'attack';
    e.moveDef = def;
    e.moveFrame = 0;
    e.moveTime = 0;
    e.hitDealt = false;
    e._crackDone = false;
    this._faceTowards(e, this.player.pos);
    this.enemyFighter.runner.play(def.clip, {
      fade: 0.08,
      loop: false,
      targetDuration: (def.startup + def.active + def.recovery) * FRAME_DT,
      forceRestart: true,
    });
  }

  _updateEnemy(dt) {
    const e = this.enemy;
    const p = this.player;

    if (e.burnStack > 0) {
      e.burnTick += dt;
      if (e.burnTick >= 0.75) {
        e.burnTick = 0;
        e.burnStack = Math.max(0, e.burnStack - 14);
        e.hp = Math.max(1, e.hp - 45);
        this.dmgPool.spawn(new THREE.Vector3(e.pos.x + 0.3, 1.85, e.pos.z), '45 灼烧', 'fire', 0.7);
      }
    }
    if (e.frostTimer > 0) {
      e.frostTimer = Math.max(0, e.frostTimer - dt);
      if (e.frostTimer === 0) e.frostStack = 0;
    }

    if (e.state === 'impaled') {
      e.impaledTimer -= dt;
      if (e.impaledTimer <= 0) {
        e.state = 'idle';
        this.enemyFighter.runner.play('Sword_Idle', { fade: 0.14, loop: true });
      }
      return;
    }

    if (e.state === 'down') {
      e.downTimer -= dt;
      if (e.downTimer <= 0) {
        e.state = 'rising';
        e.layToIdleTimer = 1.05;
        this.enemyFighter.runner.play('LayToIdle', { fade: 0.1, loop: false, targetDuration: 1.05, forceRestart: true });
      }
      return;
    }

    if (e.state === 'rising') {
      e.layToIdleTimer -= dt;
      if (e.layToIdleTimer <= 0) {
        e.state = 'idle';
        this.enemyFighter.runner.play('Sword_Idle', { fade: 0.14, loop: true });
      }
      return;
    }

    if (e.state === 'deflected') {
      e.deflectedTimer -= dt;
      if (e.deflectedTimer <= 0 && !this.autoDemoActive) {
        e.state = 'idle';
        e.aiCooldown = 1.0;
        this.enemyFighter.runner.play('Sword_Idle', { fade: 0.15, loop: true });
      }
      return;
    }

    if (e.state === 'staggered') {
      e.staggerTimer -= dt;
      if (e.staggerTimer <= 0 && !this.autoDemoActive) {
        e.state = 'idle';
        e.poise = e.maxPoise;
        e.aiCooldown = 1.0;
        this.enemyFighter.runner.play('Sword_Idle', { fade: 0.15, loop: true });
      }
      return;
    }

    if (e.recoilTimer > 0) {
      e.recoilTimer = Math.max(0, e.recoilTimer - dt);
      if (e.recoilTimer <= 0 && e.state === 'idle') {
        this.enemyFighter.runner.play('Sword_Idle', { fade: 0.12, loop: true });
      }
    }

    if (e.poiseRegenDelay > 0) e.poiseRegenDelay = Math.max(0, e.poiseRegenDelay - dt);
    else if (e.poise < e.maxPoise) e.poise = Math.min(e.maxPoise, e.poise + 15 * dt);

    if (e.state === 'attack' && e.moveDef) {
      const spd = e.frostStack >= 35 ? 0.85 : 1.0;
      e.moveTime += dt * spd;
      e.moveFrame = e.moveTime / FRAME_DT;
      const def = e.moveDef;
      const totalF = def.startup + def.active + def.recovery;

      if (e.moveFrame < def.startup * 0.72) {
        const desired = Math.atan2(p.pos.x - e.pos.x, p.pos.z - e.pos.z);
        e.facing = lerpAngle(e.facing, desired, clamp(dt * 4.8, 0, 1));
      }
      if (!e.hitDealt && e.moveFrame >= def.startup && e.moveFrame <= def.startup + def.active) {
        this._resolveEnemyStrike(def);
      }
      if (e.moveFrame >= totalF) {
        e.state = 'idle';
        e.moveDef = null;
        e.moveFrame = 0;
        e.moveTime = 0;
        e.aiCooldown = 1.2;
        this.enemyFighter.runner.play('Sword_Idle', { fade: 0.14, loop: true });
      }
      return;
    }

    const dist = e.pos.distanceTo(p.pos);
    const desired = Math.atan2(p.pos.x - e.pos.x, p.pos.z - e.pos.z);
    e.facing = lerpAngle(e.facing, desired, clamp(dt * 5.2, 0, 1));

    if (!this.autoDemoActive && !this.activeDemoScript && !this.inspectMode) {
      if (dist > 2.85) {
        e.pos.x += Math.sin(e.facing) * 2.35 * dt;
        e.pos.z += Math.cos(e.facing) * 2.35 * dt;
        this.enemyFighter.runner.play('Walk_Loop', { fade: 0.15, loop: true });
      } else if (e.recoilTimer <= 0) {
        this.enemyFighter.runner.play('Sword_Idle', { fade: 0.15, loop: true });
      }
      e.aiCooldown -= dt;
      if (e.aiCooldown <= 0 && dist < 4.1) {
        const seq = ['cleave', 'overhead', 'sweep'];
        this._forceEnemyMove(seq[e.aiPattern++ % seq.length]);
      }
    }
    this._clampToArena(e.pos);
  }

  _resolveEnemyStrike(def) {
    const e = this.enemy;
    const p = this.player;
    const dist = e.pos.distanceTo(p.pos);

    if (def.id === 'overhead' && !e._crackDone) {
      e._crackDone = true;
      const pt = new THREE.Vector3(e.pos.x + Math.sin(e.facing) * 1.9, 0.08, e.pos.z + Math.cos(e.facing) * 1.9);
      this.vfx.spawnGroundCrack(pt);
      this.vfx.burstSparks(pt, 18, 0xff6242, 7.0, 5.2, 1.0);
    }

    if (dist > def.range) return;

    // 1) ⑤ 45° 斜剑精准偏斜 Deflect（4f–15f 有效窗）
    if (p.state === 'deflect' && p.actionDef && p.actionFrame >= p.actionDef.specialStart && p.actionFrame <= p.actionDef.specialEnd) {
      e.hitDealt = true;
      p.deflectRiposteWindow = 2.6;

      this.playerFighter.weaponAnchors.tip.getWorldPosition(this._tmpTip);
      this.playerFighter.weaponAnchors.base.getWorldPosition(this._tmpMid);
      const clashPt = new THREE.Vector3().lerpVectors(this._tmpMid, this._tmpTip, 0.48);

      this.feedback.requestHitstop(6);
      this.feedback.triggerEnemyRim(clashPt, 0xfff0a0);
      this.feedback.triggerFxLight(clashPt, 0xffe880, 20.0, 0.36);
      this.feedback.addTrauma(0.66, 2.2);
      this.audio.play('deflect');
      this.vfx.spawnCrossFlash(clashPt, this.camera);
      this.dmgPool.spawn(new THREE.Vector3(clashPt.x, clashPt.y + 0.35, clashPt.z), 'DEFLECT! 45° 偏斜荡刃', 'deflect', 0.92);

      const sparkJetDir = new THREE.Vector3(Math.cos(p.facing), 0.72, -Math.sin(p.facing)).normalize();
      this.feedback.queuePostHitstop(() => {
        this.vfx.burstSparks(clashPt, 38, 0xfff2a8, 12.2, 4.0, 0.95, sparkJetDir, 2.4);
        this.vfx.spawnRing(clashPt, 0xffe872, 3.6, 0.65, p.facing, 0.42);
        e.poise = Math.max(0, e.poise - 55);
        e.state = 'deflected';
        e.moveDef = null;
        e.deflectedTimer = 2.4;
        this.enemyFighter.runner.play('Hit_Knockback', { fade: 0.05, loop: false, clamp: true, forceRestart: true });
        const kb = new THREE.Vector3().subVectors(e.pos, p.pos).setY(0).normalize();
        e.pos.addScaledVector(kb, 0.68);
        this._clampToArena(e.pos);
        this.feedback.callout('✨ 45° 斜剑偏斜成功 · 6f 龙吟十字火花！', '敌方震入 Hit_Knockback 大硬直 · 零耗耐 · 按 R 贯胸处决！', 1.75);
      });
      return;
    }

    // 2) ④ 持续格挡（Sword_Block 接重劈 → Hit_Chest 缓冲 + 4f 顿帧 + 0.45m 双轨火星滑退）
    if (p.state === 'block') {
      e.hitDealt = true;
      p.stamina = Math.max(0, p.stamina - 16);
      const chip = Math.round(def.dmg * 0.15);
      p.hp = Math.max(120, p.hp - chip);
      p.hpTrailHold = 0.22;
      p.guardCounterWindow = 1.65;
      p.blockRecoilTimer = 0.24;
      this.playerFighter.runner.play('Hit_Chest', { fade: 0.04, loop: false, timeScale: 1.4, forceRestart: true });

      const slideDir = new THREE.Vector3().subVectors(p.pos, e.pos).setY(0).normalize();
      p.blockSlideDir.copy(slideDir);

      this.playerFighter.weaponAnchors.tip.getWorldPosition(this._tmpTip);
      this.playerFighter.weaponAnchors.base.getWorldPosition(this._tmpMid);
      const guardPt = new THREE.Vector3().lerpVectors(this._tmpMid, this._tmpTip, 0.45);

      this.feedback.requestHitstop(4);
      this.feedback.triggerFxLight(guardPt, 0xff9a38, 15.0, 0.24);
      this.feedback.addTrauma(0.46, 0.8);
      this.audio.play('halfblock');
      this.dmgPool.spawn(new THREE.Vector3(guardPt.x, guardPt.y + 0.35, guardPt.z), `格挡滑退 -${chip} (免伤85%)`, 'block', 0.9);

      const sideJet = new THREE.Vector3(-Math.cos(p.facing), 0.25, Math.sin(p.facing)).normalize();
      this.feedback.queuePostHitstop(() => {
        p.blockSlideTimer = 0.24;
        this.vfx.burstSparks(guardPt, 24, 0xffaa38, 8.6, 3.2, 0.95, sideJet, 1.8);
        this.vfx.spawnRing(guardPt, 0xffb347, 2.2, 0.3, p.facing, 0.32);
        this.feedback.callout('🛡️ 持续格挡 · 4f 闷响双轨火星滑退 0.45m！', '点亮 18f 防御反击窗 · 按 K 爆发 360° 满月防反！', 1.55);
      });
      return;
    }

    // 3) ③ 垫步 11f / 翻滚 13f 无敌帧闪避
    if ((p.state === 'quickstep' || p.state === 'roll') && p.actionDef) {
      if (p.actionFrame >= p.actionDef.specialStart && p.actionFrame <= p.actionDef.specialEnd) {
        if (!p.dodgedThisUse) {
          p.dodgedThisUse = true;
          e.hitDealt = true;
          const pt = new THREE.Vector3(p.pos.x, 1.5, p.pos.z);
          const tag = p.state === 'quickstep' ? 'PERFECT QUICKSTEP · 11f' : 'PERFECT ROLL · 13f';
          this.dmgPool.spawn(pt, tag, 'dodge', 0.9);
          this.vfx.spawnRing(new THREE.Vector3(p.pos.x, 0.72, p.pos.z), 0x80eeff, 2.1, Math.PI / 2, 0, 0.32);
          this.audio.play('dodge');
          this.feedback.callout(
            p.state === 'quickstep' ? '💨 11f 垫步侧滑极限闪避！' : '💨 13f 团身翻滚极限闪避！',
            '真 3D 蒙皮姿态冷蓝残影无伤穿过重劈',
            1.15
          );
        }
        return;
      }
    }

    if (p.state === 'riposte') return;

    // 4) 命中主角（检测 ② 蓄力过顶重劈 8f–24f 金光霸体窗）
    e.hitDealt = true;
    const inArmor = p.state === 'attack'
      && p.actionDef
      && p.actionDef.specialKind === 'armor'
      && p.actionFrame >= p.actionDef.specialStart
      && p.actionFrame <= p.actionDef.specialEnd;

    const finalDmg = inArmor ? Math.round(def.dmg * 0.45) : def.dmg;
    p.hp = Math.max(100, p.hp - finalDmg);
    p.hpTrailHold = 0.25;
    if (p.hp <= 110) p.hp = p.maxHp;

    const hitPt = new THREE.Vector3(p.pos.x, 1.25, p.pos.z);
    this.dmgPool.spawn(hitPt, inArmor ? `-${finalDmg} 金光霸体!` : `-${finalDmg}`, inArmor ? 'heavy' : 'player-hit', 0.9);
    this.vfx.burstSparks(hitPt, 16, inArmor ? 0xffc852 : 0xff5a6f, 6.8, 4.2, 0.95);
    this.feedback.addTrauma(inArmor ? 0.4 : 0.56, 0.9);
    this.audio.play('cleave');
  }

  _clampToArena(pos) {
    const r = Math.hypot(pos.x, pos.z);
    if (r > ARENA_RADIUS - 0.5) {
      const k = (ARENA_RADIUS - 0.5) / r;
      pos.x *= k;
      pos.z *= k;
    }
  }

  _separateActors() {
    const dx = this.player.pos.x - this.enemy.pos.x;
    const dz = this.player.pos.z - this.enemy.pos.z;
    const dist = Math.hypot(dx, dz);
    const minDist = 1.48;
    if (dist < minDist && dist > 0.001) {
      const push = (minDist - dist) * 0.5;
      this.player.pos.x += (dx / dist) * push;
      this.player.pos.z += (dz / dist) * push;
      this.enemy.pos.x -= (dx / dist) * push * 0.5;
      this.enemy.pos.z -= (dz / dist) * push * 0.5;
    }
  }

  // =========================================================================
  // 12. 同步双蒙皮角色变换、披风动态、刀光丝带与脚底阴影
  // =========================================================================
  _syncFighterTransforms(dt) {
    const t = this.feedback.simTime;
    const p = this.player;
    const e = this.enemy;

    this.playerFighter.root.position.copy(p.pos);
    this.playerFighter.root.rotation.y = p.facing + p.spinOffsetY;
    this.enemyFighter.root.position.copy(e.pos);
    this.enemyFighter.root.rotation.y = e.facing;

    this.playerShadow.position.set(p.pos.x, 0.018, p.pos.z);
    this.enemyShadow.position.set(e.pos.x, 0.018, e.pos.z);

    // 动态红金披风摆动
    if (this.playerFighter.capeMesh) {
      const speedBoost = p.state === 'quickstep' || p.state === 'roll' || p.spinOffsetY > 0.1 ? 0.42 : p.isMoving ? 0.24 : 0.06;
      this.playerFighter.capeMesh.rotation.x = speedBoost + Math.sin(t * 4.4) * 0.06;
    }
    if (this.enemyFighter.capeMesh) {
      this.enemyFighter.capeMesh.rotation.x = (e.state === 'attack' ? 0.22 : 0.06) + Math.cos(t * 3.9) * 0.05;
    }

    // 主角金光高韧霸体环
    const inArmor = p.state === 'attack'
      && p.actionDef
      && p.actionDef.specialKind === 'armor'
      && p.actionFrame >= p.actionDef.specialStart
      && p.actionFrame <= p.actionDef.specialEnd;
    this.hyperArmorMesh.material.opacity = inArmor ? 0.36 + Math.sin(t * 28) * 0.08 : 0;
    this.hyperArmorMesh.rotation.y = t * 4.2;

    // 敌方处决靶心环 & 危技红光星芒
    const canRiposte = e.state === 'deflected' || e.state === 'staggered';
    this.riposteHalo.material.opacity = canRiposte ? 0.78 + Math.sin(t * 16) * 0.2 : 0;
    this.riposteHalo.scale.setScalar(1.0 + Math.sin(t * 14) * 0.12);
    this.riposteHalo.lookAt(this.camera.position);

    const enemyDanger = e.state === 'attack' && e.moveDef && e.moveDef.danger && e.moveFrame < e.moveDef.startup;
    this.dangerStarMat.opacity = enemyDanger ? 0.7 + Math.sin(t * 32) * 0.3 : 0;
    this.dangerStar.lookAt(this.camera.position);
    this.dangerStar.rotateZ(t * 5.0);

    // 强制更新骨骼世界矩阵，采集 Catmull-Rom 刀光丝带
    this.playerFighter.root.updateMatrixWorld(true);
    this.enemyFighter.root.updateMatrixWorld(true);

    const pDef = p.actionDef;
    let playerTrailOn = false;
    let pTrailHex = p.enchant === 'fire' ? 0xff6e24 : p.enchant === 'ice' ? 0x4ee8ff : 0xf4d47c;
    let pTipHex = p.enchant === 'fire' ? 0xffe49c : p.enchant === 'ice' ? 0xdffbff : 0xffffff;
    if (p.state === 'attack' && pDef && pDef.trailStart !== undefined) {
      playerTrailOn = p.actionFrame >= pDef.trailStart && p.actionFrame <= pDef.trailEnd;
      if (pDef.id === 'guard_counter' && p.enchant === 'steel') pTrailHex = 0xff7e32;
    } else if (p.state === 'deflect' && pDef) {
      playerTrailOn = p.actionFrame >= pDef.trailStart && p.actionFrame <= pDef.trailEnd;
      pTrailHex = 0xfff0a0;
    } else if (p.state === 'riposte') {
      playerTrailOn = (p.actionFrame >= 6 && p.actionFrame <= 18) || (p.actionFrame >= 34 && p.actionFrame <= 50);
      pTrailHex = p.actionFrame >= 34 ? 0xff5a32 : 0xffcc58;
    }
    this.playerRibbon.setActive(playerTrailOn, pTrailHex, pTipHex);
    this.playerRibbon.update(Math.max(dt, 0.001), this.playerFighter.weaponAnchors);

    const eDef = e.moveDef;
    const enemyTrailOn = e.state === 'attack' && eDef && e.moveFrame >= eDef.startup - 4 && e.moveFrame <= eDef.startup + eDef.active + 5;
    this.enemyRibbon.setActive(enemyTrailOn, 0xff3b4e, 0xffc688);
    this.enemyRibbon.update(Math.max(dt, 0.001), this.enemyFighter.weaponAnchors);
  }

  // =========================================================================
  // 13. 通道 3：360° 环绕镜头 + 处决动态推近微倾 + 防眩晕 Pitch/Yaw 旋转震屏
  // =========================================================================
  _updateCamera(dt) {
    const midX = lerp(this.player.pos.x, this.enemy.pos.x, 0.48);
    const midZ = lerp(this.player.pos.z, this.enemy.pos.z, 0.48);
    const dist = this.player.pos.distanceTo(this.enemy.pos);

    const inRiposte = this.player.state === 'riposte' && this.player.actionFrame >= 10 && this.player.actionFrame <= 50;
    this.feedback.cinematicZoom = lerp(this.feedback.cinematicZoom, inRiposte ? -1.6 : 0, dt <= 0 ? 1 : clamp(dt * 6.5, 0, 1));
    this.feedback.cinematicRollDeg = lerp(this.feedback.cinematicRollDeg, inRiposte ? 5.0 : 0, dt <= 0 ? 1 : clamp(dt * 6.5, 0, 1));

    const radius = clamp(this.orbitDist + dist * 0.2 + this.feedback.cinematicZoom, 3.9, 11.2);
    const pitchRad = THREE.MathUtils.degToRad(this.orbitPitchDeg);
    const yaw = this.orbitYaw;

    const desiredPos = new THREE.Vector3(
      midX + Math.sin(yaw) * Math.cos(pitchRad) * radius,
      1.05 + Math.sin(pitchRad) * radius,
      midZ + Math.cos(yaw) * Math.cos(pitchRad) * radius
    );
    const desiredLook = new THREE.Vector3(midX, 1.32, midZ);

    const alpha = dt <= 0 ? 1 : clamp(dt * 6.2, 0, 1);
    this.camPos.lerp(desiredPos, alpha);
    this.camLook.lerp(desiredLook, alpha);

    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
    this.camera.rotateX(THREE.MathUtils.degToRad(this.feedback.shakePitchDeg));
    this.camera.rotateY(THREE.MathUtils.degToRad(this.feedback.shakeYawDeg));
    if (Math.abs(this.feedback.cinematicRollDeg) > 0.05) {
      this.camera.rotateZ(THREE.MathUtils.degToRad(this.feedback.cinematicRollDeg));
    }

    const targetFov = this.cameraBaseFov + this.feedback.fovPulse;
    if (Math.abs(this.camera.fov - targetFov) > 0.02) {
      this.camera.fov = targetFov;
      this.camera.updateProjectionMatrix();
    }
  }

  // =========================================================================
  // 14. 右侧 60fps 帧表、蒙皮剪辑与七通道遥测 HUD 同步
  // =========================================================================
  _syncHUD() {
    const e = this.enemy;
    const p = this.player;
    const fb = this.feedback;
    const pClip = this.playerFighter.runner.currentName || 'Sword_Idle';
    const eClip = this.enemyFighter.runner.currentName || 'Sword_Idle';

    this.dom.bossHpFill.style.width = `${((e.hp / e.maxHp) * 100).toFixed(1)}%`;
    this.dom.bossHpTrail.style.width = `${((e.hpTrail / e.maxHp) * 100).toFixed(1)}%`;
    this.dom.bossHpText.textContent = `${Math.round(e.hp)} / ${e.maxHp}`;

    this.dom.bossPoiseFill.style.width = `${((e.poise / e.maxPoise) * 100).toFixed(1)}%`;
    this.dom.bossPoiseFill.classList.toggle('broken', e.state === 'deflected' || e.state === 'staggered');
    this.dom.bossPoiseText.textContent = e.state === 'deflected'
      ? `荡刃大硬直 ${e.deflectedTimer.toFixed(1)}s`
      : e.state === 'staggered'
        ? `破韧硬直 ${e.staggerTimer.toFixed(1)}s`
        : `${Math.round(e.poise)} / ${e.maxPoise}`;

    if (e.state === 'deflected') {
      this.dom.bossStateTag.textContent = '★ 偏斜大硬直 Hit_Knockback (按 R 处决)';
      this.dom.bossStateTag.className = 'boss-state-tag stagger';
    } else if (e.state === 'staggered') {
      this.dom.bossStateTag.textContent = '★ 破韧 Idle_Shield_Break (按 R 处决)';
      this.dom.bossStateTag.className = 'boss-state-tag stagger';
    } else if (e.state === 'impaled') {
      this.dom.bossStateTag.textContent = '💀 贯胸处决中！';
      this.dom.bossStateTag.className = 'boss-state-tag danger';
    } else if (e.state === 'down' || e.state === 'rising') {
      this.dom.bossStateTag.textContent = e.state === 'down' ? '倒地 Death01' : '起身 LayToIdle';
      this.dom.bossStateTag.className = 'boss-state-tag danger';
    } else if (e.state === 'attack' && e.moveDef) {
      this.dom.bossStateTag.textContent = `${e.moveDef.label} (${Math.floor(e.moveFrame)}f)`;
      this.dom.bossStateTag.className = e.moveDef.danger ? 'boss-state-tag danger' : 'boss-state-tag';
    } else {
      this.dom.bossStateTag.textContent = `持剑戒备 ${eClip}`;
      this.dom.bossStateTag.className = 'boss-state-tag';
    }

    const pills = [];
    if (e.state === 'deflected' || e.state === 'staggered') {
      pills.push('<span class="el-pill riposte">💀 按 R 发动两段贯胸拔剑处决</span>');
    }
    if (p.guardCounterWindow > 0) {
      pills.push('<span class="el-pill riposte">🔥 按 K 爆发 360° 格挡防御反击</span>');
    }
    if (e.burnStack > 0) pills.push(`<span class="el-pill fire">🔥 灼烧 ${Math.round(e.burnStack)}%</span>`);
    if (e.frostStack > 0) pills.push(`<span class="el-pill ice">❄️ 霜冻 ${Math.round(e.frostStack)}%</span>`);
    this.dom.bossStatusPills.innerHTML = pills.join('');

    this.dom.playerHpFill.style.width = `${((p.hp / p.maxHp) * 100).toFixed(1)}%`;
    this.dom.playerHpTrail.style.width = `${((p.hpTrail / p.maxHp) * 100).toFixed(1)}%`;
    this.dom.playerHpText.textContent = `${Math.round(p.hp)} / ${p.maxHp}`;
    this.dom.playerStFill.style.width = `${((p.stamina / p.maxStamina) * 100).toFixed(1)}%`;

    const flags = [`<span class="pflag ik">Clip: ${pClip}</span>`];
    if ((p.state === 'quickstep' || p.state === 'roll') && p.actionDef && p.actionFrame >= p.actionDef.specialStart && p.actionFrame <= p.actionDef.specialEnd) {
      flags.push(`<span class="pflag iframe">${p.state === 'quickstep' ? '11f 垫步无敌' : '13f 翻滚无敌'}</span>`);
    }
    if (p.state === 'block') flags.push('<span class="pflag guard">持续格挡 Sword_Block</span>');
    if (p.state === 'deflect' && p.actionDef && p.actionFrame >= p.actionDef.specialStart && p.actionFrame <= p.actionDef.specialEnd) {
      flags.push('<span class="pflag deflect">45° 偏斜窗</span>');
    }
    if (p.state === 'attack' && p.actionDef && p.actionDef.specialKind === 'armor' && p.actionFrame >= p.actionDef.specialStart && p.actionFrame <= p.actionDef.specialEnd) {
      flags.push('<span class="pflag armor">8–24f 金光霸体</span>');
    }
    if (fb.hitstopRemaining > 0) {
      flags.push(`<span class="pflag hitstop">顿帧 ${Math.ceil(fb.hitstopRemaining / FRAME_DT)}f</span>`);
    }
    this.dom.playerFlags.innerHTML = flags.join('');

    this.dom.ikStatusBox.innerHTML = `真 3D 蒙皮骨骼状态：<b>${this.skinnedMeshCount} SkinnedMesh · 65 骨 AnimationMixer</b><br/>当前剪辑：<b>${pClip}</b> · 对手：<b>${eClip}</b>`;

    if (fb.lastCallout.timer > 0) {
      this.dom.calloutBanner.classList.add('show');
      this.dom.calloutMain.textContent = fb.lastCallout.main;
      this.dom.calloutSub.textContent = fb.lastCallout.sub;
    } else {
      this.dom.calloutBanner.classList.remove('show');
    }

    const def = p.actionDef;
    if (def) {
      const total = def.startup + def.active + def.recovery;
      const f = Math.min(total, p.actionFrame);
      this.dom.frameActionName.textContent = def.name;
      this.dom.frameCounter.textContent = `${Math.floor(f)} / ${total}f`;
      this.dom.fbStartup.style.width = `${((def.startup / total) * 100).toFixed(1)}%`;
      this.dom.fbActive.style.width = `${((def.active / total) * 100).toFixed(1)}%`;
      this.dom.fbRecovery.style.width = `${((def.recovery / total) * 100).toFixed(1)}%`;
      this.dom.fbStartup.textContent = `${def.startup}f`;
      this.dom.fbActive.textContent = `${def.active}f`;
      this.dom.fbRecovery.textContent = `${def.recovery}f`;
      this.dom.fbCursor.style.left = `${((f / total) * 100).toFixed(1)}%`;
      this.dom.framePhaseLabel.textContent = f < def.startup ? '阶段: Startup 前摇' : f < def.startup + def.active ? '阶段: Active 有效判定' : '阶段: Recovery 收招';
      if (def.specialKind) {
        this.dom.fbSpecial.style.display = 'block';
        this.dom.fbSpecial.className = `fb-special ${def.specialKind}`;
        this.dom.fbSpecial.style.left = `${((def.specialStart / total) * 100).toFixed(1)}%`;
        this.dom.fbSpecial.style.width = `${(((def.specialEnd - def.specialStart) / total) * 100).toFixed(1)}%`;
      } else {
        this.dom.fbSpecial.style.display = 'none';
      }
    } else if (p.state === 'block') {
      this.dom.frameActionName.textContent = '持续格挡 Sword_Block (按住 L / 右键)';
      this.dom.framePhaseLabel.textContent = '阶段: 免伤 85% · 接招 4f 滑退 0.45m';
      this.dom.frameCounter.textContent = 'HOLD';
      this.dom.fbStartup.style.width = '12%';
      this.dom.fbActive.style.width = '76%';
      this.dom.fbRecovery.style.width = '12%';
      this.dom.fbStartup.textContent = '举剑';
      this.dom.fbActive.textContent = 'Sword_Block 格挡';
      this.dom.fbRecovery.textContent = '收';
      this.dom.fbSpecial.style.display = 'block';
      this.dom.fbSpecial.className = 'fb-special guard';
      this.dom.fbSpecial.style.left = '12%';
      this.dom.fbSpecial.style.width = '76%';
      this.dom.fbCursor.style.left = '50%';
    } else {
      this.dom.frameActionName.textContent = '持剑戒备 Sword_Idle';
      this.dom.framePhaseLabel.textContent = '阶段: 可瞬发招式 / 消费缓冲';
      this.dom.frameCounter.textContent = '0 / 0f';
      this.dom.fbStartup.style.width = '33%';
      this.dom.fbActive.style.width = '18%';
      this.dom.fbRecovery.style.width = '49%';
      this.dom.fbStartup.textContent = '前摇';
      this.dom.fbActive.textContent = '判定';
      this.dom.fbRecovery.textContent = '收招';
      this.dom.fbSpecial.style.display = 'none';
      this.dom.fbCursor.style.left = '0%';
    }

    const hsMs = Math.round(fb.hitstopRemaining * 1000);
    const hsF = Math.ceil(fb.hitstopRemaining / FRAME_DT);
    const budgetMs = Math.round(fb.getHitstopBudgetUsedMs());
    const shakeVal = fb.trauma * fb.trauma;
    const shakeDeg = Math.hypot(fb.shakePitchDeg, fb.shakeYawDeg);
    const flashes = fb.flashTimestamps.length;

    this.dom.fpsLabel.textContent = this.isAutoSceneParam ? '60Hz 确定性' : `${this._displayFps} FPS`;
    this.dom.mHitstop.textContent = `${hsF}f (${hsMs}ms)`;
    this.dom.mBudget.textContent = `${budgetMs} / 300ms`;
    this.dom.mBudget.className = budgetMs > 260 ? 'v warn' : 'v ok';
    this.dom.mTrauma.textContent = `${shakeVal.toFixed(2)} (${shakeDeg.toFixed(2)}°)`;
    this.dom.mBuffer.textContent = fb.inputBuffer.length
      ? `${fb.inputBuffer[fb.inputBuffer.length - 1].action} · 命中 ${fb.bufferHits}`
      : `空 · 命中 ${fb.bufferHits}`;
    this.dom.mFlash.textContent = `${flashes} / 3 s⁻¹`;
    this.dom.mFlash.className = flashes >= 3 ? 'v warn' : 'v ok';
    this.dom.mIkState.textContent = `${pClip} · ${e.state === 'deflected' ? '荡刃硬直' : e.state === 'down' ? '倒地' : e.state === 'rising' ? '起身' : '对峙'}`;
  }
}

async function boot() {
  const lab = new FantasySkinnedActionLab();
  await lab.init();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => { boot(); });
} else {
  boot();
}
