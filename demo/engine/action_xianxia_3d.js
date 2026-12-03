/* ============================================================================
 * 修仙御剑神通 Three.js 3D 云海浮空仙台动作实验室（第六阶段 Wave 2 Capcom 魔剑士流畅度版）
 * 标杆：《鬼谷八荒》《诛仙》《黑神话·法天象地》 × Capcom 魔剑士高速魔武编织 × 七通道防崩护栏
 * 零外部 CDN：全部资产来自 ./vendor/ 与 ./assets/models/ (85剪辑 CC0 GLB + RootMotion)
 * ============================================================================ */
import * as THREE from '../vendor/three.module.min.js';
import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';
import {
  loadCombatAssets,
  createStudioEnvMap,
  spawnFighter,
  sampleRootMotionDelta,
  SwordTrailRibbon,
  GhostAfterimagePool,
  showFileProtocolNotice,
} from './rig_loader.js';

// -------------------- 常量与核心规格 --------------------
const SWORD_COUNT = 36;
const ARENA_RADIUS = 10.2;
const FRAME_SEC = 1 / 60;
const HITSTOP_BUDGET_MS = 300;
const FLASH_LIMIT_PER_SEC = 3;
const INPUT_BUFFER_MS = 120;
const AUTOSCENE_LOOP_SEC = 5.5;

const FORMATIONS = [
  { id: 0, name: '☯️ 两仪护体阵', short: '两仪护体', tip: '36剑阴阳双环护主 · 自动截击魔弹反刺', color: 0x5ce6df },
  { id: 1, name: '⚔️ 诛仙剑雨阵', short: '诛仙剑雨', tip: '高空展阵36剑倾泻 · 首剑2f/余35剑0f', color: 0xf5cc66 },
  { id: 2, name: '🌀 锁妖绞杀阵', short: '锁妖绞杀', tip: '双螺旋剑流高速围猎 · 持续破盾叠剑意', color: 0x99d6ff },
];

const PENTATONIC = [
  { name: '宫 C5', freq: 523.25 },
  { name: '商 D5', freq: 587.33 },
  { name: '角 E5', freq: 659.25 },
  { name: '徵 G5', freq: 783.99 },
  { name: '羽 A5', freq: 880.00 },
  { name: '高宫 C6', freq: 1046.50 },
];

// -------------------- 工具函数 --------------------
function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}
function lerp(a, b, t) {
  return a + (b - a) * t;
}
function damp(a, b, lambda, dt) {
  return lerp(a, b, 1 - Math.exp(-lambda * dt));
}

let rngSeed = 20260736;
function rand() {
  rngSeed = (rngSeed * 1664525 + 1013904223) >>> 0;
  return rngSeed / 4294967296;
}
function resetRng() {
  rngSeed = 20260736;
}

// -------------------- 程序化 Web Audio 五声音阶仙侠合成器 --------------------
class XianxiaAudio {
  constructor(sfxToggleBtn) {
    this.enabled = false;
    this.ctx = null;
    this.pentaStep = 0;
    this.lastNoteIdx = 0;
    this.lastNoteTimer = 0;
    this.sfxToggleBtn = sfxToggleBtn;
  }

  toggle() {
    this.enabled = !this.enabled;
    if (this.enabled && !this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.enabled && this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (this.sfxToggleBtn) {
      this.sfxToggleBtn.textContent = this.enabled ? '🔊 音效: 开' : '🔇 音效: 关';
      this.sfxToggleBtn.classList.toggle('on', this.enabled);
    }
    return this.enabled;
  }

  ensureReady() {
    return this.enabled && this.ctx && this.ctx.state === 'running';
  }

  playSwordChime(stepOverride) {
    const idx = typeof stepOverride === 'number'
      ? ((stepOverride % PENTATONIC.length) + PENTATONIC.length) % PENTATONIC.length
      : (this.pentaStep++ % PENTATONIC.length);
    this.lastNoteIdx = idx;
    this.lastNoteTimer = 0.32;
    const note = PENTATONIC[idx];
    if (!this.ensureReady()) return note;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const overtone = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(note.freq, now);
    osc.frequency.exponentialRampToValueAtTime(note.freq * 1.03, now + 0.08);
    overtone.type = 'sine';
    overtone.frequency.setValueAtTime(note.freq * 2.0, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.075, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);

    osc.connect(gain);
    overtone.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    overtone.start(now);
    osc.stop(now + 0.24);
    overtone.stop(now + 0.24);
    return note;
  }

  playDodge() {
    if (!this.ensureReady()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(440, now);
    osc.frequency.exponentialRampToValueAtTime(1174.66, now + 0.14);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.30);
  }

  playSealImpact() {
    if (!this.ensureReady()) return;
    const now = this.ctx.currentTime;
    const sub = this.ctx.createOscillator();
    const bell = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(135, now);
    sub.frequency.exponentialRampToValueAtTime(42, now + 0.42);
    bell.type = 'triangle';
    bell.frequency.setValueAtTime(261.63, now);
    bell.frequency.exponentialRampToValueAtTime(196, now + 0.48);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.22, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.55);

    sub.connect(gain);
    bell.connect(gain);
    gain.connect(this.ctx.destination);
    sub.start(now);
    bell.start(now);
    sub.stop(now + 0.58);
    bell.stop(now + 0.58);
  }

  playThunder(cleave) {
    if (!this.ensureReady()) return;
    const now = this.ctx.currentTime;
    const len = Math.floor(this.ctx.sampleRate * 0.36);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.38));
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(cleave ? 620 : 280, now);
    filter.Q.value = cleave ? 2.2 : 1.1;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    noise.start(now);
    if (cleave) this.playSwordChime(5);
  }
}

// -------------------- 七通道高频防崩 FeedbackDirector --------------------
class FeedbackDirector {
  constructor(audio) {
    this.audio = audio;
    this.realTime = 0;
    this.hitstopRemaining = 0;
    this.currentStopLabel = '0f (常态)';
    this.stopHistory = [];
    this.burstHitstopUsed = new Set();
    this.pendingReleaseCallbacks = [];

    this.trauma = 0;
    this.shakePitchDeg = 0;
    this.shakeYawDeg = 0;

    this.inputQueue = [];
    this.bufferedHitsCount = 0;
    this.lastBufferedName = '空';

    this.flashHistory = [];
    this.edgeGlowAlpha = 0;
    this.edgeGlowGold = false;

    this.bossRimFlash = 0;
    this.shieldFlash = 0;
    this.skyDimIntensity = 0;
  }

  reset() {
    this.realTime = 0;
    this.hitstopRemaining = 0;
    this.currentStopLabel = '0f (常态)';
    this.stopHistory = [];
    this.burstHitstopUsed.clear();
    this.pendingReleaseCallbacks = [];
    this.trauma = 0;
    this.shakePitchDeg = 0;
    this.shakeYawDeg = 0;
    this.inputQueue = [];
    this.bufferedHitsCount = 0;
    this.lastBufferedName = '空';
    this.flashHistory = [];
    this.edgeGlowAlpha = 0;
    this.bossRimFlash = 0;
    this.shieldFlash = 0;
    this.skyDimIntensity = 0;
  }

  getBudgetUsedMs() {
    const cutoff = this.realTime - 1.0;
    while (this.stopHistory.length && this.stopHistory[0].t < cutoff) {
      this.stopHistory.shift();
    }
    let sum = 0;
    for (let i = 0; i < this.stopHistory.length; i++) sum += this.stopHistory[i].ms;
    return Math.round(sum);
  }

  getFlashCount1s() {
    const cutoff = this.realTime - 1.0;
    while (this.flashHistory.length && this.flashHistory[0] < cutoff) {
      this.flashHistory.shift();
    }
    return this.flashHistory.length;
  }

  requestHitstop(frames, label, opts = {}) {
    if (opts.burstId) {
      if (this.burstHitstopUsed.has(opts.burstId)) {
        if (typeof opts.onRelease === 'function') opts.onRelease();
        return 0;
      }
      this.burstHitstopUsed.add(opts.burstId);
      if (this.burstHitstopUsed.size > 48) {
        const firstKey = this.burstHitstopUsed.values().next().value;
        this.burstHitstopUsed.delete(firstKey);
      }
    }

    const wantMs = frames * (1000 / 60);
    const usedMs = this.getBudgetUsedMs();
    const allowedMs = Math.max(0, HITSTOP_BUDGET_MS - usedMs);
    const grantedMs = Math.min(wantMs, allowedMs);

    if (grantedMs < 8) {
      if (typeof opts.onRelease === 'function') opts.onRelease();
      return 0;
    }

    const grantedSec = grantedMs / 1000;
    if (grantedSec > this.hitstopRemaining) {
      this.hitstopRemaining = grantedSec;
      this.currentStopLabel = `${Math.round(grantedMs / 16.67)}f (${label})`;
    }
    this.stopHistory.push({ t: this.realTime, ms: grantedMs });

    if (typeof opts.onRelease === 'function') {
      this.pendingReleaseCallbacks.push(opts.onRelease);
    }
    return grantedMs;
  }

  addTrauma(amount) {
    this.trauma = clamp(this.trauma + amount, 0, 1);
  }

  triggerEdgeFlash(goldMode, skyDim) {
    if (skyDim) {
      this.skyDimIntensity = Math.max(this.skyDimIntensity, skyDim);
    }
    if (this.getFlashCount1s() >= FLASH_LIMIT_PER_SEC) {
      return false;
    }
    this.flashHistory.push(this.realTime);
    this.edgeGlowAlpha = 0.82;
    this.edgeGlowGold = !!goldMode;
    return true;
  }

  bufferInput(action, displayName) {
    const expireAt = this.realTime + INPUT_BUFFER_MS / 1000;
    this.inputQueue = this.inputQueue.filter((item) => item.expireAt > this.realTime && item.action !== action);
    this.inputQueue.push({ action, displayName, expireAt });
    this.lastBufferedName = displayName;
  }

  consumeBuffered(canExecuteFn) {
    const now = this.realTime;
    this.inputQueue = this.inputQueue.filter((item) => item.expireAt > now);
    if (!this.inputQueue.length) return null;
    for (let i = 0; i < this.inputQueue.length; i++) {
      const item = this.inputQueue[i];
      if (canExecuteFn(item.action)) {
        this.inputQueue.splice(i, 1);
        this.bufferedHitsCount++;
        return item;
      }
    }
    return null;
  }

  stepRealTime(dt) {
    this.realTime += dt;
    this.trauma = Math.max(0, this.trauma - dt * 1.45);
    const shakePower = this.trauma * this.trauma;
    // 严格仅做 Pitch/Yaw 旋转震屏（平移永远为 0）
    this.shakePitchDeg = Math.sin(this.realTime * 54.0) * shakePower * 3.2;
    this.shakeYawDeg = Math.cos(this.realTime * 47.0 + 1.1) * shakePower * 3.0;

    this.edgeGlowAlpha = Math.max(0, this.edgeGlowAlpha - dt * 2.8);
    this.bossRimFlash = Math.max(0, this.bossRimFlash - dt * 4.2);
    this.shieldFlash = Math.max(0, this.shieldFlash - dt * 4.0);
    this.skyDimIntensity = Math.max(0, this.skyDimIntensity - dt * 0.9);
    this.audio.lastNoteTimer = Math.max(0, this.audio.lastNoteTimer - dt);

    if (this.hitstopRemaining > 0) {
      this.hitstopRemaining -= dt;
      if (this.hitstopRemaining <= 0) {
        this.hitstopRemaining = 0;
        this.currentStopLabel = '0f (常态)';
        const cbs = this.pendingReleaseCallbacks.splice(0);
        for (let i = 0; i < cbs.length; i++) cbs[i]();
      } else {
        return 0;
      }
    }
    return dt;
  }
}

// -------------------- 程序化 Canvas 贴图工厂 --------------------
function makeBaguaArenaTexture() {
  const size = 1024;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const cx = size / 2;
  const cy = size / 2;

  const bgGrad = ctx.createRadialGradient(cx, cy, 40, cx, cy, 500);
  bgGrad.addColorStop(0, '#2a3e60');
  bgGrad.addColorStop(0.45, '#1d2d4a');
  bgGrad.addColorStop(0.82, '#15223a');
  bgGrad.addColorStop(1, '#0e1729');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(130, 210, 225, 0.16)';
  ctx.lineWidth = 2;
  for (let r = 120; r <= 470; r += 85) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 140, cy + Math.sin(a) * 140);
    ctx.lineTo(cx + Math.cos(a) * 490, cy + Math.sin(a) * 490);
    ctx.stroke();
  }

  ctx.strokeStyle = '#f5cc66';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(cx, cy, 468, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(92, 230, 223, 0.78)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, 444, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(245, 204, 102, 0.8)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, cy, 336, 0, Math.PI * 2);
  ctx.stroke();

  const trigrams = [
    [1, 1, 1], [0, 1, 1], [1, 0, 1], [0, 0, 1],
    [0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0],
  ];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 - Math.PI / 2;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(a);
    const lines = trigrams[i];
    for (let b = 0; b < 3; b++) {
      const y = -362 - b * 22;
      ctx.fillStyle = b === 1 ? '#5ce6df' : '#f5cc66';
      if (lines[b]) {
        ctx.fillRect(-52, y - 5, 104, 10);
      } else {
        ctx.fillRect(-52, y - 5, 44, 10);
        ctx.fillRect(8, y - 5, 44, 10);
      }
    }
    ctx.restore();
  }

  const tr = 158;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.beginPath();
  ctx.arc(0, 0, tr, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(245, 204, 102, 0.22)';
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#f5cc66';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, 0, tr - 3, -Math.PI / 2, Math.PI / 2);
  ctx.arc(0, tr / 2, tr / 2 - 1.5, Math.PI / 2, -Math.PI / 2, true);
  ctx.arc(0, -tr / 2, tr / 2 - 1.5, Math.PI / 2, -Math.PI / 2, false);
  ctx.fillStyle = 'rgba(92, 230, 223, 0.42)';
  ctx.fill();

  ctx.beginPath();
  ctx.arc(0, -tr / 2, 20, 0, Math.PI * 2);
  ctx.fillStyle = '#f5cc66';
  ctx.fill();

  ctx.beginPath();
  ctx.arc(0, tr / 2, 20, 0, Math.PI * 2);
  ctx.fillStyle = '#0f182a';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#5ce6df';
  ctx.stroke();
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeSkyTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0.0, '#090e20');
  g.addColorStop(0.28, '#172347');
  g.addColorStop(0.48, '#283666');
  g.addColorStop(0.62, '#473e72');
  g.addColorStop(0.76, '#6e5c7f');
  g.addColorStop(0.86, '#cfa97e');
  g.addColorStop(1.0, '#233252');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 512);

  ctx.fillStyle = 'rgba(255, 245, 210, 0.72)';
  for (let i = 0; i < 90; i++) {
    const x = ((i * 197) % 512);
    const y = ((i * 73) % 210);
    const r = (i % 3 === 0) ? 1.6 : 0.9;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeCloudTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 512, 512);
  for (let i = 0; i < 28; i++) {
    const x = 90 + ((i * 137) % 330);
    const y = 90 + ((i * 97) % 330);
    const r = 65 + (i % 5) * 26;
    const g = ctx.createRadialGradient(x, y, 8, x, y, r);
    g.addColorStop(0, 'rgba(215, 236, 255, 0.42)');
    g.addColorStop(0.5, 'rgba(145, 185, 235, 0.18)');
    g.addColorStop(1, 'rgba(60, 90, 140, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function makeSealBottomTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#a86e14';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = '#ffea9e';
  ctx.lineWidth = 10;
  ctx.strokeRect(14, 14, 228, 228);
  ctx.strokeStyle = '#ffd059';
  ctx.lineWidth = 4;
  ctx.strokeRect(32, 32, 192, 192);
  ctx.fillStyle = '#fff5c4';
  ctx.font = 'bold 74px "Microsoft YaHei", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('番天', 128, 92);
  ctx.fillText('镇印', 128, 172);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeNinePalaceTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 512, 512);
  const cx = 256;
  const cy = 256;

  const grad = ctx.createRadialGradient(cx, cy, 20, cx, cy, 248);
  grad.addColorStop(0, 'rgba(92, 230, 223, 0.36)');
  grad.addColorStop(0.65, 'rgba(92, 230, 223, 0.14)');
  grad.addColorStop(1, 'rgba(92, 230, 223, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, 248, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#5ce6df';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(cx, cy, 232, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = '#f5cc66';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, 210, 0, Math.PI * 2);
  ctx.stroke();

  const box = 142;
  ctx.strokeStyle = 'rgba(245, 204, 102, 0.85)';
  ctx.lineWidth = 4;
  ctx.strokeRect(cx - box, cy - box, box * 2, box * 2);
  for (let k = -1; k <= 1; k += 2) {
    const off = (box * 2) / 6 * k;
    ctx.beginPath();
    ctx.moveTo(cx + off, cy - box);
    ctx.lineTo(cx + off, cy + box);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - box, cy + off);
    ctx.lineTo(cx + box, cy + off);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// -------------------- 从 CC0 Sword.glb 抽取合并真 3D 飞剑几何（单批次 36 剑 InstancedMesh） --------------------
function extractRealSwordGeometry(swordModel) {
  const clone = swordModel.clone(true);
  clone.updateMatrixWorld(true);
  const parts = [];

  clone.traverse((node) => {
    if (!node.isMesh || !node.geometry) return;
    let g = node.geometry.clone();
    if (g.index) g = g.toNonIndexed();
    g.applyMatrix4(node.matrixWorld);
    if (!g.attributes.normal) g.computeVertexNormals();

    // 统一只保留 position + normal，确保 mergeGeometries 零属性冲突
    const clean = new THREE.BufferGeometry();
    clean.setAttribute('position', g.attributes.position.clone());
    clean.setAttribute('normal', g.attributes.normal.clone());
    parts.push(clean);
    g.dispose();
  });

  if (parts.length === 0) {
    throw new Error('Sword.glb 未包含可用 Mesh 几何体');
  }
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  if (!merged) {
    throw new Error('mergeGeometries 合并 Sword.glb 失败');
  }

  merged.computeBoundingBox();
  const box = merged.boundingBox;
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  // 居中并将最长轴对齐到 +Z（方便 InstancedMesh dummy.lookAt(target) 剑尖精准指向目标）
  merged.translate(-center.x, -center.y, -center.z);
  if (size.y >= size.x && size.y >= size.z) {
    merged.rotateX(Math.PI / 2);
  } else if (size.x >= size.y && size.x >= size.z) {
    merged.rotateY(-Math.PI / 2);
  }

  // 检测 Z 轴两端的平均横向宽度：剑格较宽应在 -Z、剑尖较细应在 +Z
  merged.computeBoundingBox();
  const posAttr = merged.attributes.position;
  let posSpread = 0;
  let posCount = 0;
  let negSpread = 0;
  let negCount = 0;
  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    const z = posAttr.getZ(i);
    const r = Math.hypot(x, y);
    if (z > 0) {
      posSpread += r;
      posCount++;
    } else {
      negSpread += r;
      negCount++;
    }
  }
  if (posCount > 0 && negCount > 0 && (posSpread / posCount) > (negSpread / negCount)) {
    merged.rotateY(Math.PI);
  }

  // 归一化飞剑总长至 1.38m，视觉清晰锐利
  merged.computeBoundingBox();
  const finalSize = new THREE.Vector3();
  merged.boundingBox.getSize(finalSize);
  const maxLen = Math.max(finalSize.x, finalSize.y, finalSize.z, 1e-4);
  const scaleFactor = 1.38 / maxLen;
  merged.scale(scaleFactor, scaleFactor, scaleFactor);
  merged.computeVertexNormals();
  return merged;
}

// -------------------- 给真蒙皮仙尊添加仙家玉冠、脑后灵力金环与法天象地巨神法相装饰 --------------------
function decorateImmortalCultivator(fighter) {
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xffcf54,
    emissive: 0xb87308,
    emissiveIntensity: 0.65,
    metalness: 0.88,
    roughness: 0.22,
  });
  const jadeMat = new THREE.MeshStandardMaterial({
    color: 0x7ef7f0,
    emissive: 0x26a8b8,
    emissiveIntensity: 0.72,
    metalness: 0.45,
    roughness: 0.22,
  });

  // 1. 仙家玉冠（挂载在真实 Head 骨骼顶端）
  if (fighter.bones.Head) {
    const crownGroup = new THREE.Group();
    crownGroup.position.set(0, 0.23, -0.01);

    const bun = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.068, 0.09, 12),
      new THREE.MeshStandardMaterial({ color: 0x161826, roughness: 0.6, metalness: 0.1 })
    );
    crownGroup.add(bun);

    const lotusRing = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.018, 8, 20), goldMat);
    lotusRing.rotation.x = Math.PI / 2;
    lotusRing.position.y = 0.01;
    crownGroup.add(lotusRing);

    const jadePin = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.26, 8), jadeMat);
    jadePin.rotation.z = Math.PI / 2;
    jadePin.position.y = 0.032;
    crownGroup.add(jadePin);

    const pearl = new THREE.Mesh(new THREE.OctahedronGeometry(0.028, 0), jadeMat);
    pearl.position.set(0, 0.062, 0.045);
    crownGroup.add(pearl);

    fighter.bones.Head.add(crownGroup);
  }

  // 2. 脑后悬浮灵力金环 + 飘逸仙带（挂载在 spine_03，常态可见、法天象地时进一步绽放）
  const backHaloGroup = new THREE.Group();
  const backRingInner = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.018, 8, 36), goldMat);
  const backRingOuter = new THREE.Mesh(
    new THREE.TorusGeometry(0.58, 0.01, 8, 42),
    new THREE.MeshBasicMaterial({ color: 0x7df9ff, transparent: true, opacity: 0.72 })
  );
  backHaloGroup.add(backRingInner);
  backHaloGroup.add(backRingOuter);

  const ribbonMat = new THREE.MeshBasicMaterial({
    color: 0xa2f5ff,
    transparent: true,
    opacity: 0.62,
    side: THREE.DoubleSide,
  });
  const ribbonL = new THREE.Mesh(new THREE.PlaneGeometry(0.11, 1.05), ribbonMat);
  ribbonL.position.set(-0.28, -0.36, -0.08);
  ribbonL.rotation.x = 0.28;
  const ribbonR = new THREE.Mesh(new THREE.PlaneGeometry(0.11, 1.05), ribbonMat);
  ribbonR.position.set(0.28, -0.36, -0.08);
  ribbonR.rotation.x = 0.28;
  backHaloGroup.add(ribbonL);
  backHaloGroup.add(ribbonR);

  backHaloGroup.position.set(0, 0.34, -0.26);
  if (fighter.bones.spine_03) {
    fighter.bones.spine_03.add(backHaloGroup);
  } else {
    fighter.root.add(backHaloGroup);
  }

  // 3. 法天象地巨神法相专属三层紫金日轮背光 + 脚下莲台
  const titanGroup = new THREE.Group();
  titanGroup.visible = false;

  const titanRing1 = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.045, 8, 44), goldMat);
  titanRing1.position.set(0, 1.55, -0.38);
  titanGroup.add(titanRing1);

  const titanRing2 = new THREE.Mesh(
    new THREE.TorusGeometry(1.26, 0.028, 8, 52),
    new THREE.MeshBasicMaterial({ color: 0xd088ff, transparent: true, opacity: 0.78 })
  );
  titanRing2.position.set(0, 1.55, -0.42);
  titanGroup.add(titanRing2);

  const titanSpokes = new THREE.Group();
  titanSpokes.position.set(0, 1.55, -0.4);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const spoke = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.34, 4), goldMat);
    spoke.position.set(Math.cos(a) * 1.12, Math.sin(a) * 1.12, 0);
    spoke.rotation.z = a - Math.PI / 2;
    titanSpokes.add(spoke);
  }
  titanGroup.add(titanSpokes);

  const titanLotus = new THREE.Mesh(
    new THREE.RingGeometry(0.68, 1.12, 32),
    new THREE.MeshBasicMaterial({ color: 0xf5bf3b, transparent: true, opacity: 0.68, side: THREE.DoubleSide })
  );
  titanLotus.rotation.x = -Math.PI / 2;
  titanLotus.position.y = 0.06;
  titanGroup.add(titanLotus);

  const titanLotusRim = new THREE.Mesh(new THREE.TorusGeometry(1.18, 0.035, 8, 40), goldMat);
  titanLotusRim.rotation.x = Math.PI / 2;
  titanLotusRim.position.y = 0.08;
  titanGroup.add(titanLotusRim);

  fighter.root.add(titanGroup);

  // 脚下御风青金小光环
  const footRing = new THREE.Mesh(
    new THREE.RingGeometry(0.54, 0.72, 28),
    new THREE.MeshBasicMaterial({ color: 0x5ce6df, transparent: true, opacity: 0.58, side: THREE.DoubleSide })
  );
  footRing.rotation.x = -Math.PI / 2;
  footRing.position.y = 0.04;
  fighter.root.add(footRing);

  return {
    backHaloGroup,
    backRingInner,
    backRingOuter,
    ribbonL,
    ribbonR,
    titanGroup,
    titanRing1,
    titanRing2,
    titanSpokes,
    footRing,
  };
}

// -------------------- 给真蒙皮幽冥魔尊添加暗紫魔轮、紫金灵罡护盾与威压紫环 --------------------
function decorateDemonBoss(fighter, scene) {
  const goldTrimMat = new THREE.MeshStandardMaterial({
    color: 0xd99f3f,
    emissive: 0x612d0a,
    emissiveIntensity: 0.45,
    metalness: 0.85,
    roughness: 0.28,
  });

  // 背后暗紫金魔轮
  const demonWheel = new THREE.Group();
  demonWheel.position.set(0, 0.32, -0.32);
  const wheelRing = new THREE.Mesh(new THREE.TorusGeometry(0.88, 0.045, 8, 36), goldTrimMat);
  demonWheel.add(wheelRing);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), new THREE.MeshBasicMaterial({ color: 0xc26eff }));
    orb.position.set(Math.cos(a) * 0.88, Math.sin(a) * 0.88, 0);
    demonWheel.add(orb);
  }
  if (fighter.bones.spine_03) {
    fighter.bones.spine_03.add(demonWheel);
  } else {
    fighter.root.add(demonWheel);
  }

  // 半透明紫金灵罡护盾（置于独立场景坐标跟随魔尊，不随人物缩放形变）
  const shieldGroup = new THREE.Group();
  const shieldMat = new THREE.MeshPhongMaterial({
    color: 0xa254ff,
    emissive: 0x5c22b8,
    emissiveIntensity: 0.62,
    specular: 0xffe49e,
    shininess: 90,
    transparent: true,
    opacity: 0.26,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const shieldSphere = new THREE.Mesh(new THREE.IcosahedronGeometry(2.1, 1), shieldMat);
  shieldGroup.add(shieldSphere);

  const shieldWireMat = new THREE.MeshBasicMaterial({
    color: 0xf5cc66,
    wireframe: true,
    transparent: true,
    opacity: 0.38,
  });
  const shieldWire = new THREE.Mesh(new THREE.IcosahedronGeometry(2.16, 1), shieldWireMat);
  shieldGroup.add(shieldWire);
  scene.add(shieldGroup);

  // 化神境界威压扩散紫环光圈
  const pressureWaveMat = new THREE.MeshBasicMaterial({
    color: 0xc26eff,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const pressureWave = new THREE.Mesh(new THREE.RingGeometry(0.76, 1.0, 48), pressureWaveMat);
  pressureWave.rotation.x = -Math.PI / 2;
  pressureWave.position.y = 0.22;
  scene.add(pressureWave);

  const pressureWallMat = new THREE.MeshBasicMaterial({
    color: 0x9942ff,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const pressureWall = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1.15, 40, 1, true), pressureWallMat);
  pressureWall.position.y = 0.6;
  scene.add(pressureWall);

  // 脚下魔焰光圈
  const baseHoverRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.95, 0.055, 8, 36),
    new THREE.MeshBasicMaterial({ color: 0xb066ff, transparent: true, opacity: 0.72 })
  );
  baseHoverRing.rotation.x = Math.PI / 2;
  baseHoverRing.position.y = 0.08;
  fighter.root.add(baseHoverRing);

  return {
    demonWheel,
    shieldGroup,
    shieldMat,
    shieldWireMat,
    shieldSphere,
    shieldWire,
    pressureWave,
    pressureWaveMat,
    pressureWall,
    pressureWallMat,
    baseHoverRing,
  };
}

// -------------------- 规范化放置 CC0 场景资产（Arch 仙门、Rock 浮岩、Candelabrum 仙灯） --------------------
function placeNormalizedProp(srcModel, targetHeight, tintHex, metalness, roughness, emissiveHex = 0x000000, emissiveInt = 0) {
  const wrapper = new THREE.Group();
  const clone = srcModel.clone(true);
  clone.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(clone);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const s = targetHeight / Math.max(size.y, size.x, size.z, 1e-4);
  clone.scale.multiplyScalar(s);
  clone.updateMatrixWorld(true);

  const box2 = new THREE.Box3().setFromObject(clone);
  const c2 = new THREE.Vector3();
  box2.getCenter(c2);
  clone.position.set(-c2.x, -box2.min.y, -c2.z);

  clone.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true;
    o.receiveShadow = true;
    const ms = Array.isArray(o.material) ? o.material : [o.material];
    const next = ms.map((m) => {
      const nm = m ? m.clone() : new THREE.MeshStandardMaterial();
      if (tintHex !== null && tintHex !== undefined && nm.color) nm.color.setHex(tintHex);
      if ('metalness' in nm) nm.metalness = metalness;
      if ('roughness' in nm) nm.roughness = roughness;
      if ('envMapIntensity' in nm) nm.envMapIntensity = 1.25;
      if (nm.emissive && emissiveHex) {
        nm.emissive.setHex(emissiveHex);
        nm.emissiveIntensity = emissiveInt;
      }
      return nm;
    });
    o.material = Array.isArray(o.material) ? next : next[0];
  });

  wrapper.add(clone);
  return wrapper;
}

// -------------------- 主入口 --------------------
async function main() {
  // file:// 协议友好提示兜底（绝不静默黑屏）
  if (showFileProtocolNotice(document.body, 'https://chaojijunquan.github.io/game-dev-guide/demo/action-xianxia-3d.html')) {
    return;
  }

  // DOM 句柄
  const canvas = document.getElementById('xianxiaCanvas');
  const viewportEl = document.getElementById('stageViewport');
  const loadingOverlayEl = document.getElementById('loadingOverlay');
  const edgeGlowEl = document.getElementById('edgeGlow');
  const floatLayerEl = document.getElementById('floatLayer');
  const centerBannerEl = document.getElementById('centerBanner');
  const phaseBadgeEl = document.getElementById('phaseBadge');

  const bossHpFillEl = document.getElementById('bossHpFill');
  const bossHpLagEl = document.getElementById('bossHpLag');
  const bossShieldFillEl = document.getElementById('bossShieldFill');
  const bossShieldValEl = document.getElementById('bossShieldVal');
  const bossPressureTagEl = document.getElementById('bossPressureTag');

  const playerHpFillEl = document.getElementById('playerHpFill');
  const playerHpValEl = document.getElementById('playerHpVal');
  const playerQiFillEl = document.getElementById('playerQiFill');
  const playerQiValEl = document.getElementById('playerQiVal');
  const playerDaoFillEl = document.getElementById('playerDaoFill');
  const playerDaoValEl = document.getElementById('playerDaoVal');
  const hudFormationNameEl = document.getElementById('hudFormationName');
  const hudFormationTipEl = document.getElementById('hudFormationTip');

  const mSkinnedStatEl = document.getElementById('mSkinnedStat');
  const mCurrentClipEl = document.getElementById('mCurrentClip');
  const mInertialStatEl = document.getElementById('mInertialStat');
  const mRootMotionStatEl = document.getElementById('mRootMotionStat');
  const mHitstopBudgetEl = document.getElementById('mHitstopBudget');
  const hitstopBudgetBarEl = document.getElementById('hitstopBudgetBar');
  const hitstopRuleTagEl = document.getElementById('hitstopRuleTag');
  const mCurrentStopEl = document.getElementById('mCurrentStop');
  const mFlashRateEl = document.getElementById('mFlashRate');
  const mShakeRotEl = document.getElementById('mShakeRot');
  const mInputBufferEl = document.getElementById('mInputBuffer');
  const mAudioFreqEl = document.getElementById('mAudioFreq');
  const mSwordCountEl = document.getElementById('mSwordCount');
  const mPoolStatEl = document.getElementById('mPoolStat');
  const guardStatusEl = document.getElementById('guardStatus');
  const combatLogEl = document.getElementById('combatLog');
  const pentaNoteEls = Array.from(document.querySelectorAll('#pentaRow .penta-note'));
  const formBtnEls = Array.from(document.querySelectorAll('#formationGrid .form-btn'));

  const sfxToggleBtn = document.getElementById('sfxToggle');
  const slowMoBtn = document.getElementById('slowMoBtn');
  const autoDemoBtn = document.getElementById('autoDemoBtn');
  const camResetBtn = document.getElementById('camResetBtn');
  const themeToggleBtn = document.getElementById('themeToggle');
  const resetBtn = document.getElementById('resetBtn');

  const urlParams = new URLSearchParams(window.location.search);
  const isAutosceneMode = urlParams.get('autoscene') === '1';

  // 初始化 WebGLRenderer + PMREM 仙侠环境反射
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    preserveDrawingBuffer: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0c1428);
  scene.fog = new THREE.FogExp2(0x16223d, 0.0165);
  scene.environment = createStudioEnvMap(renderer, 'xianxia');

  const camera = new THREE.PerspectiveCamera(44, 16 / 9, 0.2, 160);

  function resizeRenderer() {
    const rect = viewportEl.getBoundingClientRect();
    const w = Math.max(640, Math.round(rect.width || 920));
    const h = Math.max(360, Math.round(rect.height || 518));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  resizeRenderer();
  window.addEventListener('resize', resizeRenderer);

  // 加载全部 CC0 真 3D 骨骼与模型资产
  const assets = await loadCombatAssets('./assets/models');

  // -------------------- 天空球与动态灯光 --------------------
  const skySphere = new THREE.Mesh(
    new THREE.SphereGeometry(95, 28, 20),
    new THREE.MeshBasicMaterial({ map: makeSkyTexture(), side: THREE.BackSide, fog: false })
  );
  scene.add(skySphere);

  const hemiLight = new THREE.HemisphereLight(0xb2dcff, 0x263556, 0.92);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xffe8c2, 1.55);
  sunLight.position.set(11, 20, 13);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(1024, 1024);
  sunLight.shadow.camera.near = 2;
  sunLight.shadow.camera.far = 52;
  sunLight.shadow.camera.left = -15;
  sunLight.shadow.camera.right = 15;
  sunLight.shadow.camera.top = 15;
  sunLight.shadow.camera.bottom = -15;
  sunLight.shadow.bias = -0.0005;
  scene.add(sunLight);

  const rimLight = new THREE.DirectionalLight(0x74e8ff, 0.85);
  rimLight.position.set(-13, 10, -11);
  scene.add(rimLight);

  const thunderPointLight = new THREE.PointLight(0xc280ff, 0, 32, 1.5);
  thunderPointLight.position.set(2, 8, -1);
  scene.add(thunderPointLight);

  const goldenAuraLight = new THREE.PointLight(0xffcf5c, 1.25, 20, 1.6);
  goldenAuraLight.position.set(-3, 2.5, 2);
  scene.add(goldenAuraLight);

  // -------------------- 云海浮空八卦仙台 + CC0 Arch 仙门石阙 + Rock 浮岩 + Candelabrum 仙灯 --------------------
  const worldGroup = new THREE.Group();
  scene.add(worldGroup);

  const baguaTex = makeBaguaArenaTexture();
  const arenaTopMat = new THREE.MeshStandardMaterial({
    map: baguaTex,
    roughness: 0.36,
    metalness: 0.32,
    emissive: 0x182842,
    emissiveIntensity: 0.38,
    envMapIntensity: 1.35,
  });
  const arenaSideMat = new THREE.MeshStandardMaterial({
    color: 0x2c3e5e,
    roughness: 0.58,
    metalness: 0.28,
  });

  const mainPlatform = new THREE.Mesh(
    new THREE.CylinderGeometry(ARENA_RADIUS + 0.4, ARENA_RADIUS - 0.1, 1.15, 36),
    [arenaSideMat, arenaTopMat, arenaSideMat]
  );
  mainPlatform.position.y = -0.58;
  mainPlatform.receiveShadow = true;
  worldGroup.add(mainPlatform);

  const underRock = new THREE.Mesh(
    new THREE.ConeGeometry(ARENA_RADIUS - 0.5, 7.2, 12),
    new THREE.MeshStandardMaterial({ color: 0x1a253a, roughness: 0.9, metalness: 0.1, flatShading: true })
  );
  underRock.rotation.x = Math.PI;
  underRock.position.y = -4.75;
  worldGroup.add(underRock);

  const outerRuneRing = new THREE.Mesh(
    new THREE.TorusGeometry(ARENA_RADIUS + 0.65, 0.085, 10, 64),
    new THREE.MeshBasicMaterial({ color: 0xf5cc66, transparent: true, opacity: 0.85 })
  );
  outerRuneRing.rotation.x = Math.PI / 2;
  outerRuneRing.position.y = 0.07;
  worldGroup.add(outerRuneRing);

  const innerJadeRing = new THREE.Mesh(
    new THREE.TorusGeometry(ARENA_RADIUS - 0.3, 0.05, 8, 64),
    new THREE.MeshBasicMaterial({ color: 0x5ce6df, transparent: true, opacity: 0.65 })
  );
  innerJadeRing.rotation.x = Math.PI / 2;
  innerJadeRing.position.y = 0.05;
  worldGroup.add(innerJadeRing);

  // CC0 Arch.glb 仙门白玉石阙 × 4（布于远端与左右两侧，确保前向主相机通透无遮挡）
  if (assets.models.Arch) {
    const archAngles = [-Math.PI * 0.78, -Math.PI * 0.46, -Math.PI * 0.18, Math.PI * 0.86];
    for (let i = 0; i < archAngles.length; i++) {
      const a = archAngles[i];
      const arch = placeNormalizedProp(assets.models.Arch, 5.6, 0xdbe6f5, 0.28, 0.38, 0x26385c, 0.28);
      const r = ARENA_RADIUS + 0.55;
      arch.position.set(Math.cos(a) * r, -0.05, Math.sin(a) * r);
      arch.lookAt(0, 0, 0);
      worldGroup.add(arch);
    }
  }

  // CC0 Candelabrum_tall.glb 仙门长明灯柱 × 4 + 悬浮灵火
  const pillarFlames = [];
  const lampAngles = [-Math.PI * 0.62, -Math.PI * 0.32, Math.PI * 0.12, Math.PI * 0.72];
  for (let i = 0; i < lampAngles.length; i++) {
    const a = lampAngles[i];
    const r = ARENA_RADIUS - 0.55;
    const lx = Math.cos(a) * r;
    const lz = Math.sin(a) * r;
    if (assets.models.Candelabrum_tall) {
      const lamp = placeNormalizedProp(assets.models.Candelabrum_tall, 2.5, 0xe8c474, 0.78, 0.28, 0x6b4a10, 0.35);
      lamp.position.set(lx, 0, lz);
      worldGroup.add(lamp);
    }
    const flame = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.2, 0),
      new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? 0x5ce6df : 0xf5cc66 })
    );
    flame.position.set(lx, 2.68, lz);
    worldGroup.add(flame);
    pillarFlames.push({ mesh: flame, baseY: 2.68, phase: i * 1.2 });
  }

  // CC0 Rock1.glb / Rock2.glb 浮空仙岩岛屿 × 18
  const floatingRocks = [];
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2 + (i % 3) * 0.14;
    const dist = 14.5 + (i % 4) * 3.6;
    const y = -2.2 + ((i * 7) % 9) * 0.95;
    const h = 1.4 + (i % 4) * 0.85;
    const rockSrc = (i % 2 === 0 ? assets.models.Rock1 : assets.models.Rock2) || assets.models.Rock1;
    let rock;
    if (rockSrc) {
      rock = placeNormalizedProp(rockSrc, h, 0x2c3c5c, 0.16, 0.82, 0x162238, 0.2);
    } else {
      rock = new THREE.Mesh(
        new THREE.DodecahedronGeometry(h * 0.5, 0),
        new THREE.MeshStandardMaterial({ color: 0x2c3c5c, roughness: 0.85 })
      );
    }
    rock.position.set(Math.cos(a) * dist, y, Math.sin(a) * dist);
    rock.rotation.set(0, i * 1.1, 0);
    worldGroup.add(rock);
    floatingRocks.push({ mesh: rock, baseY: y, speed: 0.55 + (i % 4) * 0.2, phase: i * 0.9 });
  }

  // 三层翻涌云海 + 环绕仙台的 28 团立体仙气云海
  const cloudTex = makeCloudTexture();
  const cloudLayers = [];
  for (let l = 0; l < 3; l++) {
    const plane = new THREE.Mesh(
      new THREE.PlaneGeometry(130, 130),
      new THREE.MeshBasicMaterial({
        map: cloudTex,
        transparent: true,
        opacity: 0.44 - l * 0.09,
        depthWrite: false,
        color: l === 0 ? 0xbbe0ff : l === 1 ? 0x8fb5f0 : 0xe4cca8,
      })
    );
    plane.rotation.x = -Math.PI / 2;
    plane.position.y = -2.2 - l * 1.9;
    worldGroup.add(plane);
    cloudLayers.push({ mesh: plane, rotSpeed: (l % 2 === 0 ? 1 : -1) * (0.028 + l * 0.012) });
  }

  const puffGeo = new THREE.IcosahedronGeometry(1, 1);
  const puffMatA = new THREE.MeshLambertMaterial({ color: 0xb2daf7, emissive: 0x263f66, transparent: true, opacity: 0.52 });
  const puffMatB = new THREE.MeshLambertMaterial({ color: 0xead8c2, emissive: 0x3b2f4d, transparent: true, opacity: 0.46 });
  const cloudRingGroup = new THREE.Group();
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    const r = 13.6 + (i % 4) * 3.8;
    const cluster = new THREE.Group();
    cluster.position.set(Math.cos(a) * r, -1.6 - (i % 3) * 1.1, Math.sin(a) * r);
    const mat = i % 3 === 0 ? puffMatB : puffMatA;
    for (let k = 0; k < 3; k++) {
      const puff = new THREE.Mesh(puffGeo, mat);
      puff.position.set((k - 1) * 1.55, (k % 2) * 0.42, ((i + k) % 2 - 0.5) * 0.9);
      const sx = 2.4 + ((i + k) % 3) * 0.9;
      puff.scale.set(sx, 0.85 + (k % 2) * 0.25, sx * 0.78);
      cluster.add(puff);
    }
    cloudRingGroup.add(cluster);
  }
  worldGroup.add(cloudRingGroup);

  // 云海金青灵气微粒
  const qiParticleCount = 240;
  const qiPositions = new Float32Array(qiParticleCount * 3);
  const qiColors = new Float32Array(qiParticleCount * 3);
  const cJade = new THREE.Color(0x5ce6df);
  const cGold = new THREE.Color(0xf5cc66);
  for (let i = 0; i < qiParticleCount; i++) {
    const a = rand() * Math.PI * 2;
    const r = 4 + rand() * 24;
    qiPositions[i * 3] = Math.cos(a) * r;
    qiPositions[i * 3 + 1] = -2.5 + rand() * 14;
    qiPositions[i * 3 + 2] = Math.sin(a) * r;
    const col = i % 3 === 0 ? cGold : cJade;
    qiColors[i * 3] = col.r;
    qiColors[i * 3 + 1] = col.g;
    qiColors[i * 3 + 2] = col.b;
  }
  const qiGeo = new THREE.BufferGeometry();
  qiGeo.setAttribute('position', new THREE.BufferAttribute(qiPositions, 3));
  qiGeo.setAttribute('color', new THREE.BufferAttribute(qiColors, 3));
  const qiParticles = new THREE.Points(
    qiGeo,
    new THREE.PointsMaterial({
      size: 0.22,
      vertexColors: true,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  worldGroup.add(qiParticles);

  // 九霄天穹雷池漩涡
  const thunderPoolGroup = new THREE.Group();
  thunderPoolGroup.position.set(1.0, 12.6, -1.2);
  const vortexOuter = new THREE.Mesh(
    new THREE.TorusGeometry(6.4, 0.42, 10, 48),
    new THREE.MeshBasicMaterial({ color: 0x7b42db, transparent: true, opacity: 0.42 })
  );
  vortexOuter.rotation.x = Math.PI / 2;
  thunderPoolGroup.add(vortexOuter);
  const vortexInner = new THREE.Mesh(
    new THREE.TorusGeometry(3.6, 0.2, 10, 40),
    new THREE.MeshBasicMaterial({ color: 0xd7a8ff, transparent: true, opacity: 0.55 })
  );
  vortexInner.rotation.x = Math.PI / 2;
  thunderPoolGroup.add(vortexInner);
  worldGroup.add(thunderPoolGroup);

  // -------------------- 生成 65 骨真蒙皮仙尊 & 幽冥魔尊 --------------------
  const playerFighter = spawnFighter(assets, {
    bodyColor: 0xeaf2ff,
    bodyMetalness: 0.34,
    bodyRoughness: 0.34,
    accentColor: 0xf5cc66,
    weapon: 'Sword',
    weaponLength: 1.24,
    weaponTint: 0xaef8ff,
    weaponEmissive: 0x3ad8e8,
    weaponEmissiveIntensity: 0.72,
    helmet: null,
    shoulders: null,
    armor: 'Armor_Golden',
    armorTint: 0xe6c878,
    capeColor: 0x5c3bc4,
    scale: 1.05,
    initialClip: 'Sword_Idle',
    twoHandMode: 'off',
  });
  scene.add(playerFighter.root);
  const playerDecor = decorateImmortalCultivator(playerFighter);
  const playerTrail = new SwordTrailRibbon(scene, {
    maxSamples: 16,
    subdivisions: 3,
    lifetime: 0.24,
    color: 0x5ce6df,
    tipColor: 0xfff5cc,
  });

  const bossFighter = spawnFighter(assets, {
    bodyColor: 0x2a1a3d,
    bodyMetalness: 0.65,
    bodyRoughness: 0.32,
    accentColor: 0xc26eff,
    weapon: 'Claymore',
    weaponLength: 1.72,
    weaponTint: 0x622f94,
    weaponEmissive: 0xaa44ff,
    weaponEmissiveIntensity: 0.82,
    helmet: 'Helmet3',
    helmetTint: 0x4b2a6e,
    shoulders: 'ShoulderPads',
    shouldersTint: 0x633a8a,
    armor: 'Armor_Black',
    armorTint: 0x26163a,
    capeColor: 0x45124d,
    scale: 1.32,
    initialClip: 'Sword_Idle',
    twoHandMode: 'pommel',
  });
  scene.add(bossFighter.root);
  const bossDecor = decorateDemonBoss(bossFighter, scene);
  const bossTrail = new SwordTrailRibbon(scene, {
    maxSamples: 12,
    subdivisions: 3,
    lifetime: 0.2,
    color: 0xa84dff,
    tipColor: 0xffcce8,
  });

  // 缩地成寸真 3D 蒙皮金色菲涅尔法身残影池
  const ghostPool = new GhostAfterimagePool(scene, 10);
  const totalSkinnedMeshes = (playerFighter.skinnedMeshes?.length || 0) + (bossFighter.skinnedMeshes?.length || 0);

  // -------------------- 36 柄真 3D 飞剑 InstancedMesh（源自 assets.models.Sword + mergeGeometries） --------------------
  const realSwordGeo = extractRealSwordGeometry(assets.models.Sword);
  const flyingSwordMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0x3ba8bd,
    emissiveIntensity: 0.62,
    roughness: 0.18,
    metalness: 0.88,
    envMapIntensity: 1.65,
  });
  const swordInstanced = new THREE.InstancedMesh(realSwordGeo, flyingSwordMat, SWORD_COUNT);
  swordInstanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  swordInstanced.frustumCulled = false;
  scene.add(swordInstanced);

  const trailGeo = new THREE.ConeGeometry(0.055, 1.35, 5);
  trailGeo.rotateX(-Math.PI / 2);
  trailGeo.translate(0, 0, -0.82);
  const trailMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.34,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const swordTrailInstanced = new THREE.InstancedMesh(trailGeo, trailMat, SWORD_COUNT);
  swordTrailInstanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  swordTrailInstanced.frustumCulled = false;
  scene.add(swordTrailInstanced);

  // 诛仙剑雨高空金色巨型剑阵环
  const skySwordCircleGroup = new THREE.Group();
  skySwordCircleGroup.visible = false;
  const skyCircleMat = new THREE.MeshBasicMaterial({
    color: 0xf5cc66,
    transparent: true,
    opacity: 0.78,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const skyRing1 = new THREE.Mesh(new THREE.RingGeometry(3.0, 3.38, 48), skyCircleMat);
  skyRing1.rotation.x = Math.PI / 2;
  skySwordCircleGroup.add(skyRing1);
  const skyRing2 = new THREE.Mesh(new THREE.RingGeometry(1.55, 1.78, 36), skyCircleMat);
  skyRing2.rotation.x = Math.PI / 2;
  skySwordCircleGroup.add(skyRing2);
  scene.add(skySwordCircleGroup);

  // -------------------- 法宝：立体金色番天印 --------------------
  const sealGroup = new THREE.Group();
  sealGroup.visible = false;
  const sealSideMat = new THREE.MeshStandardMaterial({
    color: 0xffd15c,
    emissive: 0xd98a18,
    emissiveIntensity: 0.72,
    roughness: 0.24,
    metalness: 0.85,
    transparent: true,
    opacity: 0.92,
  });
  const sealBotMat = new THREE.MeshBasicMaterial({
    map: makeSealBottomTexture(),
    transparent: true,
    opacity: 0.96,
  });
  const sealBlock = new THREE.Mesh(
    new THREE.BoxGeometry(2.8, 1.85, 2.8),
    [sealSideMat, sealSideMat, sealSideMat, sealBotMat, sealSideMat, sealSideMat]
  );
  sealGroup.add(sealBlock);
  const sealKnob = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.2, 8, 20, Math.PI), sealSideMat);
  sealKnob.position.y = 0.92;
  sealGroup.add(sealKnob);
  const sealBeam = new THREE.Mesh(
    new THREE.CylinderGeometry(1.75, 2.3, 9.5, 20, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0xffcf52,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  sealBeam.position.y = -4.2;
  sealGroup.add(sealBeam);
  scene.add(sealGroup);

  const sealShockRing = new THREE.Mesh(
    new THREE.RingGeometry(0.8, 1.45, 40),
    new THREE.MeshBasicMaterial({
      color: 0xffe07a,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  sealShockRing.rotation.x = -Math.PI / 2;
  sealShockRing.position.y = 0.14;
  scene.add(sealShockRing);

  // -------------------- 地面阵法：九宫聚灵/困仙阵 --------------------
  const ninePalaceGroup = new THREE.Group();
  ninePalaceGroup.visible = false;
  const ninePalaceDisc = new THREE.Mesh(
    new THREE.PlaneGeometry(7.2, 7.2),
    new THREE.MeshBasicMaterial({
      map: makeNinePalaceTexture(),
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  ninePalaceDisc.rotation.x = -Math.PI / 2;
  ninePalaceDisc.position.y = 0.12;
  ninePalaceGroup.add(ninePalaceDisc);
  const ninePalaceWall = new THREE.Mesh(
    new THREE.CylinderGeometry(3.45, 3.45, 1.25, 32, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0x5ce6df,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  ninePalaceWall.position.y = 0.68;
  ninePalaceGroup.add(ninePalaceWall);
  scene.add(ninePalaceGroup);

  // -------------------- 瞬态特效池（劫雷柱、魔弹、碎晶粒子、空间涟漪） --------------------
  const thunderBolts = [];
  const bossProjectiles = [];
  const burstParticles = [];
  const dodgeRipples = [];

  function spawnDodgeRipple(pos) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffd75e,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(new THREE.RingGeometry(0.65, 1.1, 32), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(pos.x, 0.14, pos.z);
    scene.add(mesh);
    dodgeRipples.push({ mesh, mat, life: 0.72, maxLife: 0.72 });
  }

  function spawnParticles(pos, colorHex, count, speed, scale) {
    const geo = new THREE.OctahedronGeometry(scale || 0.13, 0);
    for (let i = 0; i < count; i++) {
      if (burstParticles.length > 140) break;
      const mat = new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const m = new THREE.Mesh(geo, mat);
      m.position.copy(pos);
      const a = rand() * Math.PI * 2;
      const elev = (rand() - 0.15) * Math.PI * 0.65;
      const spd = speed * (0.5 + rand() * 0.85);
      const vel = new THREE.Vector3(
        Math.cos(a) * Math.cos(elev) * spd,
        Math.abs(Math.sin(elev)) * spd + 1.4,
        Math.sin(a) * Math.cos(elev) * spd
      );
      scene.add(m);
      burstParticles.push({ mesh: m, mat, vel, life: 0.45 + rand() * 0.42, rotSpeed: 5 + rand() * 8 });
    }
  }

  function createZigzagLightning(height, radius, colorHex) {
    const pts = [];
    const segs = 12;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const jitter = (i === 0 || i === segs) ? 0 : radius;
      pts.push(new THREE.Vector3((rand() - 0.5) * 2 * jitter, t * height, (rand() - 0.5) * 2 * jitter));
    }
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    return new THREE.Line(geo, new THREE.LineBasicMaterial({ color: colorHex, transparent: true, opacity: 0.95 }));
  }

  function spawnThunderBolt(x, z, warnDur) {
    const group = new THREE.Group();
    group.position.set(x, 0, z);

    const warnRing = new THREE.Mesh(
      new THREE.RingGeometry(1.1, 1.62, 32),
      new THREE.MeshBasicMaterial({
        color: 0xd07aff,
        transparent: true,
        opacity: 0.82,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    warnRing.rotation.x = -Math.PI / 2;
    warnRing.position.y = 0.14;
    group.add(warnRing);

    const warnCore = new THREE.Mesh(
      new THREE.CircleGeometry(1.1, 24),
      new THREE.MeshBasicMaterial({ color: 0x7729d6, transparent: true, opacity: 0.24, side: THREE.DoubleSide, depthWrite: false })
    );
    warnCore.rotation.x = -Math.PI / 2;
    warnCore.position.y = 0.12;
    group.add(warnCore);

    const boltGroup = new THREE.Group();
    boltGroup.visible = false;
    const coreCyl = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.36, 13.5, 12),
      new THREE.MeshBasicMaterial({ color: 0xf6ecff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    coreCyl.position.y = 6.75;
    boltGroup.add(coreCyl);

    const outerCyl = new THREE.Mesh(
      new THREE.CylinderGeometry(0.68, 1.0, 13.5, 14, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xa445ff, transparent: true, opacity: 0.58, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    outerCyl.position.y = 6.75;
    boltGroup.add(outerCyl);

    const zigLines = [];
    for (let i = 0; i < 3; i++) {
      const line = createZigzagLightning(13.5, 0.9, i === 0 ? 0xffffff : 0xd58aff);
      boltGroup.add(line);
      zigLines.push(line);
    }

    const impactRing = new THREE.Mesh(
      new THREE.RingGeometry(0.4, 1.2, 28),
      new THREE.MeshBasicMaterial({ color: 0xe3b8ff, transparent: true, opacity: 0.9, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    impactRing.rotation.x = -Math.PI / 2;
    impactRing.position.y = 0.2;
    boltGroup.add(impactRing);

    group.add(boltGroup);
    scene.add(group);

    thunderBolts.push({
      group, x, z,
      warnDur: warnDur || 0.48,
      timer: 0,
      struck: false,
      cleaved: false,
      warnRing, warnCore, boltGroup, impactRing, zigLines,
      strikeDur: 0.72,
    });
  }

  function spawnBossProjectile(origin, target) {
    const mesh = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.28, 1),
      new THREE.MeshBasicMaterial({ color: 0xd066ff })
    );
    mesh.position.copy(origin);
    const dir = target.clone().sub(origin).normalize();
    scene.add(mesh);
    bossProjectiles.push({ mesh, pos: origin.clone(), vel: dir.multiplyScalar(9.5), life: 2.8, intercepted: false });
  }

  // -------------------- 24 槽对象池化 3D 投影伤害飘字 --------------------
  const FLOAT_POOL_SIZE = 24;
  const floatPool = [];
  for (let i = 0; i < FLOAT_POOL_SIZE; i++) {
    const el = document.createElement('div');
    el.className = 'float-num';
    floatLayerEl.appendChild(el);
    floatPool.push({ el, active: false, worldPos: new THREE.Vector3(), velY: 1.5, life: 0 });
  }
  const projVec = new THREE.Vector3();

  function spawnFloatText(worldPos, text, color, scale) {
    let slot = floatPool.find((f) => !f.active);
    if (!slot) slot = floatPool[0];
    slot.active = true;
    slot.worldPos.copy(worldPos);
    slot.worldPos.x += (rand() - 0.5) * 0.8;
    slot.worldPos.y += 0.35 + rand() * 0.4;
    slot.velY = 1.65;
    slot.life = 0.95;
    slot.el.textContent = text;
    slot.el.style.color = color || '#ffe694';
    slot.el.style.fontSize = `${Math.round(14 * (scale || 1))}px`;
    slot.el.style.display = 'block';
    slot.el.style.opacity = '1';
  }

  function updateFloatPool(dt) {
    const w = viewportEl.clientWidth || 920;
    const h = viewportEl.clientHeight || 518;
    let activeCount = 0;
    for (let i = 0; i < floatPool.length; i++) {
      const f = floatPool[i];
      if (!f.active) continue;
      f.life -= dt;
      if (f.life <= 0) {
        f.active = false;
        f.el.style.display = 'none';
        continue;
      }
      activeCount++;
      f.worldPos.y += f.velY * dt;
      f.velY *= 0.95;
      projVec.copy(f.worldPos).project(camera);
      if (projVec.z > 1) {
        f.el.style.opacity = '0';
        continue;
      }
      const sx = (projVec.x * 0.5 + 0.5) * w;
      const sy = (-projVec.y * 0.5 + 0.5) * h;
      f.el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -50%)`;
      f.el.style.opacity = clamp(f.life / 0.35, 0, 1).toFixed(2);
    }
    return activeCount;
  }

  // -------------------- 横幅与日志 --------------------
  let bannerTimer = 0;
  function showBanner(text, dur) {
    centerBannerEl.textContent = text;
    centerBannerEl.classList.add('show');
    bannerTimer = dur || 1.35;
  }

  function pushLog(text, tone) {
    const li = document.createElement('li');
    if (tone) li.className = tone;
    li.textContent = text;
    combatLogEl.insertBefore(li, combatLogEl.firstChild);
    while (combatLogEl.children.length > 6) combatLogEl.removeChild(combatLogEl.lastChild);
  }

  // -------------------- 核心状态与 360° 轨道相机参数 --------------------
  const audio = new XianxiaAudio(sfxToggleBtn);
  const feedback = new FeedbackDirector(audio);
  const keys = Object.create(null);

  const camOrbit = {
    yaw: 0.16,
    pitch: 0.36,
    dist: 11.4,
    dragging: false,
    lastX: 0,
    lastY: 0,
    userOverrode: false,
  };

  const swordStates = [];
  for (let i = 0; i < SWORD_COUNT; i++) {
    swordStates.push({
      pos: new THREE.Vector3(),
      phase: (i / SWORD_COUNT) * Math.PI * 2,
      state: 'orbit',
      diveDelay: (i % 12) * 0.05 + Math.floor(i / 12) * 0.12,
      diveTimer: 0,
      targetPos: new THREE.Vector3(),
      burstId: '',
      hitDone: false,
    });
  }

  const state = {
    simTime: 0,
    autoPlay: isAutosceneMode,
    slowMoScale: 1.0,
    scriptTime: 0,
    scriptCursor: 0,
    burstSerial: 0,

    playerPos: new THREE.Vector3(-3.1, 0, 1.8),
    playerPrevPos: new THREE.Vector3(-3.1, 0, 1.8),
    playerRotY: 1.0,
    playerHp: 1000,
    playerMaxHp: 1000,
    playerQi: 100,
    playerDao: 68,
    formation: 0,
    playerAction: 'idle', // idle | move | cast | slash | dodge | titan_enter | titan_cleave
    playerActionTimer: 0,
    playerTwoHand: 'off',
    playerMoveClip: 'Sword_Idle',
    slashCooldown: 0,
    slashCombo: 0,
    slashLungeVel: new THREE.Vector3(),
    dodgeCooldown: 0,
    dodgeTimer: 0,
    dodgeGhostTick: 0,
    dodgeIndex: 0,
    dodgeExtraVel: new THREE.Vector3(),
    daoDoubleTimer: 0,
    rootMotionUsed: 0,
    maxFrameStep: 0,
    lastHitDir: { x: 1, z: 0 },

    titanTimer: 0,
    titanScale: 1.05,

    sealActive: false,
    sealPhase: 'idle',
    sealTimer: 0,
    sealPos: new THREE.Vector3(),
    sealShockTimer: 0,

    arrayTimer: 0,
    arrayPos: new THREE.Vector3(),

    bossPos: new THREE.Vector3(2.8, 0, -1.6),
    bossPrevPos: new THREE.Vector3(2.8, 0, -1.6),
    bossRotY: -2.1,
    bossHp: 4200,
    bossMaxHp: 4200,
    bossHpLag: 4200,
    bossShield: 1000,
    bossMaxShield: 1000,
    bossShieldRegenDelay: 0,
    bossKnockback: new THREE.Vector3(),
    bossAiTimer: 0,
    bossActionTimer: 0,
    bossAttackTrailTimer: 0,
    bossPressureBrokenTimer: 0,

    pressureActive: false,
    pressureRadius: 0,
    pressureMaxRadius: 11.2,
    pressureHitChecked: false,
  };

  function setPlayerTwoHand(mode, blendSpeed = 14) {
    state.playerTwoHand = mode;
    playerFighter.setTwoHandMode(mode, blendSpeed);
  }

  function setSlowMo(on) {
    state.slowMoScale = on ? 0.35 : 1.0;
    playerFighter.runner.setSlowMo(state.slowMoScale);
    bossFighter.runner.setSlowMo(state.slowMoScale);
    slowMoBtn.classList.toggle('slow-on', on);
    slowMoBtn.textContent = on ? '🐢 慢放中: 0.35×' : '🐢 0.35× 慢放';
  }

  function clearTransientVfx() {
    ghostPool.clear();
    playerTrail.clear();
    bossTrail.clear();
    for (const r of dodgeRipples) {
      scene.remove(r.mesh);
      r.mesh.geometry.dispose();
      r.mat.dispose();
    }
    dodgeRipples.length = 0;
    for (const b of thunderBolts) scene.remove(b.group);
    thunderBolts.length = 0;
    for (const p of bossProjectiles) scene.remove(p.mesh);
    bossProjectiles.length = 0;
    for (const pt of burstParticles) scene.remove(pt.mesh);
    burstParticles.length = 0;
    for (const f of floatPool) {
      f.active = false;
      f.el.style.display = 'none';
    }
  }

  function resetBattle(keepAutoPlay) {
    resetRng();
    clearTransientVfx();
    feedback.reset();

    state.simTime = 0;
    state.scriptTime = 0;
    state.scriptCursor = 0;
    if (typeof keepAutoPlay === 'boolean') state.autoPlay = keepAutoPlay;

    state.playerPos.set(-3.1, 0, 1.8);
    state.playerPrevPos.copy(state.playerPos);
    state.playerRotY = Math.atan2(2.8 - (-3.1), -1.6 - 1.8);
    state.playerHp = state.playerMaxHp;
    state.playerQi = 100;
    state.playerDao = 68;
    state.formation = 0;
    state.playerAction = 'idle';
    state.playerActionTimer = 0;
    state.playerMoveClip = 'Sword_Idle';
    state.slashCooldown = 0;
    state.slashCombo = 0;
    state.slashLungeVel.set(0, 0, 0);
    state.dodgeCooldown = 0;
    state.dodgeTimer = 0;
    state.dodgeGhostTick = 0;
    state.dodgeIndex = 0;
    state.dodgeExtraVel.set(0, 0, 0);
    state.daoDoubleTimer = 0;
    state.rootMotionUsed = 0;
    state.maxFrameStep = 0;
    state.titanTimer = 0;
    state.titanScale = 1.05;

    state.sealActive = false;
    state.sealPhase = 'idle';
    state.sealTimer = 0;
    state.sealShockTimer = 0;
    sealGroup.visible = false;
    sealShockRing.material.opacity = 0;

    state.arrayTimer = 0;
    ninePalaceGroup.visible = false;

    state.bossPos.set(2.8, 0, -1.6);
    state.bossPrevPos.copy(state.bossPos);
    state.bossRotY = Math.atan2(-3.1 - 2.8, 1.8 - (-1.6));
    state.bossHp = state.bossMaxHp;
    state.bossHpLag = state.bossMaxHp;
    state.bossShield = state.bossMaxShield;
    state.bossShieldRegenDelay = 0;
    state.bossKnockback.set(0, 0, 0);
    state.bossAiTimer = 0.85;
    state.bossActionTimer = 0;
    state.bossAttackTrailTimer = 0;
    state.bossPressureBrokenTimer = 0;

    state.pressureActive = false;
    state.pressureRadius = 0;
    bossDecor.pressureWaveMat.opacity = 0;
    bossDecor.pressureWallMat.opacity = 0;
    skySwordCircleGroup.visible = false;

    playerFighter.setScale(1.05);
    setPlayerTwoHand('off', 20);
    playerFighter.runner.setHitstop(false);
    playerFighter.runner.play('Sword_Idle', { fade: 0, loop: true, forceRestart: true });
    playerFighter.runner.update(0.016);
    playerFighter.setRimFlash(0x000000, 0);

    bossFighter.setTwoHandMode('pommel', 20);
    bossFighter.runner.setHitstop(false);
    bossFighter.runner.play('Sword_Idle', { fade: 0, loop: true, forceRestart: true });
    bossFighter.runner.update(0.016);
    bossFighter.setRimFlash(0x000000, 0);

    for (let i = 0; i < SWORD_COUNT; i++) {
      const s = swordStates[i];
      s.state = 'orbit';
      s.diveTimer = 0;
      s.hitDone = false;
      s.pos.set(state.playerPos.x, 1.8, state.playerPos.z);
    }

    syncFormationUI();
    updateHudDom(0);
  }

  // -------------------- 伤害结算（同步真实受击骨骼剪辑与七通道防崩） --------------------
  function damageBoss(rawDmg, shieldBonus, opts = {}) {
    const daoMult = state.daoDoubleTimer > 0 ? 1.35 : 1.0;
    const titanMult = state.titanTimer > 0 ? 1.65 : 1.0;
    const finalDmg = Math.round(rawDmg * daoMult * titanMult);

    let shieldBrokenNow = false;
    if (state.bossShield > 0) {
      const shieldHit = Math.round(finalDmg * (shieldBonus || 1.0));
      state.bossShield = Math.max(0, state.bossShield - shieldHit);
      state.bossShieldRegenDelay = 4.2;
      feedback.shieldFlash = 1.0;
      if (state.bossShield <= 0) shieldBrokenNow = true;
      state.bossHp = Math.max(120, state.bossHp - Math.round(finalDmg * 0.45));
    } else {
      state.bossHp = Math.max(120, state.bossHp - finalDmg);
    }

    if (state.bossHp <= 130 && !state.autoPlay) {
      state.bossHp = state.bossMaxHp;
      state.bossShield = state.bossMaxShield;
      showBanner('幽冥魔尊重聚魔元 · 再战九霄！', 1.4);
      pushLog('幽冥魔尊血量归零后重聚紫金灵罡，无缝续战。', 'violet');
    }

    feedback.bossRimFlash = 1.0;

    const kbDir = state.bossPos.clone().sub(state.playerPos).setY(0).normalize();
    state.lastHitDir = { x: kbDir.x, z: kbDir.z };
    const kbVec = kbDir.clone().multiplyScalar(opts.knockback || 0.8);
    const hitPos = state.bossPos.clone().add(new THREE.Vector3(0, 2.0, 0));

    feedback.requestHitstop(opts.hitstopFrames || 0, opts.label || '命中', {
      burstId: opts.burstId,
      onRelease: () => {
        state.bossKnockback.add(kbVec);
        if (opts.trauma) feedback.addTrauma(opts.trauma);
        spawnParticles(hitPos, opts.sparkColor || 0xffe07a, opts.sparkCount || 8, 5.4, 0.12);
        if (shieldBrokenNow) {
          spawnParticles(hitPos, 0xd480ff, 26, 8.6, 0.2);
          spawnParticles(hitPos, 0xffd75e, 14, 7.0, 0.16);
          feedback.triggerEdgeFlash(true, 0.42);
          bossFighter.setTwoHandMode('off', 14);
          bossFighter.runner.play('Idle_Shield_Break', { fade: 0.08, loop: false, clamp: true, timeScale: 1.05, forceRestart: true });
          state.bossActionTimer = 0.92;
          showBanner('🔱 灵罡护盾碎裂 · 幽冥魔尊破防！', 1.45);
          pushLog('紫金灵罡护盾碎裂，魔尊触发 Idle_Shield_Break 大硬直！', 'gold');
          spawnFloatText(hitPos.clone().add(new THREE.Vector3(0, 0.9, 0)), '灵罡破盾！', '#f5cc66', 1.35);
        } else if (opts.heavyHit && state.bossActionTimer <= 0.15) {
          bossFighter.setTwoHandMode('off', 14);
          bossFighter.runner.play('Hit_Knockback', { fade: 0.07, loop: false, clamp: true, timeScale: 1.10, forceRestart: true });
          state.bossActionTimer = 0.72;
        } else if (!opts.silentHitAnim && state.bossActionTimer <= 0) {
          bossFighter.runner.play('Hit_Chest', { fade: 0.06, loop: false, clamp: true, timeScale: 1.20, forceRestart: true });
          state.bossActionTimer = 0.34;
        }
      },
    });

    if (!opts.silentFloat) {
      const tag = opts.crit ? `✦ ${finalDmg}` : `${finalDmg}`;
      spawnFloatText(hitPos, tag, opts.floatColor || (opts.crit ? '#ffe680' : '#8ef7f0'), opts.crit ? 1.2 : 0.95);
    }
    if (opts.chime) audio.playSwordChime(opts.chimeStep);
    state.playerDao = clamp(state.playerDao + (state.daoDoubleTimer > 0 ? 5.2 : 2.6), 0, 100);
  }

  // -------------------- 真骨骼修仙核心招式 --------------------
  function faceBoss() {
    const toBoss = state.bossPos.clone().sub(state.playerPos).setY(0);
    if (toBoss.lengthSq() > 1e-4) {
      state.playerRotY = Math.atan2(toBoss.x, toBoss.z);
    }
    return toBoss;
  }

  // ① Q：双手结印掐诀御剑（Spell_Double_Enter -> Spell_Double_Shoot_Loop + celestial_flow + 召引 6 剑青金齐射）
  function triggerCastArray() {
    if (feedback.hitstopRemaining > 0) {
      feedback.bufferInput('cast', '双手结印');
      return;
    }
    faceBoss();
    setPlayerTwoHand('off', 16);
    playerTrail.setActive(false);
    state.playerAction = 'cast';
    state.playerActionTimer = 0.82;
    playerFighter.runner.playStrikeWithRecovery('Spell_Double_Enter', 'Spell_Double_Shoot_Loop', {
      fade: 0.09,
      recFade: 0.08,
      idleFade: 0.14,
      idleClip: 'Sword_Idle',
      timeScale: 1.25,
      recTimeScale: 1.05,
      weightProfile: 'celestial_flow',
      onComplete: () => {
        if (state.playerAction === 'cast') state.playerAction = 'idle';
      },
    });
    audio.playSwordChime(0);
    triggerSixSwordFollowUp(0x5ce6df, '双手结印六剑');
    showBanner('🖐️ 双手结印·掐诀引阵（Spell_Double · celestial_flow）', 1.15);
    pushLog('双手结印（Spell_Double_Enter ➔ Shoot_Loop）：召引 6 柄真飞剑青金穿刺！');
  }

  // ② J：御剑近身连斩（Sword_Light_A/_Rec ➔ Sword_Light_B/_Rec ➔ Sword_Aerial_B；法天象地时播 Sword_GroundPound heavy_arc 劈碎劫雷！）
  function triggerSlash() {
    if (state.slashCooldown > 0 || feedback.hitstopRemaining > 0) {
      feedback.bufferInput('slash', '灵剑连斩');
      return;
    }
    const isTitan = state.titanTimer > 0;
    state.slashCooldown = isTitan ? 0.45 : 0.32;

    const toBoss = faceBoss();
    const dist = toBoss.length();
    // 绝不瞬移！通过平滑前踏步速 + Root Motion 真实迫近
    if (dist > 2.6) {
      state.slashLungeVel.copy(toBoss).normalize().multiplyScalar(Math.min(4.2, (dist - 2.2) * 1.4));
    } else {
      state.slashLungeVel.set(0, 0, 0);
    }

    state.playerQi = clamp(state.playerQi + 10, 0, 100);
    audio.playSwordChime(state.slashCombo + (isTitan ? 3 : 0));

    if (isTitan) {
      state.playerAction = 'titan_cleave';
      state.playerActionTimer = 1.25;
      setPlayerTwoHand('pommel', 14);
      playerFighter.runner.playStrikeWithRecovery('Sword_GroundPound', 'Sword_Light_B_Rec', {
        fade: 0.09,
        recFade: 0.12,
        idleFade: 0.16,
        idleClip: 'Sword_Idle',
        timeScale: 1.18,
        recTimeScale: 1.0,
        weightProfile: 'heavy_arc',
        onRecoveryStart: () => {
          playerTrail.setActive(false);
          setPlayerTwoHand('off', 10);
        },
        onComplete: () => {
          if (state.playerAction === 'titan_cleave') state.playerAction = 'idle';
        },
      });
      playerTrail.setActive(true, 0xffc842, 0xfff8d4);

      // 硬撼劈碎九霄紫电劫雷柱（合并飘字零重叠！）
      let cleavedCount = 0;
      let cleavePos = null;
      for (const b of thunderBolts) {
        if (!b.cleaved && b.timer >= b.warnDur * 0.48) {
          b.cleaved = true;
          b.struck = true;
          b.boltGroup.visible = false;
          b.warnRing.visible = false;
          b.warnCore.visible = false;
          cleavedCount++;
          const mid = new THREE.Vector3(b.x, 3.2, b.z);
          if (!cleavePos) cleavePos = mid;
          spawnParticles(mid, 0xc878ff, 22, 9.2, 0.22);
          spawnParticles(mid, 0xffe27a, 18, 8.6, 0.18);
        }
      }
      if (cleavedCount > 0) {
        audio.playThunder(true);
        feedback.triggerEdgeFlash(true, 0.58);
        feedback.requestHitstop(9, '法相劈雷', {
          onRelease: () => feedback.addTrauma(0.68),
        });
        const txt = cleavedCount > 1 ? `⚡ 法相一剑劈碎 ${cleavedCount} 重天劫！` : '⚡ 法相劈碎天劫！';
        spawnFloatText(cleavePos, txt, '#ffe680', 1.38);
        showBanner('👑 法天象地 · Sword_GroundPound 一剑劈碎九霄紫电劫雷！', 1.55);
        pushLog(`2.6× 紫金巨神挥出 Sword_GroundPound（heavy_arc）劈碎 ${cleavedCount} 道九霄劫雷！`, 'gold');
        damageBoss(520, 1.5, { hitstopFrames: 0, heavyHit: true, crit: true, floatColor: '#ffe07a', sparkColor: 0xd080ff, sparkCount: 16 });
        return;
      }

      if (dist <= 7.8) {
        damageBoss(340, 1.4, {
          hitstopFrames: 6,
          label: '法相重斩',
          heavyHit: true,
          trauma: 0.45,
          knockback: 1.8,
          crit: true,
          sparkColor: 0xffe07a,
          sparkCount: 16,
        });
      }
      return;
    }

    // 常态三段真骨骼轻剑连斩 + 专属 _Rec 自动卸力收势（celestial_flow）
    const comboSpec = [
      { strike: 'Sword_Light_A', rec: 'Sword_Light_A_Rec', ts: 1.15, twoHand: 'pommel', dur: 0.78 },
      { strike: 'Sword_Light_B', rec: 'Sword_Light_B_Rec', ts: 1.15, twoHand: 'pommel', dur: 0.88 },
      { strike: 'Sword_Aerial_B', rec: 'Sword_Light_B_Rec', ts: 1.12, twoHand: 'off', dur: 0.96 },
    ];
    const spec = comboSpec[state.slashCombo];
    const curCombo = state.slashCombo;
    state.slashCombo = (state.slashCombo + 1) % 3;

    state.playerAction = 'slash';
    state.playerActionTimer = spec.dur;
    setPlayerTwoHand(spec.twoHand, 14);
    playerFighter.runner.playStrikeWithRecovery(spec.strike, spec.rec, {
      fade: 0.08,
      recFade: 0.09,
      idleFade: 0.14,
      idleClip: 'Sword_Idle',
      timeScale: spec.ts,
      recTimeScale: 1.05,
      weightProfile: 'celestial_flow',
      onRecoveryStart: () => {
        playerTrail.setActive(false);
        setPlayerTwoHand('off', 12);
      },
      onComplete: () => {
        if (state.playerAction === 'slash') state.playerAction = 'idle';
      },
    });
    playerTrail.setActive(true, 0x5ce6df, 0xffffff);

    if (dist <= 5.2) {
      damageBoss(135 + curCombo * 34, 0.95, {
        hitstopFrames: 2,
        label: spec.strike,
        trauma: 0.18,
        knockback: 0.55,
        crit: curCombo === 2,
        sparkColor: 0x6ef7ff,
        sparkCount: 9,
      });
    }
  }

  // ③ Space：缩地成寸完美闪避（Dodge_Left / BackFlip / Dodge_Right + Root Motion + GhostAfterimagePool 金色法身残影破威压）
  function triggerDodge(forceClip = null) {
    if (state.dodgeCooldown > 0 || feedback.hitstopRemaining > 0) {
      feedback.bufferInput('dodge', '缩地成寸');
      return;
    }
    const dodgeCycle = ['Dodge_Left', 'BackFlip', 'Dodge_Right'];
    const dodgeClip = forceClip || dodgeCycle[state.dodgeIndex % dodgeCycle.length];
    state.dodgeIndex++;

    faceBoss();
    setPlayerTwoHand('off', 16);
    playerTrail.setActive(false);

    state.dodgeCooldown = 0.55;
    state.dodgeTimer = dodgeClip === 'BackFlip' ? 0.52 : 0.46;
    state.dodgeGhostTick = 0;
    state.playerAction = 'dodge';
    state.playerActionTimer = dodgeClip === 'BackFlip' ? 0.72 : 0.64;

    // BackFlip 补充柔和后撤速率，Dodge_Left/Right 完全由 ual_root_motion.json 真实 2.01m 步幅驱动！
    if (dodgeClip === 'BackFlip') {
      const away = state.playerPos.clone().sub(state.bossPos).setY(0).normalize();
      state.dodgeExtraVel.copy(away).multiplyScalar(3.4);
    } else {
      state.dodgeExtraVel.set(0, 0, 0);
    }

    playerFighter.runner.play(dodgeClip, {
      fade: 0.07,
      loop: false,
      clamp: true,
      timeScale: dodgeClip === 'BackFlip' ? 1.55 : 1.48,
      weightProfile: 'celestial_flow',
      forceRestart: true,
    });
    playerFighter.runner.update(0.016);
    ghostPool.spawn(playerFighter, { color: 0xffb01f, opacity: 0.62, duration: 1.25 });
    spawnDodgeRipple(state.playerPos);
    spawnParticles(state.playerPos.clone().add(new THREE.Vector3(0, 1.1, 0)), 0xffe27a, 14, 4.8, 0.13);
    audio.playDodge();

    const distToBoss = state.playerPos.distanceTo(state.bossPos);
    const nearPressureWave = state.pressureActive && Math.abs(state.pressureRadius - distToBoss) < 6.0;
    let nearThunder = false;
    for (const b of thunderBolts) {
      if (!b.cleaved && Math.hypot(b.x - state.playerPos.x, b.z - state.playerPos.z) < 3.6) {
        nearThunder = true;
        break;
      }
    }

    if (nearPressureWave || nearThunder) {
      state.bossPressureBrokenTimer = 4.2;
      state.daoDoubleTimer = 4.2;
      state.pressureActive = false;
      bossDecor.pressureWaveMat.opacity = 0;
      bossDecor.pressureWallMat.opacity = 0;
      state.playerQi = clamp(state.playerQi + 38, 0, 100);
      state.playerDao = clamp(state.playerDao + 26, 0, 100);

      feedback.triggerEdgeFlash(true, 0.24);
      feedback.requestHitstop(4, '缩地成寸', {
        onRelease: () => feedback.addTrauma(0.28),
      });
      showBanner(`✨ 缩地成寸（${dodgeClip}）· 金色法身残影破除化神威压！（道心×2）`, 1.55);
      pushLog(`缩地成寸（${dodgeClip}）靠 Root Motion 弧闪留金色法身残影，破除化神威压！`, 'gold');
      spawnFloatText(state.playerPos.clone().add(new THREE.Vector3(0, 2.3, 0)), '破威压 · 道心×2！', '#ffe680', 1.32);
    } else {
      spawnFloatText(state.playerPos.clone().add(new THREE.Vector3(0, 2.0, 0)), `缩地成寸·${dodgeClip === 'BackFlip' ? '翻腾' : '侧闪'}`, '#7ef8f0', 1.05);
    }
  }

  // ④ K：切换 36 柄真 3D 飞剑三大阵型
  function setFormation(idx) {
    const next = ((idx % FORMATIONS.length) + FORMATIONS.length) % FORMATIONS.length;
    state.formation = next;
    state.burstSerial++;
    const burstId = `rain-${state.burstSerial}`;

    for (let i = 0; i < SWORD_COUNT; i++) {
      const s = swordStates[i];
      if (next === 1) {
        s.state = 'rain_rise';
        s.diveTimer = 0;
        s.diveDelay = 0.18 + (i % 12) * 0.042 + Math.floor(i / 12) * 0.12;
        s.burstId = burstId;
        s.hitDone = false;
      } else {
        s.state = 'orbit';
        s.hitDone = false;
      }
    }

    if (state.playerAction === 'idle' || state.playerAction === 'move') {
      state.playerAction = 'cast';
      state.playerActionTimer = 0.55;
      setPlayerTwoHand('off', 14);
      playerFighter.runner.playStrikeWithRecovery('Spell_Double_Enter', 'Spell_Double_Shoot_Loop', {
        fade: 0.09,
        recFade: 0.08,
        idleClip: 'Sword_Idle',
        timeScale: 1.35,
        weightProfile: 'celestial_flow',
      });
    }

    syncFormationUI();
    audio.playSwordChime(next * 2);

    if (next === 0) {
      showBanner('☯️ 两仪护体阵 · 36 柄真 3D 飞剑阴阳护主', 1.15);
      pushLog('切换【两仪护体阵】：36 柄真剑环身护体并自动截击魔弹。');
    } else if (next === 1) {
      showBanner('⚔️ 诛仙剑雨阵 · 36 柄真飞剑倾泻（首剑2f / 余35剑0f）', 1.4);
      pushLog('切换【诛仙剑雨阵】：高空展阵万剑倾泻，首剑 2f、余 35 剑 0f 防崩！', 'gold');
    } else {
      showBanner('🌀 锁妖绞杀阵 · 36 柄真飞剑双螺旋围猎', 1.2);
      pushLog('切换【锁妖绞杀阵】：36 柄真剑双螺旋绞杀幽冥魔尊。');
    }
  }

  // ⑤ 1：祭出本命法宝番天印（Spell_Double_Shoot_Loop + 7f 活体顿帧 + 6 剑追击）
  function triggerPantianSeal() {
    if (state.sealActive || feedback.hitstopRemaining > 0) {
      feedback.bufferInput('seal', '番天印');
      return;
    }
    faceBoss();
    setPlayerTwoHand('off', 14);
    state.playerAction = 'cast';
    state.playerActionTimer = 0.62;
    playerFighter.runner.playStrikeWithRecovery('Spell_Double_Shoot_Loop', 'Spell_Double_Exit', {
      fade: 0.08,
      recFade: 0.09,
      idleClip: 'Sword_Idle',
      timeScale: 1.15,
      recTimeScale: 1.2,
      weightProfile: 'celestial_flow',
    });

    state.sealActive = true;
    state.sealPhase = 'rise';
    state.sealTimer = 0;
    state.sealPos.set(state.bossPos.x, 7.2, state.bossPos.z);
    sealGroup.position.copy(state.sealPos);
    sealGroup.scale.setScalar(0.65);
    sealGroup.visible = true;
    state.playerQi = clamp(state.playerQi - 18, 0, 100);
    showBanner('🔱 本命法宝 · 番天印镇压九天！（7f 活体顿帧 + 6 剑追击）', 1.45);
    pushLog('祭出本命法宝【番天印】：双手结印降印镇压幽冥魔尊灵罡护盾！', 'gold');
  }

  // ⑥ 2：九宫聚灵/困仙阵
  function triggerNinePalaceArray() {
    if (feedback.hitstopRemaining > 0) {
      feedback.bufferInput('array', '九宫困仙阵');
      return;
    }
    state.arrayTimer = 6.5;
    state.arrayPos.set(
      lerp(state.playerPos.x, state.bossPos.x, 0.52),
      0,
      lerp(state.playerPos.z, state.bossPos.z, 0.52)
    );
    ninePalaceGroup.position.copy(state.arrayPos);
    ninePalaceGroup.visible = true;
    audio.playSwordChime(2);
    spawnParticles(state.arrayPos.clone().add(new THREE.Vector3(0, 0.4, 0)), 0x5ce6df, 18, 5.2, 0.14);
    showBanner('💠 九宫聚灵·困仙阵成！（魔尊减速 45% · 持续回真元）', 1.3);
    pushLog('刻画【九宫困仙阵】：青金阵纹困锁魔尊并持续回复真元。');
  }

  // ⑦ R：终极神通法天象地（MonsterTransformation 2.23s 咆哮升格 2.6× 紫金巨神法相 + 九霄紫电劫雷）
  function triggerTitanMode() {
    if (feedback.hitstopRemaining > 0) {
      feedback.bufferInput('titan', '法天象地');
      return;
    }
    faceBoss();
    setPlayerTwoHand('off', 14);
    playerTrail.setActive(false);
    state.titanTimer = 5.6;
    state.playerDao = 100;
    state.playerAction = 'titan_enter';
    state.playerActionTimer = 1.15;
    playerFighter.runner.play('MonsterTransformation', {
      fade: 0.10,
      loop: false,
      clamp: true,
      timeScale: 1.48,
      weightProfile: 'celestial_flow',
      forceRestart: true,
    });

    feedback.triggerEdgeFlash(true, 0.52);
    feedback.addTrauma(0.5);
    audio.playSealImpact();
    spawnParticles(state.playerPos.clone().add(new THREE.Vector3(0, 2.2, 0)), 0xffe27a, 28, 7.6, 0.2);
    showBanner('👑 终极神通 · 法天象地！（MonsterTransformation 暴涨 2.6× 紫金巨神）', 1.75);
    pushLog('开启【法天象地】：MonsterTransformation 咆哮升格至 2.6× 紫金巨神法相！', 'gold');

    const midX = lerp(state.playerPos.x, state.bossPos.x, 0.52);
    const midZ = lerp(state.playerPos.z, state.bossPos.z, 0.52);
    spawnThunderBolt(midX, midZ, 0.48);
    spawnThunderBolt(midX + 1.8, midZ - 1.3, 0.72);
    spawnThunderBolt(midX - 1.5, midZ + 1.1, 0.96);
  }

  function syncFormationUI() {
    const f = FORMATIONS[state.formation];
    phaseBadgeEl.textContent = `${f.short}阵 · 36 真飞剑运转`;
    hudFormationNameEl.textContent = `${f.name}（36 真飞剑）`;
    hudFormationTipEl.textContent = f.tip;
    for (let i = 0; i < formBtnEls.length; i++) {
      formBtnEls[i].classList.toggle('active', Number(formBtnEls[i].dataset.form) === state.formation);
    }
  }

  // -------------------- 36 柄真 3D 飞剑 InstancedMesh 实时编队 --------------------
  const dummyObj = new THREE.Object3D();
  const tmpTarget = new THREE.Vector3();
  const tmpColor = new THREE.Color();

  function triggerSixSwordFollowUp(colorHex = 0xffe066, label = '番天印联动追击') {
    const burstId = `chase-${++state.burstSerial}`;
    for (let i = 0; i < 6; i++) {
      const s = swordStates[i * 6];
      s.state = 'chase';
      s.diveTimer = 0;
      s.diveDelay = i * 0.05;
      s.burstId = burstId;
      s.hitDone = false;
      s.chaseColor = colorHex;
      const a = (i / 6) * Math.PI * 2;
      s.pos.set(state.bossPos.x + Math.cos(a) * 4.8, 4.2 + (i % 2) * 0.9, state.bossPos.z + Math.sin(a) * 4.8);
    }
    pushLog(`${label}：自动召引 6 柄真 3D 飞剑合击穿刺魔尊！`, 'gold');
  }

  function updateFlyingSwords(dt) {
    const t = state.simTime;
    const f = state.formation;
    skySwordCircleGroup.visible = (f === 1);
    if (f === 1) {
      skySwordCircleGroup.position.set(state.bossPos.x, 6.4, state.bossPos.z);
      skyRing1.rotation.z = t * 1.4;
      skyRing2.rotation.z = -t * 2.1;
    }

    const playerForward = new THREE.Vector3(Math.sin(state.playerRotY), 0, Math.cos(state.playerRotY));
    const playerRight = new THREE.Vector3(Math.cos(state.playerRotY), 0, -Math.sin(state.playerRotY));
    const bossCenter = state.bossPos.clone().add(new THREE.Vector3(0, 1.85, 0));

    // 两仪护体自动截击魔弹反刺
    if (f === 0) {
      for (let p = 0; p < bossProjectiles.length; p++) {
        const proj = bossProjectiles[p];
        if (!proj.intercepted && proj.pos.distanceTo(state.playerPos) < 6.0) {
          proj.intercepted = true;
          const guardIdx = (p * 5) % SWORD_COUNT;
          swordStates[guardIdx].state = 'intercept';
          swordStates[guardIdx].diveTimer = 0;
          spawnParticles(proj.pos, 0x5ce6df, 12, 5.8, 0.14);
          spawnFloatText(proj.pos, '剑阵截击反刺！', '#5ce6df', 1.05);
          audio.playSwordChime(guardIdx);
          scene.remove(proj.mesh);
          bossProjectiles.splice(p, 1);
          p--;
          damageBoss(85, 0.85, { hitstopFrames: 0, sparkColor: 0x5ce6df, sparkCount: 6, silentFloat: true, silentHitAnim: true });
        }
      }
    }

    for (let i = 0; i < SWORD_COUNT; i++) {
      const s = swordStates[i];
      let scaleBoost = state.titanTimer > 0 ? 1.34 : 1.12;

      if (s.state === 'chase') {
        s.diveTimer += dt;
        if (s.diveTimer >= s.diveDelay) {
          tmpTarget.copy(bossCenter);
          s.pos.lerp(tmpTarget, 1 - Math.exp(-15 * dt));
          dummyObj.position.copy(s.pos);
          dummyObj.lookAt(tmpTarget);
          tmpColor.setHex(s.chaseColor || 0xffe066);
          scaleBoost = 1.28;
          if (!s.hitDone && s.pos.distanceTo(tmpTarget) < 1.15) {
            s.hitDone = true;
            damageBoss(92, 1.35, {
              hitstopFrames: 2,
              burstId: s.burstId,
              label: '联动追击剑',
              chime: true,
              chimeStep: i % 6,
              sparkColor: s.chaseColor || 0xffe066,
              sparkCount: 6,
              silentFloat: i % 2 !== 0,
              silentHitAnim: true,
            });
            s.state = 'orbit';
          }
        } else {
          dummyObj.position.copy(s.pos);
          dummyObj.lookAt(bossCenter);
          tmpColor.setHex(s.chaseColor || 0xffe066);
        }
      } else if (s.state === 'intercept') {
        s.diveTimer += dt;
        s.pos.lerp(bossCenter, 1 - Math.exp(-14 * dt));
        dummyObj.position.copy(s.pos);
        dummyObj.lookAt(bossCenter);
        tmpColor.setHex(0x88fff6);
        if (s.diveTimer > 0.34) s.state = 'orbit';
      } else if (f === 0) {
        // 两仪护体阵：内外两圈悬于仙尊身后，剑尖齐指魔尊
        const isOuter = i >= 16;
        const ringIdx = isOuter ? (i - 16) : i;
        const ringTotal = isOuter ? 20 : 16;
        const spin = isOuter ? t * 1.35 : -t * 1.95;
        const angle = (ringIdx / ringTotal) * Math.PI * 2 + spin;
        const radius = (isOuter ? 2.45 : 1.58) * (state.titanTimer > 0 ? 1.7 : 1.0);

        const baseCenter = state.playerPos.clone()
          .addScaledVector(playerForward, -1.05 * (state.titanScale / 1.05))
          .add(new THREE.Vector3(0, 1.95 * (state.titanScale / 1.05), 0));

        const desired = baseCenter
          .addScaledVector(playerRight, Math.cos(angle) * radius)
          .add(new THREE.Vector3(0, Math.sin(angle) * radius * 0.72, 0))
          .addScaledVector(playerForward, Math.sin(angle * 2) * 0.24);

        s.pos.lerp(desired, 1 - Math.exp(-11 * dt));
        dummyObj.position.copy(s.pos);
        dummyObj.lookAt(bossCenter);
        tmpColor.setHex(isOuter ? 0x5ce6df : 0xf5cc66);
      } else if (f === 1) {
        // 诛仙剑雨阵：高空结金色剑阵暴雨倾泻（首剑 2f、余 35 剑 0f）
        s.diveTimer += dt;
        const ringA = (i / SWORD_COUNT) * Math.PI * 2 + t * 0.85;
        const ringR = 1.5 + (i % 3) * 1.05;
        const skySpot = new THREE.Vector3(
          state.bossPos.x + Math.cos(ringA) * ringR,
          6.4 + Math.sin(t * 4 + i) * 0.22,
          state.bossPos.z + Math.sin(ringA) * ringR
        );

        if (s.state === 'rain_rise') {
          s.pos.lerp(skySpot, 1 - Math.exp(-10 * dt));
          dummyObj.position.copy(s.pos);
          dummyObj.lookAt(bossCenter);
          tmpColor.setHex(0xffda6b);
          if (s.diveTimer >= s.diveDelay) {
            s.state = 'rain_dive';
            s.hitDone = false;
            s.targetPos.set(
              state.bossPos.x + Math.cos(ringA) * 0.78,
              0.32,
              state.bossPos.z + Math.sin(ringA) * 0.78
            );
          }
        } else {
          const toGround = s.targetPos.clone().sub(s.pos);
          const dist = toGround.length();
          const stepDist = 24.0 * dt;
          if (dist <= stepDist || s.pos.y <= 0.48) {
            if (!s.hitDone) {
              s.hitDone = true;
              damageBoss(42, 1.15, {
                hitstopFrames: 2,
                burstId: s.burstId,
                label: '万剑归宗首剑',
                trauma: i === 0 ? 0.3 : 0.012,
                knockback: 0.06,
                chime: i % 2 === 0,
                chimeStep: Math.floor(i / 2) % PENTATONIC.length,
                sparkColor: 0xffdc70,
                sparkCount: i % 3 === 0 ? 4 : 2,
                silentFloat: i % 4 !== 0,
                silentHitAnim: i > 0,
                floatColor: '#ffe07a',
              });
            }
            if (s.diveTimer > s.diveDelay + 0.62) {
              s.state = 'rain_rise';
              s.diveTimer = 0;
              s.diveDelay = 0.2 + (i % 12) * 0.042;
              if (i === 0) state.burstSerial++;
              s.burstId = `rain-${state.burstSerial}`;
              s.pos.copy(skySpot);
            }
          } else {
            s.pos.addScaledVector(toGround.normalize(), stepDist);
          }
          dummyObj.position.copy(s.pos);
          dummyObj.lookAt(s.targetPos);
          tmpColor.setHex(0xfff0a3);
          scaleBoost = 1.15;
        }
      } else {
        // 锁妖绞杀阵：双螺旋剑流高速围猎
        const strand = i % 2;
        const phase = (i / SWORD_COUNT) * Math.PI * 2 + t * (4.5 + strand * 0.55) + strand * Math.PI;
        const r = 2.35 + Math.sin(t * 5 + i) * 0.5;
        const y = 0.68 + ((i * 0.21 + t * 2.3) % 3.4);
        const desired = new THREE.Vector3(
          state.bossPos.x + Math.cos(phase) * r,
          y,
          state.bossPos.z + Math.sin(phase) * r
        );
        const tangent = new THREE.Vector3(-Math.sin(phase), 0.22, Math.cos(phase)).normalize();
        s.pos.lerp(desired, 1 - Math.exp(-14 * dt));
        dummyObj.position.copy(s.pos);
        dummyObj.lookAt(s.pos.clone().add(tangent));
        tmpColor.setHex(strand === 0 ? 0x69f2ff : 0xc494ff);

        if (Math.floor((t + i * 0.09) * 3.0) !== Math.floor((t - dt + i * 0.09) * 3.0) && i % 6 === 0) {
          damageBoss(36, 1.25, {
            hitstopFrames: 0,
            chime: true,
            chimeStep: Math.floor(t * 5) % PENTATONIC.length,
            sparkColor: 0x7ef8ff,
            sparkCount: 3,
            silentFloat: i !== 0,
            silentHitAnim: true,
            floatColor: '#9ceeff',
          });
        }
      }

      if (state.titanTimer > 0) tmpColor.lerp(cGold, 0.52);

      dummyObj.scale.setScalar(scaleBoost);
      dummyObj.updateMatrix();
      swordInstanced.setMatrixAt(i, dummyObj.matrix);
      swordInstanced.setColorAt(i, tmpColor);

      dummyObj.scale.set(scaleBoost, scaleBoost, scaleBoost * (f === 1 && s.state === 'rain_dive' ? 1.65 : 1.05));
      dummyObj.updateMatrix();
      swordTrailInstanced.setMatrixAt(i, dummyObj.matrix);
      swordTrailInstanced.setColorAt(i, tmpColor);
    }

    swordInstanced.instanceMatrix.needsUpdate = true;
    if (swordInstanced.instanceColor) swordInstanced.instanceColor.needsUpdate = true;
    swordTrailInstanced.instanceMatrix.needsUpdate = true;
    if (swordTrailInstanced.instanceColor) swordTrailInstanced.instanceColor.needsUpdate = true;
  }

  // -------------------- 一镜到底 5.5 秒 Capcom 魔剑士演武剧本（零 pos.set 瞬移！） --------------------
  // 两仪护体双手结印掐诀 ➔ 近身 Sword_Light_A/B 连斩接 _Rec ➔ 诛仙剑雨 + 番天印破盾
  // ➔ Dodge_Left / BackFlip 缩地成寸金色法身残影破威压 ➔ MonsterTransformation 暴涨 2.6× 接 Sword_GroundPound 劈劫雷
  const SCRIPT_EVENTS = [
    {
      t: 0.06,
      run: () => {
        triggerCastArray();
        triggerNinePalaceArray();
      },
    },
    {
      t: 0.72,
      run: () => {
        // 近身灵剑轻连斩第 1 式（Sword_Light_A）
        triggerSlash();
      },
    },
    {
      t: 1.08,
      run: () => {
        // C2 惯性取消接轻连斩第 2 式（Sword_Light_B ➔ 自动衔接 Sword_Light_B_Rec 卸力收剑）
        triggerSlash();
      },
    },
    {
      t: 1.78,
      run: () => {
        // 切换 36 柄真 3D 飞剑「诛仙剑雨阵」倾泻
        setFormation(1);
      },
    },
    {
      t: 2.08,
      run: () => {
        // 双手结印祭出本命法宝番天印轰碎灵罡盾（7f 活体顿帧 + 6 剑追击）
        triggerPantianSeal();
      },
    },
    {
      t: 2.74,
      run: () => {
        // 魔尊反扑释放化神威压紫环（双手施法 Spell_Double_Shoot_Loop）
        bossFighter.setTwoHandMode('off', 14);
        bossFighter.runner.play('Spell_Double_Shoot_Loop', { fade: 0.08, loop: false, clamp: true, timeScale: 1.15, forceRestart: true });
        state.bossActionTimer = 0.55;
        state.pressureActive = true;
        state.pressureRadius = Math.max(1.8, state.playerPos.distanceTo(state.bossPos) - 1.1);
        state.pressureHitChecked = false;
        bossDecor.pressureWave.position.set(state.bossPos.x, 0.22, state.bossPos.z);
        bossDecor.pressureWall.position.set(state.bossPos.x, 0.6, state.bossPos.z);
      },
    },
    {
      t: 2.86,
      run: () => {
        // 真 Dodge_Left 缩地成寸（Root Motion 真实侧闪 + 3 尊金色法身残影破除威压！）
        triggerDodge('Dodge_Left');
      },
    },
    {
      t: 3.50,
      run: () => {
        // 开启终极神通法天象地（真 MonsterTransformation 咆哮升格暴涨至 2.6× 紫金巨神 + 天劫紫雷）
        triggerTitanMode();
      },
    },
    {
      t: 4.38,
      run: () => {
        // 2.6× 紫金巨神双手挥出真 Sword_GroundPound（heavy_arc）一剑劈碎九霄紫电劫雷！
        triggerSlash();
      },
    },
    {
      t: 4.88,
      run: () => {
        setFormation(2);
      },
    },
  ];

  function updateAutoScript(dt) {
    state.scriptTime += dt;
    while (state.scriptCursor < SCRIPT_EVENTS.length && state.scriptTime >= SCRIPT_EVENTS[state.scriptCursor].t) {
      SCRIPT_EVENTS[state.scriptCursor].run();
      state.scriptCursor++;
    }
    if (state.scriptTime >= AUTOSCENE_LOOP_SEC) {
      resetBattle(true);
    }
  }

  // -------------------- 主仿真步进（Capcom 6 支柱全接入 + 逐帧零瞬移保护） --------------------
  function clampStepDisplacement(prevPos, currPos, maxStep) {
    const dx = currPos.x - prevPos.x;
    const dz = currPos.z - prevPos.z;
    const d = Math.hypot(dx, dz);
    if (d > maxStep && d > 1e-6) {
      const ratio = maxStep / d;
      currPos.x = prevPos.x + dx * ratio;
      currPos.z = prevPos.z + dz * ratio;
      return maxStep;
    }
    return d;
  }

  function pickFocusWalkClip(mx, mz, facingYaw) {
    const fx = Math.sin(facingYaw);
    const fz = Math.cos(facingYaw);
    const rx = Math.cos(facingYaw);
    const rz = -Math.sin(facingYaw);
    const fwdDot = mx * fx + mz * fz;
    const sideDot = mx * rx + mz * rz;
    if (Math.abs(fwdDot) >= Math.abs(sideDot)) {
      return fwdDot >= 0 ? 'Walk_Loop' : 'Walk_Bwd_Loop';
    }
    return sideDot >= 0 ? 'Walk_R_Loop' : 'Walk_L_Loop';
  }

  function stepSimulation(rawDt) {
    const dtClamped = clamp(rawDt, 0.001, 0.05);
    const realSimDt = feedback.stepRealTime(dtClamped);
    const hitstopNow = feedback.hitstopRemaining > 0;
    const simDt = realSimDt * state.slowMoScale;

    state.playerPrevPos.copy(state.playerPos);
    state.bossPrevPos.copy(state.bossPos);

    // 同步骨骼顶点级活体顿帧（attacker 48Hz / victim 55Hz）
    playerFighter.runner.setHitstop(hitstopNow, { role: 'attacker', hitDir: state.lastHitDir });
    bossFighter.runner.setHitstop(hitstopNow, { role: 'victim', hitDir: state.lastHitDir });

    if (bannerTimer > 0) {
      bannerTimer -= dtClamped;
      if (bannerTimer <= 0) centerBannerEl.classList.remove('show');
    }

    // 120ms 输入缓冲消费
    if (simDt > 0 && !state.autoPlay) {
      const buffered = feedback.consumeBuffered((act) => {
        if (act === 'slash') return state.slashCooldown <= 0;
        if (act === 'dodge') return state.dodgeCooldown <= 0;
        if (act === 'seal') return !state.sealActive;
        return true;
      });
      if (buffered) {
        if (buffered.action === 'cast') triggerCastArray();
        else if (buffered.action === 'slash') triggerSlash();
        else if (buffered.action === 'dodge') triggerDodge();
        else if (buffered.action === 'seal') triggerPantianSeal();
        else if (buffered.action === 'array') triggerNinePalaceArray();
        else if (buffered.action === 'titan') triggerTitanMode();
      }
    }

    // 推进真实骨骼动画混合器并获取本帧归一化进度用于 Root Motion 采样
    const pAnim = playerFighter.runner.update(dtClamped);
    const bAnim = bossFighter.runner.update(dtClamped);

    let loopJustReset = false;
    if (simDt > 0) {
      const prevScriptTime = state.scriptTime;
      state.simTime += simDt;
      if (state.autoPlay) {
        updateAutoScript(simDt);
        if (state.scriptTime < prevScriptTime) loopJustReset = true;
      }

      if (!loopJustReset) {
        // 支柱 4：采样真实动捕 Root Motion 步幅（驱动出招、Dodge_Left/Right、受击击退真实蹬地步幅！）
        const pRm = sampleRootMotionDelta(
          assets.rootMotion,
          pAnim.currentName,
          pAnim.prevNormalizedTime,
          pAnim.normalizedTime,
          state.playerRotY
        );
        const pRmScale = state.titanScale > 1.3 ? 1.15 : 1.05;
        const pRmMag = Math.hypot(pRm.dx, pRm.dz) * pRmScale;
        if (pRmMag > 1e-5 && (state.playerAction === 'dodge' || state.playerAction === 'slash' || state.playerAction === 'titan_cleave')) {
          state.playerPos.x += pRm.dx * pRmScale;
          state.playerPos.z += pRm.dz * pRmScale;
          state.rootMotionUsed += pRmMag;
        }

        const bRm = sampleRootMotionDelta(
          assets.rootMotion,
          bAnim.currentName,
          bAnim.prevNormalizedTime,
          bAnim.normalizedTime,
          state.bossRotY
        );
        const bRmMag = Math.hypot(bRm.dx, bRm.dz);
        if (bRmMag > 1e-5 && (bAnim.currentName === 'Hit_Knockback' || bAnim.currentName === 'Sword_Heavy_A')) {
          state.bossPos.x += bRm.dx * 0.72;
          state.bossPos.z += bRm.dz * 0.72;
          state.rootMotionUsed += bRmMag * 0.72;
        }

        state.slashCooldown = Math.max(0, state.slashCooldown - simDt);
        state.dodgeCooldown = Math.max(0, state.dodgeCooldown - simDt);
        state.daoDoubleTimer = Math.max(0, state.daoDoubleTimer - simDt);
        state.bossPressureBrokenTimer = Math.max(0, state.bossPressureBrokenTimer - simDt);
        state.playerQi = clamp(state.playerQi + (state.arrayTimer > 0 ? 15 : 5.5) * simDt, 0, 100);

        // 法天象地 2.6× 平滑变身
        if (state.titanTimer > 0) {
          state.titanTimer = Math.max(0, state.titanTimer - simDt);
          state.titanScale = damp(state.titanScale, 2.6, 4.6, simDt);
        } else {
          state.titanScale = damp(state.titanScale, 1.05, 5.0, simDt);
        }

        // 平滑前踏步速衰减
        if (state.slashLungeVel.lengthSq() > 1e-4) {
          state.playerPos.addScaledVector(state.slashLungeVel, simDt);
          state.slashLungeVel.multiplyScalar(Math.exp(-8.5 * simDt));
        }

        // 动作保底回收（playStrikeWithRecovery 会在 _Rec 播完自动回 Sword_Idle，此处兜底单段剪辑如 Dodge/MonsterTransformation）
        if (state.playerActionTimer > 0) {
          state.playerActionTimer -= simDt;
          if (state.playerActionTimer <= 0 && !playerFighter.runner._recoveryChain) {
            state.playerAction = 'idle';
            playerTrail.setActive(false);
            setPlayerTwoHand('off', 12);
            playerFighter.runner.play('Sword_Idle', { fade: 0.14, loop: true });
          }
        }

        // 玩家移动、四向集中模式走位 & 缩地成寸多段金色法身残影烘焙
        let moving = false;
        let desiredWalkClip = 'Walk_Loop';
        if (state.dodgeTimer > 0) {
          state.dodgeTimer = Math.max(0, state.dodgeTimer - simDt);
          state.dodgeGhostTick += simDt;
          if (state.dodgeExtraVel.lengthSq() > 1e-4) {
            state.playerPos.addScaledVector(state.dodgeExtraVel, simDt);
            state.dodgeExtraVel.multiplyScalar(Math.exp(-4.0 * simDt));
          }
          if (state.dodgeGhostTick >= 0.12) {
            state.dodgeGhostTick = 0;
            ghostPool.spawn(playerFighter, { color: 0xffb01f, opacity: 0.52, duration: 1.05 });
          }
        } else if (!state.autoPlay) {
          let mx = 0;
          let mz = 0;
          if (keys.KeyW || keys.ArrowUp) mz -= 1;
          if (keys.KeyS || keys.ArrowDown) mz += 1;
          if (keys.KeyA || keys.ArrowLeft) mx -= 1;
          if (keys.KeyD || keys.ArrowRight) mx += 1;
          if (mx !== 0 || mz !== 0) {
            moving = true;
            const len = Math.hypot(mx, mz);
            const spd = state.bossPressureBrokenTimer > 0 ? 5.6 : 4.6;
            const nx = mx / len;
            const nz = mz / len;
            state.playerPos.x += nx * spd * simDt;
            state.playerPos.z += nz * spd * simDt;
            // 集中模式面向魔尊 + 四向真实步法切换
            faceBoss();
            desiredWalkClip = pickFocusWalkClip(nx, nz, state.playerRotY);
          }
        } else {
          // autoscene 一镜到底柔和步法控制对决距离（零瞬移，单帧位移平顺）
          const distNow = state.playerPos.distanceTo(state.bossPos);
          const wantDist = (state.scriptTime >= 0.55 && state.scriptTime < 1.55) ? 2.85 : 4.6;
          if (state.playerAction === 'idle' && Math.abs(distNow - wantDist) > 0.35) {
            const dir = state.bossPos.clone().sub(state.playerPos).setY(0).normalize();
            const sign = distNow > wantDist ? 1 : -1;
            const stepSpd = 2.6;
            state.playerPos.addScaledVector(dir, sign * stepSpd * simDt);
            moving = true;
            desiredWalkClip = sign > 0 ? 'Walk_Loop' : 'Walk_Bwd_Loop';
          }
          const toBossYaw = Math.atan2(state.bossPos.x - state.playerPos.x, state.bossPos.z - state.playerPos.z);
          state.playerRotY = lerp(state.playerRotY, toBossYaw, Math.min(1, simDt * 8));
        }

        if ((state.playerAction === 'idle' || state.playerAction === 'move') && moving) {
          state.playerAction = 'move';
          if (state.playerMoveClip !== desiredWalkClip) {
            state.playerMoveClip = desiredWalkClip;
            playerFighter.runner.play(desiredWalkClip, { fade: 0.12, loop: true });
          }
        } else if (state.playerAction === 'move' && !moving) {
          state.playerAction = 'idle';
          state.playerMoveClip = 'Sword_Idle';
          playerFighter.runner.play('Sword_Idle', { fade: 0.14, loop: true });
        }

        const pDist = Math.hypot(state.playerPos.x, state.playerPos.z);
        if (pDist > ARENA_RADIUS - 1.1) {
          state.playerPos.multiplyScalar((ARENA_RADIUS - 1.1) / pDist);
        }

        // 魔尊动作回落与自由 AI
        if (state.bossActionTimer > 0) {
          state.bossActionTimer -= simDt;
          if (state.bossActionTimer <= 0 && !bossFighter.runner._recoveryChain) {
            bossFighter.setTwoHandMode('pommel', 12);
            bossFighter.runner.play('Sword_Idle', { fade: 0.16, loop: true });
          }
        }
        if (state.bossAttackTrailTimer > 0) {
          state.bossAttackTrailTimer -= simDt;
          bossTrail.setActive(true, 0xa84dff, 0xffd1f0);
        } else {
          bossTrail.setActive(false);
        }

        const inArray = state.arrayTimer > 0 && state.bossPos.distanceTo(state.arrayPos) < 4.2;
        const bossSlow = inArray ? 0.55 : 1.0;
        state.bossPos.addScaledVector(state.bossKnockback, simDt * 2.8);
        state.bossKnockback.multiplyScalar(Math.exp(-8.0 * simDt));
        const bDist = Math.hypot(state.bossPos.x, state.bossPos.z);
        if (bDist > ARENA_RADIUS - 1.6) {
          state.bossPos.multiplyScalar((ARENA_RADIUS - 1.6) / bDist);
        }
        state.bossRotY = Math.atan2(state.playerPos.x - state.bossPos.x, state.playerPos.z - state.bossPos.z);
        state.bossHpLag = damp(state.bossHpLag, state.bossHp, 3.5, simDt);

        if (state.bossShield <= 0) {
          state.bossShieldRegenDelay -= simDt;
          if (state.bossShieldRegenDelay <= 0 && !state.autoPlay) {
            state.bossShield = state.bossMaxShield;
            pushLog('幽冥魔尊重新凝结紫金灵罡护盾！', 'violet');
          }
        }

        if (!state.autoPlay) {
          state.bossAiTimer -= simDt * bossSlow;
          if (state.bossAiTimer <= 0) {
            state.bossAiTimer = 3.1;
            const roll = Math.floor(state.simTime) % 3;
            if (roll === 0) {
              bossFighter.setTwoHandMode('off', 14);
              bossFighter.runner.play('Spell_Double_Shoot_Loop', { fade: 0.08, loop: false, clamp: true, timeScale: 1.15, forceRestart: true });
              state.bossActionTimer = 0.65;
              state.pressureActive = true;
              state.pressureRadius = 1.6;
              state.pressureHitChecked = false;
              bossDecor.pressureWave.position.set(state.bossPos.x, 0.22, state.bossPos.z);
              bossDecor.pressureWall.position.set(state.bossPos.x, 0.6, state.bossPos.z);
              pushLog('幽冥魔尊释放化神威压紫环！按 Space 缩地成寸可完美破除！', 'violet');
            } else if (roll === 1) {
              bossFighter.setTwoHandMode('off', 14);
              bossFighter.runner.play('Spell_Double_Enter', { fade: 0.08, loop: false, clamp: true, timeScale: 1.2, forceRestart: true });
              state.bossActionTimer = 0.68;
              for (let k = 0; k < 2; k++) {
                spawnThunderBolt(
                  state.playerPos.x + (k === 0 ? 0.5 : -1.8),
                  state.playerPos.z + (k === 0 ? -0.4 : 1.5),
                  0.65 + k * 0.22
                );
              }
              pushLog('幽冥魔尊召引九霄紫电劫雷！', 'violet');
            } else {
              bossFighter.setTwoHandMode('pommel', 14);
              bossFighter.runner.playStrikeWithRecovery('Sword_Heavy_A', 'Sword_Heavy_A_Rec', {
                fade: 0.09,
                recFade: 0.10,
                idleClip: 'Sword_Idle',
                timeScale: 1.05,
                weightProfile: 'heavy_arc',
              });
              state.bossActionTimer = 0.95;
              state.bossAttackTrailTimer = 0.45;
              const origin = state.bossPos.clone().add(new THREE.Vector3(0, 2.2, 0));
              spawnBossProjectile(origin, state.playerPos.clone().add(new THREE.Vector3(0, 1.3, 0)));
            }
          }
        }

        // 单帧最大位移硬保护（杜绝任何瞬移跳变，严格 < 0.45m！）
        const pStep = clampStepDisplacement(state.playerPrevPos, state.playerPos, 0.30);
        const bStep = clampStepDisplacement(state.bossPrevPos, state.bossPos, 0.30);
        state.maxFrameStep = Math.max(state.maxFrameStep, pStep, bStep);

        // 支柱 5：集中模式上半身锁敌 + 加减速重心倾侧
        const pvx = (state.playerPos.x - state.playerPrevPos.x) / Math.max(simDt, 0.004);
        const pvz = (state.playerPos.z - state.playerPrevPos.z) / Math.max(simDt, 0.004);
        const bvx = (state.bossPos.x - state.bossPrevPos.x) / Math.max(simDt, 0.004);
        const bvz = (state.bossPos.z - state.bossPrevPos.z) / Math.max(simDt, 0.004);
        playerFighter.applyMomentumLean(pvx, pvz, simDt);
        bossFighter.applyMomentumLean(bvx, bvz, simDt);
        playerFighter.setFocusTarget(state.bossPos.clone().add(new THREE.Vector3(0, 1.5, 0)), 0.58);
        bossFighter.setFocusTarget(state.playerPos.clone().add(new THREE.Vector3(0, 1.4, 0)), 0.52);

        // 威压波更新
        if (state.pressureActive) {
          state.pressureRadius += 7.0 * simDt * bossSlow;
          bossDecor.pressureWave.scale.setScalar(state.pressureRadius);
          bossDecor.pressureWall.scale.set(state.pressureRadius, 1, state.pressureRadius);
          const fade = clamp(1 - state.pressureRadius / state.pressureMaxRadius, 0, 1);
          bossDecor.pressureWaveMat.opacity = fade * 0.85;
          bossDecor.pressureWallMat.opacity = fade * 0.36;

          const dToPlayer = state.playerPos.distanceTo(state.bossPos);
          if (!state.pressureHitChecked && Math.abs(state.pressureRadius - dToPlayer) < 0.7 && state.dodgeTimer <= 0 && !state.autoPlay) {
            state.pressureHitChecked = true;
            state.playerHp = Math.max(200, state.playerHp - 55);
            feedback.addTrauma(0.28);
            spawnFloatText(state.playerPos.clone().add(new THREE.Vector3(0, 2.1, 0)), '威压震荡 -55', '#ff7b93', 1.05);
          }
          if (state.pressureRadius >= state.pressureMaxRadius) {
            state.pressureActive = false;
            bossDecor.pressureWaveMat.opacity = 0;
            bossDecor.pressureWallMat.opacity = 0;
          }
        }

        // 番天印下落与镇压
        if (state.sealActive) {
          state.sealTimer += simDt;
          if (state.sealPhase === 'rise') {
            const p = clamp(state.sealTimer / 0.24, 0, 1);
            state.sealPos.set(state.bossPos.x, lerp(7.0, 5.2, p), state.bossPos.z);
            sealGroup.position.copy(state.sealPos);
            sealGroup.scale.setScalar(lerp(0.6, 1.15, p));
            sealGroup.rotation.y = state.simTime * 1.4;
            if (p >= 1) {
              state.sealPhase = 'slam';
              state.sealTimer = 0;
            }
          } else if (state.sealPhase === 'slam') {
            const p = clamp(state.sealTimer / 0.13, 0, 1);
            state.sealPos.set(state.bossPos.x, lerp(5.2, 1.35, p * p), state.bossPos.z);
            sealGroup.position.copy(state.sealPos);
            sealGroup.scale.setScalar(1.22);
            if (p >= 1) {
              state.sealPhase = 'fade';
              state.sealTimer = 0;
              state.sealShockTimer = 0.65;
              sealShockRing.position.set(state.bossPos.x, 0.16, state.bossPos.z);
              audio.playSealImpact();
              feedback.triggerEdgeFlash(true, 0.38);
              damageBoss(720, 2.2, {
                hitstopFrames: 7,
                label: '番天印镇压',
                heavyHit: true,
                trauma: 0.68,
                knockback: 1.6,
                crit: true,
                floatColor: '#ffe066',
                sparkColor: 0xffd15c,
                sparkCount: 22,
              });
              triggerSixSwordFollowUp(0xffe066, '番天印词条联动');
            }
          } else {
            const p = clamp(state.sealTimer / 0.58, 0, 1);
            sealGroup.position.y = 1.35 + p * 0.85;
            sealSideMat.opacity = (1 - p) * 0.88;
            sealBotMat.opacity = (1 - p) * 0.92;
            if (p >= 1) {
              state.sealActive = false;
              sealGroup.visible = false;
              sealSideMat.opacity = 0.92;
              sealBotMat.opacity = 0.96;
            }
          }
        }

        if (state.sealShockTimer > 0) {
          state.sealShockTimer = Math.max(0, state.sealShockTimer - simDt);
          const p = 1 - state.sealShockTimer / 0.65;
          sealShockRing.scale.setScalar(1 + p * 5.0);
          sealShockRing.material.opacity = (1 - p) * 0.9;
        } else {
          sealShockRing.material.opacity = 0;
        }

        // 九宫困仙阵
        if (state.arrayTimer > 0) {
          state.arrayTimer = Math.max(0, state.arrayTimer - simDt);
          ninePalaceDisc.rotation.z = state.simTime * 0.65;
          ninePalaceWall.rotation.y = -state.simTime * 0.9;
          const fade = clamp(state.arrayTimer / 0.8, 0, 1);
          ninePalaceDisc.material.opacity = 0.88 * fade;
          ninePalaceWall.material.opacity = 0.24 * fade;
          if (state.arrayTimer <= 0) ninePalaceGroup.visible = false;
        }

        // 九霄紫电劫雷柱
        let activeThunderGlow = 0;
        for (let i = thunderBolts.length - 1; i >= 0; i--) {
          const b = thunderBolts[i];
          b.timer += simDt;
          b.warnRing.rotation.z = state.simTime * 3.5;

          if (!b.struck && b.timer >= b.warnDur) {
            b.struck = true;
            if (!b.cleaved) {
              b.boltGroup.visible = true;
              audio.playThunder(false);
              feedback.triggerEdgeFlash(false, 0.5);
              feedback.addTrauma(0.36);
              spawnParticles(new THREE.Vector3(b.x, 0.6, b.z), 0xc97cff, 16, 7.0, 0.16);
            }
          }

          if (b.struck && !b.cleaved) {
            const strikeProgress = (b.timer - b.warnDur) / b.strikeDur;
            activeThunderGlow = Math.max(activeThunderGlow, (1 - strikeProgress) * 3.2);
            b.impactRing.scale.setScalar(1 + strikeProgress * 3.6);
            b.impactRing.material.opacity = Math.max(0, (1 - strikeProgress) * 0.95);
            for (let k = 0; k < b.zigLines.length; k++) {
              b.zigLines[k].rotation.y += simDt * (18 + k * 7);
            }
            if (strikeProgress >= 1) {
              scene.remove(b.group);
              thunderBolts.splice(i, 1);
            }
          } else if (b.cleaved && b.timer > b.warnDur + 0.25) {
            scene.remove(b.group);
            thunderBolts.splice(i, 1);
          }
        }
        thunderPointLight.intensity = damp(thunderPointLight.intensity, activeThunderGlow, 10, simDt);

        // 魔弹与空间涟漪
        for (let i = bossProjectiles.length - 1; i >= 0; i--) {
          const p = bossProjectiles[i];
          p.life -= simDt;
          p.pos.addScaledVector(p.vel, simDt);
          p.mesh.position.copy(p.pos);
          p.mesh.rotation.x += simDt * 8;
          p.mesh.rotation.y += simDt * 6;
          if (p.life <= 0 || p.pos.distanceTo(state.playerPos) < 1.1) {
            scene.remove(p.mesh);
            bossProjectiles.splice(i, 1);
          }
        }

        for (let i = dodgeRipples.length - 1; i >= 0; i--) {
          const r = dodgeRipples[i];
          r.life -= simDt;
          const ratio = clamp(r.life / r.maxLife, 0, 1);
          r.mesh.scale.setScalar(1 + (1 - ratio) * 2.5);
          r.mat.opacity = ratio * 0.85;
          if (r.life <= 0) {
            scene.remove(r.mesh);
            r.mesh.geometry.dispose();
            r.mat.dispose();
            dodgeRipples.splice(i, 1);
          }
        }

        for (let i = burstParticles.length - 1; i >= 0; i--) {
          const pt = burstParticles[i];
          pt.life -= simDt;
          pt.vel.y -= 11.5 * simDt;
          pt.mesh.position.addScaledVector(pt.vel, simDt);
          pt.mesh.rotation.x += pt.rotSpeed * simDt;
          pt.mesh.rotation.y += pt.rotSpeed * 0.8 * simDt;
          pt.mat.opacity = clamp(pt.life / 0.35, 0, 1);
          if (pt.life <= 0) {
            scene.remove(pt.mesh);
            burstParticles.splice(i, 1);
          }
        }

        // 更新 36 柄真 3D 飞剑与真蒙皮金色法身残影池
        updateFlyingSwords(simDt);
        ghostPool.update(simDt);

        // 环境动画
        outerRuneRing.rotation.z = state.simTime * 0.16;
        innerJadeRing.rotation.z = -state.simTime * 0.24;
        for (const pf of pillarFlames) {
          pf.mesh.position.y = pf.baseY + Math.sin(state.simTime * 2.6 + pf.phase) * 0.12;
          pf.mesh.rotation.y = state.simTime * 1.8 + pf.phase;
        }
        for (const fr of floatingRocks) {
          fr.mesh.position.y = fr.baseY + Math.sin(state.simTime * fr.speed + fr.phase) * 0.38;
          fr.mesh.rotation.y += simDt * 0.1;
        }
        for (const cl of cloudLayers) cl.mesh.rotation.z += cl.rotSpeed * simDt;
        cloudRingGroup.rotation.y = state.simTime * 0.032;
        qiParticles.rotation.y = state.simTime * 0.05;
        thunderPoolGroup.rotation.y = state.simTime * (state.titanTimer > 0 || thunderBolts.length > 0 ? 1.8 : 0.42);
        vortexOuter.material.opacity = state.titanTimer > 0 || thunderBolts.length > 0 ? 0.78 : 0.36;

        // 仙尊空间坐标、法天象地缩放与装饰动态
        playerFighter.root.position.copy(state.playerPos);
        playerFighter.root.rotation.y = state.playerRotY;
        playerFighter.setScale(state.titanScale);
        const isTitanVisual = state.titanScale > 1.25;
        playerDecor.titanGroup.visible = isTitanVisual;
        playerDecor.backHaloGroup.visible = !isTitanVisual;
        playerDecor.backRingInner.rotation.z = state.simTime * 1.1;
        playerDecor.backRingOuter.rotation.z = -state.simTime * 1.6;
        playerDecor.ribbonL.rotation.x = 0.28 + Math.sin(state.simTime * 4.8) * 0.16;
        playerDecor.ribbonR.rotation.x = 0.28 + Math.cos(state.simTime * 4.8) * 0.16;
        playerDecor.footRing.rotation.z = state.simTime * 2.1;
        if (isTitanVisual) {
          playerDecor.titanRing1.rotation.z = state.simTime * 1.3;
          playerDecor.titanRing2.rotation.z = -state.simTime * 1.8;
          playerDecor.titanSpokes.rotation.z = state.simTime * 0.85;
          playerFighter.setRimFlash(0xffb830, 0.35);
        } else {
          playerFighter.setRimFlash(0x000000, 0);
        }

        goldenAuraLight.position.set(state.playerPos.x, 2.2 * state.titanScale, state.playerPos.z);
        goldenAuraLight.intensity = isTitanVisual ? 3.1 : 1.25;

        // 魔尊空间坐标、魔轮与灵罡护盾
        bossFighter.root.position.copy(state.bossPos);
        bossFighter.root.rotation.y = state.bossRotY;
        bossDecor.demonWheel.rotation.z = state.simTime * 1.15;
        bossDecor.baseHoverRing.rotation.z = -state.simTime * 1.4;
        bossFighter.setRimFlash(0xaa55ff, feedback.bossRimFlash * 1.45);

        const shieldRatio = state.bossShield / state.bossMaxShield;
        bossDecor.shieldGroup.visible = shieldRatio > 0.005;
        if (bossDecor.shieldGroup.visible) {
          bossDecor.shieldGroup.position.set(state.bossPos.x, 1.55, state.bossPos.z);
          bossDecor.shieldSphere.rotation.y = state.simTime * 0.55;
          bossDecor.shieldWire.rotation.y = -state.simTime * 0.72;
          bossDecor.shieldWire.rotation.x = state.simTime * 0.28;
          bossDecor.shieldGroup.scale.setScalar(1 + feedback.shieldFlash * 0.07);
          bossDecor.shieldMat.opacity = 0.14 + shieldRatio * 0.20 + feedback.shieldFlash * 0.25;
          bossDecor.shieldWireMat.opacity = 0.24 + shieldRatio * 0.28 + feedback.shieldFlash * 0.32;
        }
      }
    }

    // 支柱 6：每帧传未冻结 rawDt 驱动 55Hz 活体顿帧受创震颤 + 顿帧不冻 VerletCapeSolver 披风链！
    playerFighter.root.updateMatrixWorld(true);
    bossFighter.root.updateMatrixWorld(true);
    playerFighter.updateVisualDynamics(dtClamped, { active: hitstopNow, role: 'attacker', hitDir: state.lastHitDir });
    bossFighter.updateVisualDynamics(dtClamped, { active: hitstopNow, role: 'victim', hitDir: state.lastHitDir });

    playerTrail.update(hitstopNow ? 0.001 : dtClamped, playerFighter.weaponAnchors);
    bossTrail.update(hitstopNow ? 0.001 : dtClamped, bossFighter.weaponAnchors);

    // ---- 3D 相机（360° 鼠标拖拽环绕 + 法天象地拉远仰视 + 严格仅 Pitch/Yaw 旋转震屏）----
    const isTitanCam = state.titanScale > 1.22;
    const midX = lerp(state.playerPos.x, state.bossPos.x, 0.45);
    const midZ = lerp(state.playerPos.z, state.bossPos.z, 0.45);
    const lookY = isTitanCam ? 2.85 : 1.55;

    const targetYaw = camOrbit.userOverrode ? camOrbit.yaw : (isTitanCam ? -0.18 : 0.14);
    const targetPitch = camOrbit.userOverrode ? camOrbit.pitch : (isTitanCam ? 0.22 : 0.35);
    const targetDist = camOrbit.userOverrode ? camOrbit.dist : (isTitanCam ? 15.2 : 10.6);

    const desiredX = midX + Math.sin(targetYaw) * Math.cos(targetPitch) * targetDist;
    const desiredY = lookY + Math.sin(targetPitch) * targetDist;
    const desiredZ = midZ + Math.cos(targetYaw) * Math.cos(targetPitch) * targetDist;

    camera.position.x = damp(camera.position.x, desiredX, 4.5, dtClamped);
    camera.position.y = damp(camera.position.y, desiredY, 4.5, dtClamped);
    camera.position.z = damp(camera.position.z, desiredZ, 4.5, dtClamped);
    camera.lookAt(midX, lookY, midZ);

    // 通道 3：严格仅 Pitch/Yaw 旋转震屏，严禁平移！
    camera.rotation.x += THREE.MathUtils.degToRad(feedback.shakePitchDeg);
    camera.rotation.y += THREE.MathUtils.degToRad(feedback.shakeYawDeg);

    // 防光敏压暗与紫金边缘辉光
    const dim = feedback.skyDimIntensity;
    sunLight.intensity = 1.55 - dim * 0.46;
    hemiLight.intensity = 0.92 - dim * 0.24;
    edgeGlowEl.style.opacity = feedback.edgeGlowAlpha.toFixed(2);
    edgeGlowEl.classList.toggle('gold-mode', feedback.edgeGlowGold);

    const activeFloats = updateFloatPool(dtClamped);
    updateHudDom(activeFloats);
    renderer.render(scene, camera);
  }

  // -------------------- HUD 与遥测面板同步 --------------------
  function updateHudDom(activeFloats) {
    bossHpFillEl.style.width = `${clamp((state.bossHp / state.bossMaxHp) * 100, 0, 100).toFixed(1)}%`;
    bossHpLagEl.style.width = `${clamp((state.bossHpLag / state.bossMaxHp) * 100, 0, 100).toFixed(1)}%`;
    bossShieldFillEl.style.width = `${clamp((state.bossShield / state.bossMaxShield) * 100, 0, 100).toFixed(1)}%`;
    bossShieldValEl.textContent = `${Math.round(state.bossShield)} / ${state.bossMaxShield}`;

    if (state.bossPressureBrokenTimer > 0) {
      bossPressureTagEl.textContent = `威压已破 · 道心×2 (${state.bossPressureBrokenTimer.toFixed(1)}s)`;
      bossPressureTagEl.className = 'pressure-tag broken';
    } else if (state.pressureActive) {
      bossPressureTagEl.textContent = '⚠ 化神威压扩散 · Space 完美闪避！';
      bossPressureTagEl.className = 'pressure-tag warning';
    } else {
      bossPressureTagEl.textContent = '化神威压 · 运转';
      bossPressureTagEl.className = 'pressure-tag';
    }

    playerHpFillEl.style.width = `${clamp((state.playerHp / state.playerMaxHp) * 100, 0, 100).toFixed(1)}%`;
    playerHpValEl.textContent = `${Math.round(state.playerHp)}`;
    playerQiFillEl.style.width = `${clamp(state.playerQi, 0, 100).toFixed(1)}%`;
    playerQiValEl.textContent = `${Math.round(state.playerQi)}%`;
    playerDaoFillEl.style.width = `${clamp(state.playerDao, 0, 100).toFixed(1)}%`;
    playerDaoValEl.textContent = state.titanTimer > 0 ? '法相!' : `${Math.round(state.playerDao)}%`;

    mSkinnedStatEl.textContent = `SkinnedMesh: ${totalSkinnedMeshes}`;
    mCurrentClipEl.textContent = `${playerFighter.runner.currentName || 'Sword_Idle'} | 魔:${bossFighter.runner.currentName || 'Sword_Idle'}`;
    if (mInertialStatEl) {
      const blends = playerFighter.runner.getInertialStats().blendCount;
      mInertialStatEl.textContent = `${blends}次 · ${state.playerTwoHand}`;
    }
    if (mRootMotionStatEl) {
      mRootMotionStatEl.textContent = `${state.rootMotionUsed.toFixed(2)} m`;
    }

    const budgetMs = feedback.getBudgetUsedMs();
    mHitstopBudgetEl.textContent = `${budgetMs} / ${HITSTOP_BUDGET_MS} ms`;
    hitstopBudgetBarEl.style.width = `${clamp((budgetMs / HITSTOP_BUDGET_MS) * 100, 0, 100).toFixed(1)}%`;
    hitstopRuleTagEl.textContent = state.formation === 1 ? '剑雨: 首剑2f/余35剑0f' : '首剑 2f / 余35剑 0f';
    mCurrentStopEl.textContent = feedback.currentStopLabel;

    const flashRate = feedback.getFlashCount1s();
    mFlashRateEl.textContent = `${flashRate} / ${FLASH_LIMIT_PER_SEC} 次/秒`;
    guardStatusEl.textContent = (budgetMs <= HITSTOP_BUDGET_MS && flashRate <= FLASH_LIMIT_PER_SEC) ? '护栏全绿' : '限流介入';

    const rotMag = Math.hypot(feedback.shakePitchDeg, feedback.shakeYawDeg);
    mShakeRotEl.textContent = `${rotMag.toFixed(2)}° / 平移0`;

    const qTop = feedback.inputQueue.length ? feedback.inputQueue[0].displayName : '空';
    mInputBufferEl.textContent = `${qTop} · ${feedback.bufferedHitsCount}次防吞`;

    const note = PENTATONIC[audio.lastNoteIdx] || PENTATONIC[0];
    mAudioFreqEl.textContent = `${note.name} · ${Math.round(note.freq)}Hz`;
    for (let i = 0; i < pentaNoteEls.length; i++) {
      pentaNoteEls[i].classList.toggle('lit', i === audio.lastNoteIdx && (audio.lastNoteTimer > 0 || state.formation === 1));
    }

    mSwordCountEl.textContent = `${SWORD_COUNT} / ${SWORD_COUNT} 真3D`;
    mPoolStatEl.textContent = `残影${ghostPool.active.length} · 雷${thunderBolts.length} · 字${activeFloats}`;
  }

  // -------------------- 360° 鼠标拖拽环绕相机 & 滚轮缩放 --------------------
  viewportEl.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    camOrbit.dragging = true;
    camOrbit.lastX = e.clientX;
    camOrbit.lastY = e.clientY;
    camOrbit.userOverrode = true;
    viewportEl.classList.add('dragging');
    viewportEl.setPointerCapture?.(e.pointerId);
  });

  viewportEl.addEventListener('pointermove', (e) => {
    if (!camOrbit.dragging) return;
    const dx = e.clientX - camOrbit.lastX;
    const dy = e.clientY - camOrbit.lastY;
    camOrbit.lastX = e.clientX;
    camOrbit.lastY = e.clientY;
    camOrbit.yaw -= dx * 0.008;
    camOrbit.pitch = clamp(camOrbit.pitch + dy * 0.006, 0.08, 1.18);
  });

  function stopDrag(e) {
    if (!camOrbit.dragging) return;
    camOrbit.dragging = false;
    viewportEl.classList.remove('dragging');
    try { viewportEl.releasePointerCapture?.(e.pointerId); } catch (_) {}
  }
  viewportEl.addEventListener('pointerup', stopDrag);
  viewportEl.addEventListener('pointercancel', stopDrag);

  viewportEl.addEventListener('wheel', (e) => {
    e.preventDefault();
    camOrbit.userOverrode = true;
    camOrbit.dist = clamp(camOrbit.dist + e.deltaY * 0.01, 5.2, 22.0);
  }, { passive: false });

  // -------------------- 键盘与界面按钮交互 --------------------
  window.addEventListener('keydown', (e) => {
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    keys[e.code] = true;
    if (e.repeat) return;

    if (state.autoPlay && !isAutosceneMode && ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'KeyQ', 'KeyJ', 'KeyK', 'Digit1', 'Digit2', 'KeyR'].includes(e.code)) {
      state.autoPlay = false;
      autoDemoBtn.classList.remove('demo-on');
      autoDemoBtn.textContent = '🎬 5.5秒一镜到底演示';
    }

    if (e.code === 'KeyQ') triggerCastArray();
    else if (e.code === 'KeyJ') triggerSlash();
    else if (e.code === 'Space') triggerDodge();
    else if (e.code === 'KeyK') setFormation(state.formation + 1);
    else if (e.code === 'Digit1') triggerPantianSeal();
    else if (e.code === 'Digit2') triggerNinePalaceArray();
    else if (e.code === 'KeyR') triggerTitanMode();
  });

  window.addEventListener('keyup', (e) => { keys[e.code] = false; });

  function stopAutoOnClick() {
    if (state.autoPlay && !isAutosceneMode) {
      state.autoPlay = false;
      autoDemoBtn.classList.remove('demo-on');
      autoDemoBtn.textContent = '🎬 5.5秒一镜到底演示';
    }
  }

  document.getElementById('btnCast').addEventListener('click', () => { stopAutoOnClick(); triggerCastArray(); });
  document.getElementById('btnSlash').addEventListener('click', () => { stopAutoOnClick(); triggerSlash(); });
  document.getElementById('btnDodge').addEventListener('click', () => { stopAutoOnClick(); triggerDodge(); });
  document.getElementById('btnCycleForm').addEventListener('click', () => { stopAutoOnClick(); setFormation(state.formation + 1); });
  document.getElementById('btnSeal').addEventListener('click', () => { stopAutoOnClick(); triggerPantianSeal(); });
  document.getElementById('btnArray').addEventListener('click', () => { stopAutoOnClick(); triggerNinePalaceArray(); });
  document.getElementById('btnTitan').addEventListener('click', () => { stopAutoOnClick(); triggerTitanMode(); });

  document.getElementById('sideCast').addEventListener('click', () => { stopAutoOnClick(); triggerCastArray(); });
  document.getElementById('sideSlash').addEventListener('click', () => { stopAutoOnClick(); triggerSlash(); });
  document.getElementById('sideDodge').addEventListener('click', () => { stopAutoOnClick(); triggerDodge(); });
  document.getElementById('sideSeal').addEventListener('click', () => { stopAutoOnClick(); triggerPantianSeal(); });
  document.getElementById('sideArray').addEventListener('click', () => { stopAutoOnClick(); triggerNinePalaceArray(); });
  document.getElementById('sideSlow').addEventListener('click', () => setSlowMo(state.slowMoScale >= 0.99));
  document.getElementById('sideTitan').addEventListener('click', () => { stopAutoOnClick(); triggerTitanMode(); });

  for (let i = 0; i < formBtnEls.length; i++) {
    formBtnEls[i].addEventListener('click', () => {
      stopAutoOnClick();
      setFormation(Number(formBtnEls[i].dataset.form));
    });
  }

  slowMoBtn.addEventListener('click', () => setSlowMo(state.slowMoScale >= 0.99));

  sfxToggleBtn.addEventListener('click', () => {
    audio.toggle();
    if (audio.enabled) audio.playSwordChime(0);
  });

  autoDemoBtn.addEventListener('click', () => {
    const next = !state.autoPlay;
    camOrbit.userOverrode = false;
    resetBattle(next);
    autoDemoBtn.classList.toggle('demo-on', next);
    autoDemoBtn.textContent = next ? '⏸ 停止高光演示' : '🎬 5秒高光演示';
  });

  camResetBtn.addEventListener('click', () => {
    camOrbit.userOverrode = false;
    camOrbit.yaw = 0.14;
    camOrbit.pitch = 0.35;
    camOrbit.dist = 10.6;
  });

  themeToggleBtn.addEventListener('click', () => {
    const isLight = document.body.classList.toggle('light');
    themeToggleBtn.textContent = isLight ? '🌙 深色主题' : '☀ 浅色主题';
  });

  resetBtn.addEventListener('click', () => {
    camOrbit.userOverrode = false;
    setSlowMo(false);
    resetBattle(false);
    autoDemoBtn.classList.remove('demo-on');
    autoDemoBtn.textContent = '🎬 5秒高光演示';
    showBanner('☯️ 九霄仙门仙台已重置 · 65骨仙尊与 36 柄真飞剑就位', 1.2);
  });

  // -------------------- 完成加载、渲染首帧并暴露 window.ACTION_DEMO --------------------
  resetBattle(isAutosceneMode);
  pushLog(`真 3D 骨骼加载完成：SkinnedMesh=${totalSkinnedMeshes}、36 柄 Sword.glb InstancedMesh 就绪！`, 'gold');
  // 先渲染首帧确保首屏绝不黑屏，再隐去加载蒙层并置 ready = true
  stepSimulation(FRAME_SEC);
  loadingOverlayEl.classList.add('hidden');

  function getDebugStats() {
    const iStats = playerFighter.runner.getInertialStats();
    return {
      ready: true,
      skinnedMeshCount: totalSkinnedMeshes,
      clipName: playerFighter.runner.currentName || 'Sword_Idle',
      bossClipName: bossFighter.runner.currentName || 'Sword_Idle',
      formation: FORMATIONS[state.formation].short,
      swordInstances: SWORD_COUNT,
      titanScale: Number(state.titanScale.toFixed(2)),
      hitstopBudgetMs: feedback.getBudgetUsedMs(),
      flashRate1s: feedback.getFlashCount1s(),
      ghostCount: ghostPool.active.length,
      slowMoScale: state.slowMoScale,
      inertialBlends: iStats.blendCount,
      twoHandMode: state.playerTwoHand,
      rootMotionUsed: Number(state.rootMotionUsed.toFixed(3)),
      playerPos: [Number(state.playerPos.x.toFixed(3)), Number(state.playerPos.z.toFixed(3))],
      enemyPos: [Number(state.bossPos.x.toFixed(3)), Number(state.bossPos.z.toFixed(3))],
      maxFrameStep: Number(state.maxFrameStep.toFixed(3)),
    };
  }

  window.ACTION_DEMO = {
    ready: true,
    loopSec: AUTOSCENE_LOOP_SEC,
    step(dtSec) {
      const dt = typeof dtSec === 'number' && dtSec > 0 ? dtSec : FRAME_SEC;
      const steps = Math.max(1, Math.ceil(dt / (1 / 30)));
      const subDt = dt / steps;
      for (let i = 0; i < steps; i++) {
        stepSimulation(subDt);
      }
    },
    getDebugStats,
    setOrbit(yaw, pitch, dist) {
      camOrbit.userOverrode = true;
      camOrbit.yaw = yaw;
      camOrbit.pitch = pitch;
      camOrbit.dist = dist;
    },
    resetOrbit() {
      camOrbit.userOverrode = false;
    },
  };

  if (isAutosceneMode) {
    autoDemoBtn.classList.add('demo-on');
    autoDemoBtn.textContent = '🎬 Autoscene 确定性录帧';
  } else {
    let lastTs = performance.now();
    function loop(now) {
      const dt = Math.min((now - lastTs) / 1000, 0.05);
      lastTs = now;
      stepSimulation(dt);
      requestAnimationFrame(loop);
    }
    requestAnimationFrame(loop);
  }
}

main().catch((err) => {
  console.error('[action_xianxia_3d] init error:', err);
  const ov = document.getElementById('loadingOverlay');
  if (ov) {
    ov.innerHTML = `<div style="color:#ff7b93">3D 骨骼模型加载失败：${err?.message || err}</div>`;
  }
});
