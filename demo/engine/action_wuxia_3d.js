import * as THREE from '../vendor/three.module.min.js';
import {
  loadCombatAssets,
  createStudioEnvMap,
  spawnFighter,
  sampleRootMotionDelta,
  SwordTrailRibbon,
  GhostAfterimagePool,
  showFileProtocolNotice,
} from './rig_loader.js';

const FIXED_DT = 1 / 60;
const ARENA_RADIUS = 10.2;
const LOOP_SEC = 5.5;
const ONLINE_DEMO_URL = 'https://chaojijunquan.github.io/game-dev-guide/demo/action-wuxia-3d.html';

const WEAPONS = {
  tangdao: {
    id: 'tangdao',
    name: '唐横刀 · 疾风拼刀',
    specialName: '切手·识破',
    twoHandIdle: 'pommel',
    lightDmg: 6,
    lightPosture: 9,
    lightRange: 3.15,
    parryPostureBonus: 1.0,
    taijiWindowBonus: 0,
    taijiPostureMult: 1.0,
    trailColor: 0x5fe0b5,
    trailTip: 0xfff3c4,
    accentColor: 0xf0c96a,
  },
  spear: {
    id: 'spear',
    name: '长枪 · 蓝霸体突刺',
    specialName: '蓝霸体贯刺',
    twoHandIdle: 'pommel',
    lightDmg: 8,
    lightPosture: 11,
    lightRange: 4.2,
    parryPostureBonus: 0.92,
    taijiWindowBonus: 0,
    taijiPostureMult: 1.0,
    trailColor: 0x4fc3f7,
    trailTip: 0xe8f9ff,
    accentColor: 0x54c5ff,
  },
  taiji: {
    id: 'taiji',
    name: '太极剑 · 卸势化劲',
    specialName: '两仪剑气',
    twoHandIdle: 'off',
    lightDmg: 6,
    lightPosture: 10,
    lightRange: 3.35,
    parryPostureBonus: 1.08,
    taijiWindowBonus: 0.14,
    taijiPostureMult: 1.35,
    trailColor: 0x8ef5d4,
    trailTip: 0xffffff,
    accentColor: 0x6ff5c8,
  },
};

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function createRng(seed) {
  let s = seed >>> 0;
  return function next() {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// =========================================================================
// 1. Web Audio 东方武侠 × 斗气合成音效引擎（默认静音防 autoplay 报错）
// =========================================================================
class WuxiaAudio {
  constructor() {
    this.enabled = false;
    this.ctx = null;
    this.master = null;
    this.noiseBuf = null;
  }

  ensureContext() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return true;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.3;
    this.master.connect(this.ctx.destination);

    const len = Math.floor(this.ctx.sampleRate * 0.4);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.45));
    }
    this.noiseBuf = buf;
    return true;
  }

  toggle() {
    this.enabled = !this.enabled;
    if (this.enabled) {
      this.ensureContext();
      this.playParry(1, true);
    }
    return this.enabled;
  }

  playSlash(heavy) {
    if (!this.enabled || !this.ensureContext()) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(heavy ? 640 : 1280, now);
    filter.frequency.exponentialRampToValueAtTime(heavy ? 180 : 340, now + (heavy ? 0.2 : 0.12));
    filter.Q.value = heavy ? 1.8 : 2.6;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(heavy ? 0.34 : 0.2, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.22 : 0.13));

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    src.start(now);
    src.stop(now + 0.24);
  }

  playParry(streak, isPerfect = false) {
    if (!this.enabled || !this.ensureContext()) return;
    const now = this.ctx.currentTime;
    const cents = Math.min(Math.max(0, streak - 1), 8) * 40 + (isPerfect ? 120 : 0);
    const pitchMult = Math.pow(2, cents / 1200);
    const freqs = isPerfect ? [1320, 2640, 4180, 5280] : [1180, 2410, 3890];

    freqs.forEach((base, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = idx === 0 ? 'triangle' : 'sine';
      const f = base * pitchMult;
      osc.frequency.setValueAtTime(f * 1.04, now);
      osc.frequency.exponentialRampToValueAtTime(f, now + 0.05);
      const amp = (isPerfect ? 0.3 : 0.24) / (idx * 0.6 + 1);
      gain.gain.setValueAtTime(amp, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + (isPerfect ? 0.36 : 0.26) - idx * 0.04);
      osc.connect(gain);
      gain.connect(this.master);
      osc.start(now);
      osc.stop(now + 0.4);
    });
    this.playSlash(false);
  }

  playDriveRush() {
    if (!this.enabled || !this.ensureContext()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(860, now + 0.16);
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.24);
    this.playSlash(true);
  }

  playDriveImpact(release = false) {
    if (!this.enabled || !this.ensureContext()) return;
    const now = this.ctx.currentTime;
    const sub = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    sub.type = release ? 'sawtooth' : 'triangle';
    sub.frequency.setValueAtTime(release ? 145 : 95, now);
    sub.frequency.exponentialRampToValueAtTime(release ? 38 : 195, now + 0.28);
    g.gain.setValueAtTime(release ? 0.44 : 0.28, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
    sub.connect(g);
    g.connect(this.master);
    sub.start(now);
    sub.stop(now + 0.34);
  }

  playSeeThrough() {
    if (!this.enabled || !this.ensureContext()) return;
    const now = this.ctx.currentTime;
    [880, 1760, 2640].forEach((f, i) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = i === 0 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(f * 0.9, now);
      osc.frequency.exponentialRampToValueAtTime(f * 1.2, now + 0.16);
      g.gain.setValueAtTime(0.18 / (i + 1), now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
      osc.connect(g);
      g.connect(this.master);
      osc.start(now);
      osc.stop(now + 0.36);
    });
  }

  playTaiji() {
    if (!this.enabled || !this.ensureContext()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(195, now);
    osc.frequency.exponentialRampToValueAtTime(360, now + 0.14);
    osc.frequency.exponentialRampToValueAtTime(110, now + 0.36);
    g.gain.setValueAtTime(0.36, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.4);
  }

  playDisarm() {
    if (!this.enabled || !this.ensureContext()) return;
    const now = this.ctx.currentTime;
    const sub = this.ctx.createOscillator();
    const sg = this.ctx.createGain();
    sub.type = 'triangle';
    sub.frequency.setValueAtTime(160, now);
    sub.frequency.exponentialRampToValueAtTime(42, now + 0.32);
    sg.gain.setValueAtTime(0.42, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
    sub.connect(sg);
    sg.connect(this.master);
    sub.start(now);
    sub.stop(now + 0.36);

    [940, 1890, 3120, 4420].forEach((f, idx) => {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = idx % 2 === 0 ? 'square' : 'triangle';
      o.frequency.setValueAtTime(f, now);
      o.frequency.exponentialRampToValueAtTime(f * 0.84, now + 0.35);
      g.gain.setValueAtTime(0.15 / (idx + 1), now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
      o.connect(g);
      g.connect(this.master);
      o.start(now);
      o.stop(now + 0.4);
    });
  }

  playExecute() {
    if (!this.enabled || !this.ensureContext()) return;
    const now = this.ctx.currentTime;
    const drum = this.ctx.createOscillator();
    const dg = this.ctx.createGain();
    drum.type = 'sine';
    drum.frequency.setValueAtTime(125, now);
    drum.frequency.exponentialRampToValueAtTime(34, now + 0.45);
    dg.gain.setValueAtTime(0.52, now);
    dg.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
    drum.connect(dg);
    dg.connect(this.master);
    drum.start(now);
    drum.stop(now + 0.52);

    const chime = this.ctx.createOscillator();
    const cg = this.ctx.createGain();
    chime.type = 'sawtooth';
    chime.frequency.setValueAtTime(1560, now + 0.04);
    chime.frequency.exponentialRampToValueAtTime(520, now + 0.42);
    cg.gain.setValueAtTime(0.22, now + 0.04);
    cg.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
    chime.connect(cg);
    cg.connect(this.master);
    chime.start(now + 0.04);
    chime.stop(now + 0.48);
  }

  playWarning() {
    if (!this.enabled || !this.ensureContext()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(640, now);
    osc.frequency.setValueAtTime(480, now + 0.09);
    g.gain.setValueAtTime(0.16, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.26);
  }
}

// =========================================================================
// 2. 程序化水墨青石纹理与斗气/印章贴图工厂（零外部图片依赖）
// =========================================================================
const TextureFactory = {
  createArenaFloor() {
    const size = 1024;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    const cx = size / 2;
    const cy = size / 2;

    const grad = ctx.createRadialGradient(cx, cy, 35, cx, cy, cx);
    grad.addColorStop(0, '#223537');
    grad.addColorStop(0.55, '#172729');
    grad.addColorStop(0.86, '#111d1f');
    grad.addColorStop(1, '#091113');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    ctx.strokeStyle = 'rgba(135, 200, 185, 0.22)';
    ctx.lineWidth = 2.6;
    [130, 238, 352, 452, 492].forEach((r) => {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    });
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI * 2) / 16;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 130, cy + Math.sin(a) * 130);
      ctx.lineTo(cx + Math.cos(a) * 492, cy + Math.sin(a) * 492);
      ctx.stroke();
    }

    ctx.save();
    ctx.translate(cx, cy);
    ctx.globalAlpha = 0.28;
    ctx.fillStyle = '#8ad3c0';
    ctx.beginPath();
    ctx.arc(0, 0, 124, -Math.PI / 2, Math.PI / 2);
    ctx.arc(0, 62, 62, Math.PI / 2, -Math.PI / 2, true);
    ctx.arc(0, -62, 62, Math.PI / 2, -Math.PI / 2, false);
    ctx.fill();
    ctx.fillStyle = '#081113';
    ctx.beginPath();
    ctx.arc(0, -62, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#8ad3c0';
    ctx.beginPath();
    ctx.arc(0, 62, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(cx, cy);
    ctx.strokeStyle = 'rgba(225, 202, 132, 0.26)';
    ctx.lineWidth = 4;
    for (let i = 0; i < 8; i++) {
      ctx.save();
      ctx.rotate((i * Math.PI) / 4);
      for (let line = 0; line < 3; line++) {
        const y = -162 - line * 13;
        const broken = ((i >> line) & 1) === 1;
        ctx.beginPath();
        if (broken) {
          ctx.moveTo(-24, y);
          ctx.lineTo(-5, y);
          ctx.moveTo(5, y);
          ctx.lineTo(24, y);
        } else {
          ctx.moveTo(-24, y);
          ctx.lineTo(24, y);
        }
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.restore();

    const rng = createRng(4099);
    for (let i = 0; i < 480; i++) {
      const r = rng() * 485;
      const a = rng() * Math.PI * 2;
      const rad = 2 + rng() * 14;
      ctx.fillStyle = rng() > 0.5 ? 'rgba(92, 178, 146, 0.06)' : 'rgba(6, 12, 13, 0.16)';
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r, rad, 0, Math.PI * 2);
      ctx.fill();
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  },

  createTaijiDisc() {
    const s = 512;
    const c = document.createElement('canvas');
    c.width = s;
    c.height = s;
    const ctx = c.getContext('2d');
    const cx = s / 2;
    const cy = s / 2;

    const glow = ctx.createRadialGradient(cx, cy, 40, cx, cy, 250);
    glow.addColorStop(0, 'rgba(95, 224, 181, 0.34)');
    glow.addColorStop(0.7, 'rgba(95, 224, 181, 0.18)');
    glow.addColorStop(1, 'rgba(95, 224, 181, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, s, s);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.strokeStyle = '#9efbe0';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(0, 0, 178, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = 'rgba(242, 255, 250, 0.92)';
    ctx.beginPath();
    ctx.arc(0, 0, 166, -Math.PI / 2, Math.PI / 2);
    ctx.arc(0, 83, 83, Math.PI / 2, -Math.PI / 2, true);
    ctx.arc(0, -83, 83, Math.PI / 2, -Math.PI / 2, false);
    ctx.fill();

    ctx.fillStyle = 'rgba(10, 20, 22, 0.94)';
    ctx.beginPath();
    ctx.arc(0, 0, 166, Math.PI / 2, -Math.PI / 2);
    ctx.arc(0, -83, 83, -Math.PI / 2, Math.PI / 2, true);
    ctx.arc(0, 83, 83, -Math.PI / 2, Math.PI / 2, false);
    ctx.fill();

    ctx.fillStyle = '#091416';
    ctx.beginPath();
    ctx.arc(0, -83, 24, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#f2fffb';
    ctx.beginPath();
    ctx.arc(0, 83, 24, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(130, 255, 225, 0.85)';
    ctx.lineWidth = 5;
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.arc(0, 0, 214, i * Math.PI * 0.5 + 0.12, i * Math.PI * 0.5 + 0.85);
      ctx.stroke();
    }
    ctx.restore();

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  },

  // 街霸6 Drive Impact 风格浓墨朱砂霸体旋涡贴图
  createInkImpactRing() {
    const s = 512;
    const c = document.createElement('canvas');
    c.width = s;
    c.height = s;
    const ctx = c.getContext('2d');
    const cx = s / 2;
    const cy = s / 2;

    const grad = ctx.createRadialGradient(cx, cy, 35, cx, cy, 248);
    grad.addColorStop(0, 'rgba(12, 8, 12, 0.88)');
    grad.addColorStop(0.55, 'rgba(198, 38, 46, 0.62)');
    grad.addColorStop(0.82, 'rgba(255, 198, 92, 0.35)');
    grad.addColorStop(1, 'rgba(12, 8, 12, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, s, s);

    ctx.save();
    ctx.translate(cx, cy);
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI * 2) / 12;
      ctx.strokeStyle = i % 2 === 0 ? '#12080a' : '#ff5a52';
      ctx.lineWidth = i % 2 === 0 ? 14 : 7;
      ctx.beginPath();
      ctx.arc(0, 0, 145 + (i % 3) * 24, a, a + 0.42);
      ctx.stroke();
    }
    ctx.strokeStyle = '#ffe394';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(0, 0, 198, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  },

  createDisarmRing() {
    const s = 512;
    const c = document.createElement('canvas');
    c.width = s;
    c.height = s;
    const ctx = c.getContext('2d');
    const cx = s / 2;
    const cy = s / 2;

    const grad = ctx.createRadialGradient(cx, cy, 18, cx, cy, 248);
    grad.addColorStop(0, 'rgba(255, 92, 82, 0.88)');
    grad.addColorStop(0.45, 'rgba(225, 36, 44, 0.52)');
    grad.addColorStop(1, 'rgba(225, 36, 44, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, s, s);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.strokeStyle = '#ff6b6b';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(0, 0, 185, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#fff0d8';
    ctx.lineWidth = 14;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-165, -165);
    ctx.lineTo(165, 165);
    ctx.moveTo(165, -165);
    ctx.lineTo(-165, 165);
    ctx.stroke();

    ctx.strokeStyle = '#ff3838';
    ctx.lineWidth = 6;
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 140, Math.sin(a) * 140);
      ctx.lineTo(Math.cos(a) * 235, Math.sin(a) * 235);
      ctx.stroke();
    }
    ctx.restore();

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  },

  createKanjiSpriteTexture(char, fg, glowColor, border) {
    const s = 256;
    const c = document.createElement('canvas');
    c.width = s;
    c.height = s;
    const ctx = c.getContext('2d');

    const g = ctx.createRadialGradient(128, 128, 12, 128, 128, 118);
    g.addColorStop(0, glowColor);
    g.addColorStop(0.65, 'rgba(180, 20, 20, 0.25)');
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);

    if (border) {
      ctx.strokeStyle = fg;
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.arc(128, 128, 96, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.font = '900 132px "Microsoft YaHei", "Noto Sans SC", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#180506';
    ctx.strokeText(char, 128, 134);
    ctx.fillStyle = fg;
    ctx.fillText(char, 128, 134);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  },

  createExecutionBannerTexture() {
    const w = 1024;
    const h = 384;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');

    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate(-0.1);
    const inkGrad = ctx.createLinearGradient(-500, 0, 500, 0);
    inkGrad.addColorStop(0, 'rgba(8, 12, 14, 0)');
    inkGrad.addColorStop(0.18, 'rgba(8, 12, 14, 0.92)');
    inkGrad.addColorStop(0.5, 'rgba(22, 6, 8, 0.96)');
    inkGrad.addColorStop(0.82, 'rgba(8, 12, 14, 0.92)');
    inkGrad.addColorStop(1, 'rgba(8, 12, 14, 0)');
    ctx.fillStyle = inkGrad;
    ctx.beginPath();
    ctx.moveTo(-510, -14);
    ctx.lineTo(510, -48);
    ctx.lineTo(510, 48);
    ctx.lineTo(-510, 14);
    ctx.closePath();
    ctx.fill();

    const redGrad = ctx.createLinearGradient(-480, 0, 480, 0);
    redGrad.addColorStop(0, 'rgba(255, 68, 68, 0)');
    redGrad.addColorStop(0.3, 'rgba(255, 70, 70, 0.95)');
    redGrad.addColorStop(0.5, '#fff5dc');
    redGrad.addColorStop(0.7, 'rgba(255, 70, 70, 0.95)');
    redGrad.addColorStop(1, 'rgba(255, 68, 68, 0)');
    ctx.fillStyle = redGrad;
    ctx.fillRect(-490, -7, 980, 14);
    ctx.restore();

    ctx.save();
    ctx.fillStyle = 'rgba(182, 24, 30, 0.92)';
    ctx.strokeStyle = '#ffd5c8';
    ctx.lineWidth = 4;
    ctx.fillRect(w / 2 - 224, h / 2 - 66, 448, 126);
    ctx.strokeRect(w / 2 - 224, h / 2 - 66, 448, 126);

    ctx.font = '900 76px "Microsoft YaHei", "Noto Sans SC", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 8;
    ctx.strokeStyle = '#190405';
    ctx.strokeText('破绽 · 一闪', w / 2, h / 2 - 2);
    ctx.fillStyle = '#fff5e4';
    ctx.fillText('破绽 · 一闪', w / 2, h / 2 - 2);
    ctx.restore();

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  },

  createFloatingTextTexture(text, color, subText) {
    const w = 384;
    const h = 128;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, w, h);

    ctx.font = '900 50px "Microsoft YaHei", "Noto Sans SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 10;
    ctx.strokeStyle = 'rgba(7, 13, 14, 0.94)';
    ctx.strokeText(text, w / 2, subText ? 48 : 64);
    ctx.fillStyle = color;
    ctx.fillText(text, w / 2, subText ? 48 : 64);

    if (subText) {
      ctx.font = '800 25px Consolas, "Microsoft YaHei", sans-serif';
      ctx.lineWidth = 6;
      ctx.strokeText(subText, w / 2, 96);
      ctx.fillStyle = '#e7f8f4';
      ctx.fillText(subText, w / 2, 96);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  },
};

// =========================================================================
// 3. 七通道 FeedbackDirector（严格遵循 game-hit-feel-guide 护栏 + 活体顿帧角色元信息）
// =========================================================================
class FeedbackDirector {
  constructor() {
    this.realTime = 0;
    this.hitstopRemaining = 0;
    this.hitstopVictim = 'boss';
    this.hitstopDir = { x: 1, z: 0 };
    this.hitstopHistory = [];
    this.flashHistory = [];
    this.trauma = 0;
    this.pendingImpulses = [];
    this.inputBuffer = [];
    this.flashIntensity = 0;
    this.flashColor = 0xffffff;
    this.cameraZoomTarget = 0;
    this.cameraZoom = 0;
    this.cinematicBars = 0;
    this.cinematicTarget = 0;
    this.perfectParrySlowTimer = 0;
  }

  reset() {
    this.realTime = 0;
    this.hitstopRemaining = 0;
    this.hitstopVictim = 'boss';
    this.hitstopDir = { x: 1, z: 0 };
    this.hitstopHistory.length = 0;
    this.flashHistory.length = 0;
    this.trauma = 0;
    this.pendingImpulses.length = 0;
    this.inputBuffer.length = 0;
    this.flashIntensity = 0;
    this.cameraZoomTarget = 0;
    this.cameraZoom = 0;
    this.cinematicBars = 0;
    this.cinematicTarget = 0;
    this.perfectParrySlowTimer = 0;
  }

  getHitstopBudgetUsedMs() {
    const cutoff = this.realTime - 1.0;
    let sum = 0;
    for (let i = this.hitstopHistory.length - 1; i >= 0; i--) {
      if (this.hitstopHistory[i].t >= cutoff) sum += this.hitstopHistory[i].ms;
    }
    return sum;
  }

  getFlashCountLastSecond() {
    const cutoff = this.realTime - 1.0;
    let count = 0;
    for (let i = this.flashHistory.length - 1; i >= 0; i--) {
      if (this.flashHistory[i] >= cutoff) count++;
    }
    return count;
  }

  requestHitstop(frames, victim = 'boss', dir = null) {
    const reqMs = (frames / 60) * 1000;
    const usedMs = this.getHitstopBudgetUsedMs();
    const availMs = Math.max(0, 300 - usedMs);
    const grantedMs = Math.min(reqMs, availMs);
    if (grantedMs >= 8) {
      const grantedSec = grantedMs / 1000;
      if (grantedSec > this.hitstopRemaining) {
        this.hitstopRemaining = grantedSec;
        this.hitstopVictim = victim;
        if (dir) this.hitstopDir = dir;
      }
      this.hitstopHistory.push({ t: this.realTime, ms: grantedMs });
    }
    return grantedMs;
  }

  triggerPerfectParrySlow(durationSec = 0.22) {
    this.perfectParrySlowTimer = Math.max(this.perfectParrySlowTimer, durationSec);
    this.cameraZoomTarget = Math.max(this.cameraZoomTarget, 0.42);
  }

  requestScreenFlash(colorHex, strength) {
    if (this.getFlashCountLastSecond() >= 3) return false;
    this.flashHistory.push(this.realTime);
    this.flashColor = colorHex;
    this.flashIntensity = Math.max(this.flashIntensity, clamp(strength, 0.08, 0.44));
    return true;
  }

  addTrauma(amount) {
    this.trauma = clamp(this.trauma + amount, 0, 1.0);
  }

  queuePostHitstopImpulse(fn) {
    if (this.hitstopRemaining > 0.001) {
      this.pendingImpulses.push(fn);
    } else {
      fn();
    }
  }

  bufferInput(action) {
    const expiresAt = this.realTime + 0.12;
    this.inputBuffer = this.inputBuffer.filter((it) => it.action !== action);
    this.inputBuffer.push({ action, expiresAt });
  }

  consumeBufferedInput(predicate) {
    for (let i = 0; i < this.inputBuffer.length; i++) {
      const item = this.inputBuffer[i];
      if (item.expiresAt >= this.realTime && predicate(item.action)) {
        this.inputBuffer.splice(i, 1);
        return item.action;
      }
    }
    return null;
  }

  update(dt) {
    this.realTime += dt;
    const cutoff = this.realTime - 1.0;
    while (this.hitstopHistory.length && this.hitstopHistory[0].t < cutoff) this.hitstopHistory.shift();
    while (this.flashHistory.length && this.flashHistory[0] < cutoff) this.flashHistory.shift();
    while (this.inputBuffer.length && this.inputBuffer[0].expiresAt < this.realTime) this.inputBuffer.shift();

    if (this.perfectParrySlowTimer > 0) {
      this.perfectParrySlowTimer = Math.max(0, this.perfectParrySlowTimer - dt);
      if (this.perfectParrySlowTimer === 0 && this.cinematicTarget < 0.5) {
        this.cameraZoomTarget = 0;
      }
    }

    if (this.hitstopRemaining > 0) {
      this.hitstopRemaining = Math.max(0, this.hitstopRemaining - dt);
      if (this.hitstopRemaining === 0 && this.pendingImpulses.length > 0) {
        const list = this.pendingImpulses.splice(0, this.pendingImpulses.length);
        for (let i = 0; i < list.length; i++) list[i]();
      }
    }

    this.trauma = Math.max(0, this.trauma - dt * 1.9);
    this.flashIntensity = Math.max(0, this.flashIntensity - dt * 3.8);
    this.cameraZoom = lerp(this.cameraZoom, this.cameraZoomTarget, clamp(dt * 8, 0, 1));
    this.cinematicBars = lerp(this.cinematicBars, this.cinematicTarget, clamp(dt * 9, 0, 1));
  }

  getRotationShake() {
    const s = this.trauma * this.trauma;
    if (s < 0.0005) return { pitch: 0, yaw: 0 };
    const t = this.realTime * 48;
    return {
      pitch: Math.sin(t * 1.13) * 0.048 * s,
      yaw: Math.cos(t * 1.47) * 0.062 * s,
    };
  }

  getBufferSummary() {
    if (!this.inputBuffer.length) return '空';
    const labels = {
      light: 'J斩',
      special: 'K技',
      parry: 'F招',
      rush: '生冲',
      impact: '墨霸',
      taiji: 'Q卸',
      disarm: 'E振',
      leap: '踏刃',
      execute: 'R一闪',
    };
    return this.inputBuffer
      .map((it) => `${labels[it.action] || it.action} ${Math.max(0, Math.round((it.expiresAt - this.realTime) * 1000))}ms`)
      .join(' · ');
  }
}

// =========================================================================
// 4. 月夜青竹水墨庭院 & 65 骨真蒙皮双武侠场景（Capcom 八大支柱接入）
// =========================================================================
class WuxiaScene3D {
  constructor(canvas, assets) {
    this.canvas = canvas;
    this.assets = assets;
    this.rng = createRng(202612);

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0c1719);
    this.scene.fog = new THREE.FogExp2(0x0e1c1e, 0.024);
    this.scene.environment = createStudioEnvMap(this.renderer, 'wuxia');

    this.camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 140);
    this.camera.position.set(0, 2.8, 7.6);
    this.scene.add(this.camera);

    this.orbitYaw = 0;
    this.orbitPitch = 0.24;
    this.orbitDist = 7.4;
    this.cameraLookTarget = new THREE.Vector3(0, 1.25, 0);

    this.envTime = 0;
    this.windGust = 0;
    this.slashes = [];
    this.sparks = [];
    this.floaters = [];

    this._initLights();
    this._initCourtyard();
    this._initBambooInstanced();
    this._initFallingLeaves();
    this._initCameraOverlays();
    this._initSkinnedFighters();
    this._initCombatVfx();
    this._initSparkPool();

    this.resize();
  }

  resize() {
    const parent = this.canvas.parentElement;
    const w = Math.max(320, parent ? parent.clientWidth : 920);
    const h = Math.max(200, parent ? parent.clientHeight : 518);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  resetCameraOrbit() {
    this.orbitYaw = 0;
    this.orbitPitch = 0.24;
    this.orbitDist = 7.4;
  }

  _initLights() {
    const hemi = new THREE.HemisphereLight(0xd2f2e8, 0x162423, 0.95);
    this.scene.add(hemi);

    const moonDir = new THREE.DirectionalLight(0xfff5e4, 1.55);
    moonDir.position.set(7.5, 13.5, 9.5);
    moonDir.castShadow = true;
    moonDir.shadow.mapSize.width = 1024;
    moonDir.shadow.mapSize.height = 1024;
    moonDir.shadow.camera.near = 2;
    moonDir.shadow.camera.far = 32;
    const d = 11;
    moonDir.shadow.camera.left = -d;
    moonDir.shadow.camera.right = d;
    moonDir.shadow.camera.top = d;
    moonDir.shadow.camera.bottom = -d;
    moonDir.shadow.bias = -0.0004;
    this.scene.add(moonDir);

    const jadeRim = new THREE.DirectionalLight(0x6eecc6, 0.92);
    jadeRim.position.set(-9, 6.5, -9);
    this.scene.add(jadeRim);

    const warmFill = new THREE.DirectionalLight(0xffcb88, 0.45);
    warmFill.position.set(6, 3.5, -7);
    this.scene.add(warmFill);

    this.impactLight = new THREE.PointLight(0xffd275, 0, 12, 1.8);
    this.impactLight.position.set(0, 1.8, 0);
    this.scene.add(this.impactLight);
  }

  _initCourtyard() {
    const floorTex = TextureFactory.createArenaFloor();
    const topGeo = new THREE.CylinderGeometry(ARENA_RADIUS + 0.5, ARENA_RADIUS + 0.85, 0.58, 56);
    const topMat = new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.42,
      metalness: 0.22,
      envMapIntensity: 1.15,
    });
    const platform = new THREE.Mesh(topGeo, topMat);
    platform.position.y = -0.29;
    platform.receiveShadow = true;
    this.scene.add(platform);

    const step = new THREE.Mesh(
      new THREE.CylinderGeometry(ARENA_RADIUS + 1.35, ARENA_RADIUS + 1.95, 0.52, 56),
      new THREE.MeshStandardMaterial({ color: 0x162426, roughness: 0.78, metalness: 0.1 })
    );
    step.position.y = -0.8;
    step.receiveShadow = true;
    this.scene.add(step);

    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(62, 48),
      new THREE.MeshStandardMaterial({ color: 0x0a1415, roughness: 0.9, metalness: 0.06 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -1.06;
    this.scene.add(ground);

    const addMountainRing = (radius, heightBase, amp, color, opacity, yOff) => {
      const geo = new THREE.CylinderGeometry(radius, radius + 3, heightBase, 64, 1, true);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i);
        if (y > 0) {
          const a = Math.atan2(pos.getZ(i), pos.getX(i));
          const ridge =
            Math.sin(a * 5 + yOff) * amp +
            Math.cos(a * 11 - 0.8) * (amp * 0.45) +
            Math.sin(a * 17) * (amp * 0.22);
          pos.setY(i, y + ridge);
        }
      }
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(
        geo,
        new THREE.MeshBasicMaterial({
          color, side: THREE.BackSide, transparent: true, opacity, fog: false,
        })
      );
      mesh.position.y = heightBase * 0.35 + yOff;
      this.scene.add(mesh);
    };
    addMountainRing(44, 14, 4.2, 0x132629, 0.74, -1.0);
    addMountainRing(56, 20, 6.0, 0x1c373a, 0.46, 0.5);

    const moon = new THREE.Mesh(
      new THREE.CircleGeometry(4.2, 32),
      new THREE.MeshBasicMaterial({ color: 0xecfbf3, transparent: true, opacity: 0.85, fog: false })
    );
    moon.position.set(-13, 12.2, -35);
    this.scene.add(moon);

    const moonHalo = new THREE.Mesh(
      new THREE.CircleGeometry(8.2, 32),
      new THREE.MeshBasicMaterial({ color: 0x6ddbc0, transparent: true, opacity: 0.16, fog: false })
    );
    moonHalo.position.set(-13, 12.2, -35.2);
    this.scene.add(moonHalo);

    const rockSpecs = [
      { model: 'Rock1', pos: [-9.2, -0.1, -6.4], scale: 1.55, rotY: 0.6 },
      { model: 'Rock2', pos: [8.9, -0.12, -6.8], scale: 1.7, rotY: 2.1 },
      { model: 'Rock1', pos: [-10.8, -0.18, 2.2], scale: 1.35, rotY: 1.4 },
      { model: 'Rock2', pos: [10.6, -0.15, 2.5], scale: 1.45, rotY: -0.9 },
      { model: 'Rock1', pos: [1.8, -0.16, -10.8], scale: 1.85, rotY: 0.3 },
      { model: 'Rock2', pos: [-3.4, -0.18, -11.2], scale: 1.4, rotY: 2.8 },
    ];
    for (const sp of rockSpecs) {
      const rock = this.assets.cloneModel(sp.model);
      if (!rock) continue;
      rock.traverse((o) => {
        if (o.isMesh) {
          o.castShadow = true;
          o.receiveShadow = true;
          o.material = new THREE.MeshStandardMaterial({
            color: 0x263a3a, roughness: 0.82, metalness: 0.1, envMapIntensity: 0.9,
          });
        }
      });
      rock.position.set(sp.pos[0], sp.pos[1], sp.pos[2]);
      rock.scale.setScalar(sp.scale);
      rock.rotation.y = sp.rotY;
      this.scene.add(rock);
    }

    const lanternMat = new THREE.MeshStandardMaterial({ color: 0x293b3c, roughness: 0.78, metalness: 0.12 });
    const glowMat = new THREE.MeshBasicMaterial({ color: 0xffd788 });
    const lanternAngles = [Math.PI * 0.23, Math.PI * 0.77, -Math.PI * 0.25, -Math.PI * 0.75];
    lanternAngles.forEach((ang, idx) => {
      const r = ARENA_RADIUS + 0.52;
      const g = new THREE.Group();
      g.position.set(Math.cos(ang) * r, 0, Math.sin(ang) * r);

      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 2.0, 8), lanternMat);
      post.position.y = 1.0;
      post.castShadow = true;
      g.add(post);

      const core = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.38, 0.3), glowMat);
      core.position.y = 2.18;
      g.add(core);

      const roof = new THREE.Mesh(new THREE.ConeGeometry(0.5, 0.34, 4), lanternMat);
      roof.position.y = 2.54;
      roof.rotation.y = Math.PI / 4;
      g.add(roof);

      if (idx < 2) {
        const pt = new THREE.PointLight(0xffcb74, 0.9, 10.5, 1.8);
        pt.position.y = 2.25;
        g.add(pt);
      }
      this.scene.add(g);
    });
  }

  _initBambooInstanced() {
    const count = 48;
    this.bambooMeta = [];
    const segsPerStalk = 5;

    const stalkGeo = new THREE.CylinderGeometry(0.09, 0.12, 11.4, 7);
    stalkGeo.translate(0, 5.7, 0);
    const stalkMat = new THREE.MeshStandardMaterial({ color: 0x24624a, roughness: 0.54, metalness: 0.1 });
    this.bambooStalks = new THREE.InstancedMesh(stalkGeo, stalkMat, count);
    this.bambooStalks.castShadow = true;
    this.scene.add(this.bambooStalks);

    const nodeGeo = new THREE.TorusGeometry(0.118, 0.022, 5, 10);
    nodeGeo.rotateX(Math.PI / 2);
    const nodeMat = new THREE.MeshStandardMaterial({ color: 0x5bb288, roughness: 0.55 });
    this.bambooNodes = new THREE.InstancedMesh(nodeGeo, nodeMat, count * segsPerStalk);
    this.scene.add(this.bambooNodes);

    const leafBladeGeo = new THREE.PlaneGeometry(0.18, 1.35);
    leafBladeGeo.translate(0, 0.65, 0);
    const crownMat = new THREE.MeshStandardMaterial({
      color: 0x358763, emissive: 0x0d281f, emissiveIntensity: 0.35, roughness: 0.66, side: THREE.DoubleSide,
    });
    this.bambooCrowns = new THREE.InstancedMesh(leafBladeGeo, crownMat, count * 6);
    this.scene.add(this.bambooCrowns);

    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + (this.rng() - 0.5) * 0.1;
      const rad = ARENA_RADIUS + 2.0 + this.rng() * 7.8;
      let x = Math.cos(ang) * rad;
      let z = Math.sin(ang) * rad;
      if (z > 3.8 && Math.abs(x) < 6.8) x += x >= 0 ? 6.8 : -6.8;
      this.bambooMeta.push({
        x,
        z,
        scale: 0.85 + this.rng() * 0.45,
        phase: this.rng() * Math.PI * 2,
        leanX: (this.rng() - 0.5) * 0.06,
        leanZ: (this.rng() - 0.5) * 0.06,
      });
    }

    this._dummy = new THREE.Object3D();
    this._updateBamboo(0);
  }

  _updateBamboo(t) {
    const dummy = this._dummy;
    const gust = this.windGust;
    let nIdx = 0;
    let cIdx = 0;

    for (let i = 0; i < this.bambooMeta.length; i++) {
      const b = this.bambooMeta[i];
      const rotZ = b.leanX + Math.sin(t * 1.35 + b.phase) * (0.032 + gust * 0.075);
      const rotX = b.leanZ + Math.cos(t * 1.1 + b.phase) * (0.024 + gust * 0.055);
      const baseY = -0.9;

      dummy.position.set(b.x, baseY, b.z);
      dummy.rotation.set(rotX, b.phase, rotZ);
      dummy.scale.set(b.scale, b.scale, b.scale);
      dummy.updateMatrix();
      this.bambooStalks.setMatrixAt(i, dummy.matrix);

      const dxPerH = -Math.sin(rotZ);
      const dzPerH = Math.sin(rotX);
      for (let seg = 1; seg <= 5; seg++) {
        const h = seg * 1.95 * b.scale;
        dummy.position.set(b.x + dxPerH * h, baseY + h, b.z + dzPerH * h);
        dummy.rotation.set(rotX, b.phase, rotZ);
        dummy.scale.set(b.scale, b.scale, b.scale);
        dummy.updateMatrix();
        this.bambooNodes.setMatrixAt(nIdx++, dummy.matrix);
      }

      for (let k = 0; k < 6; k++) {
        const h = (5.0 + (k % 3) * 1.85) * b.scale;
        const sideAng = b.phase + k * 1.15;
        dummy.position.set(b.x + dxPerH * h, baseY + h, b.z + dzPerH * h);
        dummy.rotation.set(
          0.55 + Math.sin(t * 2.1 + b.phase + k) * (0.12 + gust * 0.2),
          sideAng,
          0.78 + (k % 2 === 0 ? 0.25 : -0.25)
        );
        dummy.scale.set(b.scale * 1.1, b.scale * (0.85 + (k % 3) * 0.2), 1);
        dummy.updateMatrix();
        this.bambooCrowns.setMatrixAt(cIdx++, dummy.matrix);
      }
    }

    this.bambooStalks.instanceMatrix.needsUpdate = true;
    this.bambooNodes.instanceMatrix.needsUpdate = true;
    this.bambooCrowns.instanceMatrix.needsUpdate = true;
  }

  _initFallingLeaves() {
    const count = 135;
    const geo = new THREE.PlaneGeometry(0.28, 0.08);
    const mat = new THREE.MeshStandardMaterial({
      color: 0x67d8a7, emissive: 0x164433, emissiveIntensity: 0.4, side: THREE.DoubleSide, roughness: 0.5,
    });
    this.leavesMesh = new THREE.InstancedMesh(geo, mat, count);
    this.scene.add(this.leavesMesh);

    this.leavesData = [];
    for (let i = 0; i < count; i++) {
      this.leavesData.push({
        x: (this.rng() - 0.5) * 20,
        y: 0.4 + this.rng() * 10,
        z: -9.5 + this.rng() * 14.2,
        vx: 0.35 + this.rng() * 0.45,
        vy: -(0.42 + this.rng() * 0.6),
        vz: (this.rng() - 0.5) * 0.35,
        rx: this.rng() * Math.PI,
        ry: this.rng() * Math.PI,
        rz: this.rng() * Math.PI,
        spin: 1.5 + this.rng() * 2.6,
      });
    }
    this._updateLeaves(0.016);
  }

  burstLeaves(origin, power) {
    this.windGust = Math.min(1.8, this.windGust + power * 0.55);
    for (let i = 0; i < this.leavesData.length; i++) {
      const lf = this.leavesData[i];
      const dx = lf.x - origin.x;
      const dz = lf.z - origin.z;
      const dist = Math.hypot(dx, dz) + 0.5;
      if (dist < 10.5) {
        const push = (power * 3.6) / dist;
        lf.vx += (dx / dist) * push;
        lf.vz += (dz / dist) * push;
        lf.vy += push * 0.45;
      }
    }
  }

  _updateLeaves(dt) {
    const dummy = this._dummy;
    for (let i = 0; i < this.leavesData.length; i++) {
      const lf = this.leavesData[i];
      lf.x += (lf.vx + Math.sin(this.envTime * 1.5 + i) * 0.42) * dt;
      lf.y += lf.vy * dt;
      lf.z += lf.vz * dt;
      lf.vx = lerp(lf.vx, 0.42 + this.windGust * 1.0, dt * 1.5);
      lf.vy = lerp(lf.vy, -0.58, dt * 1.6);
      lf.vz = lerp(lf.vz, 0.08, dt * 1.5);
      lf.rx += lf.spin * dt;
      lf.ry += lf.spin * 0.7 * dt;

      if (lf.y < 0.05 || Math.abs(lf.x) > 13.5 || lf.z < -11 || lf.z > 4.6) {
        lf.x = (this.rng() - 0.5) * 19;
        lf.y = 7.8 + this.rng() * 4.2;
        lf.z = -9.5 + this.rng() * 13.2;
        lf.vx = 0.35 + this.rng() * 0.4;
        lf.vy = -(0.42 + this.rng() * 0.55);
        lf.vz = (this.rng() - 0.5) * 0.25;
      }

      dummy.position.set(lf.x, lf.y, lf.z);
      dummy.rotation.set(lf.rx, lf.ry, lf.rz);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      this.leavesMesh.setMatrixAt(i, dummy.matrix);
    }
    this.leavesMesh.instanceMatrix.needsUpdate = true;
  }

  _initCameraOverlays() {
    const barMat = new THREE.MeshBasicMaterial({
      color: 0x05090a, transparent: true, opacity: 0.96, depthTest: false, depthWrite: false,
    });
    this.topBar = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 0.36), barMat);
    this.topBar.position.set(0, 1.05, -1.6);
    this.topBar.renderOrder = 998;
    this.camera.add(this.topBar);

    this.bottomBar = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 0.36), barMat);
    this.bottomBar.position.set(0, -1.05, -1.6);
    this.bottomBar.renderOrder = 998;
    this.camera.add(this.bottomBar);

    this.flashQuad = new THREE.Mesh(
      new THREE.PlaneGeometry(4.5, 2.8),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        depthTest: false,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    this.flashQuad.position.set(0, 0, -1.55);
    this.flashQuad.renderOrder = 997;
    this.camera.add(this.flashQuad);

    this.execBanner = new THREE.Mesh(
      new THREE.PlaneGeometry(1.9, 0.72),
      new THREE.MeshBasicMaterial({
        map: TextureFactory.createExecutionBannerTexture(),
        transparent: true,
        opacity: 0,
        depthTest: false,
        depthWrite: false,
      })
    );
    this.execBanner.position.set(0, 0.22, -1.52);
    this.execBanner.renderOrder = 999;
    this.camera.add(this.execBanner);
    this.execBannerTimer = 0;
  }

  _initSkinnedFighters() {
    // ① 青玉墨衫江湖剑客（双手二骨 IK + VerletCapeSolver 披风）
    this.playerFighter = spawnFighter(this.assets, {
      bodyColor: 0x274d50,
      bodyMetalness: 0.24,
      bodyRoughness: 0.54,
      accentColor: 0x5fe0b5,
      weapon: 'Katana',
      weaponLength: 1.24,
      weaponTint: 0xe6f4f6,
      weaponEmissive: 0x16383a,
      weaponEmissiveIntensity: 0.22,
      helmet: null,
      shoulders: null,
      armor: null,
      capeColor: 0xdff5ee,
      scale: 1.0,
      initialClip: 'Sword_Idle',
      twoHandMode: 'pommel',
    });
    this.scene.add(this.playerFighter.root);

    if (this.playerFighter.bones.Head) {
      const hatGroup = new THREE.Group();
      hatGroup.position.set(0, 0.145, 0.008);
      hatGroup.rotation.set(-0.08, 0, 0);

      const hatMat = new THREE.MeshStandardMaterial({
        color: 0xc8a464, roughness: 0.72, metalness: 0.08, envMapIntensity: 0.85,
      });
      const goldMat = new THREE.MeshStandardMaterial({
        color: 0xe5be64, roughness: 0.28, metalness: 0.82,
      });
      const hatCone = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.175, 24), hatMat);
      hatCone.position.y = 0.095;
      hatCone.castShadow = true;
      hatGroup.add(hatCone);

      const hatRim = new THREE.Mesh(new THREE.TorusGeometry(0.415, 0.015, 8, 28), goldMat);
      hatRim.rotation.x = Math.PI / 2;
      hatRim.position.y = 0.012;
      hatGroup.add(hatRim);

      const hatTop = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 8), goldMat);
      hatTop.position.y = 0.185;
      hatGroup.add(hatTop);

      const hatVeil = new THREE.Mesh(
        new THREE.CylinderGeometry(0.38, 0.42, 0.13, 22, 1, true),
        new THREE.MeshStandardMaterial({
          color: 0x62e5ba, transparent: true, opacity: 0.22, side: THREE.DoubleSide,
        })
      );
      hatVeil.position.y = -0.05;
      hatGroup.add(hatVeil);

      this.playerFighter.bones.Head.add(hatGroup);
    }

    // 侠客飘逸青玉腰带与延迟追随双垂带（CEDEC 2024 顿帧不冻）
    this.sashAngle = 0.18;
    this.sashVel = 0;
    if (this.playerFighter.bones.spine_01) {
      const sashGroup = new THREE.Group();
      const sashMat = new THREE.MeshStandardMaterial({ color: 0x162d30, roughness: 0.6, metalness: 0.15 });
      const jadeMat = new THREE.MeshStandardMaterial({
        color: 0x5fe0b5, emissive: 0x185745, emissiveIntensity: 0.35, roughness: 0.22, metalness: 0.4,
      });
      const belt = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.032, 8, 18), sashMat);
      belt.rotation.x = Math.PI / 2;
      sashGroup.add(belt);

      const jadePendant = new THREE.Mesh(new THREE.OctahedronGeometry(0.045, 0), jadeMat);
      jadePendant.position.set(0.12, -0.07, 0.12);
      sashGroup.add(jadePendant);

      const ribbonMat = new THREE.MeshStandardMaterial({ color: 0xdff8f0, roughness: 0.55, side: THREE.DoubleSide });
      this.sashRibbonL = new THREE.Mesh(new THREE.PlaneGeometry(0.065, 0.58), ribbonMat);
      this.sashRibbonL.position.set(-0.11, -0.3, -0.14);
      sashGroup.add(this.sashRibbonL);
      this.sashRibbonR = new THREE.Mesh(new THREE.PlaneGeometry(0.065, 0.62), ribbonMat);
      this.sashRibbonR.position.set(0.11, -0.32, -0.14);
      sashGroup.add(this.sashRibbonR);

      this.playerFighter.bones.spine_01.add(sashGroup);
    }

    this.playerWeapons = {};
    this._initExtraPlayerWeapons();

    // 玩家长枪蓝霸体气焰罩 + 浓墨朱砂 Drive Impact 霸体气罩
    this.playerBlueAura = new THREE.Mesh(
      new THREE.CylinderGeometry(0.55, 0.72, 1.95, 20, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0x54c5ff, transparent: true, opacity: 0, side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending, depthWrite: false,
      })
    );
    this.playerBlueAura.position.y = 1.0;
    this.playerFighter.root.add(this.playerBlueAura);

    this.playerImpactAura = new THREE.Mesh(
      new THREE.CylinderGeometry(0.68, 0.92, 2.05, 22, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xff4b47, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false,
      })
    );
    this.playerImpactAura.position.y = 1.02;
    this.playerFighter.root.add(this.playerImpactAura);

    // ② 绯衣玄甲刀客（Boss · 断岳）
    this.bossFighter = spawnFighter(this.assets, {
      bodyColor: 0x1b1e27,
      bodyMetalness: 0.62,
      bodyRoughness: 0.34,
      accentColor: 0xd9383a,
      weapon: 'Katana',
      weaponLength: 1.44,
      weaponTint: 0xd2deea,
      weaponEmissive: 0x1c2635,
      weaponEmissiveIntensity: 0.25,
      helmet: 'Helmet2',
      helmetTint: 0x2e3442,
      shoulders: 'ShoulderPads',
      shouldersTint: 0x3b4150,
      armor: 'Armor_Black',
      armorTint: 0x232732,
      capeColor: 0x871d29,
      scale: 1.12,
      initialClip: 'Sword_Idle',
      twoHandMode: 'pommel',
    });
    this.scene.add(this.bossFighter.root);

    // 独立飞出真 3D Katana.glb（红光振刀高空挑飞自旋插地）
    const flyClone = this.assets.cloneModel('Katana');
    this.flyingBlade = new THREE.Group();
    if (flyClone) {
      const box = new THREE.Box3().setFromObject(flyClone);
      const sz = new THREE.Vector3();
      const ct = new THREE.Vector3();
      box.getSize(sz);
      box.getCenter(ct);
      const sc = 1.48 / Math.max(sz.x, sz.y, sz.z, 1e-4);
      flyClone.scale.multiplyScalar(sc);
      flyClone.position.set(-ct.x * sc, -ct.y * sc, -ct.z * sc);
      flyClone.traverse((o) => {
        if (o.isMesh) {
          o.castShadow = true;
          o.material = new THREE.MeshStandardMaterial({
            color: 0xd8e5f2, metalness: 0.88, roughness: 0.22, envMapIntensity: 1.4,
          });
        }
      });
      this.flyingBlade.add(flyClone);
    }
    this.flyingBlade.visible = false;
    this.scene.add(this.flyingBlade);

    this.bossBlueAura = new THREE.Mesh(
      new THREE.CylinderGeometry(0.68, 0.88, 2.05, 22, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0x3ec6ff, transparent: true, opacity: 0, side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending, depthWrite: false,
      })
    );
    this.bossBlueAura.position.y = 1.05;
    this.bossFighter.root.add(this.bossBlueAura);

    this.bossBlueRing = new THREE.Mesh(
      new THREE.RingGeometry(0.82, 1.18, 32),
      new THREE.MeshBasicMaterial({
        color: 0x79dcff, transparent: true, opacity: 0, side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending, depthWrite: false,
      })
    );
    this.bossBlueRing.rotation.x = -Math.PI / 2;
    this.bossBlueRing.position.y = 0.05;
    this.bossFighter.root.add(this.bossBlueRing);

    this.perilSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: TextureFactory.createKanjiSpriteTexture('危', '#ff4949', 'rgba(255, 65, 65, 0.88)', false),
        transparent: true, opacity: 0, depthTest: false,
      })
    );
    this.perilSprite.position.set(0, 2.42, 0);
    this.perilSprite.scale.set(1.22, 1.22, 1);
    this.perilSprite.renderOrder = 60;
    this.bossFighter.root.add(this.perilSprite);

    this.breakPoint = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: TextureFactory.createKanjiSpriteTexture('破', '#ffe18c', 'rgba(235, 38, 42, 0.95)', true),
        transparent: true, opacity: 0, depthTest: false,
      })
    );
    this.breakPoint.position.set(0, 1.18, 0.46);
    this.breakPoint.scale.set(0.92, 0.92, 1);
    this.breakPoint.renderOrder = 65;
    this.bossFighter.root.add(this.breakPoint);

    this.playerTrail = new SwordTrailRibbon(this.scene, {
      maxSamples: 16, subdivisions: 3, lifetime: 0.22, color: 0x5fe0b5, tipColor: 0xfff3c4,
    });
    this.bossTrail = new SwordTrailRibbon(this.scene, {
      maxSamples: 13, subdivisions: 3, lifetime: 0.2, color: 0xff5252, tipColor: 0xffe4b8,
    });
    this.ghosts = new GhostAfterimagePool(this.scene, 14);

    this.skinnedMeshCount =
      (this.playerFighter.skinnedMeshes?.length || 0) +
      (this.bossFighter.skinnedMeshes?.length || 0);
  }

  _initExtraPlayerWeapons() {
    const handR = this.playerFighter.bones.hand_r;
    if (!handR) return;

    this.playerWeapons.tangdao = {
      group: this.playerFighter.weaponGroup,
      anchors: this.playerFighter.weaponAnchors,
    };

    const taijiGroup = new THREE.Group();
    taijiGroup.position.copy(this.playerFighter.weaponGroup.position);
    taijiGroup.rotation.copy(this.playerFighter.weaponGroup.rotation);
    const swordSrc = this.assets.cloneModel('Sword');
    const tjBase = new THREE.Object3D();
    const tjTip = new THREE.Object3D();
    if (swordSrc) {
      swordSrc.updateMatrixWorld(true);
      const b = new THREE.Box3().setFromObject(swordSrc);
      const sz = new THREE.Vector3();
      const ct = new THREE.Vector3();
      b.getSize(sz);
      b.getCenter(ct);
      const sc = 1.16 / Math.max(sz.x, sz.y, sz.z, 1e-4);
      swordSrc.scale.multiplyScalar(sc);
      swordSrc.updateMatrixWorld(true);
      const b2 = new THREE.Box3().setFromObject(swordSrc);
      const sz2 = new THREE.Vector3();
      const ct2 = new THREE.Vector3();
      b2.getSize(sz2);
      b2.getCenter(ct2);
      const holder = new THREE.Group();
      if (sz2.z >= sz2.y && sz2.z >= sz2.x) {
        swordSrc.position.set(-ct2.x, -ct2.y, -(b2.min.z + sz2.z * 0.16));
        holder.add(swordSrc);
        holder.rotation.x = -Math.PI / 2;
      } else if (sz2.x >= sz2.y && sz2.x >= sz2.z) {
        swordSrc.position.set(-(b2.min.x + sz2.x * 0.16), -ct2.y, -ct2.z);
        holder.add(swordSrc);
        holder.rotation.z = Math.PI / 2;
      } else {
        swordSrc.position.set(-ct2.x, -(b2.min.y + sz2.y * 0.16), -ct2.z);
        holder.add(swordSrc);
      }
      holder.traverse((o) => {
        if (o.isMesh) {
          o.castShadow = true;
          o.material = new THREE.MeshStandardMaterial({
            color: 0xdffdf4, emissive: 0x206855, emissiveIntensity: 0.32,
            metalness: 0.88, roughness: 0.2, envMapIntensity: 1.4,
          });
        }
      });
      taijiGroup.add(holder);
    }
    tjBase.position.set(0, 0.18, 0);
    tjTip.position.set(0, 0.98, 0);
    taijiGroup.add(tjBase, tjTip);
    taijiGroup.visible = false;
    handR.add(taijiGroup);
    this.playerWeapons.taiji = { group: taijiGroup, anchors: { base: tjBase, tip: tjTip } };

    const spearGroup = new THREE.Group();
    spearGroup.position.copy(this.playerFighter.weaponGroup.position);
    spearGroup.rotation.copy(this.playerFighter.weaponGroup.rotation);
    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.02, 2.05, 8),
      new THREE.MeshStandardMaterial({ color: 0x2a1d17, roughness: 0.62, metalness: 0.18 })
    );
    shaft.position.y = 0.56;
    shaft.castShadow = true;
    spearGroup.add(shaft);

    const collar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.028, 0.024, 0.08, 8),
      new THREE.MeshStandardMaterial({ color: 0xdab45c, metalness: 0.85, roughness: 0.28 })
    );
    collar.position.y = 1.56;
    spearGroup.add(collar);

    const tassel = new THREE.Mesh(
      new THREE.ConeGeometry(0.068, 0.18, 10),
      new THREE.MeshStandardMaterial({ color: 0xd93038, emissive: 0x45080a, roughness: 0.65 })
    );
    tassel.position.y = 1.48;
    tassel.rotation.x = Math.PI;
    spearGroup.add(tassel);

    const tipMesh = new THREE.Mesh(
      new THREE.ConeGeometry(0.042, 0.36, 4),
      new THREE.MeshStandardMaterial({
        color: 0xeaf6ff, emissive: 0x204d66, emissiveIntensity: 0.35,
        metalness: 0.92, roughness: 0.18, envMapIntensity: 1.5,
      })
    );
    tipMesh.position.y = 1.77;
    tipMesh.castShadow = true;
    spearGroup.add(tipMesh);

    const spBase = new THREE.Object3D();
    const spTip = new THREE.Object3D();
    spBase.position.set(0, 1.38, 0);
    spTip.position.set(0, 1.96, 0);
    spearGroup.add(spBase, spTip);
    spearGroup.visible = false;
    handR.add(spearGroup);
    this.playerWeapons.spear = { group: spearGroup, anchors: { base: spBase, tip: spTip } };

    this.activePlayerWeapon = this.playerWeapons.tangdao;
  }

  setPlayerWeaponMesh(weaponId) {
    Object.keys(this.playerWeapons).forEach((k) => {
      this.playerWeapons[k].group.visible = k === weaponId;
    });
    if (this.playerWeapons[weaponId]) {
      this.activePlayerWeapon = this.playerWeapons[weaponId];
    }
    this.playerTrail.clear();
  }

  _initCombatVfx() {
    this.taijiDisc = new THREE.Mesh(
      new THREE.PlaneGeometry(3.8, 3.8),
      new THREE.MeshBasicMaterial({
        map: TextureFactory.createTaijiDisc(), transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false,
      })
    );
    this.taijiDisc.rotation.x = -Math.PI / 2;
    this.taijiDisc.position.y = 0.06;
    this.taijiDisc.renderOrder = 30;
    this.scene.add(this.taijiDisc);

    this.taijiWave = new THREE.Mesh(
      new THREE.RingGeometry(1.15, 1.55, 36),
      new THREE.MeshBasicMaterial({
        color: 0x7efae0, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false,
      })
    );
    this.taijiWave.rotation.x = -Math.PI / 2;
    this.taijiWave.position.y = 0.08;
    this.taijiWave.renderOrder = 31;
    this.scene.add(this.taijiWave);

    this.inkImpactDisc = new THREE.Mesh(
      new THREE.PlaneGeometry(3.8, 3.8),
      new THREE.MeshBasicMaterial({
        map: TextureFactory.createInkImpactRing(), transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false,
      })
    );
    this.inkImpactDisc.rotation.x = -Math.PI / 2;
    this.inkImpactDisc.position.y = 0.07;
    this.inkImpactDisc.renderOrder = 33;
    this.scene.add(this.inkImpactDisc);

    this.disarmRing = new THREE.Mesh(
      new THREE.PlaneGeometry(3.3, 3.3),
      new THREE.MeshBasicMaterial({
        map: TextureFactory.createDisarmRing(), transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false,
      })
    );
    this.disarmRing.renderOrder = 45;
    this.scene.add(this.disarmRing);

    this.leapRing = new THREE.Mesh(
      new THREE.RingGeometry(0.38, 1.05, 24),
      new THREE.MeshBasicMaterial({
        color: 0x6ff5c8, transparent: true, opacity: 0, side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending, depthWrite: false,
      })
    );
    this.leapRing.rotation.x = -Math.PI / 2;
    this.scene.add(this.leapRing);

    this.taijiTimer = 0;
    this.inkImpactTimer = 0;
    this.disarmTimer = 0;
    this.leapRingTimer = 0;
  }

  _initSparkPool() {
    const count = 96;
    const geo = new THREE.BoxGeometry(0.048, 0.048, 0.34);
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffe082, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false,
      });
      const m = new THREE.Mesh(geo, mat);
      m.visible = false;
      this.scene.add(m);
      this.sparks.push({ mesh: m, vel: new THREE.Vector3(), life: 0, maxLife: 0.35, gravity: 11 });
    }
  }

  spawnSparks(pos, colorHex, count, speed, gravity) {
    let spawned = 0;
    for (let i = 0; i < this.sparks.length && spawned < count; i++) {
      const s = this.sparks[i];
      if (s.life > 0) continue;
      s.mesh.position.copy(pos);
      s.mesh.material.color.setHex(colorHex);
      s.mesh.material.opacity = 1;
      s.mesh.visible = true;
      const a = this.rng() * Math.PI * 2;
      const elev = (this.rng() - 0.15) * 1.35;
      const spd = speed * (0.45 + this.rng() * 0.85);
      s.vel.set(Math.cos(a) * spd, Math.max(0.6, elev * spd), Math.sin(a) * spd);
      s.maxLife = 0.24 + this.rng() * 0.26;
      s.life = s.maxLife;
      s.gravity = gravity !== undefined ? gravity : 12;
      spawned++;
    }
  }

  spawnSlashArc(pos, yaw, pitch, roll, radius, colorHex, duration, thick) {
    const inner = Math.max(0.2, radius - (thick || 0.42));
    const geo = new THREE.RingGeometry(inner, radius, 22, 1, -Math.PI * 0.42, Math.PI * 0.84);
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex, transparent: true, opacity: 0.88, side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(pos);
    mesh.rotation.set(pitch, yaw, roll, 'YXZ');
    this.scene.add(mesh);
    this.slashes.push({ mesh, life: duration || 0.2, maxLife: duration || 0.2 });
  }

  spawnFloatingText(pos, text, color, subText, scaleMult) {
    for (let i = this.floaters.length - 1; i >= 0; i--) {
      const f = this.floaters[i];
      if (f.life > f.maxLife - 0.34 && Math.hypot(f.sprite.position.x - pos.x, f.sprite.position.z - pos.z) < 2.8) {
        this.scene.remove(f.sprite);
        f.sprite.material.dispose();
        f.tex.dispose();
        this.floaters.splice(i, 1);
      }
    }
    const tex = TextureFactory.createFloatingTextTexture(text, color, subText);
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 1, depthTest: false });
    const sp = new THREE.Sprite(mat);
    const adjusted = pos.clone();
    adjusted.y = clamp(adjusted.y, 1.65, 2.0);
    sp.position.copy(adjusted);
    const sc = scaleMult || 1.0;
    sp.scale.set(1.9 * sc, 0.64 * sc, 1);
    sp.renderOrder = 120;
    this.scene.add(sp);
    this.floaters.push({ sprite: sp, tex, life: 0.76, maxLife: 0.76, vy: 0.36 });
    if (this.floaters.length > 6) {
      const old = this.floaters.shift();
      this.scene.remove(old.sprite);
      old.sprite.material.dispose();
      old.tex.dispose();
    }
  }

  triggerTaijiEffect(pos) {
    this.taijiTimer = 0.74;
    this.taijiDisc.position.set(pos.x, 0.06, pos.z);
    this.taijiWave.position.set(pos.x, 0.08, pos.z);
    this.impactLight.color.setHex(0x6fffe0);
    this.impactLight.intensity = 4.2;
    this.impactLight.position.set(pos.x, 1.6, pos.z);
    this.burstLeaves(pos, 1.6);
  }

  triggerInkImpactEffect(pos) {
    this.inkImpactTimer = 0.72;
    this.inkImpactDisc.position.set(pos.x, 0.07, pos.z);
    this.impactLight.color.setHex(0xff524c);
    this.impactLight.intensity = 4.8;
    this.impactLight.position.set(pos.x, 1.65, pos.z);
    this.burstLeaves(pos, 2.0);
  }

  triggerDisarmEffect(pos) {
    this.disarmTimer = 0.65;
    this.disarmRing.position.set(pos.x, 1.35, pos.z);
    this.impactLight.color.setHex(0xff4646);
    this.impactLight.intensity = 5.4;
    this.impactLight.position.set(pos.x, 1.8, pos.z);
    this.burstLeaves(pos, 2.2);
  }

  triggerLeapRing(pos) {
    this.leapRingTimer = 0.42;
    this.leapRing.position.set(pos.x, Math.max(0.08, pos.y), pos.z);
    this.burstLeaves(pos, 1.0);
  }

  triggerExecutionVisual(playerPos, bossPos) {
    this.execBannerTimer = 0.95;
    const mid = new THREE.Vector3().addVectors(playerPos, bossPos).multiplyScalar(0.5);
    mid.y = 1.35;
    this.spawnSlashArc(mid, 0.25, Math.PI * 0.46, 0.35, 3.2, 0xff4248, 0.46, 0.72);
    this.spawnSlashArc(mid, -0.55, Math.PI * 0.48, -0.5, 3.6, 0xfff0d4, 0.4, 0.38);
    this.spawnSparks(mid, 0xff4949, 28, 9.0, 6);
    this.spawnSparks(mid, 0xffe49c, 22, 7.8, 10);
    this.impactLight.color.setHex(0xff3838);
    this.impactLight.intensity = 6.2;
    this.impactLight.position.copy(mid);
    this.burstLeaves(mid, 3.0);
  }

  spawnPlayerGhost(colorHex = 0x5fe0b5, opacity = 0.62, duration = 0.56) {
    this.ghosts.spawn(this.playerFighter, { color: colorHex, opacity, duration });
  }

  updateVfx(rawDt, simDt, sim, feedback, frozen) {
    this.envTime += rawDt;
    this.windGust = Math.max(0, this.windGust - rawDt * 1.4);
    this._updateBamboo(this.envTime);
    this._updateLeaves(rawDt);

    if (this.impactLight.intensity > 0.01) {
      this.impactLight.intensity = Math.max(0, this.impactLight.intensity - rawDt * 11);
    }

    // 同步双武侠坐标与专注模式锁敌 + 动量重心倾侧
    this.playerFighter.root.position.set(sim.player.x, sim.player.y, sim.player.z);
    this.playerFighter.root.rotation.y = sim.player.yaw;
    this.bossFighter.root.position.set(sim.boss.x, 0, sim.boss.z);
    this.bossFighter.root.rotation.y = sim.boss.yaw;

    const bossFocus = new THREE.Vector3(sim.boss.x, 1.35, sim.boss.z);
    const playerFocus = new THREE.Vector3(sim.player.x, 1.3 + sim.player.y, sim.player.z);
    const pFocusW = sim.player.state === 'execute' || sim.player.state === 'leap' ? 0.15 : 0.58;
    const bFocusW = sim.boss.state === 'downed' || sim.boss.state === 'rising' ? 0.0 : 0.5;
    this.playerFighter.setFocusTarget(bossFocus, pFocusW);
    this.bossFighter.setFocusTarget(playerFocus, bFocusW);
    this.playerFighter.applyMomentumLean(sim.player.vx, sim.player.vz, simDt || rawDt);
    this.bossFighter.applyMomentumLean(sim.boss.vx, sim.boss.vz, simDt || rawDt);

    // 动态双手二骨 IK 切换（唐刀/长枪双手紧扣 pommel，招架切 ricasso，收刀/腾空/太极剑切 off）
    this.playerFighter.setTwoHandMode(sim.getPlayerTwoHandMode(), 14);
    const bossTwoHand =
      sim.boss.disarmed || sim.boss.state === 'downed' || sim.boss.state === 'rising' || sim.boss.state === 'staggered'
        ? 'off'
        : 'pommel';
    this.bossFighter.setTwoHandMode(bossTwoHand, 12);

    // 活体顿帧角色元信息（受击方 55Hz 强烈微颤，攻方 48Hz 微震）
    const pHitstop = {
      active: frozen,
      role: feedback.hitstopVictim === 'player' ? 'victim' : 'attacker',
      hitDir: feedback.hitstopDir,
    };
    const bHitstop = {
      active: frozen,
      role: feedback.hitstopVictim === 'boss' ? 'victim' : 'attacker',
      hitDir: feedback.hitstopDir,
    };

    this.playerFighter.runner.setHitstop(frozen, pHitstop);
    this.bossFighter.runner.setHitstop(frozen, bHitstop);

    const animDt = frozen ? rawDt : simDt;
    const pAnim = this.playerFighter.runner.update(animDt);
    const bAnim = this.bossFighter.runner.update(animDt);

    // Pillar 4: 采样真实动捕 Root Motion 步幅增量，彻底消除匀速滑冰感！
    if (!frozen && simDt > 0.0001) {
      sim.applyRootMotionStep(pAnim, bAnim);
      this.playerFighter.root.position.set(sim.player.x, sim.player.y, sim.player.z);
      this.bossFighter.root.position.set(sim.boss.x, 0, sim.boss.z);
    }

    // Pillar 6 (CEDEC 2024): 始终传入未冻结 rawDt 驱动 55Hz 活体微颤与顿帧不冻 VerletCapeSolver 披风！
    this.playerFighter.updateVisualDynamics(rawDt, pHitstop);
    this.bossFighter.updateVisualDynamics(rawDt, bHitstop);

    this.playerFighter.root.updateMatrixWorld(true);
    this.bossFighter.root.updateMatrixWorld(true);

    // CEDEC 2024 腰带飘带二阶弹簧延迟追随（吃未冻结 rawDt，顿帧期继续飘飞）
    if (this.sashRibbonL && this.sashRibbonR) {
      const targetSash = frozen ? 0.62 : 0.16 + sim.player.moveSpeedRatio * 0.42 + Math.sin(this.envTime * 4.4) * 0.14;
      const acc = 32 * (targetSash - this.sashAngle) - 6.4 * this.sashVel;
      this.sashVel += acc * rawDt;
      this.sashAngle += this.sashVel * rawDt;
      this.sashRibbonL.rotation.x = this.sashAngle;
      this.sashRibbonR.rotation.x = this.sashAngle + Math.cos(this.envTime * 4.1) * 0.08;
    }

    const w = WEAPONS[sim.weaponId];
    const pSwing =
      sim.player.state === 'light' ||
      sim.player.state === 'special' ||
      sim.player.state === 'impact_release' ||
      sim.player.state === 'disarm' ||
      sim.player.state === 'execute' ||
      (sim.player.state === 'leap' && sim.player.vy < 0);
    const trailCol =
      sim.player.state === 'disarm' || sim.player.state === 'impact_release'
        ? 0xff4c52
        : sim.player.state === 'execute'
          ? 0xff5a5a
          : sim.player.state === 'rush'
            ? 0x4bffc3
            : w.trailColor;
    const trailTip =
      sim.player.state === 'disarm' || sim.player.state === 'execute' || sim.player.state === 'impact_release'
        ? 0xfff0d0
        : w.trailTip;
    this.playerTrail.setActive(pSwing, trailCol, trailTip);
    this.playerTrail.update(animDt, this.activePlayerWeapon?.anchors || this.playerFighter.weaponAnchors);

    const bSwing =
      sim.boss.state === 'strike_flurry' ||
      sim.boss.state === 'strike_perilous' ||
      sim.boss.state === 'strike_blue';
    const bTrailCol = sim.boss.state === 'strike_blue' ? 0x4fc3f7 : 0xff5252;
    this.bossTrail.setActive(bSwing && !sim.boss.disarmed, bTrailCol, 0xffe6c0);
    this.bossTrail.update(animDt, this.bossFighter.weaponAnchors);

    this.ghosts.update(rawDt);

    if (sim.boss.rimFlash > 0.01) {
      this.bossFighter.setRimFlash(sim.boss.rimFlashColor, sim.boss.rimFlash * 0.3);
    } else if (sim.boss.blueArmor) {
      this.bossFighter.setRimFlash(0x2890d8, 0.44);
    } else {
      this.bossFighter.setRimFlash(0x000000, 0);
    }

    if (sim.player.rimFlash > 0.01) {
      this.playerFighter.setRimFlash(sim.player.rimFlashColor, sim.player.rimFlash * 0.45);
    } else if (sim.player.impactArmorHits > 0) {
      this.playerFighter.setRimFlash(0xff4242, 0.38);
    } else {
      this.playerFighter.setRimFlash(0x000000, 0);
    }

    this.playerBlueAura.material.opacity = sim.player.blueArmor ? 0.36 + Math.sin(this.envTime * 20) * 0.1 : 0;
    this.playerBlueAura.rotation.y = this.envTime * 4.2;

    this.playerImpactAura.material.opacity =
      sim.player.impactArmorHits > 0 ? 0.32 + Math.sin(this.envTime * 26) * 0.12 : 0;
    this.playerImpactAura.rotation.y = -this.envTime * 5.2;

    this.bossBlueAura.material.opacity = sim.boss.blueArmor ? 0.34 + Math.sin(this.envTime * 22) * 0.12 : 0;
    this.bossBlueAura.rotation.y = -this.envTime * 3.8;
    this.bossBlueRing.material.opacity = sim.boss.blueArmor ? 0.72 + Math.sin(this.envTime * 18) * 0.18 : 0;
    this.bossBlueRing.rotation.z = this.envTime * 2.6;

    if (sim.boss.perilWarning > 0) {
      this.perilSprite.material.opacity = Math.min(1, sim.boss.perilWarning * 2.4);
      const s = 1.15 + Math.sin(this.envTime * 24) * 0.16;
      this.perilSprite.scale.set(s, s, 1);
    } else {
      this.perilSprite.material.opacity = 0;
    }

    if (sim.boss.state === 'staggered') {
      this.breakPoint.material.opacity = 0.96;
      const ps = 0.9 + Math.sin(this.envTime * 14) * 0.14;
      this.breakPoint.scale.set(ps, ps, 1);
    } else {
      this.breakPoint.material.opacity = 0;
    }

    this.bossFighter.setWeaponVisible(!sim.boss.disarmed);
    this.flyingBlade.visible = sim.boss.disarmed;
    if (sim.boss.disarmed) {
      this.flyingBlade.position.set(sim.boss.flyingBladePos.x, sim.boss.flyingBladePos.y, sim.boss.flyingBladePos.z);
      this.flyingBlade.rotation.set(sim.boss.flyingBladeRot.x, sim.boss.flyingBladeRot.y, sim.boss.flyingBladeRot.z);
    }

    for (let i = this.slashes.length - 1; i >= 0; i--) {
      const sl = this.slashes[i];
      sl.life -= rawDt;
      if (sl.life <= 0) {
        this.scene.remove(sl.mesh);
        sl.mesh.geometry.dispose();
        sl.mesh.material.dispose();
        this.slashes.splice(i, 1);
      } else {
        const p = sl.life / sl.maxLife;
        sl.mesh.material.opacity = p * 0.88;
        const sc = 1 + (1 - p) * 0.22;
        sl.mesh.scale.set(sc, sc, sc);
      }
    }

    for (let i = 0; i < this.sparks.length; i++) {
      const s = this.sparks[i];
      if (s.life <= 0) continue;
      s.life -= rawDt;
      if (s.life <= 0) {
        s.mesh.visible = false;
        continue;
      }
      s.vel.y -= s.gravity * rawDt;
      s.mesh.position.addScaledVector(s.vel, rawDt);
      if (s.mesh.position.y < 0.04) {
        s.mesh.position.y = 0.04;
        s.vel.y = Math.abs(s.vel.y) * 0.45;
        s.vel.x *= 0.72;
        s.vel.z *= 0.72;
      }
      s.mesh.lookAt(s.mesh.position.clone().add(s.vel));
      s.mesh.material.opacity = s.life / s.maxLife;
    }

    for (let i = this.floaters.length - 1; i >= 0; i--) {
      const f = this.floaters[i];
      f.life -= rawDt;
      if (f.life <= 0) {
        this.scene.remove(f.sprite);
        f.sprite.material.dispose();
        f.tex.dispose();
        this.floaters.splice(i, 1);
      } else {
        f.sprite.position.y += f.vy * rawDt;
        f.vy *= 0.94;
        const p = f.life / f.maxLife;
        f.sprite.material.opacity = p < 0.3 ? p / 0.3 : 1;
      }
    }

    if (this.taijiTimer > 0) {
      this.taijiTimer = Math.max(0, this.taijiTimer - rawDt);
      const p = this.taijiTimer / 0.74;
      this.taijiDisc.material.opacity = Math.min(1, p * 1.5) * 0.94;
      this.taijiDisc.rotation.z += rawDt * 4.5;
      const sc = 0.85 + (1 - p) * 0.42;
      this.taijiDisc.scale.set(sc, sc, 1);
      this.taijiWave.material.opacity = Math.min(1, p * 1.4) * 0.75;
      const ws = 0.85 + (1 - p) * 1.45;
      this.taijiWave.scale.set(ws, ws, 1);
    } else {
      this.taijiDisc.material.opacity = 0;
      this.taijiWave.material.opacity = 0;
    }

    if (this.inkImpactTimer > 0) {
      this.inkImpactTimer = Math.max(0, this.inkImpactTimer - rawDt);
      const p = this.inkImpactTimer / 0.72;
      this.inkImpactDisc.material.opacity = Math.min(1, p * 1.6) * 0.92;
      this.inkImpactDisc.rotation.z -= rawDt * 6.2;
      const sc = 0.78 + (1 - p) * 0.56;
      this.inkImpactDisc.scale.set(sc, sc, 1);
    } else {
      this.inkImpactDisc.material.opacity = 0;
    }

    if (this.disarmTimer > 0) {
      this.disarmTimer = Math.max(0, this.disarmTimer - rawDt);
      const p = this.disarmTimer / 0.65;
      this.disarmRing.material.opacity = Math.min(1, p * 1.7);
      this.disarmRing.lookAt(this.camera.position);
      const sc = 0.75 + (1 - p) * 0.9;
      this.disarmRing.scale.set(sc, sc, 1);
    } else {
      this.disarmRing.material.opacity = 0;
    }

    if (this.leapRingTimer > 0) {
      this.leapRingTimer = Math.max(0, this.leapRingTimer - rawDt);
      const p = this.leapRingTimer / 0.42;
      this.leapRing.material.opacity = p * 0.9;
      const sc = 0.75 + (1 - p) * 1.5;
      this.leapRing.scale.set(sc, sc, 1);
    } else {
      this.leapRing.material.opacity = 0;
    }

    const barY = lerp(1.05, 0.62, feedback.cinematicBars);
    this.topBar.position.y = barY;
    this.bottomBar.position.y = -barY;
    this.topBar.visible = feedback.cinematicBars > 0.01;
    this.bottomBar.visible = feedback.cinematicBars > 0.01;

    this.flashQuad.material.color.setHex(feedback.flashColor);
    this.flashQuad.material.opacity = feedback.flashIntensity;
    this.flashQuad.visible = feedback.flashIntensity > 0.005;

    if (this.execBannerTimer > 0) {
      this.execBannerTimer = Math.max(0, this.execBannerTimer - rawDt);
      const p = this.execBannerTimer / 0.95;
      this.execBanner.material.opacity = p > 0.8 ? (1 - p) / 0.2 : p < 0.28 ? p / 0.28 : 1;
      const sc = 0.94 + (1 - p) * 0.12;
      this.execBanner.scale.set(sc, sc, 1);
      this.execBanner.visible = true;
    } else {
      this.execBanner.visible = false;
    }

    this._updateCamera(rawDt, sim, feedback);
  }

  _updateCamera(dt, sim, feedback) {
    const midX = (sim.player.x + sim.boss.x) * 0.5;
    const midZ = (sim.player.z + sim.boss.z) * 0.5;
    const sep = Math.hypot(sim.player.x - sim.boss.x, sim.player.z - sim.boss.z);

    const dist = clamp(this.orbitDist + sep * 0.36 - feedback.cameraZoom * 1.85, 4.4, 12.0);
    const yaw = this.orbitYaw + Math.sin(this.envTime * 0.14) * 0.06;
    const pitch = clamp(this.orbitPitch - feedback.cameraZoom * 0.06, 0.08, 0.85);

    const camX = midX + Math.sin(yaw) * Math.cos(pitch) * dist;
    const camY = 1.25 + Math.sin(pitch) * dist + sim.player.y * 0.2;
    const camZ = midZ + Math.cos(yaw) * Math.cos(pitch) * dist;

    this.camera.position.x = lerp(this.camera.position.x, camX, clamp(dt * 6.5, 0, 1));
    this.camera.position.y = lerp(this.camera.position.y, camY, clamp(dt * 6.5, 0, 1));
    this.camera.position.z = lerp(this.camera.position.z, camZ, clamp(dt * 6.5, 0, 1));

    this.cameraLookTarget.x = lerp(this.cameraLookTarget.x, midX, clamp(dt * 8.0, 0, 1));
    this.cameraLookTarget.y = lerp(this.cameraLookTarget.y, 1.22 + sim.player.y * 0.2, clamp(dt * 8.0, 0, 1));
    this.cameraLookTarget.z = lerp(this.cameraLookTarget.z, midZ, clamp(dt * 8.0, 0, 1));

    this.camera.lookAt(this.cameraLookTarget);

    const shake = feedback.getRotationShake();
    this.camera.rotateX(shake.pitch);
    this.camera.rotateY(shake.yaw);
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }
}

// =========================================================================
// 5. Capcom《街霸6》斗气系统 × 武侠 60Hz 真骨骼战斗引擎（一镜到底 5.5s 零瞬移）
// =========================================================================
class WuxiaCombatSim {
  constructor(scene3d, feedback, audio, onLog) {
    this.scene3d = scene3d;
    this.feedback = feedback;
    this.audio = audio;
    this.onLog = onLog || (() => {});
    this.keys = Object.create(null);
    this.weaponId = 'tangdao';
    this.slowMoScale = 1.0;
    this.autoDemoMode = false;
    this.demoTime = 0;
    this.demoFired = Object.create(null);
    this.showcaseQueue = [];
    this.rootMotionUsed = 0;
    this.bannerText = 'F 完美招架 → Shift 疾风生冲取消 · C 26f 浓墨霸体反击 · E 上捞振刀！';
    this.simTime = 0;
    this.reset();
  }

  setSlowMo(scale) {
    this.slowMoScale = scale;
    this.scene3d.playerFighter.runner.setSlowMo(scale);
    this.scene3d.bossFighter.runner.setSlowMo(scale);
  }

  getPlayerTwoHandMode() {
    const p = this.player;
    const w = WEAPONS[this.weaponId];
    if (p.state === 'parry') return 'ricasso';
    if (p.state === 'leap' || p.state === 'taiji' || p.state === 'hurt') return 'off';
    const cur = this.scene3d.playerFighter.runner.currentName || '';
    if (cur.endsWith('_Rec')) return 'off';
    return w.twoHandIdle;
  }

  reset() {
    this.feedback.reset();
    this.simTime = 0;
    this.demoTime = 0;
    this.demoFired = Object.create(null);
    this.showcaseQueue.length = 0;
    this.scene3d.ghosts.clear();
    this.scene3d.playerTrail.clear();
    this.scene3d.bossTrail.clear();

    this.player = {
      x: -1.45,
      y: 0,
      z: 0.16,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: Math.PI * 0.5,
      hp: 100,
      maxHp: 100,
      qi: 65,
      state: 'idle',
      stateTimer: 0,
      stateDuration: 0,
      comboStep: 0,
      hitDealt: false,
      moveSpeedRatio: 0,
      jumpsUsed: 0,
      blueArmor: false,
      impactArmorHits: 0,
      seeThroughWindow: 0,
      parryActiveTime: 0,
      perfectParryTimer: 0,
      driveRushWindow: 0,
      parryWindowFrames: 12,
      parrySpamTimestamps: [],
      parryStreak: 0,
      taijiActiveTime: 0,
      disarmActiveTime: 0,
      invulnTime: 0,
      rimFlash: 0,
      rimFlashColor: 0x5fe0b5,
      ghostTimer: 0,
      execDashDirX: 1,
      execDashDirZ: 0,
    };

    this.boss = {
      x: 1.42,
      z: -0.14,
      vx: 0,
      vz: 0,
      yaw: -Math.PI * 0.5,
      hp: 100,
      maxHp: 100,
      posture: 0,
      maxPosture: 100,
      postureDecayDelay: 0,
      state: 'idle',
      stateTimer: 0,
      stateDuration: 0,
      aiCooldown: 0.85,
      aiPatternIndex: 0,
      flurryStep: 0,
      flurryTotal: 3,
      strikeResolved: false,
      moveSpeedRatio: 0,
      blueArmor: false,
      perilWarning: 0,
      rimFlash: 0,
      rimFlashColor: 0xffe49c,
      disarmed: false,
      disarmRecoverTimer: 0,
      flyingBladePos: { x: 1.42, y: 1.4, z: -0.14 },
      flyingBladeVel: { x: 0, y: 0, z: 0 },
      flyingBladeRot: { x: 0, y: 0, z: 0 },
      flyingBladeSpin: { x: 0, y: 0, z: 0 },
    };

    this.faceTarget(this.player, this.boss);
    this.faceTarget(this.boss, this.player);
    this.scene3d.setPlayerWeaponMesh(this.weaponId);
    this.scene3d.playerFighter.runner.play('Sword_Idle', { fade: 0, loop: true });
    this.scene3d.bossFighter.runner.play('Sword_Idle', { fade: 0, loop: true });
    this.bannerText = '月夜青竹演武：F 完美招架 → Shift 疾风生冲 · C 浓墨霸体 · E 上捞振刀';
  }

  setWeapon(weaponId) {
    if (!WEAPONS[weaponId]) return;
    this.weaponId = weaponId;
    this.scene3d.setPlayerWeaponMesh(weaponId);
    const w = WEAPONS[weaponId];
    this.bannerText = `切换兵器：${w.name}（双手 IK: ${w.twoHandIdle} · K 键「${w.specialName}」）`;
    this.onLog(`切换兵器 → ${w.name}`, 'gold');
  }

  getPostureRegenMultiplier() {
    const ratio = this.boss.hp / this.boss.maxHp;
    if (ratio > 0.66) return 1.0;
    if (ratio > 0.33) return 0.5;
    return 0.2;
  }

  getCurrentParryWindowFrames() {
    const cutoff = this.simTime - 0.4;
    let misses = 0;
    for (let i = 0; i < this.player.parrySpamTimestamps.length; i++) {
      if (this.player.parrySpamTimestamps[i] >= cutoff) misses++;
    }
    if (misses === 0) return 12;
    if (misses === 1) return 6;
    return 3;
  }

  // Pillar 4: 将真实动捕 Root Motion 步幅曲线应用到主角与 Boss 坐标（单帧严格限幅防抖）
  applyRootMotionStep(pAnim, bAnim) {
    const rm = this.scene3d.assets.rootMotion;
    if (!rm) return;

    if (pAnim && pAnim.currentName && this.player.state !== 'idle') {
      const d = sampleRootMotionDelta(rm, pAnim.currentName, pAnim.prevNormalizedTime, pAnim.normalizedTime, this.player.yaw);
      const stepLen = Math.hypot(d.dx, d.dz);
      if (stepLen > 0.0005 && stepLen < 0.28) {
        const scale = this.player.state === 'taiji' ? 1.15 : 0.88;
        this.player.x += d.dx * scale;
        this.player.z += d.dz * scale;
        this.rootMotionUsed += stepLen * scale;
      }
    }

    if (bAnim && bAnim.currentName && this.boss.state !== 'idle') {
      const d = sampleRootMotionDelta(rm, bAnim.currentName, bAnim.prevNormalizedTime, bAnim.normalizedTime, this.boss.yaw);
      const stepLen = Math.hypot(d.dx, d.dz);
      if (stepLen > 0.0005 && stepLen < 0.28) {
        this.boss.x += d.dx * 0.72;
        this.boss.z += d.dz * 0.72;
        this.rootMotionUsed += stepLen * 0.72;
      }
    }
  }

  triggerAction(action) {
    if (this.feedback.hitstopRemaining > 0.001) {
      this.feedback.bufferInput(action);
      return;
    }
    this._executeAction(action);
  }

  // 8 个一键真骨骼配合演练按钮
  runShowcase(kind) {
    this.autoDemoMode = false;
    this.showcaseQueue.length = 0;
    const p = this.player;
    const b = this.boss;
    p.x = -1.42;
    p.y = 0;
    p.z = 0.16;
    p.vx = p.vy = p.vz = 0;
    p.state = 'idle';
    p.blueArmor = false;
    p.impactArmorHits = 0;
    p.parrySpamTimestamps.length = 0;
    b.x = 1.38;
    b.z = -0.14;
    b.vx = b.vz = 0;
    b.state = 'idle';
    b.disarmed = false;
    b.blueArmor = false;
    b.perilWarning = 0;
    this.faceTarget(p, b);
    this.faceTarget(b, p);

    const schedule = (delay, fn) => {
      this.showcaseQueue.push({ at: this.simTime + delay, fn });
    };

    if (kind === 'combo') {
      this._executeAction('light');
      schedule(0.32, () => this._executeAction('light'));
      schedule(0.66, () => this._executeAction('light'));
      this.bannerText = '【真骨骼演示 ①】轻连三斩（Sword_Light_A/B/C + 专属 _Rec 卸力收刀）';
    } else if (kind === 'parry') {
      this._startBossFlurry(2);
      b.stateDuration = 0.22;
      schedule(0.20, () => this._executeAction('parry'));
      schedule(0.54, () => this._executeAction('rush'));
      schedule(0.76, () => this._executeAction('light'));
      this.bannerText = '【真骨骼演示 ②】1f 完美招架青金慢镜 ➔ Shift 翠玉残影疾风生冲取消！';
    } else if (kind === 'taiji') {
      this._startBossPerilous();
      b.stateDuration = 0.38;
      schedule(0.28, () => this._executeAction('taiji'));
      this.bannerText = '【真骨骼演示 ③】太极圆弧卸势（Dodge_Left 真实步幅 + 阴阳鱼动态贴花反震）';
    } else if (kind === 'impact') {
      this._startBossFlurry(2);
      b.stateDuration = 0.24;
      schedule(0.08, () => this._executeAction('impact'));
      this.bannerText = '【真骨骼演示 ④】26f 浓墨霸体反击（硬扛来袭 + Sword_Heavy_A 震跪破防）！';
    } else if (kind === 'seethrough') {
      this.setWeapon('tangdao');
      this._startBossFlurry(1);
      b.stateDuration = 0.28;
      schedule(0.18, () => this._executeAction('special'));
      this.bannerText = '【真骨骼演示 ⑤】切手「识破」（GhostAfterimagePool 真 3D 青玉残影反斩）';
    } else if (kind === 'disarm') {
      this._startBossBlueCharge();
      b.stateDuration = 0.44;
      schedule(0.26, () => this._executeAction('disarm'));
      this.bannerText = '【真骨骼演示 ⑥】Sword_UpperCut 红光振刀（克制蓝霸体 + 真 3D 长刀高空挑飞）';
    } else if (kind === 'leap') {
      this._startBossPerilous();
      b.stateDuration = 0.42;
      schedule(0.1, () => this._executeAction('leap'));
      schedule(0.32, () => this._executeAction('leap'));
      this.bannerText = '【真骨骼演示 ⑦】二段踏刃空斩（NinjaJump_Start → Double → Sword_Aerial_A → Land）';
    } else if (kind === 'execute') {
      b.posture = 100;
      this._enterBossStagger();
      schedule(0.22, () => this._performExecution());
      this.bannerText = '【真骨骼演示 ⑧】Sword_Light_D 破绽一闪绝杀 ➔ 对手 KipUp 鲤鱼打挺起身！';
    }
  }

  _executeAction(action) {
    const p = this.player;
    const b = this.boss;
    const w = WEAPONS[this.weaponId];
    const pRunner = this.scene3d.playerFighter.runner;

    if (action === 'execute') {
      if (b.state !== 'staggered' && b.posture < 85) {
        b.posture = 100;
        this._enterBossStagger();
      }
      this._performExecution();
      return;
    }

    if (b.state === 'staggered' && (action === 'light' || action === 'special')) {
      this._performExecution();
      return;
    }

    // 《街霸6》疾风生冲取消（Drive Rush Cancel：翠玉残影高速惯性贴身取消）
    if (action === 'rush') {
      if (p.state === 'execute' || p.state === 'hurt') return;
      p.state = 'rush';
      p.stateTimer = 0;
      p.stateDuration = 0.34;
      p.driveRushWindow = 0;
      p.qi = Math.max(0, p.qi - 16);
      p.ghostTimer = 0.28;
      p.invulnTime = 0.16;
      this.faceTarget(p, b);
      const dx = b.x - p.x;
      const dz = b.z - p.z;
      const d = Math.hypot(dx, dz) || 1;
      const rushSpd = clamp((d - 1.45) * 4.5, 3.8, 7.6);
      p.vx = (dx / d) * rushSpd;
      p.vz = (dz / d) * rushSpd;
      p.rimFlash = 0.9;
      p.rimFlashColor = 0x4bffc3;
      this.scene3d.spawnPlayerGhost(0x4bffc3, 0.72, 0.56);
      pRunner.play('Sword_Dash', {
        fade: 0.06, loop: false, clamp: true, timeScale: 1.25, weightProfile: 'snappy_whip', forceRestart: true,
      });
      this.audio.playDriveRush();
      this.scene3d.spawnFloatingText(new THREE.Vector3(p.x, 1.85, p.z), '疾风生冲!', '#5fffe0', 'Drive Rush +4f 帧优', 0.98);
      this.bannerText = '《街霸6》式疾风生冲取消（Drive Rush）！翠玉残影贴身追击 +4f 帧优！';
      this.onLog('✦ Shift 疾风生冲取消（Drive Rush · C2 惯性瞬切 + 翠玉残影）', '');
      return;
    }

    // 《街霸6》26f 浓墨霸体反击（Drive Impact：扛 2 段普攻 + Sword_Heavy_A 震跪对手）
    if (action === 'impact') {
      if (p.state === 'execute' || p.state === 'hurt') return;
      p.state = 'impact_charge';
      p.stateTimer = 0;
      p.stateDuration = 26 / 60; // 严格 26f（0.433s）高辨识前兆！
      p.impactArmorHits = 2;
      p.qi = Math.max(0, p.qi - 20);
      p.hitDealt = false;
      this.faceTarget(p, b);
      pRunner.play('Crouch_Idle_Loop', { fade: 0.08, loop: true, timeScale: 1.0 });
      this.scene3d.triggerInkImpactEffect(new THREE.Vector3(p.x, p.y, p.z));
      this.audio.playDriveImpact(false);
      this.bannerText = '26f 浓墨霸体反击蓄势（Drive Impact）！可硬扛 2 段普攻并震跪对手！';
      this.onLog('✦ C 26f 浓墨霸体反击蓄势（扛 2 段普攻 · 震跪 Crumple）', 'red');
      return;
    }

    // 1f 完美招架（Sword_Block 借助 C2 惯性混合零跳帧瞬切，首 2f 为完美招架）
    if (action === 'parry') {
      if (p.state === 'execute' || p.state === 'hurt') {
        this.feedback.bufferInput(action);
        return;
      }
      const winFrames = this.getCurrentParryWindowFrames();
      p.parryWindowFrames = winFrames;
      p.parryActiveTime = winFrames / 60;
      p.perfectParryTimer = 4 / 60; // 首段极窄完美招架窗（含 C2 容错）
      p.state = 'parry';
      p.stateTimer = 0;
      p.stateDuration = 0.28;
      p.parrySpamTimestamps.push(this.simTime);
      p.parrySpamTimestamps = p.parrySpamTimestamps.filter((ts) => ts >= this.simTime - 0.45);
      this.faceTarget(p, b);
      pRunner.play('Sword_Block', { fade: 0.045, loop: false, clamp: true, timeScale: 1.05, forceRestart: true });
      this.audio.playSlash(false);
      this.bannerText = `1f 完美招架！C2 惯性切 Sword_Block · 当前窗口 ${winFrames}f（首 2f 触发慢镜）`;
      return;
    }

    // 太极圆弧卸势（全面升级为真实 Dodge_Left / Dodge_Right + 真实 Root Motion + 阴阳鱼动态贴花）
    if (action === 'taiji') {
      if (p.state === 'execute') return;
      p.state = 'taiji';
      p.stateTimer = 0;
      p.stateDuration = 0.52;
      p.taijiActiveTime = 0.36 + w.taijiWindowBonus;
      this.faceTarget(p, b);
      const dx = b.x - p.x;
      const dz = b.z - p.z;
      const d = Math.hypot(dx, dz) || 1;
      const sideSign = p.comboStep % 2 === 0 ? 1 : -1;
      p.vx = -(dz / d) * 2.2 * sideSign;
      p.vz = (dx / d) * 2.2 * sideSign;
      const dodgeClip = sideSign > 0 ? 'Dodge_Left' : 'Dodge_Right';
      pRunner.playStrikeWithRecovery(dodgeClip, 'Sword_Light_A_Rec', {
        fade: 0.08, recFade: 0.1, idleFade: 0.14, timeScale: 1.08, weightProfile: 'snappy_whip', recHandoverNorm: 0.9,
      });
      this.scene3d.triggerTaijiEffect(new THREE.Vector3(p.x, p.y, p.z));
      this.scene3d.spawnPlayerGhost(0x73ffda, 0.52, 0.46);
      this.audio.playTaiji();
      this.bannerText = `太极圆弧卸势（${dodgeClip}）！真实侧闪步幅牵引重击冲量并借力反震`;
      this.onLog(`Q 太极卸势：${dodgeClip} + 阴阳鱼动态贴花`, '');
      return;
    }

    // 红光振刀（全面升级为真 Sword_UpperCut 挑飞对手 3D Katana）
    if (action === 'disarm') {
      if (p.state === 'execute') return;
      p.state = 'disarm';
      p.stateTimer = 0;
      p.stateDuration = 0.48;
      p.disarmActiveTime = 0.36;
      this.faceTarget(p, b);
      pRunner.playStrikeWithRecovery('Sword_UpperCut', 'Sword_Light_A_Rec', {
        fade: 0.07, recFade: 0.1, idleFade: 0.14, timeScale: 1.15, weightProfile: 'snappy_whip', recHandoverNorm: 0.92,
      });
      this.scene3d.triggerDisarmEffect(new THREE.Vector3((p.x + b.x) * 0.5, 1.3, (p.z + b.z) * 0.5));
      this.audio.playSlash(true);
      this.bannerText = '红光振刀（Sword_UpperCut）！精准克制蓝霸体并将对手 3D 长刀挑飞插地';
      this.onLog('E 红光振刀：Sword_UpperCut 挑刃架势开启（克蓝霸体）', 'red');
      return;
    }

    // 红危「踏刃跳踩」（NinjaJump_Start → NinjaJump_Double → Sword_Aerial_A → NinjaJump_Land）
    if (action === 'leap') {
      if (p.jumpsUsed < 2) {
        p.jumpsUsed++;
        p.state = 'leap';
        p.stateTimer = 0;
        p.stateDuration = 0.72;
        p.vy = p.jumpsUsed === 1 ? 7.2 : 8.0;
        p.invulnTime = 0.36;
        p.hitDealt = false;
        this.faceTarget(p, b);
        const dx = b.x - p.x;
        const dz = b.z - p.z;
        const d = Math.hypot(dx, dz) || 1;
        p.vx = (dx / d) * 3.6;
        p.vz = (dz / d) * 3.6;
        if (p.jumpsUsed === 1) {
          pRunner.play('NinjaJump_Start', { fade: 0.06, loop: false, clamp: true, timeScale: 1.1 });
        } else {
          pRunner.play('NinjaJump_Double', { fade: 0.06, loop: false, clamp: true, timeScale: 1.15 });
          this.scene3d.spawnPlayerGhost(0x6ff5c8, 0.58, 0.48);
        }
        this.scene3d.triggerLeapRing(new THREE.Vector3(p.x, p.y, p.z));
        this.audio.playSlash(false);
        this.bannerText =
          p.jumpsUsed === 1
            ? '红危踏刃轻功腾空（NinjaJump_Start）！再按 Space 二段空翻 / J 空中斩击'
            : '二段踏刃空翻（NinjaJump_Double ➔ Sword_Aerial_A ➔ Land）！';
      }
      return;
    }

    if (action === 'special') {
      const canSeeThroughCancel = this.weaponId === 'tangdao' && (p.state === 'light' || p.state === 'rush');
      if (p.state !== 'idle' && !canSeeThroughCancel) {
        this.feedback.bufferInput(action);
        return;
      }
      p.state = 'special';
      p.stateTimer = 0;
      p.stateDuration = 0.54;
      p.hitDealt = false;
      this.faceTarget(p, b);
      const dx = b.x - p.x;
      const dz = b.z - p.z;
      const d = Math.hypot(dx, dz) || 1;

      if (this.weaponId === 'tangdao') {
        p.seeThroughWindow = 0.32;
        p.invulnTime = 0.28;
        p.ghostTimer = 0.26;
        this.scene3d.spawnPlayerGhost(0x5fe0b5, 0.68, 0.6);
        p.vx = (dx / d) * 4.4;
        p.vz = (dz / d) * 4.4;
        pRunner.playStrikeWithRecovery('Sword_Dash', 'Sword_Light_B_Rec', {
          fade: 0.07, recFade: 0.1, idleFade: 0.14, timeScale: 1.12, weightProfile: 'snappy_whip',
        });
        this.bannerText = '切手技·识破（See-Through）！真 3D 青玉残影闪避接 Sword_Dash 反斩';
        this.onLog('K 切手·识破发动（GhostAfterimagePool 青玉残影 + Sword_Dash）', 'gold');
      } else if (this.weaponId === 'spear') {
        p.blueArmor = true;
        p.vx = (dx / d) * 5.2;
        p.vz = (dz / d) * 5.2;
        pRunner.playStrikeWithRecovery('Sword_Dash', 'Sword_Light_C_Rec', {
          fade: 0.08, recFade: 0.11, idleFade: 0.14, timeScale: 1.05, weightProfile: 'heavy_arc',
        });
        this.bannerText = '长枪·蓝霸体拧腰贯刺（Sword_Dash + _Rec）！霸体强压架势';
        this.onLog('K 长枪蓝霸体拧腰贯刺压制', 'blue');
      } else {
        p.taijiActiveTime = 0.26;
        pRunner.playStrikeWithRecovery('Sword_Light_Combo', 'Sword_Light_C_Rec', {
          fade: 0.08, recFade: 0.11, idleFade: 0.14, timeScale: 1.1, weightProfile: 'snappy_whip',
        });
        this.bannerText = '太极两仪剑气（Sword_Light_Combo + _Rec）！连绵化劲兼顾卸势';
        this.onLog('K 太极两仪剑气挥洒', '');
      }
      this.audio.playSlash(true);
      return;
    }

    // 疾风轻连斩（Sword_Light_A/B/C + 专属 _Rec 卸力收刀 + snappy_whip）
    if (action === 'light') {
      if (p.y > 0.32 && p.state === 'leap') {
        p.vy = -11.8;
        pRunner.playStrikeWithRecovery('Sword_Aerial_A', 'Sword_Aerial_A_Rec', {
          fade: 0.06, recFade: 0.09, idleFade: 0.14, timeScale: 1.15, weightProfile: 'snappy_whip',
        });
        return;
      }
      const canChain = (p.state === 'light' && p.stateTimer >= 0.22) || p.state === 'rush';
      if (p.state !== 'idle' && !canChain) {
        this.feedback.bufferInput(action);
        return;
      }
      p.comboStep = (p.comboStep + 1) % 3;
      p.state = 'light';
      p.stateTimer = 0;
      p.stateDuration = 0.44;
      p.hitDealt = false;
      this.faceTarget(p, b);
      const dx = b.x - p.x;
      const dz = b.z - p.z;
      const d = Math.hypot(dx, dz) || 1;
      if (d > 1.9) {
        p.vx = (dx / d) * 3.2;
        p.vz = (dz / d) * 3.2;
      }
      const strikes = ['Sword_Light_A', 'Sword_Light_B', 'Sword_Light_C'];
      const recs = ['Sword_Light_A_Rec', 'Sword_Light_B_Rec', 'Sword_Light_C_Rec'];
      pRunner.playStrikeWithRecovery(strikes[p.comboStep], recs[p.comboStep], {
        fade: 0.08,
        recFade: 0.1,
        idleFade: 0.14,
        timeScale: 1.14,
        recTimeScale: 1.0,
        weightProfile: 'snappy_whip',
        recHandoverNorm: 0.9,
      });
      this.audio.playSlash(false);
    }
  }

  feedBossPattern(type) {
    this.autoDemoMode = false;
    this.showcaseQueue.length = 0;
    const b = this.boss;
    const p = this.player;
    const dx = b.x - p.x;
    const dz = b.z - p.z;
    const d = Math.hypot(dx, dz) || 1;
    if (d > 3.2 || d < 1.65) {
      b.x = p.x + (dx / d) * 2.45;
      b.z = p.z + (dz / d) * 2.45;
    }
    this.faceTarget(b, p);
    this.faceTarget(p, b);
    b.disarmed = false;
    b.blueArmor = false;
    b.perilWarning = 0;

    if (type === 'flurry') {
      this._startBossFlurry(3);
      this.bannerText = '绯衣刀客施展疾风 3 连斩！可 F 完美招架接生冲，或 C 浓墨霸体硬扛！';
    } else if (type === 'perilous') {
      this._startBossPerilous();
      this.bannerText = '头顶红「危」警告！按 Q 太极侧闪卸势或 Space 二段踏刃空斩';
    } else if (type === 'blue') {
      this._startBossBlueCharge();
      this.bannerText = '绯衣刀客蓝霸体蓄力！按 E 上捞红光振刀挑飞真 3D 长刀！';
    } else if (type === 'execute') {
      b.posture = b.maxPosture;
      this._enterBossStagger();
      this.bannerText = '架势已满！按 R / J 立即施展「破绽·一闪」绝杀（随后 KipUp 起身）！';
    }
  }

  _startBossFlurry(total) {
    const b = this.boss;
    b.flurryStep = 0;
    b.flurryTotal = total || 3;
    b.state = 'windup_flurry';
    b.stateTimer = 0;
    b.stateDuration = 0.26;
    b.strikeResolved = false;
    b.blueArmor = false;
    b.perilWarning = 0;
    this.faceTarget(b, this.player);
    this.scene3d.bossFighter.runner.play('Sword_Light_A', {
      fade: 0.08, loop: false, clamp: true, timeScale: 0.72, forceRestart: true,
    });
  }

  _startBossPerilous() {
    const b = this.boss;
    b.state = 'windup_perilous';
    b.stateTimer = 0;
    b.stateDuration = 0.5;
    b.strikeResolved = false;
    b.blueArmor = false;
    b.perilWarning = 0.68;
    this.faceTarget(b, this.player);
    this.scene3d.bossFighter.runner.play('Sword_Heavy_A', {
      fade: 0.09, loop: false, clamp: true, timeScale: 0.72, weightProfile: 'heavy_arc', forceRestart: true,
    });
    this.audio.playWarning();
    this.onLog('刀客起手红「危」重劈！（Q 太极卸势 / Space 踏刃空斩）', 'red');
  }

  _startBossBlueCharge() {
    const b = this.boss;
    b.state = 'windup_blue';
    b.stateTimer = 0;
    b.stateDuration = 0.56;
    b.strikeResolved = false;
    b.blueArmor = true;
    b.perilWarning = 0;
    this.faceTarget(b, this.player);
    this.scene3d.bossFighter.runner.play('Sword_Heavy_B', {
      fade: 0.09, loop: false, clamp: true, timeScale: 0.72, weightProfile: 'heavy_arc', forceRestart: true,
    });
    this.audio.playWarning();
    this.onLog('刀客爆发【蓝霸体蓄力】！（E 上捞红光振刀夺飞 3D 长刀）', 'blue');
  }

  _enterBossStagger() {
    const b = this.boss;
    b.state = 'staggered';
    b.stateTimer = 0;
    b.stateDuration = 3.0;
    b.blueArmor = false;
    b.perilWarning = 0;
    b.posture = b.maxPosture;
    this.scene3d.bossFighter.runner.play('Idle_Shield_Break', {
      fade: 0.08, loop: false, clamp: true, timeScale: 1.0, forceRestart: true,
    });
    this.scene3d.spawnFloatingText(
      new THREE.Vector3(b.x, 1.95, b.z),
      '架势崩解!',
      '#ffe066',
      '按 R/J 触发「破绽·一闪」',
      1.04
    );
    this.onLog('Boss 架势 100% 崩解震跪（Idle_Shield_Break）！', 'gold');
  }

  // 零瞬移破绽·一闪：平滑高速穿身突进（每帧位移 < 0.26m），杜绝坐标硬跳！
  _performExecution() {
    const p = this.player;
    const b = this.boss;
    p.state = 'execute';
    p.stateTimer = 0;
    p.stateDuration = 0.78;
    p.invulnTime = 1.0;
    p.ghostTimer = 0.28;

    const dx = b.x - p.x;
    const dz = b.z - p.z;
    const d = Math.hypot(dx, dz) || 1;
    const nx = dx / d;
    const nz = dz / d;
    p.execDashDirX = nx;
    p.execDashDirZ = nz;
    p.vx = nx * 5.4;
    p.vz = nz * 5.4;
    this.faceTarget(p, b);

    const prevPos = new THREE.Vector3(p.x, 1.15, p.z);
    this.scene3d.spawnPlayerGhost(0x5fe0b5, 0.74, 0.72);
    this.scene3d.playerFighter.runner.playStrikeWithRecovery('Sword_Light_D', 'Sword_Light_C_Rec', {
      fade: 0.06, recFade: 0.1, idleFade: 0.14, timeScale: 1.12, weightProfile: 'snappy_whip', recHandoverNorm: 0.9,
    });

    this.feedback.cinematicTarget = 1.0;
    this.feedback.cameraZoomTarget = 0.92;
    this.feedback.requestHitstop(9, 'boss', { x: nx, z: nz });
    this.feedback.requestScreenFlash(0xff4242, 0.28);
    this.feedback.addTrauma(0.86);
    this.audio.playExecute();

    this.feedback.queuePostHitstopImpulse(() => {
      b.hp = Math.max(8, b.hp - 36);
      b.posture = 0;
      b.state = 'downed';
      b.stateTimer = 0;
      b.stateDuration = 0.56;
      b.rimFlash = 1.0;
      b.rimFlashColor = 0xff5252;
      b.vx = nx * 3.8;
      b.vz = nz * 3.8;
      this.scene3d.bossFighter.runner.play('Death01', {
        fade: 0.07, loop: false, clamp: true, timeScale: 1.25, forceRestart: true,
      });
      this.scene3d.triggerExecutionVisual(prevPos, new THREE.Vector3(b.x, 1.25, b.z));
      this.scene3d.spawnFloatingText(
        new THREE.Vector3(b.x, 1.98, b.z),
        '破绽 · 一闪!',
        '#ff6e6e',
        'Sword_Light_D · 9f 活体顿帧',
        1.18
      );
    });

    this.bannerText = '朱红「破绽·一闪」绝杀（Sword_Light_D）！对手倒地后 KipUp 鲤鱼打挺起身！';
    this.onLog('✦ 破绽·一闪绝杀命中！-36 HP（9f 活体顿帧 ➔ Death01 ➔ KipUp）', 'red');
  }

  faceTarget(actor, target) {
    actor.yaw = Math.atan2(target.x - actor.x, target.z - actor.z);
  }

  // 一镜到底 5.5s 演武剧本（零 pos.set 瞬移！严保单帧位移 < 0.45m）
  _stepAutosceneScript(dt) {
    this.demoTime += dt;
    if (this.demoTime >= LOOP_SEC) {
      this.demoTime %= LOOP_SEC;
      this.demoFired = Object.create(null);
      this.scene3d.ghosts.clear();
      this.scene3d.playerTrail.clear();
      this.scene3d.bossTrail.clear();
      // 仅在 5.5s 完整循环回绕第 0 帧重置对峙起点
      this.player.x = -1.45;
      this.player.y = 0;
      this.player.z = 0.16;
      this.player.vx = this.player.vy = this.player.vz = 0;
      this.player.hp = 100;
      this.player.qi = 75;
      this.player.parryStreak = 0;
      this.player.parrySpamTimestamps.length = 0;
      this.player.state = 'idle';
      this.player.impactArmorHits = 0;
      this.boss.x = 1.42;
      this.boss.z = -0.14;
      this.boss.vx = this.boss.vz = 0;
      this.boss.hp = 64;
      this.boss.posture = 12;
      this.boss.disarmed = false;
      this.boss.blueArmor = false;
      this.boss.perilWarning = 0;
      this.boss.state = 'idle';
      this.feedback.cinematicTarget = 0;
      this.feedback.cameraZoomTarget = 0;
      this.faceTarget(this.player, this.boss);
      this.faceTarget(this.boss, this.player);
    }

    const fire = (id, tTrigger, fn) => {
      if (!this.demoFired[id] && this.demoTime >= tTrigger) {
        this.demoFired[id] = true;
        fn();
      }
    };

    const p = this.player;
    const b = this.boss;

    // 幕 1 (0.00–1.30s)：疾速连弹 + 首刀 1f 完美招架慢镜 ➔ Shift 翠玉残影生冲取消 + 轻连斩
    fire('init_pose', 0.0, () => {
      this.setWeapon('tangdao');
      b.hp = 62;
      b.posture = 14;
      b.disarmed = false;
      this.faceTarget(p, b);
      this.faceTarget(b, p);
      this._startBossFlurry(2);
      b.stateDuration = 0.22;
      this.bannerText = '【一镜 1/5】1f 完美招架青金慢镜 ➔ Shift 翠玉残影疾风生冲取消！';
    });
    fire('parry_1', 0.20, () => this._executeAction('parry'));
    fire('parry_2', 0.64, () => this._executeAction('parry'));
    fire('drive_rush', 0.92, () => this._executeAction('rush'));
    fire('rush_slash', 1.14, () => this._executeAction('light'));

    // 幕 2 (1.42–2.25s)：红「危」重劈 ➔ 太极圆弧卸势（Dodge_Left 真实步幅 + 阴阳鱼）
    fire('peril_start', 1.48, () => {
      this._startBossPerilous();
      b.stateDuration = 0.34;
      this.bannerText = '【一镜 2/5】红「危」重劈 ➔ Dodge_Left 太极圆弧卸势化劲反震！';
    });
    fire('taiji_cast', 1.74, () => this._executeAction('taiji'));

    // 幕 3 (2.25–3.20s)：26f 浓墨霸体反击（扛招）+ 切手识破青玉蒙皮残影
    fire('impact_boss', 2.26, () => {
      b.posture = Math.min(b.posture, 46);
      this._startBossFlurry(1);
      b.stateDuration = 0.24;
      this._executeAction('impact');
      this.bannerText = '【一镜 3/5】26f 浓墨朱砂霸体硬扛来袭 + 识破青玉残影反斩！';
    });

    // 幕 4 (3.20–4.15s)：蓝霸体蓄力 ➔ Sword_UpperCut 红光振刀挑飞真 3D Katana
    fire('blue_start', 3.18, () => {
      b.posture = Math.min(b.posture, 72);
      this._startBossBlueCharge();
      b.stateDuration = 0.38;
      this.bannerText = '【一镜 4/5】蓝霸体 ➔ Sword_UpperCut 红光振刀挑飞 3D 长刀插地！';
    });
    fire('disarm_cast', 3.46, () => this._executeAction('disarm'));

    // 幕 5 (4.15–5.50s)：Sword_Light_D 破绽·一闪 ➔ 对手 Death01 ➔ KipUp 鲤鱼打挺起身！
    fire('exec_cast', 4.12, () => {
      if (b.state !== 'staggered') {
        b.posture = 100;
        this._enterBossStagger();
      }
      this._performExecution();
      this.bannerText = '【一镜 5/5】Sword_Light_D 破绽·一闪绝杀 ➔ 对手 KipUp 鲤鱼打挺起身！';
    });
    fire('exec_end', 5.05, () => {
      this.feedback.cinematicTarget = 0;
      this.feedback.cameraZoomTarget = 0;
    });
  }

  step(dt) {
    const rawDt = Math.min(dt, 0.05);
    this.feedback.update(rawDt);

    const frozen = this.feedback.hitstopRemaining > 0.001;
    if (frozen) {
      // 活体顿帧：主骨 0.02× 锁住，但传未冻结 rawDt 驱动 55Hz 震颤 + VerletCapeSolver 披风！
      this.scene3d.updateVfx(rawDt, 0, this, this.feedback, true);
      return;
    }

    // 完美招架青金慢镜特写（0.24×，但保证 autoscene 总节拍丝滑可控）
    const parrySlowMult = this.feedback.perfectParrySlowTimer > 0 ? (this.autoDemoMode ? 0.55 : 0.24) : 1.0;
    const scaledDt = rawDt * this.slowMoScale * parrySlowMult;

    if (this.player.state === 'idle' || this.player.state === 'light' || this.player.state === 'rush') {
      const buffered = this.feedback.consumeBufferedInput(() => true);
      if (buffered) this._executeAction(buffered);
    }

    this.simTime += scaledDt;

    for (let i = this.showcaseQueue.length - 1; i >= 0; i--) {
      if (this.simTime >= this.showcaseQueue[i].at) {
        const job = this.showcaseQueue.splice(i, 1)[0];
        job.fn();
      }
    }

    if (this.autoDemoMode) {
      this._stepAutosceneScript(scaledDt);
    }

    this._updatePlayer(scaledDt);
    this._updateBoss(scaledDt);
    this._updateFlyingBlade(scaledDt);
    this._resolveSeparation();
    this.scene3d.updateVfx(rawDt, scaledDt, this, this.feedback, false);
  }

  _updatePlayer(dt) {
    const p = this.player;
    const b = this.boss;
    const pRunner = this.scene3d.playerFighter.runner;

    p.parryActiveTime = Math.max(0, p.parryActiveTime - dt);
    p.perfectParryTimer = Math.max(0, p.perfectParryTimer - dt);
    p.driveRushWindow = Math.max(0, p.driveRushWindow - dt);
    p.taijiActiveTime = Math.max(0, p.taijiActiveTime - dt);
    p.disarmActiveTime = Math.max(0, p.disarmActiveTime - dt);
    p.seeThroughWindow = Math.max(0, p.seeThroughWindow - dt);
    p.invulnTime = Math.max(0, p.invulnTime - dt);
    p.rimFlash = Math.max(0, p.rimFlash - dt * 4.0);
    p.qi = clamp(p.qi + dt * 4.5, 0, 100);

    if (p.ghostTimer > 0) {
      const prev = Math.floor(p.ghostTimer / 0.08);
      p.ghostTimer = Math.max(0, p.ghostTimer - dt);
      if (Math.floor(p.ghostTimer / 0.08) !== prev) {
        const ghostCol = p.state === 'rush' ? 0x4bffc3 : 0x5fe0b5;
        this.scene3d.spawnPlayerGhost(ghostCol, 0.56, 0.48);
      }
    }

    // 四向集中锁敌走位（Walk_Loop / Walk_Bwd_Loop / Walk_L_Loop / Walk_R_Loop）
    let mx = 0;
    let mz = 0;
    if (!this.autoDemoMode && (p.state === 'idle' || p.state === 'leap')) {
      if (this.keys['KeyW'] || this.keys['ArrowUp']) mz -= 1;
      if (this.keys['KeyS'] || this.keys['ArrowDown']) mz += 1;
      if (this.keys['KeyA'] || this.keys['ArrowLeft']) mx -= 1;
      if (this.keys['KeyD'] || this.keys['ArrowRight']) mx += 1;
    }

    // autoscene 中如双方略远，自然以四向碎步贴近（零瞬移！）
    if (this.autoDemoMode && p.state === 'idle') {
      const dx = b.x - p.x;
      const dz = b.z - p.z;
      const dist = Math.hypot(dx, dz) || 1;
      if (dist > 2.65) {
        mx = dx / dist;
        mz = dz / dist;
      }
    }

    const mLen = Math.hypot(mx, mz);
    if (mLen > 0.01) {
      mx /= mLen;
      mz /= mLen;
      const speed = 3.9;
      p.vx = lerp(p.vx, mx * speed, clamp(dt * 11, 0, 1));
      p.vz = lerp(p.vz, mz * speed, clamp(dt * 11, 0, 1));
      this.faceTarget(p, b);
      p.moveSpeedRatio = 1;
      if (p.state === 'idle') {
        const fx = Math.sin(p.yaw);
        const fz = Math.cos(p.yaw);
        const rx = Math.cos(p.yaw);
        const rz = -Math.sin(p.yaw);
        const fwdDot = mx * fx + mz * fz;
        const rightDot = mx * rx + mz * rz;
        let walkClip = 'Walk_Loop';
        if (Math.abs(rightDot) > Math.abs(fwdDot)) {
          walkClip = rightDot > 0 ? 'Walk_R_Loop' : 'Walk_L_Loop';
        } else {
          walkClip = fwdDot >= 0 ? 'Walk_Loop' : 'Walk_Bwd_Loop';
        }
        pRunner.play(walkClip, { fade: 0.12, loop: true, timeScale: 1.05 });
      }
    } else {
      p.vx *= Math.pow(0.04, dt);
      p.vz *= Math.pow(0.04, dt);
      p.moveSpeedRatio = clamp(Math.hypot(p.vx, p.vz) / 4.2, 0, 1);
      if (p.state === 'idle' && !pRunner._recoveryChain) {
        pRunner.play('Sword_Idle', { fade: 0.14, loop: true });
      }
    }

    // 跳跃重力与踏刃空斩落地判定
    if (p.y > 0 || p.vy > 0) {
      p.vy -= 21 * dt;
      p.y += p.vy * dt;
      if (p.vy < -1.5 && p.jumpsUsed >= 2 && pRunner.currentName !== 'Sword_Aerial_A') {
        pRunner.playStrikeWithRecovery('Sword_Aerial_A', 'Sword_Aerial_A_Rec', {
          fade: 0.06, recFade: 0.09, idleFade: 0.14, timeScale: 1.12, weightProfile: 'snappy_whip',
        });
      }
      if (p.y <= 0) {
        p.y = 0;
        const wasAirSlam = p.jumpsUsed >= 2 || p.vy < -8;
        p.vy = 0;
        p.jumpsUsed = 0;
        if (wasAirSlam) this._resolveAirSlamHit();
        if (p.state === 'leap') {
          p.state = 'idle';
          pRunner.play('NinjaJump_Land', { fade: 0.05, loop: false, clamp: true, timeScale: 1.05 });
        }
      }
    }

    // 单帧位移严格限幅 <= 0.24m，确保一镜到底绝对零瞬移
    const stepX = clamp(p.vx * dt, -0.22, 0.22);
    const stepZ = clamp(p.vz * dt, -0.22, 0.22);
    p.x += stepX;
    p.z += stepZ;
    const pr = Math.hypot(p.x, p.z);
    if (pr > ARENA_RADIUS - 0.8) {
      p.x = (p.x / pr) * (ARENA_RADIUS - 0.8);
      p.z = (p.z / pr) * (ARENA_RADIUS - 0.8);
    }

    if (p.state !== 'idle' && p.state !== 'leap') {
      p.stateTimer += dt;

      if (p.state === 'light' && !p.hitDealt && p.stateTimer >= 0.11) {
        p.hitDealt = true;
        this._resolvePlayerAttack(false);
      }
      if (p.state === 'special' && !p.hitDealt && p.stateTimer >= 0.1) {
        p.hitDealt = true;
        this._resolvePlayerAttack(true);
      }
      if (p.state === 'impact_charge' && p.stateTimer >= p.stateDuration) {
        // 26f 浓墨霸体蓄势完毕 -> 轰出 Sword_Heavy_A 震跪反击！
        p.state = 'impact_release';
        p.stateTimer = 0;
        p.stateDuration = 0.56;
        p.hitDealt = false;
        this.faceTarget(p, b);
        const dx = b.x - p.x;
        const dz = b.z - p.z;
        const d = Math.hypot(dx, dz) || 1;
        p.vx = (dx / d) * 4.4;
        p.vz = (dz / d) * 4.4;
        pRunner.playStrikeWithRecovery('Sword_Heavy_A', 'Sword_Heavy_A_Rec', {
          fade: 0.07, recFade: 0.11, idleFade: 0.14, timeScale: 1.08, weightProfile: 'heavy_arc',
        });
        this.audio.playDriveImpact(true);
      }
      if (p.state === 'impact_release' && !p.hitDealt && p.stateTimer >= 0.14) {
        p.hitDealt = true;
        this._resolveDriveImpactHit();
      }

      if (p.stateTimer >= p.stateDuration) {
        if (p.state === 'execute') {
          this.feedback.cinematicTarget = 0;
          this.feedback.cameraZoomTarget = 0;
        }
        p.state = 'idle';
        p.blueArmor = false;
        p.impactArmorHits = 0;
      }
    } else if (p.state === 'idle' && mLen < 0.01) {
      this.faceTarget(p, b);
    }
  }

  _resolveDriveImpactHit() {
    const p = this.player;
    const b = this.boss;
    const dx = b.x - p.x;
    const dz = b.z - p.z;
    const dist = Math.hypot(dx, dz) || 1;
    if (dist > 3.9) return;

    const hitPos = new THREE.Vector3((p.x + b.x) * 0.5, 1.32, (p.z + b.z) * 0.5);
    this.feedback.requestHitstop(8, 'boss', { x: dx / dist, z: dz / dist });
    this.feedback.requestScreenFlash(0xff4a45, 0.24);
    this.feedback.addTrauma(0.76);
    this.scene3d.triggerInkImpactEffect(hitPos);
    this.scene3d.spawnPlayerGhost(0x5fe0b5, 0.68, 0.56);

    this.feedback.queuePostHitstopImpulse(() => {
      b.hp = Math.max(8, b.hp - 16);
      b.blueArmor = false;
      b.perilWarning = 0;
      b.rimFlash = 1.0;
      b.rimFlashColor = 0xff5450;
      b.vx = (dx / dist) * 3.8;
      b.vz = (dz / dist) * 3.8;
      this._addBossPosture(32);
      if (b.state !== 'staggered') {
        b.state = 'deflected';
        b.stateTimer = 0;
        b.stateDuration = 0.65;
        this.scene3d.bossFighter.runner.play('Hit_Knockback', { fade: 0.05, loop: false, clamp: true, forceRestart: true });
      }
      this.scene3d.spawnSparks(hitPos, 0xff5a52, 26, 8.6, 8);
      this.scene3d.spawnSparks(hitPos, 0xffe49c, 16, 7.2, 10);
      this.scene3d.spawnFloatingText(
        new THREE.Vector3(hitPos.x, 1.98, hitPos.z),
        '浓墨霸体 · 破势!',
        '#ff857a',
        '8f 活体顿帧 · 震跪压制',
        1.14
      );
    });
    this.bannerText = '26f 浓墨霸体反击命中！硬扛反震重创对手架势（8f 活体顿帧）！';
    this.onLog('✦ C 浓墨霸体反击命中（Sword_Heavy_A · 8f 活体顿帧 · +32 架势）', 'red');
  }

  _resolvePlayerAttack(isSpecial) {
    const p = this.player;
    const b = this.boss;
    const w = WEAPONS[this.weaponId];
    const dx = b.x - p.x;
    const dz = b.z - p.z;
    const dist = Math.hypot(dx, dz) || 1;

    if (dist > w.lightRange + (isSpecial ? 0.9 : 0.25)) return;

    const dmg = isSpecial ? w.lightDmg * 1.85 : w.lightDmg;
    const postureAdd = isSpecial ? w.lightPosture * 1.9 : w.lightPosture;

    this.feedback.requestHitstop(isSpecial ? 5 : 2, 'boss', { x: dx / dist, z: dz / dist });
    this.feedback.addTrauma(isSpecial ? 0.42 : 0.18);

    this.feedback.queuePostHitstopImpulse(() => {
      b.hp = Math.max(5, b.hp - dmg);
      this._addBossPosture(postureAdd);
      b.rimFlash = 0.9;
      b.rimFlashColor = isSpecial ? w.accentColor : 0xdffff4;
      if (b.state === 'idle') {
        this.scene3d.bossFighter.runner.play('Hit_Chest', { fade: 0.05, loop: false, clamp: true, forceRestart: true });
      }
      p.qi = clamp(p.qi + (isSpecial ? 14 : 8), 0, 100);
      p.driveRushWindow = 0.35;
      const hitPos = new THREE.Vector3((p.x + b.x) * 0.5, 1.35, (p.z + b.z) * 0.5);
      this.scene3d.spawnSparks(hitPos, isSpecial ? w.accentColor : 0xffe49c, isSpecial ? 18 : 10, 6.2, 11);
      this.scene3d.spawnFloatingText(
        new THREE.Vector3(b.x, 1.9, b.z),
        isSpecial ? `${w.specialName}!` : `-${Math.round(dmg)}`,
        isSpecial ? '#6ff5c8' : '#f4f8f7',
        `+${Math.round(postureAdd)} 架势`,
        isSpecial ? 0.95 : 0.78
      );
    });
  }

  _resolveAirSlamHit() {
    const p = this.player;
    const b = this.boss;
    const dx = b.x - p.x;
    const dz = b.z - p.z;
    const dist = Math.hypot(dx, dz) || 1;
    this.scene3d.triggerLeapRing(new THREE.Vector3(p.x, 0.08, p.z));
    if (dist <= 3.5) {
      this.feedback.requestHitstop(4, 'boss', { x: dx / dist, z: dz / dist });
      this.feedback.addTrauma(0.38);
      this.audio.playSlash(true);
      this.feedback.queuePostHitstopImpulse(() => {
        b.hp = Math.max(5, b.hp - 12);
        this._addBossPosture(24);
        b.rimFlash = 0.9;
        b.rimFlashColor = 0x5fe0b5;
        this.scene3d.bossFighter.runner.play('Hit_Head', { fade: 0.05, loop: false, clamp: true, forceRestart: true });
        this.scene3d.spawnSparks(new THREE.Vector3(b.x, 1.15, b.z), 0x7ef7cb, 18, 6.8, 10);
        this.scene3d.spawnFloatingText(
          new THREE.Vector3(b.x, 1.95, b.z),
          '踏刃空斩!',
          '#6ff5c8',
          'Sword_Aerial_A · +24 架势',
          0.98
        );
      });
    }
  }

  _addBossPosture(amount) {
    const b = this.boss;
    b.posture = clamp(b.posture + amount, 0, b.maxPosture);
    b.postureDecayDelay = 2.6;
    if (b.posture >= b.maxPosture && b.state !== 'staggered' && b.state !== 'downed') {
      this._enterBossStagger();
    }
  }

  _updateBoss(dt) {
    const b = this.boss;
    const p = this.player;
    const bRunner = this.scene3d.bossFighter.runner;

    b.rimFlash = Math.max(0, b.rimFlash - dt * 3.8);
    b.perilWarning = Math.max(0, b.perilWarning - dt);

    if (b.disarmed) {
      b.disarmRecoverTimer -= dt;
      if (b.disarmRecoverTimer <= 0 && b.state !== 'staggered' && b.state !== 'downed') {
        b.disarmed = false;
        this.onLog('绯衣刀客凌空召回玄铁长刀', '');
      }
    }

    if (b.state !== 'staggered' && b.state !== 'downed') {
      if (b.postureDecayDelay > 0) {
        b.postureDecayDelay -= dt;
      } else if (b.posture > 0) {
        b.posture = Math.max(0, b.posture - 10.5 * this.getPostureRegenMultiplier() * dt);
      }
    }

    const bxStep = clamp(b.vx * dt, -0.22, 0.22);
    const bzStep = clamp(b.vz * dt, -0.22, 0.22);
    b.x += bxStep;
    b.z += bzStep;
    b.vx *= Math.pow(0.05, dt);
    b.vz *= Math.pow(0.05, dt);
    const br = Math.hypot(b.x, b.z);
    if (br > ARENA_RADIUS - 0.9) {
      b.x = (b.x / br) * (ARENA_RADIUS - 0.9);
      b.z = (b.z / br) * (ARENA_RADIUS - 0.9);
    }
    b.moveSpeedRatio = clamp(Math.hypot(b.vx, b.vz) / 4.0, 0, 1);

    if (b.state === 'idle') {
      this.faceTarget(b, p);
      const dx = p.x - b.x;
      const dz = p.z - b.z;
      const dist = Math.hypot(dx, dz) || 1;
      if (dist > 2.65) {
        b.vx = lerp(b.vx, (dx / dist) * 3.2, clamp(dt * 6, 0, 1));
        b.vz = lerp(b.vz, (dz / dist) * 3.2, clamp(dt * 6, 0, 1));
        bRunner.play('Walk_Loop', { fade: 0.14, loop: true });
      } else {
        if (!bRunner._recoveryChain) bRunner.play('Sword_Idle', { fade: 0.14, loop: true });
        if (!this.autoDemoMode && this.showcaseQueue.length === 0) {
          b.aiCooldown -= dt;
          if (b.aiCooldown <= 0) {
            const pat = b.aiPatternIndex % 3;
            b.aiPatternIndex++;
            if (pat === 0) this._startBossFlurry(3);
            else if (pat === 1) this._startBossPerilous();
            else this._startBossBlueCharge();
            b.aiCooldown = 1.45;
          }
        }
      }
      return;
    }

    b.stateTimer += dt;

    if (b.state === 'windup_flurry') {
      this.faceTarget(b, p);
      if (b.stateTimer >= b.stateDuration) {
        b.state = 'strike_flurry';
        b.stateTimer = 0;
        b.stateDuration = 0.22;
        b.strikeResolved = false;
        const strikes = ['Sword_Light_A', 'Sword_Light_B', 'Sword_Light_C'];
        const recs = ['Sword_Light_A_Rec', 'Sword_Light_B_Rec', 'Sword_Light_C_Rec'];
        bRunner.playStrikeWithRecovery(strikes[b.flurryStep % 3], recs[b.flurryStep % 3], {
          fade: 0.06, recFade: 0.1, idleFade: 0.14, timeScale: 1.25, weightProfile: 'snappy_whip',
        });
      }
    } else if (b.state === 'strike_flurry') {
      if (!b.strikeResolved && b.stateTimer >= 0.04) {
        b.strikeResolved = true;
        this._resolveBossStrike('flurry');
      }
      if (b.stateTimer >= b.stateDuration) {
        b.flurryStep++;
        if (b.flurryStep < b.flurryTotal && b.state === 'strike_flurry') {
          b.state = 'windup_flurry';
          b.stateTimer = 0;
          b.stateDuration = this.autoDemoMode ? 0.22 : 0.34;
        } else if (b.state === 'strike_flurry') {
          b.state = 'idle';
          b.aiCooldown = 1.1;
        }
      }
    } else if (b.state === 'windup_perilous') {
      this.faceTarget(b, p);
      if (b.stateTimer >= b.stateDuration) {
        b.state = 'strike_perilous';
        b.stateTimer = 0;
        b.stateDuration = 0.34;
        b.strikeResolved = false;
        bRunner.playStrikeWithRecovery('Sword_Heavy_A', 'Sword_Heavy_A_Rec', {
          fade: 0.06, recFade: 0.1, idleFade: 0.14, timeScale: 1.18, weightProfile: 'heavy_arc',
        });
      }
    } else if (b.state === 'strike_perilous') {
      if (!b.strikeResolved && b.stateTimer >= 0.05) {
        b.strikeResolved = true;
        this._resolveBossStrike('perilous');
      }
      if (b.stateTimer >= b.stateDuration && b.state === 'strike_perilous') {
        b.state = 'idle';
        b.aiCooldown = 1.3;
      }
    } else if (b.state === 'windup_blue') {
      this.faceTarget(b, p);
      const dist = Math.hypot(p.x - b.x, p.z - b.z);
      if (p.disarmActiveTime > 0 && dist < 4.5 && b.stateTimer >= b.stateDuration * 0.4) {
        this._triggerRedDisarmCounter();
        return;
      }
      if (b.stateTimer >= b.stateDuration) {
        b.state = 'strike_blue';
        b.stateTimer = 0;
        b.stateDuration = 0.34;
        b.strikeResolved = false;
        bRunner.playStrikeWithRecovery('Sword_Heavy_B', 'Sword_Heavy_B_Rec', {
          fade: 0.06, recFade: 0.1, idleFade: 0.14, timeScale: 1.2, weightProfile: 'heavy_arc',
        });
      }
    } else if (b.state === 'strike_blue') {
      if (!b.strikeResolved && b.stateTimer >= 0.04) {
        b.strikeResolved = true;
        this._resolveBossStrike('blue');
      }
      if (b.stateTimer >= b.stateDuration && b.state === 'strike_blue') {
        b.blueArmor = false;
        b.state = 'idle';
        b.aiCooldown = 1.35;
      }
    } else if (b.state === 'downed') {
      if (b.stateTimer >= b.stateDuration) {
        // 升级为真武侠 KipUp 鲤鱼打挺一跃而起！
        b.state = 'rising';
        b.stateTimer = 0;
        b.stateDuration = 0.68;
        bRunner.play('KipUp', { fade: 0.08, loop: false, clamp: true, timeScale: 1.15, forceRestart: true });
        this.onLog('绯衣刀客施展 KipUp 鲤鱼打挺跃起！', '');
      }
    } else if (b.state === 'rising' || b.state === 'staggered' || b.state === 'deflected' || b.state === 'disarmed_recoil') {
      if (b.stateTimer >= b.stateDuration) {
        if (b.state === 'staggered') b.posture = b.maxPosture * 0.4;
        b.state = 'idle';
        b.aiCooldown = 1.0;
        bRunner.play('Sword_Idle', { fade: 0.16, loop: true });
      }
    }
  }

  _resolveBossStrike(kind) {
    const b = this.boss;
    const p = this.player;
    const w = WEAPONS[this.weaponId];
    const dx = b.x - p.x;
    const dz = b.z - p.z;
    const dist = Math.hypot(dx, dz) || 1;
    if (dist > 4.2) return;

    const clashPos = new THREE.Vector3((p.x + b.x) * 0.5, 1.32, (p.z + b.z) * 0.5);
    const hitDir = { x: dx / dist, z: dz / dist };

    // ① 红光振刀克制蓝霸体！
    if (kind === 'blue' && p.disarmActiveTime > 0) {
      this._triggerRedDisarmCounter();
      return;
    }

    // ② 26f 浓墨霸体硬扛来袭（Drive Impact 最多扛 2 段普攻！）
    if (p.impactArmorHits > 0 && kind !== 'perilous') {
      p.impactArmorHits--;
      p.rimFlash = 1.0;
      p.rimFlashColor = 0xff5a52;
      this.feedback.requestHitstop(3, 'player', { x: -hitDir.x, z: -hitDir.z });
      this.feedback.addTrauma(0.32);
      this.audio.playDriveImpact(false);
      this.scene3d.spawnSparks(clashPos, 0xff5a52, 20, 7.6, 9);
      this.scene3d.spawnFloatingText(new THREE.Vector3(p.x, 1.88, p.z), '浓墨霸体硬扛!', '#ff857a', '不退反进蓄反击', 0.98);
      this.onLog('✦ 26f 浓墨霸体硬扛普攻（不硬直，蓄势反击！）', 'red');
      return;
    }

    // ③ 太极圆弧卸势化劲反震（4f 活体顿帧）
    if (p.taijiActiveTime > 0) {
      const postureGain = Math.round((kind === 'perilous' ? 30 : 22) * w.taijiPostureMult);
      this.feedback.requestHitstop(4, 'boss', hitDir);
      this.feedback.addTrauma(0.52);
      this.audio.playTaiji();
      this.scene3d.triggerTaijiEffect(new THREE.Vector3(p.x, p.y, p.z));
      this.scene3d.spawnPlayerGhost(0x73ffda, 0.62, 0.52);

      this.feedback.queuePostHitstopImpulse(() => {
        b.blueArmor = false;
        b.perilWarning = 0;
        b.state = 'deflected';
        b.stateTimer = 0;
        b.stateDuration = 0.6;
        b.rimFlash = 1.0;
        b.rimFlashColor = 0x6fffe0;
        b.vx = (dx / dist) * 2.8 - (dz / dist) * 2.4;
        b.vz = (dz / dist) * 2.8 + (dx / dist) * 2.4;
        this.scene3d.bossFighter.runner.play('Hit_Knockback', { fade: 0.06, loop: false, clamp: true, forceRestart: true });
        this._addBossPosture(postureGain);
        p.qi = clamp(p.qi + 20, 0, 100);
        this.scene3d.spawnSparks(clashPos, 0x8efae0, 22, 7.2, 7);
        this.scene3d.spawnFloatingText(
          new THREE.Vector3(clashPos.x, 1.95, clashPos.z),
          '太极卸势!',
          '#73ffda',
          `4f 活体顿帧 · +${postureGain} 架势`,
          1.08
        );
      });
      this.bannerText = '太极圆弧卸势化劲！重击冲量偏转反震刀客失衡（4f 活体顿帧）';
      this.onLog(`✦ Q 太极卸势成功！反震 +${postureGain} 架势（Hit_Knockback）`, '');
      return;
    }

    // ④ 切手技「识破」真 3D 蒙皮青玉残影化解反斩
    if (p.seeThroughWindow > 0) {
      this.feedback.requestHitstop(6, 'boss', hitDir);
      this.feedback.requestScreenFlash(0x5fe0b5, 0.2);
      this.feedback.addTrauma(0.64);
      this.audio.playSeeThrough();
      this.scene3d.spawnPlayerGhost(0x5fe0b5, 0.78, 0.68);
      this.feedback.queuePostHitstopImpulse(() => {
        b.hp = Math.max(5, b.hp - 16);
        this._addBossPosture(28);
        b.blueArmor = false;
        b.state = 'deflected';
        b.stateTimer = 0;
        b.stateDuration = 0.56;
        b.rimFlash = 1.0;
        b.rimFlashColor = 0xffe075;
        this.scene3d.bossFighter.runner.play('Hit_Knockback', { fade: 0.05, loop: false, clamp: true, forceRestart: true });
        this.scene3d.spawnSlashArc(clashPos, p.yaw, Math.PI * 0.45, 0.5, 2.8, 0x5fe0b5, 0.34, 0.62);
        this.scene3d.spawnSparks(clashPos, 0xffd260, 26, 8.6, 9);
        this.scene3d.spawnFloatingText(
          new THREE.Vector3(clashPos.x, 1.98, clashPos.z),
          '切手 · 识破!',
          '#73ffda',
          '青玉残影 · 6f 活体顿帧',
          1.14
        );
      });
      this.bannerText = '切手技·识破触发！留下真 3D 青玉人形残影并反斩重创（6f 活体顿帧）';
      this.onLog('✦ K 切手技·识破成功！-16 HP / +28 架势', 'gold');
      return;
    }

    // ⑤ 1f 完美招架（首 2f 极窄完美窗触发青金慢镜特写 + 解锁生冲取消！）
    if (p.parryActiveTime > 0 && kind !== 'perilous') {
      if (p.parrySpamTimestamps.length > 0) p.parrySpamTimestamps.pop();
      p.parryStreak++;
      const isPerfect = p.perfectParryTimer > 0;
      const postureGain = Math.round((isPerfect ? 22 : 17) * w.parryPostureBonus);
      this.feedback.requestHitstop(isPerfect ? 3 : 2, 'boss', hitDir);
      if (isPerfect) {
        this.feedback.triggerPerfectParrySlow(0.2);
        this.scene3d.spawnPlayerGhost(0x5fffe0, 0.65, 0.5);
      }
      this.feedback.addTrauma(isPerfect ? 0.36 : 0.26);
      this.audio.playParry(p.parryStreak, isPerfect);
      this.scene3d.impactLight.color.setHex(isPerfect ? 0x6fffe0 : 0xffd26a);
      this.scene3d.impactLight.intensity = isPerfect ? 5.2 : 4.4;
      this.scene3d.impactLight.position.copy(clashPos);

      const streakNow = p.parryStreak;
      const cents = Math.min(streakNow - 1, 8) * 40;
      this.feedback.queuePostHitstopImpulse(() => {
        this._addBossPosture(postureGain);
        b.rimFlash = 0.85;
        b.rimFlashColor = isPerfect ? 0x6fffe0 : 0xffe075;
        p.qi = clamp(p.qi + (isPerfect ? 18 : 12), 0, 100);
        p.driveRushWindow = 0.55;
        this.scene3d.spawnSlashArc(clashPos, p.yaw, 0.15, 0.78, isPerfect ? 2.1 : 1.7, isPerfect ? 0x73ffda : 0xffe58c, 0.24, 0.34);
        this.scene3d.spawnSparks(clashPos, isPerfect ? 0x73ffda : 0xffe066, isPerfect ? 26 : 20, 8.4, 11);
        this.scene3d.burstLeaves(clashPos, 1.2);
        this.scene3d.spawnFloatingText(
          new THREE.Vector3(clashPos.x, 1.92, clashPos.z),
          isPerfect ? `完美招架 ×${streakNow}!` : `叮! 弹反 ×${streakNow}`,
          isPerfect ? '#73ffda' : '#ffe37a',
          isPerfect ? '青金慢镜 · 可 Shift 生冲' : `+${cents}¢ · +${postureGain} 架势`,
          isPerfect ? 1.08 : 1.0
        );
      });
      this.bannerText = isPerfect
        ? `完美招架（Perfect Parry ×${streakNow}）！青金慢镜特写，按 Shift 疾风生冲取消！`
        : `精准 1f 弹反 ×${streakNow}！叮音 +${cents} cents（2f 轻顿丝滑连弹）`;
      this.onLog(
        isPerfect
          ? `✦ 完美招架 ×${streakNow}（首 2f 青金慢镜 / +${postureGain} 架势 / 解锁生冲）`
          : `叮! 1f 弹反 ×${streakNow}（2f 顿帧 / +${cents}¢）`,
        'gold'
      );
      return;
    }

    if (p.y > 0.65 || p.invulnTime > 0) {
      this.scene3d.spawnFloatingText(new THREE.Vector3(p.x, p.y + 1.85, p.z), '轻功踏刃!', '#7ef7cb', '', 0.9);
      return;
    }

    p.parryStreak = 0;
    const dmg = kind === 'perilous' ? 16 : kind === 'blue' ? 14 : 9;
    if (!p.blueArmor) {
      p.hp = Math.max(15, p.hp - dmg);
      p.state = 'hurt';
      p.stateTimer = 0;
      p.stateDuration = 0.28;
      p.rimFlash = 0.9;
      p.rimFlashColor = 0xff5a5a;
      this.scene3d.playerFighter.runner.play('Hit_Chest', { fade: 0.05, loop: false, clamp: true, forceRestart: true });
    } else {
      p.hp = Math.max(15, p.hp - Math.round(dmg * 0.45));
    }
    this.feedback.requestHitstop(3, 'player', { x: -hitDir.x, z: -hitDir.z });
    this.feedback.addTrauma(0.42);
    this.scene3d.spawnSparks(clashPos, 0xff6b6b, 14, 6.0, 12);
    this.scene3d.spawnFloatingText(new THREE.Vector3(p.x, 1.85, p.z), `-${dmg}`, '#ff7d7d', '', 0.84);
    this.onLog(`受击 -${dmg} HP（蓝霸体按 E 振刀，普攻可 F 招架或 C 浓墨霸体）`, 'red');
  }

  _triggerRedDisarmCounter() {
    const b = this.boss;
    const p = this.player;
    const clashPos = new THREE.Vector3((p.x + b.x) * 0.5, 1.38, (p.z + b.z) * 0.5);

    b.blueArmor = false;
    b.strikeResolved = true;
    b.disarmed = true;
    b.disarmRecoverTimer = 4.2;

    const handPos = new THREE.Vector3(b.x, 1.45, b.z);
    if (this.scene3d.bossFighter.bones.hand_r) {
      this.scene3d.bossFighter.bones.hand_r.getWorldPosition(handPos);
    }
    const dx = b.x - p.x;
    const dz = b.z - p.z;
    const d = Math.hypot(dx, dz) || 1;
    b.flyingBladePos.x = handPos.x;
    b.flyingBladePos.y = Math.max(1.2, handPos.y);
    b.flyingBladePos.z = handPos.z;
    b.flyingBladeVel.x = (dx / d) * 4.8 + 1.8;
    b.flyingBladeVel.y = 7.9;
    b.flyingBladeVel.z = (dz / d) * 4.8 - 2.1;
    b.flyingBladeSpin.x = 18;
    b.flyingBladeSpin.y = 10;
    b.flyingBladeSpin.z = 13;

    this.feedback.requestHitstop(9, 'boss', { x: dx / d, z: dz / d });
    this.feedback.requestScreenFlash(0xff4a4a, 0.26);
    this.feedback.addTrauma(0.84);
    this.audio.playDisarm();
    this.scene3d.triggerDisarmEffect(clashPos);

    this.feedback.queuePostHitstopImpulse(() => {
      b.hp = Math.max(8, b.hp - 14);
      b.rimFlash = 1.0;
      b.rimFlashColor = 0xff5252;
      b.vx = (dx / d) * 3.8;
      b.vz = (dz / d) * 3.8;
      b.state = 'disarmed_recoil';
      b.stateTimer = 0;
      b.stateDuration = 0.72;
      this.scene3d.bossFighter.runner.play('Idle_Shield_Break', { fade: 0.06, loop: false, clamp: true, forceRestart: true });
      this._addBossPosture(42);
      this.scene3d.spawnSparks(clashPos, 0xff5a5a, 30, 9.2, 8);
      this.scene3d.spawnSparks(clashPos, 0xffe49c, 18, 7.8, 11);
      this.scene3d.spawnFloatingText(
        new THREE.Vector3(clashPos.x, 1.98, clashPos.z),
        '红光振刀 · 夺刃!',
        '#ff7272',
        'Sword_UpperCut · 9f 活体顿帧',
        1.16
      );
    });

    this.bannerText = 'Sword_UpperCut 红光振刀破蓝霸体！9f 活体顿帧挑飞真 3D 长刀插地！';
    this.onLog('✦ E 上捞红光振刀破蓝霸体！Katana 挑飞自旋插地（9f 活体顿帧）', 'red');
  }

  _updateFlyingBlade(dt) {
    const b = this.boss;
    if (!b.disarmed) return;
    const pos = b.flyingBladePos;
    const vel = b.flyingBladeVel;
    const rot = b.flyingBladeRot;
    const spin = b.flyingBladeSpin;

    if (pos.y > 0.25 || Math.abs(vel.y) > 0.2) {
      vel.y -= 19.5 * dt;
      pos.x += vel.x * dt;
      pos.y += vel.y * dt;
      pos.z += vel.z * dt;
      rot.x += spin.x * dt;
      rot.y += spin.y * dt;
      rot.z += spin.z * dt;

      if (pos.y <= 0.24) {
        pos.y = 0.24;
        if (Math.abs(vel.y) > 2.2) {
          vel.y = Math.abs(vel.y) * 0.4;
          vel.x *= 0.55;
          vel.z *= 0.55;
          spin.x *= 0.6;
          spin.y *= 0.6;
          spin.z *= 0.6;
          this.scene3d.spawnSparks(new THREE.Vector3(pos.x, 0.2, pos.z), 0xffe075, 10, 4.5, 11);
        } else {
          vel.x = vel.y = vel.z = 0;
          spin.x = spin.y = spin.z = 0;
          rot.x = 0.42;
          rot.z = 0.48;
        }
      }
    }
  }

  _resolveSeparation() {
    const p = this.player;
    const b = this.boss;
    const dx = p.x - b.x;
    const dz = p.z - b.z;
    const d = Math.hypot(dx, dz);
    const minDist = 1.42;
    if (d > 0.001 && d < minDist && p.state !== 'execute') {
      const push = (minDist - d) * 0.5;
      const nx = dx / d;
      const nz = dz / d;
      p.x += nx * push;
      p.z += nz * push;
      b.x -= nx * push;
      b.z -= nz * push;
    }
  }
}

// =========================================================================
// 6. 异步启动入口、DOM 交互绑定、360° 拖拽相机与 window.ACTION_DEMO v2.0 合约
// =========================================================================
async function bootstrap() {
  const canvas = document.getElementById('wuxiaCanvas');
  const loadingMask = document.getElementById('loadingMask');
  if (!canvas) return;

  if (showFileProtocolNotice(document.body, ONLINE_DEMO_URL)) {
    if (loadingMask) loadingMask.classList.add('hidden');
    return;
  }

  window.ACTION_DEMO = {
    ready: false,
    loopSec: LOOP_SEC,
    step() {},
    getDebugStats() {
      return {
        ready: false,
        loopSec: LOOP_SEC,
        skinnedMeshCount: 0,
        clipName: '',
        inertialBlends: 0,
        twoHandMode: 'off',
        rootMotionUsed: 0,
        playerPos: [0, 0],
        enemyPos: [0, 0],
      };
    },
  };

  const assets = await loadCombatAssets('./assets/models');
  const audio = new WuxiaAudio();
  const feedback = new FeedbackDirector();
  const scene3d = new WuxiaScene3D(canvas, assets);

  const el = {
    slowMoBtn: document.getElementById('slowMoBtn'),
    camResetBtn: document.getElementById('camResetBtn'),
    audioBtn: document.getElementById('audioToggleBtn'),
    demoBtn: document.getElementById('demoToggleBtn'),
    themeBtn: document.getElementById('themeToggleBtn'),
    resetBtn: document.getElementById('resetBtn'),
    weaponBadge: document.getElementById('weaponBadge'),
    specialBtnLabel: document.getElementById('specialBtnLabel'),
    bossStateBadge: document.getElementById('bossStateBadge'),
    bossHpFill: document.getElementById('bossHpFill'),
    bossHpGhost: document.getElementById('bossHpGhost'),
    bossPostureFill: document.getElementById('bossPostureFill'),
    postureText: document.getElementById('postureText'),
    playerHpText: document.getElementById('playerHpText'),
    playerHpFill: document.getElementById('playerHpFill'),
    playerQiText: document.getElementById('playerQiText'),
    playerQiFill: document.getElementById('playerQiFill'),
    comboCount: document.getElementById('comboCount'),
    pitchShiftText: document.getElementById('pitchShiftText'),
    sceneBanner: document.getElementById('sceneBanner'),
    parryWindowReadout: document.getElementById('parryWindowReadout'),
    decayStep0: document.getElementById('decayStep0'),
    decayStep1: document.getElementById('decayStep1'),
    decayStep2: document.getElementById('decayStep2'),
    telInertial: document.getElementById('telInertial'),
    telRootMotion: document.getElementById('telRootMotion'),
    telBudget: document.getElementById('telBudget'),
    telFlash: document.getElementById('telFlash'),
    telBuffer: document.getElementById('telBuffer'),
    telClip: document.getElementById('telClip'),
    combatLog: document.getElementById('combatLog'),
  };

  function pushLog(msg, tone) {
    if (!el.combatLog) return;
    const div = document.createElement('div');
    div.className = 'log-item' + (tone ? ' ' + tone : '');
    div.textContent = msg;
    el.combatLog.insertBefore(div, el.combatLog.firstChild);
    while (el.combatLog.children.length > 9) {
      el.combatLog.removeChild(el.combatLog.lastChild);
    }
  }

  const sim = new WuxiaCombatSim(scene3d, feedback, audio, pushLog);
  pushLog(`85 剪辑真蒙皮武侠模型就绪（${scene3d.skinnedMeshCount} SkinnedMeshes · C2 惯性 + Root Motion）`, '');

  function updateHudDom() {
    const p = sim.player;
    const b = sim.boss;
    const w = WEAPONS[sim.weaponId];

    if (el.weaponBadge) el.weaponBadge.textContent = w.name;
    if (el.specialBtnLabel) el.specialBtnLabel.textContent = w.specialName;

    const hpPct = clamp((b.hp / b.maxHp) * 100, 0, 100);
    if (el.bossHpFill) el.bossHpFill.style.width = hpPct.toFixed(1) + '%';
    if (el.bossHpGhost) el.bossHpGhost.style.width = hpPct.toFixed(1) + '%';

    const posPct = clamp((b.posture / b.maxPosture) * 100, 0, 100);
    const regenPct = Math.round(sim.getPostureRegenMultiplier() * 100);
    if (el.bossPostureFill) el.bossPostureFill.style.width = posPct.toFixed(1) + '%';
    if (el.postureText) el.postureText.textContent = `${Math.round(posPct)}% · 恢复倍率 ${regenPct}%`;

    if (el.bossStateBadge) {
      let label = '立回试探';
      let cls = 'boss-state';
      if (b.state === 'staggered') {
        label = '破绽失衡 · 可一闪';
        cls += ' broken';
      } else if (b.state === 'downed') {
        label = '一闪重创倒地';
        cls += ' danger';
      } else if (b.state === 'rising') {
        label = 'KipUp 鲤鱼打挺';
        cls += ' broken';
      } else if (b.blueArmor) {
        label = '蓝霸体蓄力 (E振刀)';
        cls += ' blue';
      } else if (b.perilWarning > 0 || b.state === 'strike_perilous') {
        label = '红「危」重劈 (Q卸势)';
        cls += ' danger';
      } else if (b.disarmed) {
        label = '长刀挑飞 · 失衡';
        cls += ' broken';
      } else if (b.state === 'windup_flurry' || b.state === 'strike_flurry') {
        label = '疾风连斩 (F招/C霸)';
      }
      el.bossStateBadge.textContent = label;
      el.bossStateBadge.className = cls;
    }

    if (el.playerHpText) el.playerHpText.textContent = `${Math.round(p.hp)} / ${p.maxHp}`;
    if (el.playerHpFill) el.playerHpFill.style.width = clamp((p.hp / p.maxHp) * 100, 0, 100) + '%';
    if (el.playerQiText) el.playerQiText.textContent = `${Math.round(p.qi)}%`;
    if (el.playerQiFill) el.playerQiFill.style.width = clamp(p.qi, 0, 100) + '%';

    const cents = p.parryStreak > 0 ? Math.min(p.parryStreak - 1, 8) * 40 : 0;
    if (el.comboCount) el.comboCount.textContent = `连弹 ×${p.parryStreak}`;
    if (el.pitchShiftText) el.pitchShiftText.textContent = `叮音 +${cents}¢`;
    if (el.sceneBanner) el.sceneBanner.textContent = sim.bannerText;

    const curWin = sim.getCurrentParryWindowFrames();
    if (el.parryWindowReadout) {
      el.parryWindowReadout.textContent = `${curWin}f (${Math.round((curWin / 60) * 1000)}ms)`;
      el.parryWindowReadout.style.color = curWin === 12 ? '#5fe0b5' : curWin === 6 ? '#f0c96a' : '#ff8a8a';
    }
    if (el.decayStep0) el.decayStep0.className = 'decay-step' + (curWin === 12 ? ' active-good' : '');
    if (el.decayStep1) el.decayStep1.className = 'decay-step' + (curWin === 6 ? ' active-mid' : '');
    if (el.decayStep2) el.decayStep2.className = 'decay-step' + (curWin === 3 ? ' active-low' : '');

    const inertialCount = scene3d.playerFighter.runner.getInertialStats().blendCount || 0;
    if (el.telInertial) el.telInertial.textContent = `${inertialCount} 次 · ${sim.getPlayerTwoHandMode()}`;
    if (el.telRootMotion) el.telRootMotion.textContent = `${sim.rootMotionUsed.toFixed(2)} m`;

    const hsF = Math.round(feedback.hitstopRemaining * 60);
    const budgetMs = Math.round(feedback.getHitstopBudgetUsedMs());
    if (el.telBudget) {
      el.telBudget.textContent = `${hsF}f · ${budgetMs}/300ms`;
      el.telBudget.className = 'v ' + (budgetMs >= 260 ? 'warn' : 'ok');
    }

    const trSq = (feedback.trauma * feedback.trauma).toFixed(2);
    const flashCnt = feedback.getFlashCountLastSecond();
    if (el.telFlash) {
      el.telFlash.textContent = `${trSq} · ${flashCnt}/3 s⁻¹`;
      el.telFlash.className = 'v ' + (flashCnt >= 3 ? 'danger' : 'ok');
    }

    if (el.telBuffer) el.telBuffer.textContent = feedback.getBufferSummary();
    if (el.telClip) el.telClip.textContent = scene3d.playerFighter.runner.currentName || 'Sword_Idle';
  }

  let dragging = false;
  let lastX = 0;
  let lastY = 0;
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    dragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
    canvas.setPointerCapture?.(e.pointerId);
  });
  window.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    scene3d.orbitYaw -= dx * 0.008;
    scene3d.orbitPitch = clamp(scene3d.orbitPitch + dy * 0.005, 0.08, 0.85);
  });
  window.addEventListener('pointerup', () => {
    dragging = false;
  });
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      scene3d.orbitDist = clamp(scene3d.orbitDist + e.deltaY * 0.004, 4.5, 11.5);
    },
    { passive: false }
  );

  window.addEventListener('resize', () => scene3d.resize());

  window.addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    sim.keys[e.code] = true;
    if (e.repeat) return;

    if (e.code === 'KeyJ') {
      sim.autoDemoMode = false;
      sim.triggerAction('light');
    } else if (e.code === 'KeyK') {
      sim.autoDemoMode = false;
      sim.triggerAction('special');
    } else if (e.code === 'KeyF') {
      sim.autoDemoMode = false;
      sim.triggerAction('parry');
    } else if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
      sim.autoDemoMode = false;
      sim.triggerAction('rush');
    } else if (e.code === 'KeyC') {
      sim.autoDemoMode = false;
      sim.triggerAction('impact');
    } else if (e.code === 'KeyQ') {
      sim.autoDemoMode = false;
      sim.triggerAction('taiji');
    } else if (e.code === 'KeyE') {
      sim.autoDemoMode = false;
      sim.triggerAction('disarm');
    } else if (e.code === 'KeyR') {
      sim.autoDemoMode = false;
      sim.triggerAction('execute');
    } else if (e.code === 'Space') {
      e.preventDefault();
      sim.autoDemoMode = false;
      sim.triggerAction('leap');
    } else if (e.code === 'Digit1') {
      selectWeapon('tangdao');
    } else if (e.code === 'Digit2') {
      selectWeapon('spear');
    } else if (e.code === 'Digit3') {
      selectWeapon('taiji');
    }
  });

  window.addEventListener('keyup', (e) => {
    sim.keys[e.code] = false;
  });

  function selectWeapon(id) {
    sim.setWeapon(id);
    document.querySelectorAll('#weaponTabs .w-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-weapon') === id);
    });
    updateHudDom();
  }

  document.querySelectorAll('#weaponTabs .w-btn').forEach((btn) => {
    btn.addEventListener('click', () => selectWeapon(btn.getAttribute('data-weapon')));
  });

  document.querySelectorAll('.act-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      sim.autoDemoMode = false;
      syncDemoBtn();
      sim.triggerAction(btn.getAttribute('data-action'));
    });
  });

  document.querySelectorAll('.sc-btn[data-showcase]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.sc-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      sim.runShowcase(btn.getAttribute('data-showcase'));
      syncDemoBtn();
    });
  });

  document.querySelectorAll('.mini-btn[data-feed]').forEach((btn) => {
    btn.addEventListener('click', () => {
      sim.feedBossPattern(btn.getAttribute('data-feed'));
      syncDemoBtn();
    });
  });

  if (el.slowMoBtn) {
    el.slowMoBtn.addEventListener('click', () => {
      const next = sim.slowMoScale < 0.9 ? 1.0 : 0.35;
      sim.setSlowMo(next);
      el.slowMoBtn.textContent = next < 0.9 ? '⏱ 慢放: 0.35×' : '⏱ 慢放: 1.0×';
      el.slowMoBtn.classList.toggle('on', next < 0.9);
    });
  }

  if (el.camResetBtn) {
    el.camResetBtn.addEventListener('click', () => scene3d.resetCameraOrbit());
  }

  if (el.audioBtn) {
    el.audioBtn.addEventListener('click', () => {
      const on = audio.toggle();
      el.audioBtn.textContent = on ? '🔊 音效: 开' : '🔇 音效: 关';
      el.audioBtn.classList.toggle('on', on);
    });
  }

  if (el.themeBtn) {
    el.themeBtn.addEventListener('click', () => {
      const isLight = document.body.classList.toggle('light');
      el.themeBtn.textContent = isLight ? '🌙 深色' : '☀ 浅色';
    });
  }

  function syncDemoBtn() {
    if (!el.demoBtn) return;
    el.demoBtn.textContent = sim.autoDemoMode ? '⏹ 停止演武' : '🎬 一镜演武: 关';
    el.demoBtn.classList.toggle('demo-on', sim.autoDemoMode);
  }

  if (el.demoBtn) {
    el.demoBtn.addEventListener('click', () => {
      sim.autoDemoMode = !sim.autoDemoMode;
      if (sim.autoDemoMode) {
        sim.demoTime = 0;
        sim.demoFired = Object.create(null);
      }
      syncDemoBtn();
    });
  }

  if (el.resetBtn) {
    el.resetBtn.addEventListener('click', () => {
      sim.autoDemoMode = false;
      syncDemoBtn();
      sim.reset();
      scene3d.resetCameraOrbit();
      updateHudDom();
      pushLog('已重置月夜青竹水墨演武庭院', '');
    });
  }

  const getDebugStats = () => ({
    ready: window.ACTION_DEMO.ready,
    loopSec: LOOP_SEC,
    skinnedMeshCount: scene3d.skinnedMeshCount,
    clipName: scene3d.playerFighter.runner.currentName || 'Sword_Idle',
    bossClipName: scene3d.bossFighter.runner.currentName || 'Sword_Idle',
    activeGhosts: scene3d.ghosts.active.length,
    weapon: sim.weaponId,
    demoTime: Number(sim.demoTime.toFixed(3)),
    playerState: sim.player.state,
    bossState: sim.boss.state,
    bossHp: Math.round(sim.boss.hp),
    bossPosture: Math.round(sim.boss.posture),
    parryStreak: sim.player.parryStreak,
    disarmed: sim.boss.disarmed,
    hitstopMs: Math.round(feedback.hitstopRemaining * 1000),
    budgetUsedMs: Math.round(feedback.getHitstopBudgetUsedMs()),
    flashPerSec: feedback.getFlashCountLastSecond(),
    slowMoScale: sim.slowMoScale,
    inertialBlends: scene3d.playerFighter.runner.getInertialStats().blendCount || 0,
    twoHandMode: sim.getPlayerTwoHandMode(),
    rootMotionUsed: Number(sim.rootMotionUsed.toFixed(4)),
    playerPos: [Number(sim.player.x.toFixed(4)), Number(sim.player.z.toFixed(4))],
    enemyPos: [Number(sim.boss.x.toFixed(4)), Number(sim.boss.z.toFixed(4))],
  });

  const stepDeterministic = (dtSec) => {
    const total = Math.max(0, Number(dtSec) || FIXED_DT);
    let remain = total;
    while (remain > 0.0001) {
      const chunk = Math.min(remain, FIXED_DT);
      sim.step(chunk);
      remain -= chunk;
    }
    updateHudDom();
    scene3d.render();
  };

  const params = new URLSearchParams(window.location.search);
  const isAutoscene = params.get('autoscene') === '1';

  if (isAutoscene) {
    sim.autoDemoMode = true;
    syncDemoBtn();
    stepDeterministic(FIXED_DT);
  } else {
    scene3d.updateVfx(FIXED_DT, FIXED_DT, sim, feedback, false);
    updateHudDom();
    scene3d.render();
  }

  if (loadingMask) loadingMask.classList.add('hidden');

  window.ACTION_DEMO = {
    ready: true,
    loopSec: LOOP_SEC,
    step: stepDeterministic,
    getDebugStats,
    setOrbit(yaw, pitch, dist) {
      if (typeof yaw === 'number') scene3d.orbitYaw = yaw;
      if (typeof pitch === 'number') scene3d.orbitPitch = pitch;
      if (typeof dist === 'number') scene3d.orbitDist = dist;
      scene3d.updateVfx(0.001, 0, sim, feedback, false);
      scene3d.render();
    },
  };

  if (!isAutoscene) {
    let lastTs = performance.now();
    let acc = 0;
    function frame(now) {
      const rawDt = Math.min((now - lastTs) / 1000, 0.05);
      lastTs = now;
      acc += rawDt;
      while (acc >= FIXED_DT) {
        sim.step(FIXED_DT);
        acc -= FIXED_DT;
      }
      updateHudDom();
      scene3d.render();
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }
}

bootstrap().catch((err) => {
  console.error('[Wuxia3D] 启动失败:', err);
});
