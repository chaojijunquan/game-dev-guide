/* ============================================================================
 * 修仙御剑神通 Three.js 3D 云海浮空仙台动作实验室
 * 标杆：《鬼谷八荒》《诛仙》《黑神话·法天象地》 × game-hit-feel-guide 七通道防崩护栏
 * 零外部依赖（Three.js r147 UMD ./vendor/three.min.js + Web Audio 程序化五声音阶合成）
 * ============================================================================ */
(() => {
  'use strict';

  const THREE = window.THREE;
  if (!THREE) {
    throw new Error('Three.js (./vendor/three.min.js) 未加载');
  }

  // -------------------- 常量与核心配置 --------------------
  const SWORD_COUNT = 36;
  const ARENA_RADIUS = 10.2;
  const FRAME_SEC = 1 / 60;
  const HITSTOP_BUDGET_MS = 300;
  const FLASH_LIMIT_PER_SEC = 3;
  const INPUT_BUFFER_MS = 120;
  const AUTOSCENE_LOOP_SEC = 5.0;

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

  // -------------------- DOM 句柄 --------------------
  const canvas = document.getElementById('xianxiaCanvas');
  const viewportEl = document.getElementById('stageViewport');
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
  const autoDemoBtn = document.getElementById('autoDemoBtn');
  const resetBtn = document.getElementById('resetBtn');

  const urlParams = new URLSearchParams(window.location.search);
  const isAutosceneMode = urlParams.get('autoscene') === '1';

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

  // 确定性伪随机（供 ?autoscene=1 保证录帧稳定）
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
    constructor() {
      this.enabled = false;
      this.ctx = null;
      this.pentaStep = 0;
      this.lastNoteIdx = 0;
      this.lastNoteTimer = 0;
    }

    toggle() {
      this.enabled = !this.enabled;
      if (this.enabled && !this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) {
          this.ctx = new AudioCtx();
        }
      }
      if (this.enabled && this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      if (sfxToggleBtn) {
        sfxToggleBtn.textContent = this.enabled ? '🔊 音效: 开' : '🔇 音效: 关';
        sfxToggleBtn.classList.toggle('on', this.enabled);
      }
      return this.enabled;
    }

    ensureReady() {
      return this.enabled && this.ctx && this.ctx.state === 'running';
    }

    // 五声音阶递增剑鸣（替代噪杂爆炸，36 剑齐射清越悦耳）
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

    // 缩地成寸空灵风磬音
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

    // 番天印镇压洪钟重击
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

    // 九霄紫电劫雷 / 法相劈雷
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
      if (cleave) {
        this.playSwordChime(5);
      }
    }
  }

  // -------------------- 七通道高频防崩 FeedbackDirector --------------------
  class FeedbackDirector {
    constructor(audio) {
      this.audio = audio;
      this.realTime = 0;

      // 通道 2：真实时间顿帧 + 1秒滑动窗口预算 <= 300ms + 万剑归宗 burstId 防崩
      this.hitstopRemaining = 0;
      this.currentStopLabel = '0f (常态)';
      this.stopHistory = []; // { t, ms }
      this.burstHitstopUsed = new Set();
      this.pendingReleaseCallbacks = [];

      // 通道 3：3D 旋转震屏 trauma²（只动 Pitch/Yaw，严禁平移！）
      this.trauma = 0;
      this.shakePitchDeg = 0;
      this.shakeYawDeg = 0;

      // 通道 6：120ms 真实时间输入缓冲队列
      this.inputQueue = []; // { action, expireAt }
      this.bufferedHitsCount = 0;
      this.lastBufferedName = '空';

      // 通道 7：WCAG 2.3.1 光敏红线 <= 3 次/秒 + 边缘紫金辉光
      this.flashHistory = []; // timestamps
      this.edgeGlowAlpha = 0;
      this.edgeGlowGold = false;

      // 通道 1：Boss 侧光边缘自发光脉冲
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

    // 触发顿帧：高频多段（如 36 飞剑剑雨）只停首剑 2f，其余 35 剑强制 0f，且 1s <= 300ms
    requestHitstop(frames, label, opts) {
      const options = opts || {};
      if (options.burstId) {
        if (this.burstHitstopUsed.has(options.burstId)) {
          // 其余 35 剑强制 0f！
          if (typeof options.onRelease === 'function') options.onRelease();
          return 0;
        }
        this.burstHitstopUsed.add(options.burstId);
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
        if (typeof options.onRelease === 'function') options.onRelease();
        return 0;
      }

      const grantedSec = grantedMs / 1000;
      if (grantedSec > this.hitstopRemaining) {
        this.hitstopRemaining = grantedSec;
        this.currentStopLabel = `${Math.round(grantedMs / 16.67)}f (${label})`;
      }
      this.stopHistory.push({ t: this.realTime, ms: grantedMs });

      if (typeof options.onRelease === 'function') {
        this.pendingReleaseCallbacks.push(options.onRelease);
      }
      return grantedMs;
    }

    addTrauma(amount) {
      this.trauma = clamp(this.trauma + amount, 0, 1);
    }

    // WCAG 2.3.1 防光敏限流 <= 3 次/秒：改为紫金边缘辉光 + 天空压暗
    triggerEdgeFlash(goldMode, skyDim) {
      if (skyDim) {
        this.skyDimIntensity = Math.max(this.skyDimIntensity, skyDim);
      }
      if (this.getFlashCount1s() >= FLASH_LIMIT_PER_SEC) {
        // 超过 3 次/秒红线：禁止高反差闪光，仅保留微弱天空压暗
        return false;
      }
      this.flashHistory.push(this.realTime);
      this.edgeGlowAlpha = 0.85;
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

    // 推进真实时间，返回本帧逻辑 simDt（顿帧期间返回 0）
    stepRealTime(dt) {
      this.realTime += dt;
      this.trauma = Math.max(0, this.trauma - dt * 1.45);
      const shakePower = this.trauma * this.trauma;
      // 只做 Pitch/Yaw 旋转震屏（零平移！）
      this.shakePitchDeg = Math.sin(this.realTime * 54.0) * shakePower * 3.4;
      this.shakeYawDeg = Math.cos(this.realTime * 47.0 + 1.1) * shakePower * 3.1;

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
          // 通道 4：顿帧结束首帧触发积蓄的击退/碎盾/火花脉冲！
          const cbs = this.pendingReleaseCallbacks.splice(0);
          for (let i = 0; i < cbs.length; i++) cbs[i]();
        } else {
          return 0;
        }
      }
      return dt;
    }
  }

  // -------------------- 程序化 Canvas 贴图工厂（零外部图片依赖） --------------------
  function makeBaguaArenaTexture() {
    const size = 1024;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    const cx = size / 2;
    const cy = size / 2;

    // 汉白青玉底纹
    const bgGrad = ctx.createRadialGradient(cx, cy, 40, cx, cy, 500);
    bgGrad.addColorStop(0, '#2a3e5e');
    bgGrad.addColorStop(0.45, '#1d2d47');
    bgGrad.addColorStop(0.82, '#162238');
    bgGrad.addColorStop(1, '#0e1728');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, size, size);

    // 玉石石砖同心接缝
    ctx.strokeStyle = 'rgba(130, 210, 225, 0.14)';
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

    // 外圈金色星宿圆环
    ctx.strokeStyle = '#f5cc66';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(cx, cy, 468, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(92, 230, 223, 0.72)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, 444, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(245, 204, 102, 0.78)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, 336, 0, Math.PI * 2);
    ctx.stroke();

    // 先天八卦八个卦象（乾坤震巽坎离艮兑）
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

    // 中心金色阴阳太极图
    const tr = 158;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.beginPath();
    ctx.arc(0, 0, tr, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(245, 204, 102, 0.24)';
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#f5cc66';
    ctx.stroke();

    // 阳鱼
    ctx.beginPath();
    ctx.arc(0, 0, tr - 3, -Math.PI / 2, Math.PI / 2);
    ctx.arc(0, tr / 2, tr / 2 - 1.5, Math.PI / 2, -Math.PI / 2, true);
    ctx.arc(0, -tr / 2, tr / 2 - 1.5, Math.PI / 2, -Math.PI / 2, false);
    ctx.fillStyle = 'rgba(92, 230, 223, 0.42)';
    ctx.fill();

    // 太极双目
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
    tex.anisotropy = 4;
    return tex;
  }

  function makeSkyTexture() {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 0, 512);
    g.addColorStop(0.0, '#070b18');
    g.addColorStop(0.28, '#131d3b');
    g.addColorStop(0.48, '#233058');
    g.addColorStop(0.62, '#3d3962');
    g.addColorStop(0.76, '#625673');
    g.addColorStop(0.86, '#c7a477');
    g.addColorStop(1.0, '#1f2e47');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 512);

    // 淡星芒与仙霞
    ctx.fillStyle = 'rgba(255, 245, 210, 0.72)';
    for (let i = 0; i < 90; i++) {
      const x = ((i * 197) % 512);
      const y = ((i * 73) % 210);
      const r = (i % 3 === 0) ? 1.6 : 0.9;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    return new THREE.CanvasTexture(c);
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
      g.addColorStop(0, 'rgba(205, 232, 255, 0.36)');
      g.addColorStop(0.5, 'rgba(130, 175, 225, 0.16)');
      g.addColorStop(1, 'rgba(60, 90, 140, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    const tex = new THREE.CanvasTexture(c);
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
    return new THREE.CanvasTexture(c);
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

    // 九宫格线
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

    // 符文节点
    ctx.fillStyle = '#fff5cc';
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * 221, cy + Math.sin(a) * 221, 7, 0, Math.PI * 2);
      ctx.fill();
    }
    return new THREE.CanvasTexture(c);
  }

  // -------------------- 精致飞剑几何体（用于 36 实例 InstancedMesh） --------------------
  function createFlyingSwordGeometry() {
    // 沿 +Z 指向剑尖（方便 lookAt 直接对准目标/速度方向）
    const verts = [];
    function pushTri(a, b, c) {
      verts.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    }
    // 剑身 4 棱锥面（基座 z=-0.45，剑尖 z=+1.05）
    const tip = [0, 0, 1.05];
    const bTop = [0, 0.048, -0.42];
    const bBot = [0, -0.048, -0.42];
    const bL = [-0.095, 0, -0.42];
    const bR = [0.095, 0, -0.42];
    const midTop = [0, 0.042, 0.42];
    const midBot = [0, -0.042, 0.42];
    const midL = [-0.082, 0, 0.42];
    const midR = [0.082, 0, 0.42];

    // 前尖段
    pushTri(midTop, midL, tip);
    pushTri(midR, midTop, tip);
    pushTri(midL, midBot, tip);
    pushTri(midBot, midR, tip);
    // 主剑身段
    pushTri(bTop, bL, midL); pushTri(bTop, midL, midTop);
    pushTri(bR, bTop, midTop); pushTri(bR, midTop, midR);
    pushTri(bL, bBot, midBot); pushTri(bL, midBot, midL);
    pushTri(bBot, bR, midR); pushTri(bBot, midR, midBot);

    // 剑格（横翼 z=-0.46）
    const gL = [-0.22, 0, -0.46];
    const gR = [0.22, 0, -0.46];
    const gF = [0, 0.06, -0.36];
    const gB = [0, 0.06, -0.56];
    const gFb = [0, -0.06, -0.36];
    const gBb = [0, -0.06, -0.56];
    pushTri(gL, gF, gB); pushTri(gR, gB, gF);
    pushTri(gL, gBb, gFb); pushTri(gR, gFb, gBb);
    pushTri(gL, gFb, gF); pushTri(gR, gF, gFb);
    pushTri(gL, gB, gBb); pushTri(gR, gBb, gB);

    // 剑柄（z=-0.54 到 z=-0.88）
    const hT = [0, 0.036, -0.88];
    const hL = [-0.036, 0, -0.88];
    const hR = [0.036, 0, -0.88];
    const hB = [0, -0.036, -0.88];
    pushTri(gB, gL, hL); pushTri(gB, hL, hT);
    pushTri(gR, gB, hT); pushTri(gR, hT, hR);
    pushTri(gL, gBb, hB); pushTri(gL, hB, hL);
    pushTri(gBb, gR, hR); pushTri(gBb, hR, hB);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geo.computeVertexNormals();
    return geo;
  }

  // -------------------- 渲染器、场景与相机初始化 --------------------
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    preserveDrawingBuffer: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0c1428);
  scene.fog = new THREE.FogExp2(0x16223d, 0.0175);

  const camera = new THREE.PerspectiveCamera(48, 16 / 9, 0.2, 160);
  camera.position.set(0, 7.6, 15.2);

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

  // -------------------- 天空球与动态灯光 --------------------
  const skyTex = makeSkyTexture();
  const skySphere = new THREE.Mesh(
    new THREE.SphereGeometry(95, 28, 20),
    new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false })
  );
  scene.add(skySphere);

  const hemiLight = new THREE.HemisphereLight(0x9ed9ff, 0x263556, 0.85);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xffe7bd, 1.45);
  sunLight.position.set(12, 22, 14);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(1024, 1024);
  sunLight.shadow.camera.near = 2;
  sunLight.shadow.camera.far = 55;
  sunLight.shadow.camera.left = -15;
  sunLight.shadow.camera.right = 15;
  sunLight.shadow.camera.top = 15;
  sunLight.shadow.camera.bottom = -15;
  sunLight.shadow.bias = -0.0005;
  scene.add(sunLight);

  const rimLight = new THREE.DirectionalLight(0x63e8ff, 0.72);
  rimLight.position.set(-14, 11, -12);
  scene.add(rimLight);

  const thunderPointLight = new THREE.PointLight(0xc280ff, 0, 32, 1.5);
  thunderPointLight.position.set(3, 8, -2);
  scene.add(thunderPointLight);

  const goldenAuraLight = new THREE.PointLight(0xffcf5c, 1.1, 20, 1.6);
  goldenAuraLight.position.set(-3, 2.5, 2);
  scene.add(goldenAuraLight);

  // -------------------- 3D 浮空八卦玉石仙台、飘浮碎石、云海与九霄雷池 --------------------
  const worldGroup = new THREE.Group();
  scene.add(worldGroup);

  const baguaTex = makeBaguaArenaTexture();
  const arenaTopMat = new THREE.MeshStandardMaterial({
    map: baguaTex,
    roughness: 0.42,
    metalness: 0.28,
    emissive: 0x16243b,
    emissiveIntensity: 0.35,
  });
  const arenaSideMat = new THREE.MeshStandardMaterial({
    color: 0x2a3b57,
    roughness: 0.65,
    metalness: 0.25,
  });

  // 主浮空玉石仙台
  const mainPlatform = new THREE.Mesh(
    new THREE.CylinderGeometry(ARENA_RADIUS + 0.4, ARENA_RADIUS - 0.1, 1.15, 32),
    [arenaSideMat, arenaTopMat, arenaSideMat]
  );
  mainPlatform.position.y = -0.58;
  mainPlatform.receiveShadow = true;
  worldGroup.add(mainPlatform);

  // 底部浮空倒锥岩座
  const underRock = new THREE.Mesh(
    new THREE.ConeGeometry(ARENA_RADIUS - 0.5, 7.2, 12),
    new THREE.MeshStandardMaterial({ color: 0x1a253a, roughness: 0.9, metalness: 0.1, flatShading: true })
  );
  underRock.rotation.x = Math.PI;
  underRock.position.y = -4.75;
  worldGroup.add(underRock);

  // 仙台外缘旋转发光金色八卦浮环
  const outerRuneRing = new THREE.Mesh(
    new THREE.TorusGeometry(ARENA_RADIUS + 0.65, 0.09, 10, 64),
    new THREE.MeshBasicMaterial({ color: 0xf5cc66, transparent: true, opacity: 0.85 })
  );
  outerRuneRing.rotation.x = Math.PI / 2;
  outerRuneRing.position.y = 0.08;
  worldGroup.add(outerRuneRing);

  const innerJadeRing = new THREE.Mesh(
    new THREE.TorusGeometry(ARENA_RADIUS - 0.3, 0.055, 8, 64),
    new THREE.MeshBasicMaterial({ color: 0x5ce6df, transparent: true, opacity: 0.65 })
  );
  innerJadeRing.rotation.x = Math.PI / 2;
  innerJadeRing.position.y = 0.06;
  worldGroup.add(innerJadeRing);

  // 8 座外围玉石灵柱 + 悬浮长明灵火
  const pillarFlames = [];
  const pillarMat = new THREE.MeshStandardMaterial({ color: 0x3b4e6f, roughness: 0.55, metalness: 0.3 });
  const pillarCapMat = new THREE.MeshStandardMaterial({ color: 0xd9b057, roughness: 0.35, metalness: 0.72 });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const dist = ARENA_RADIUS + 1.15;
    const px = Math.cos(a) * dist;
    const pz = Math.sin(a) * dist;

    const pGroup = new THREE.Group();
    pGroup.position.set(px, -0.35, pz);

    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.44, 3.8, 8), pillarMat);
    shaft.position.y = 1.65;
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    pGroup.add(shaft);

    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.36, 0.32, 8), pillarCapMat);
    cap.position.y = 3.68;
    pGroup.add(cap);

    const flame = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.28, 0),
      new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? 0x5ce6df : 0xf5cc66 })
    );
    flame.position.y = 4.25;
    pGroup.add(flame);
    pillarFlames.push({ mesh: flame, baseY: 4.25, phase: i * 0.85 });

    const halo = new THREE.Mesh(
      new THREE.RingGeometry(0.35, 0.46, 20),
      new THREE.MeshBasicMaterial({ color: 0xf5cc66, side: THREE.DoubleSide, transparent: true, opacity: 0.55 })
    );
    halo.position.y = 4.25;
    halo.rotation.x = Math.PI / 2;
    pGroup.add(halo);

    worldGroup.add(pGroup);
  }

  // 四周飘浮灵石岛与碎石群（24 块）
  const floatingRocks = [];
  const rockGeo = new THREE.DodecahedronGeometry(1, 0);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x24334d, roughness: 0.85, metalness: 0.15, flatShading: true });
  const veinMat = new THREE.MeshBasicMaterial({ color: 0x5ce6df, transparent: true, opacity: 0.65 });
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2 + (i % 3) * 0.15;
    const dist = 14.5 + (i % 5) * 3.4;
    const y = -2.8 + ((i * 7) % 11) * 1.05;
    const s = 0.55 + (i % 4) * 0.48;
    const rock = new THREE.Mesh(rockGeo, rockMat);
    rock.position.set(Math.cos(a) * dist, y, Math.sin(a) * dist);
    rock.scale.set(s * 1.15, s * 0.72, s);
    rock.rotation.set(i * 0.7, i * 1.1, i * 0.4);
    if (i % 4 === 0) {
      const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), veinMat);
      crystal.position.y = 0.9;
      rock.add(crystal);
    }
    worldGroup.add(rock);
    floatingRocks.push({ mesh: rock, baseY: y, speed: 0.55 + (i % 4) * 0.22, phase: i * 0.9 });
  }

  // 三层翻涌云海 + 环绕仙台的立体蓬松云海云团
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

  // 环绕浮空仙台的 28 团立体仙气云海云朵（营造置身万丈云巅纵深）
  const puffGeo = new THREE.IcosahedronGeometry(1, 1);
  const puffMatA = new THREE.MeshLambertMaterial({ color: 0xaad4f5, emissive: 0x263f66, transparent: true, opacity: 0.52 });
  const puffMatB = new THREE.MeshLambertMaterial({ color: 0xe6d4be, emissive: 0x3b2f4d, transparent: true, opacity: 0.46 });
  const cloudRingGroup = new THREE.Group();
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    const r = 13.8 + (i % 4) * 3.8;
    const cluster = new THREE.Group();
    cluster.position.set(Math.cos(a) * r, -1.6 - (i % 3) * 1.15, Math.sin(a) * r);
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

  // 云海飘散青金灵气微粒
  const qiParticleCount = 240;
  const qiPositions = new Float32Array(qiParticleCount * 3);
  const qiColors = new Float32Array(qiParticleCount * 3);
  const cJade = new THREE.Color(0x5ce6df);
  const cGold = new THREE.Color(0xf5cc66);
  for (let i = 0; i < qiParticleCount; i++) {
    const a = rand() * Math.PI * 2;
    const r = 4 + rand() * 24;
    qiPositions[i * 3] = Math.cos(a) * r;
    qiPositions[i * 3 + 1] = -3 + rand() * 14;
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

  // 九霄天穹雷池漩涡（y=13.2）
  const thunderPoolGroup = new THREE.Group();
  thunderPoolGroup.position.set(1.2, 13.4, -1.5);
  const vortexOuter = new THREE.Mesh(
    new THREE.TorusGeometry(6.8, 0.45, 10, 48),
    new THREE.MeshBasicMaterial({ color: 0x7b42db, transparent: true, opacity: 0.42 })
  );
  vortexOuter.rotation.x = Math.PI / 2;
  thunderPoolGroup.add(vortexOuter);

  const vortexInner = new THREE.Mesh(
    new THREE.TorusGeometry(3.8, 0.22, 10, 40),
    new THREE.MeshBasicMaterial({ color: 0xd7a8ff, transparent: true, opacity: 0.55 })
  );
  vortexInner.rotation.x = Math.PI / 2;
  thunderPoolGroup.add(vortexInner);

  const vortexCore = new THREE.Mesh(
    new THREE.CircleGeometry(3.4, 32),
    new THREE.MeshBasicMaterial({ color: 0x3b1866, transparent: true, opacity: 0.48, side: THREE.DoubleSide })
  );
  vortexCore.rotation.x = Math.PI / 2;
  thunderPoolGroup.add(vortexCore);
  worldGroup.add(thunderPoolGroup);

  // -------------------- 多部件关节 3D 仙袍剑修（含 2.6× 法天象地金色巨神法相） --------------------
  function createCultivatorRig() {
    const root = new THREE.Group();

    const robeWhite = new THREE.MeshStandardMaterial({ color: 0xeaf4ff, roughness: 0.48, metalness: 0.12 });
    const robeTrim = new THREE.MeshStandardMaterial({ color: 0x1c7b8c, roughness: 0.42, metalness: 0.35 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xf5cc66, roughness: 0.28, metalness: 0.82, emissive: 0x4c3608, emissiveIntensity: 0.35 });
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xf3d4bd, roughness: 0.65 });
    const hairMat = new THREE.MeshStandardMaterial({ color: 0x121826, roughness: 0.55 });
    const swordMat = new THREE.MeshStandardMaterial({
      color: 0x9cf7ff,
      emissive: 0x3dd9e8,
      emissiveIntensity: 0.85,
      roughness: 0.18,
      metalness: 0.9,
    });

    const bodyPivot = new THREE.Group();
    root.add(bodyPivot);

    // 双腿
    const legL = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.09, 0.85, 8), robeTrim);
    legL.position.set(-0.16, 0.45, 0);
    bodyPivot.add(legL);
    const legR = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.09, 0.85, 8), robeTrim);
    legR.position.set(0.16, 0.45, 0);
    bodyPivot.add(legR);

    // 仙袍下摆（分体飘动）
    const skirtMain = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.52, 1.05, 10), robeWhite);
    skirtMain.position.y = 0.72;
    skirtMain.castShadow = true;
    bodyPivot.add(skirtMain);

    const sashFront = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.82, 0.04), robeTrim);
    sashFront.position.set(0, 0.68, 0.34);
    bodyPivot.add(sashFront);

    // 躯干与金丝玉带
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.25, 0.82, 10), robeWhite);
    torso.position.y = 1.48;
    torso.castShadow = true;
    bodyPivot.add(torso);

    const lapel = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.58, 0.36), robeTrim);
    lapel.position.set(0, 1.56, 0.02);
    bodyPivot.add(lapel);

    const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.29, 0.14, 12), goldMat);
    belt.position.y = 1.14;
    bodyPivot.add(belt);

    // 双肩护纹
    const shL = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), robeWhite);
    shL.position.set(-0.37, 1.78, 0);
    bodyPivot.add(shL);
    const shR = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), robeWhite);
    shR.position.set(0.37, 1.78, 0);
    bodyPivot.add(shR);

    // 头部 + 束发金莲道冠 + 玉簪
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 2.08, 0);
    bodyPivot.add(headGroup);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 12), skinMat);
    head.castShadow = true;
    headGroup.add(head);

    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.235, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), hairMat);
    hair.position.y = 0.02;
    headGroup.add(hair);

    const topknot = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.18, 8), hairMat);
    topknot.position.y = 0.26;
    headGroup.add(topknot);

    const crown = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.032, 8, 16), goldMat);
    crown.rotation.x = Math.PI / 2;
    crown.position.y = 0.25;
    headGroup.add(crown);

    const hairpin = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.42, 6), goldMat);
    hairpin.rotation.z = Math.PI / 2;
    hairpin.position.y = 0.29;
    headGroup.add(hairpin);

    // 飘逸仙带（左/右）
    const ribbonMat = new THREE.MeshBasicMaterial({ color: 0x8ef5f0, transparent: true, opacity: 0.78, side: THREE.DoubleSide });
    const ribbonL = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 1.35), ribbonMat);
    ribbonL.position.set(-0.32, 1.35, -0.32);
    ribbonL.rotation.x = 0.35;
    bodyPivot.add(ribbonL);
    const ribbonR = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 1.35), ribbonMat);
    ribbonR.position.set(0.32, 1.35, -0.32);
    ribbonR.rotation.x = 0.35;
    bodyPivot.add(ribbonR);

    // 左宽袖臂（御剑掐诀手）
    const leftArm = new THREE.Group();
    leftArm.position.set(-0.4, 1.72, 0);
    bodyPivot.add(leftArm);
    const leftSleeve = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.78, 8), robeWhite);
    leftSleeve.position.set(-0.08, -0.34, 0.12);
    leftSleeve.rotation.x = 0.42;
    leftArm.add(leftSleeve);
    const leftHand = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), skinMat);
    leftHand.position.set(-0.08, -0.62, 0.3);
    leftArm.add(leftHand);

    // 右宽袖臂 + 本命灵剑 + 挥砍剑气弧光
    const rightArm = new THREE.Group();
    rightArm.position.set(0.4, 1.72, 0);
    bodyPivot.add(rightArm);
    const rightSleeve = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.78, 8), robeWhite);
    rightSleeve.position.set(0.06, -0.34, 0.12);
    rightSleeve.rotation.x = 0.45;
    rightArm.add(rightSleeve);

    const handSwordGroup = new THREE.Group();
    handSwordGroup.position.set(0.06, -0.62, 0.32);
    rightArm.add(handSwordGroup);

    const bladeGeo = createFlyingSwordGeometry();
    const handBlade = new THREE.Mesh(bladeGeo, swordMat);
    handBlade.scale.set(1.35, 1.35, 1.55);
    handBlade.position.z = 0.55;
    handSwordGroup.add(handBlade);

    // 剑气挥斩弧光
    const slashArcMat = new THREE.MeshBasicMaterial({
      color: 0x7df9ff,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const slashArc = new THREE.Mesh(new THREE.RingGeometry(1.4, 2.85, 28, 1, -Math.PI * 0.45, Math.PI * 0.9), slashArcMat);
    slashArc.rotation.x = Math.PI / 2;
    slashArc.position.set(0, 1.4, 0.4);
    root.add(slashArc);

    // 脚下御风青金光环
    const footRing = new THREE.Mesh(
      new THREE.RingGeometry(0.62, 0.82, 28),
      new THREE.MeshBasicMaterial({ color: 0x5ce6df, transparent: true, opacity: 0.65, side: THREE.DoubleSide })
    );
    footRing.rotation.x = -Math.PI / 2;
    footRing.position.y = 0.06;
    root.add(footRing);

    // ---- 法天象地：擎天金色法相背光、日轮、金甲肩铠与巨型灵剑（不过曝、轮廓分明）----
    const titanAuraGroup = new THREE.Group();
    titanAuraGroup.visible = false;
    bodyPivot.add(titanAuraGroup);

    const haloMat1 = new THREE.MeshStandardMaterial({
      color: 0xffc436,
      emissive: 0xd98600,
      emissiveIntensity: 0.95,
      roughness: 0.25,
      metalness: 0.85,
      transparent: true,
      opacity: 0.92,
    });
    const haloMat2 = new THREE.MeshBasicMaterial({
      color: 0xffd766,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
    });

    const backHalo1 = new THREE.Mesh(new THREE.TorusGeometry(1.12, 0.06, 8, 40), haloMat1);
    backHalo1.position.set(0, 1.72, -0.46);
    titanAuraGroup.add(backHalo1);

    const backHalo2 = new THREE.Mesh(new THREE.TorusGeometry(1.48, 0.036, 8, 48), haloMat2);
    backHalo2.position.set(0, 1.72, -0.5);
    titanAuraGroup.add(backHalo2);

    // 12 道金色日轮光芒齿
    const haloSpokes = new THREE.Group();
    haloSpokes.position.set(0, 1.72, -0.48);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const spoke = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.42, 4), haloMat1);
      spoke.position.set(Math.cos(a) * 1.34, Math.sin(a) * 1.34, 0);
      spoke.rotation.z = a - Math.PI / 2;
      haloSpokes.add(spoke);
    }
    titanAuraGroup.add(haloSpokes);

    // 精致法相金色肩铠与胸甲金莲（取代生硬圆柱筒）
    const titanGoldArmorMat = new THREE.MeshStandardMaterial({
      color: 0xffc63d,
      emissive: 0xb86d00,
      emissiveIntensity: 0.72,
      roughness: 0.22,
      metalness: 0.9,
    });
    for (let s = -1; s <= 1; s += 2) {
      const tPauldron = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 1), titanGoldArmorMat);
      tPauldron.position.set(s * 0.44, 1.82, 0);
      tPauldron.scale.set(1.2, 0.75, 1.0);
      titanAuraGroup.add(tPauldron);
      const wing = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.52, 4), titanGoldArmorMat);
      wing.position.set(s * 0.62, 1.98, -0.05);
      wing.rotation.z = -s * 0.68;
      titanAuraGroup.add(wing);
    }
    const chestLotus = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), titanGoldArmorMat);
    chestLotus.position.set(0, 1.56, 0.34);
    titanAuraGroup.add(chestLotus);

    // 法相脚下炽金莲台双环（高饱和金色不泛白）
    const titanLotus = new THREE.Mesh(
      new THREE.RingGeometry(0.88, 1.38, 28),
      new THREE.MeshBasicMaterial({ color: 0xf5b935, transparent: true, opacity: 0.72, side: THREE.DoubleSide })
    );
    titanLotus.rotation.x = -Math.PI / 2;
    titanLotus.position.y = 0.09;
    titanAuraGroup.add(titanLotus);

    const titanLotusOuter = new THREE.Mesh(
      new THREE.TorusGeometry(1.52, 0.045, 8, 36),
      haloMat1
    );
    titanLotusOuter.rotation.x = Math.PI / 2;
    titanLotusOuter.position.y = 0.11;
    titanAuraGroup.add(titanLotusOuter);

    // 法相巨剑虚影（炽金实体光泽+流光刃）
    const titanGiantSword = new THREE.Mesh(
      bladeGeo,
      new THREE.MeshStandardMaterial({
        color: 0xffd55c,
        emissive: 0xff9f1a,
        emissiveIntensity: 0.92,
        roughness: 0.18,
        metalness: 0.85,
        transparent: true,
        opacity: 0.92,
      })
    );
    titanGiantSword.scale.set(2.6, 2.6, 3.0);
    titanGiantSword.position.z = 1.55;
    titanGiantSword.visible = false;
    handSwordGroup.add(titanGiantSword);

    return {
      root,
      bodyPivot,
      leftArm,
      rightArm,
      legL,
      legR,
      ribbonL,
      ribbonR,
      slashArc,
      slashArcMat,
      footRing,
      titanAuraGroup,
      backHalo1,
      backHalo2,
      haloSpokes,
      titanGiantSword,
      handBlade,
      robeWhite,
    };
  }

  // -------------------- 3D 化神期妖尊 Boss（多部件关节 + 紫金灵罡护盾 + 境界威压环） --------------------
  function createDemonBossRig() {
    const root = new THREE.Group();

    const armorMat = new THREE.MeshStandardMaterial({
      color: 0x26183b,
      roughness: 0.38,
      metalness: 0.68,
      emissive: 0x250d47,
      emissiveIntensity: 0.45,
    });
    const trimGoldMat = new THREE.MeshStandardMaterial({
      color: 0xd9a043,
      roughness: 0.3,
      metalness: 0.85,
      emissive: 0x5c2e0a,
      emissiveIntensity: 0.35,
    });
    const cloakMat = new THREE.MeshStandardMaterial({
      color: 0x3b133d,
      roughness: 0.72,
      side: THREE.DoubleSide,
    });
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xff4d94 });

    const body = new THREE.Group();
    root.add(body);

    // 浮空魔尊底座紫焰
    const baseHoverRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.25, 0.08, 8, 36),
      new THREE.MeshBasicMaterial({ color: 0xb066ff, transparent: true, opacity: 0.75 })
    );
    baseHoverRing.rotation.x = Math.PI / 2;
    baseHoverRing.position.y = 0.25;
    root.add(baseHoverRing);

    // 下袍与铠甲躯干（高大威严约 3.8m）
    const lowerRobe = new THREE.Mesh(new THREE.ConeGeometry(0.98, 2.0, 10), armorMat);
    lowerRobe.position.y = 1.25;
    lowerRobe.castShadow = true;
    body.add(lowerRobe);

    const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.56, 1.35, 10), armorMat);
    chest.position.y = 2.45;
    chest.castShadow = true;
    body.add(chest);

    const chestCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), new THREE.MeshBasicMaterial({ color: 0xd47cff }));
    chestCore.position.set(0, 2.55, 0.66);
    body.add(chestCore);

    // 宽大魔铠双肩
    for (let s = -1; s <= 1; s += 2) {
      const pauldron = new THREE.Mesh(new THREE.DodecahedronGeometry(0.46, 0), armorMat);
      pauldron.position.set(s * 0.96, 2.98, 0);
      pauldron.scale.set(1.1, 0.85, 1.0);
      body.add(pauldron);
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.68, 6), trimGoldMat);
      spike.position.set(s * 1.22, 3.32, 0);
      spike.rotation.z = -s * 0.55;
      body.add(spike);
    }

    // 魔角妖冠与猩红双目
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.38, 12, 10), armorMat);
    head.position.set(0, 3.45, 0.08);
    body.add(head);

    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 8), eyeMat);
    eyeL.position.set(-0.14, 3.48, 0.4);
    body.add(eyeL);
    const eyeR = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 8), eyeMat);
    eyeR.position.set(0.14, 3.48, 0.4);
    body.add(eyeR);

    for (let s = -1; s <= 1; s += 2) {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.95, 6), trimGoldMat);
      horn.position.set(s * 0.34, 3.92, 0.02);
      horn.rotation.z = -s * 0.48;
      horn.rotation.x = -0.18;
      body.add(horn);
    }

    // 暗紫魔披风
    const cloak = new THREE.Mesh(new THREE.PlaneGeometry(1.85, 2.75), cloakMat);
    cloak.position.set(0, 1.85, -0.78);
    cloak.rotation.x = 0.16;
    body.add(cloak);

    // 背后旋转紫金妖轮
    const demonWheel = new THREE.Group();
    demonWheel.position.set(0, 2.75, -0.92);
    body.add(demonWheel);
    const wheelRing = new THREE.Mesh(new THREE.TorusGeometry(1.38, 0.065, 8, 36), trimGoldMat);
    demonWheel.add(wheelRing);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), new THREE.MeshBasicMaterial({ color: 0xc26eff }));
      orb.position.set(Math.cos(a) * 1.38, Math.sin(a) * 1.38, 0);
      demonWheel.add(orb);
    }

    // 双臂与紫炎妖杖
    const leftArm = new THREE.Group();
    leftArm.position.set(-1.02, 2.72, 0.1);
    body.add(leftArm);
    const lForearm = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.14, 1.15, 8), armorMat);
    lForearm.position.set(0, -0.45, 0.25);
    lForearm.rotation.x = 0.55;
    leftArm.add(lForearm);

    const rightArm = new THREE.Group();
    rightArm.position.set(1.02, 2.72, 0.1);
    body.add(rightArm);
    const rForearm = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.14, 1.15, 8), armorMat);
    rForearm.position.set(0, -0.45, 0.25);
    rForearm.rotation.x = 0.55;
    rightArm.add(rForearm);

    const staff = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.05, 3.4, 8), trimGoldMat);
    staff.position.set(0.15, -0.1, 0.58);
    rightArm.add(staff);
    const staffOrb = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 1), new THREE.MeshBasicMaterial({ color: 0xd67dff }));
    staffOrb.position.set(0.15, 1.65, 0.58);
    rightArm.add(staffOrb);

    // 半透明紫金灵罡护盾（实体壳 + 外层六边形线框）
    const shieldGroup = new THREE.Group();
    shieldGroup.position.y = 2.15;
    root.add(shieldGroup);

    const shieldMat = new THREE.MeshPhongMaterial({
      color: 0xa254ff,
      emissive: 0x5c22b8,
      emissiveIntensity: 0.65,
      specular: 0xffe49e,
      shininess: 90,
      transparent: true,
      opacity: 0.30,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const shieldSphere = new THREE.Mesh(new THREE.IcosahedronGeometry(2.38, 1), shieldMat);
    shieldGroup.add(shieldSphere);

    const shieldWireMat = new THREE.MeshBasicMaterial({
      color: 0xf5cc66,
      wireframe: true,
      transparent: true,
      opacity: 0.42,
    });
    const shieldWire = new THREE.Mesh(new THREE.IcosahedronGeometry(2.44, 1), shieldWireMat);
    shieldGroup.add(shieldWire);

    // 化神境界威压扩散紫环光圈
    const pressureWaveMat = new THREE.MeshBasicMaterial({
      color: 0xc26eff,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const pressureWave = new THREE.Mesh(new THREE.RingGeometry(0.75, 1.0, 48), pressureWaveMat);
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
    const pressureWall = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1.2, 40, 1, true), pressureWallMat);
    pressureWall.position.y = 0.62;
    scene.add(pressureWall);

    return {
      root,
      body,
      armorMat,
      demonWheel,
      leftArm,
      rightArm,
      staffOrb,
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

  const playerRig = createCultivatorRig();
  scene.add(playerRig.root);

  const bossRig = createDemonBossRig();
  scene.add(bossRig.root);

  // -------------------- 36 柄发光飞剑 THREE.InstancedMesh + 剑芒光翼 InstancedMesh --------------------
  const flyingSwordGeo = createFlyingSwordGeometry();
  const flyingSwordMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0x3ba8bd,
    emissiveIntensity: 0.72,
    roughness: 0.16,
    metalness: 0.88,
  });
  const swordInstanced = new THREE.InstancedMesh(flyingSwordGeo, flyingSwordMat, SWORD_COUNT);
  swordInstanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(swordInstanced);

  // 辅助 36 剑流光尾羽（AdditiveBlending 发光剑气尾翼）
  const trailGeo = new THREE.ConeGeometry(0.11, 1.65, 5);
  trailGeo.rotateX(-Math.PI / 2);
  trailGeo.translate(0, 0, -0.78);
  const trailMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.56,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const swordTrailInstanced = new THREE.InstancedMesh(trailGeo, trailMat, SWORD_COUNT);
  swordTrailInstanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(swordTrailInstanced);

  // 诛仙剑雨高空金色巨型剑阵环（Form 1 时在 Boss 头顶展开）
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
  const skyRing1 = new THREE.Mesh(new THREE.RingGeometry(3.2, 3.6, 48), skyCircleMat);
  skyRing1.rotation.x = Math.PI / 2;
  skySwordCircleGroup.add(skyRing1);
  const skyRing2 = new THREE.Mesh(new THREE.RingGeometry(1.7, 1.95, 36), skyCircleMat);
  skyRing2.rotation.x = Math.PI / 2;
  skySwordCircleGroup.add(skyRing2);
  scene.add(skySwordCircleGroup);

  // -------------------- 法宝：番天印（巨型金色方印虚影 + 下落镇压光柱） --------------------
  const sealGroup = new THREE.Group();
  sealGroup.visible = false;
  const sealBottomTex = makeSealBottomTexture();
  const sealSideMat = new THREE.MeshStandardMaterial({
    color: 0xffd15c,
    emissive: 0xd98a18,
    emissiveIntensity: 0.75,
    roughness: 0.25,
    metalness: 0.8,
    transparent: true,
    opacity: 0.9,
  });
  const sealBotMat = new THREE.MeshBasicMaterial({
    map: sealBottomTex,
    transparent: true,
    opacity: 0.95,
  });
  const sealBlock = new THREE.Mesh(
    new THREE.BoxGeometry(3.2, 2.1, 3.2),
    [sealSideMat, sealSideMat, sealSideMat, sealBotMat, sealSideMat, sealSideMat]
  );
  sealGroup.add(sealBlock);

  const sealKnob = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.22, 8, 20, Math.PI), sealSideMat);
  sealKnob.position.y = 1.05;
  sealGroup.add(sealKnob);

  const sealBeam = new THREE.Mesh(
    new THREE.CylinderGeometry(1.9, 2.5, 11, 20, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0xffcf52,
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  sealBeam.position.y = -4.6;
  sealGroup.add(sealBeam);
  scene.add(sealGroup);

  // 番天印砸地金色震裂冲击环
  const sealShockRing = new THREE.Mesh(
    new THREE.RingGeometry(0.8, 1.5, 40),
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
  const ninePalaceTex = makeNinePalaceTexture();
  const ninePalaceDisc = new THREE.Mesh(
    new THREE.PlaneGeometry(7.6, 7.6),
    new THREE.MeshBasicMaterial({
      map: ninePalaceTex,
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
    new THREE.CylinderGeometry(3.6, 3.6, 1.35, 32, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0x5ce6df,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  ninePalaceWall.position.y = 0.72;
  ninePalaceGroup.add(ninePalaceWall);
  scene.add(ninePalaceGroup);

  // -------------------- 动态特效池：残影分身、紫电劫雷柱、妖尊魔弹、碎盾火花粒子 --------------------
  const dodgeClones = []; // { mesh, life, maxLife }
  const thunderBolts = []; // { group, x, z, phase, timer, struck, cleaved, warnRing, boltMesh, zigLines }
  const bossProjectiles = []; // { mesh, pos, vel, life, intercepted }
  const burstParticles = []; // { mesh, vel, life, maxLife, rotSpeed }

  function spawnGoldenClone(pos, rotY) {
    const cloneGroup = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffcf4d,
      emissive: 0xf59f16,
      emissiveIntensity: 0.95,
      transparent: true,
      opacity: 0.88,
      roughness: 0.25,
      metalness: 0.6,
    });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.54, 1.82, 10), mat);
    body.position.y = 0.95;
    cloneGroup.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.23, 10, 8), mat);
    head.position.y = 2.08;
    cloneGroup.add(head);
    const crown = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.035, 6, 14), mat);
    crown.rotation.x = Math.PI / 2;
    crown.position.y = 2.34;
    cloneGroup.add(crown);
    const sword = new THREE.Mesh(flyingSwordGeo, mat);
    sword.scale.set(1.4, 1.4, 1.7);
    sword.position.set(0.48, 1.25, 0.62);
    cloneGroup.add(sword);
    const ripple = new THREE.Mesh(
      new THREE.RingGeometry(0.75, 1.28, 32),
      new THREE.MeshBasicMaterial({ color: 0xffd75e, transparent: true, opacity: 0.88, side: THREE.DoubleSide })
    );
    ripple.rotation.x = -Math.PI / 2;
    ripple.position.y = 0.15;
    cloneGroup.add(ripple);

    cloneGroup.position.copy(pos);
    cloneGroup.rotation.y = rotY;
    scene.add(cloneGroup);
    dodgeClones.push({ group: cloneGroup, mat, ripple, life: 1.45, maxLife: 1.45 });
  }

  function spawnParticles(pos, colorHex, count, speed, scale) {
    const geo = new THREE.OctahedronGeometry(scale || 0.14, 0);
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
      burstParticles.push({
        mesh: m,
        mat,
        vel,
        life: 0.45 + rand() * 0.45,
        maxLife: 0.9,
        rotSpeed: 5 + rand() * 8,
      });
    }
  }

  function createZigzagLightning(height, radius, colorHex) {
    const pts = [];
    const segs = 12;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const jitter = (i === 0 || i === segs) ? 0 : radius;
      pts.push(new THREE.Vector3(
        (rand() - 0.5) * 2 * jitter,
        t * height,
        (rand() - 0.5) * 2 * jitter
      ));
    }
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    return new THREE.Line(geo, new THREE.LineBasicMaterial({ color: colorHex, transparent: true, opacity: 0.95 }));
  }

  function spawnThunderBolt(x, z, warnDur) {
    const group = new THREE.Group();
    group.position.set(x, 0, z);

    // 地面紫金预警圈
    const warnMat = new THREE.MeshBasicMaterial({
      color: 0xd07aff,
      transparent: true,
      opacity: 0.82,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const warnRing = new THREE.Mesh(new THREE.RingGeometry(1.15, 1.68, 32), warnMat);
    warnRing.rotation.x = -Math.PI / 2;
    warnRing.position.y = 0.14;
    group.add(warnRing);

    const warnCore = new THREE.Mesh(
      new THREE.CircleGeometry(1.15, 24),
      new THREE.MeshBasicMaterial({ color: 0x7729d6, transparent: true, opacity: 0.25, side: THREE.DoubleSide, depthWrite: false })
    );
    warnCore.rotation.x = -Math.PI / 2;
    warnCore.position.y = 0.12;
    group.add(warnCore);

    // 粗壮九霄紫电雷柱（劈落阶段显形）
    const boltGroup = new THREE.Group();
    boltGroup.visible = false;
    const coreCyl = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.42, 14.5, 12),
      new THREE.MeshBasicMaterial({ color: 0xf4e8ff, transparent: true, opacity: 0.96, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    coreCyl.position.y = 7.25;
    boltGroup.add(coreCyl);

    const outerCyl = new THREE.Mesh(
      new THREE.CylinderGeometry(0.76, 1.12, 14.5, 14, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xa445ff, transparent: true, opacity: 0.62, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    outerCyl.position.y = 7.25;
    boltGroup.add(outerCyl);

    const zigLines = [];
    for (let i = 0; i < 3; i++) {
      const line = createZigzagLightning(14.5, 0.95, i === 0 ? 0xffffff : 0xd58aff);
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
      group,
      x,
      z,
      warnDur: warnDur || 0.55,
      timer: 0,
      struck: false,
      cleaved: false,
      warnRing,
      warnCore,
      boltGroup,
      impactRing,
      zigLines,
      strikeDur: 0.72,
    });
  }

  function spawnBossProjectile(origin, target) {
    const mesh = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.32, 1),
      new THREE.MeshBasicMaterial({ color: 0xd066ff })
    );
    mesh.position.copy(origin);
    const dir = target.clone().sub(origin).normalize();
    scene.add(mesh);
    bossProjectiles.push({
      mesh,
      pos: origin.clone(),
      vel: dir.multiplyScalar(9.5),
      life: 2.8,
      intercepted: false,
    });
  }

  // -------------------- 3D 投影对象池化伤害/神通飘字（24 槽位，零 GC） --------------------
  const FLOAT_POOL_SIZE = 24;
  const floatPool = [];
  for (let i = 0; i < FLOAT_POOL_SIZE; i++) {
    const el = document.createElement('div');
    el.className = 'float-num';
    floatLayerEl.appendChild(el);
    floatPool.push({
      el,
      active: false,
      worldPos: new THREE.Vector3(),
      velY: 1.5,
      life: 0,
      maxLife: 0.95,
    });
  }
  const projVec = new THREE.Vector3();

  function spawnFloatText(worldPos, text, color, scale) {
    let slot = floatPool.find((f) => !f.active);
    if (!slot) slot = floatPool[0];
    slot.active = true;
    slot.worldPos.copy(worldPos);
    slot.worldPos.x += (rand() - 0.5) * 0.9;
    slot.worldPos.y += 0.25 + rand() * 0.45;
    slot.velY = 1.65;
    slot.life = 0.95;
    slot.maxLife = 0.95;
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
      const alpha = clamp(f.life / 0.35, 0, 1);
      f.el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -50%)`;
      f.el.style.opacity = alpha.toFixed(2);
    }
    return activeCount;
  }

  // -------------------- 战斗日志与横幅 --------------------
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
    while (combatLogEl.children.length > 6) {
      combatLogEl.removeChild(combatLogEl.lastChild);
    }
  }

  // -------------------- 核心战斗状态 --------------------
  const audio = new XianxiaAudio();
  const feedback = new FeedbackDirector(audio);

  const keys = Object.create(null);
  const swordStates = [];
  for (let i = 0; i < SWORD_COUNT; i++) {
    swordStates.push({
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      phase: (i / SWORD_COUNT) * Math.PI * 2,
      state: 'orbit', // orbit | rain_rise | rain_dive | chase | intercept
      diveDelay: (i % 12) * 0.065 + Math.floor(i / 12) * 0.14,
      diveTimer: 0,
      targetPos: new THREE.Vector3(),
      burstId: '',
      hitDone: false,
      color: new THREE.Color(0x5ce6df),
    });
  }

  const state = {
    simTime: 0,
    autoPlay: isAutosceneMode,
    scriptTime: 0,
    scriptCursor: 0,
    burstSerial: 0,

    // 仙修状态
    playerPos: new THREE.Vector3(-4.2, 0, 2.2),
    playerRotY: 0.9,
    playerHp: 1000,
    playerMaxHp: 1000,
    playerQi: 100,
    playerDao: 65,
    formation: 0, // 0 两仪护体, 1 诛仙剑雨, 2 锁妖绞杀
    slashCooldown: 0,
    slashAnim: 0,
    slashCombo: 0,
    dodgeCooldown: 0,
    dodgeTimer: 0,
    dodgeDir: new THREE.Vector3(1, 0, 0),
    daoDoubleTimer: 0,

    // 法天象地（2.6× 巨神法相）
    titanTimer: 0,
    titanScale: 1.0,
    titanCleaveTimer: 0,

    // 番天印状态
    sealActive: false,
    sealPhase: 'idle', // rise | slam | fade
    sealTimer: 0,
    sealPos: new THREE.Vector3(),
    sealShockTimer: 0,

    // 九宫困仙阵状态
    arrayTimer: 0,
    arrayPos: new THREE.Vector3(),

    // 化神期妖尊 Boss 状态
    bossPos: new THREE.Vector3(3.4, 0, -2.0),
    bossRotY: -2.2,
    bossHp: 4200,
    bossMaxHp: 4200,
    bossHpLag: 4200,
    bossShield: 1000,
    bossMaxShield: 1000,
    bossShieldRegenDelay: 0,
    bossKnockback: new THREE.Vector3(),
    bossAiTimer: 0,
    bossPressureBrokenTimer: 0,

    // 威压波状态
    pressureActive: false,
    pressureRadius: 0,
    pressureMaxRadius: 11.5,
    pressureHitChecked: false,
    pressureWarnTimer: 0,
  };

  function clearTransientVfx() {
    for (let i = 0; i < dodgeClones.length; i++) scene.remove(dodgeClones[i].group);
    dodgeClones.length = 0;
    for (let i = 0; i < thunderBolts.length; i++) scene.remove(thunderBolts[i].group);
    thunderBolts.length = 0;
    for (let i = 0; i < bossProjectiles.length; i++) scene.remove(bossProjectiles[i].mesh);
    bossProjectiles.length = 0;
    for (let i = 0; i < burstParticles.length; i++) scene.remove(burstParticles[i].mesh);
    burstParticles.length = 0;
    for (let i = 0; i < floatPool.length; i++) {
      floatPool[i].active = false;
      floatPool[i].el.style.display = 'none';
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

    state.playerPos.set(-4.0, 0, 2.5);
    state.playerRotY = Math.atan2(3.4 - (-4.0), -2.0 - 2.5);
    state.playerHp = state.playerMaxHp;
    state.playerQi = 100;
    state.playerDao = 68;
    state.formation = 0;
    state.slashCooldown = 0;
    state.slashAnim = 0;
    state.slashCombo = 0;
    state.dodgeCooldown = 0;
    state.dodgeTimer = 0;
    state.daoDoubleTimer = 0;

    state.titanTimer = 0;
    state.titanScale = 1.0;
    state.titanCleaveTimer = 0;

    state.sealActive = false;
    state.sealPhase = 'idle';
    state.sealTimer = 0;
    state.sealShockTimer = 0;
    sealGroup.visible = false;
    sealShockRing.material.opacity = 0;

    state.arrayTimer = 0;
    ninePalaceGroup.visible = false;

    state.bossPos.set(3.2, 0, -2.0);
    state.bossHp = state.bossMaxHp;
    state.bossHpLag = state.bossMaxHp;
    state.bossShield = state.bossMaxShield;
    state.bossShieldRegenDelay = 0;
    state.bossKnockback.set(0, 0, 0);
    state.bossAiTimer = 0.6;
    state.bossPressureBrokenTimer = 0;

    state.pressureActive = false;
    state.pressureRadius = 0;
    state.pressureWarnTimer = 0;
    bossRig.pressureWaveMat.opacity = 0;
    bossRig.pressureWallMat.opacity = 0;
    skySwordCircleGroup.visible = false;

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

  // -------------------- 伤害与破盾结算（接入七通道防崩） --------------------
  function damageBoss(rawDmg, shieldBonus, opts) {
    const o = opts || {};
    const daoMult = state.daoDoubleTimer > 0 ? 1.35 : 1.0;
    const titanMult = state.titanTimer > 0 ? 1.65 : 1.0;
    const finalDmg = Math.round(rawDmg * daoMult * titanMult);

    let shieldBrokenNow = false;
    if (state.bossShield > 0) {
      const shieldHit = Math.round(finalDmg * (shieldBonus || 1.0));
      state.bossShield = Math.max(0, state.bossShield - shieldHit);
      state.bossShieldRegenDelay = 4.2;
      feedback.shieldFlash = 1.0;
      if (state.bossShield <= 0) {
        shieldBrokenNow = true;
      }
      // 护盾存在时本体承受 45% 穿透伤害
      state.bossHp = Math.max(120, state.bossHp - Math.round(finalDmg * 0.45));
    } else {
      state.bossHp = Math.max(120, state.bossHp - finalDmg);
    }

    // 防止在演示里 Boss 血条清零后无目标：低于 160 自动重聚妖元回弹一点
    if (state.bossHp <= 130 && !state.autoPlay) {
      state.bossHp = state.bossMaxHp;
      state.bossShield = state.bossMaxShield;
      showBanner('化神妖尊重聚魔元 · 再战九霄！', 1.4);
      pushLog('妖尊血量归零后重聚灵罡，战斗无缝续战。', 'violet');
    }

    feedback.bossRimFlash = 1.0;

    // 顿帧与顿帧解除首帧击退/粒子爆发
    const kbVec = state.bossPos.clone().sub(state.playerPos).setY(0).normalize().multiplyScalar(o.knockback || 1.2);
    const hitPos = state.bossPos.clone().add(new THREE.Vector3(0, 2.2, 0));

    feedback.requestHitstop(o.hitstopFrames || 0, o.label || '命中', {
      burstId: o.burstId,
      onRelease: () => {
        state.bossKnockback.add(kbVec);
        if (o.trauma) feedback.addTrauma(o.trauma);
        spawnParticles(hitPos, o.sparkColor || 0xffe07a, o.sparkCount || 8, 5.5, 0.13);
        if (shieldBrokenNow) {
          spawnParticles(hitPos, 0xd480ff, 26, 8.8, 0.22);
          spawnParticles(hitPos, 0xffd75e, 14, 7.2, 0.17);
          feedback.triggerEdgeFlash(true, 0.45);
          showBanner('🔱 灵罡护盾碎裂 · 妖尊受创！', 1.5);
          pushLog('紫金灵罡护盾被强力击碎，爆散灵罡碎晶！', 'gold');
          spawnFloatText(hitPos.clone().add(new THREE.Vector3(0, 1.0, 0)), '灵罡破盾！', '#f5cc66', 1.38);
        }
      },
    });

    if (!o.silentFloat) {
      const tag = o.crit ? `✦ ${finalDmg}` : `${finalDmg}`;
      spawnFloatText(hitPos, tag, o.floatColor || (o.crit ? '#ffe680' : '#8ef7f0'), o.crit ? 1.22 : 0.96);
    }
    if (o.chime) {
      audio.playSwordChime(o.chimeStep);
    }
    state.playerDao = clamp(state.playerDao + (state.daoDoubleTimer > 0 ? 5.2 : 2.6), 0, 100);
  }

  // -------------------- 招式与神通实现 --------------------
  function triggerSlash() {
    if (state.slashCooldown > 0 || feedback.hitstopRemaining > 0) {
      feedback.bufferInput('slash', '灵剑连斩');
      return;
    }
    state.slashCooldown = state.titanTimer > 0 ? 0.34 : 0.26;
    state.slashAnim = 0.28;
    state.slashCombo = (state.slashCombo + 1) % 3;

    // 面向妖尊并前冲一小步
    const toBoss = state.bossPos.clone().sub(state.playerPos).setY(0);
    const dist = toBoss.length();
    if (dist > 0.01) {
      state.playerRotY = Math.atan2(toBoss.x, toBoss.z);
      if (dist > 2.4) {
        state.playerPos.addScaledVector(toBoss.normalize(), Math.min(1.4, dist - 2.2));
      }
    }

    const isTitan = state.titanTimer > 0;
    const reach = isTitan ? 7.8 : 4.6;
    state.playerQi = clamp(state.playerQi + 10, 0, 100);
    audio.playSwordChime(state.slashCombo + (isTitan ? 3 : 0));

    // 法天象地状态下挥剑可直接硬撼劈碎天际紫电劫雷柱！
    if (isTitan) {
      state.titanCleaveTimer = 0.42;
      let cleavedCount = 0;
      for (let i = 0; i < thunderBolts.length; i++) {
        const b = thunderBolts[i];
        if (!b.cleaved && b.timer >= b.warnDur * 0.4) {
          b.cleaved = true;
          b.struck = true;
          b.boltGroup.visible = false;
          b.warnRing.visible = false;
          b.warnCore.visible = false;
          cleavedCount++;
          const mid = new THREE.Vector3(b.x, 3.6, b.z);
          spawnParticles(mid, 0xc878ff, 22, 9.5, 0.24);
          spawnParticles(mid, 0xffe27a, 18, 8.8, 0.2);
          spawnFloatText(mid, '⚡ 法相劈碎天劫！', '#ffe680', 1.35);
        }
      }
      if (cleavedCount > 0) {
        audio.playThunder(true);
        feedback.triggerEdgeFlash(true, 0.65);
        feedback.requestHitstop(9, '法相劈雷', {
          onRelease: () => feedback.addTrauma(0.72),
        });
        showBanner('👑 法天象地 · 擎天金剑劈碎九霄紫电劫雷！', 1.65);
        pushLog(`法天象地巨神一剑劈碎 ${cleavedCount} 道九霄紫电劫雷！`, 'gold');
        damageBoss(520, 1.5, { hitstopFrames: 0, crit: true, floatColor: '#ffe07a', sparkColor: 0xd080ff, sparkCount: 16 });
        return;
      }
    }

    if (dist <= reach) {
      damageBoss(isTitan ? 320 : 125 + state.slashCombo * 30, isTitan ? 1.35 : 0.9, {
        hitstopFrames: isTitan ? 5 : 2,
        label: isTitan ? '法相重斩' : '灵剑连斩',
        trauma: isTitan ? 0.45 : 0.18,
        knockback: isTitan ? 2.4 : 0.7,
        crit: isTitan || state.slashCombo === 2,
        sparkColor: isTitan ? 0xffe07a : 0x6ef7ff,
        sparkCount: isTitan ? 16 : 9,
      });
    }
  }

  function triggerDodge() {
    if (state.dodgeCooldown > 0 || feedback.hitstopRemaining > 0) {
      feedback.bufferInput('dodge', '缩地成寸');
      return;
    }
    state.dodgeCooldown = 0.55;
    state.dodgeTimer = 0.24;

    // 计算侧向闪避向量
    const toBoss = state.bossPos.clone().sub(state.playerPos).setY(0).normalize();
    const perp = new THREE.Vector3(-toBoss.z, 0, toBoss.x);
    state.dodgeDir.copy(perp).addScaledVector(toBoss, -0.25).normalize();

    // 原地留下金色残影分身！
    spawnGoldenClone(state.playerPos, state.playerRotY);
    spawnParticles(state.playerPos.clone().add(new THREE.Vector3(0, 1.2, 0)), 0xffe27a, 14, 4.8, 0.14);
    audio.playDodge();

    // 判定是否在威压波或劫雷预警瞬间完美闪避！
    const distToBoss = state.playerPos.distanceTo(state.bossPos);
    const nearPressureWave = state.pressureActive && Math.abs(state.pressureRadius - distToBoss) < 3.6;
    const nearPressureWarn = state.pressureWarnTimer > 0;
    let nearThunder = false;
    for (let i = 0; i < thunderBolts.length; i++) {
      const b = thunderBolts[i];
      if (!b.cleaved && Math.hypot(b.x - state.playerPos.x, b.z - state.playerPos.z) < 3.2) {
        nearThunder = true;
        break;
      }
    }

    if (nearPressureWave || nearPressureWarn || nearThunder) {
      state.bossPressureBrokenTimer = 4.2;
      state.daoDoubleTimer = 4.2;
      state.pressureActive = false;
      state.pressureWarnTimer = 0;
      bossRig.pressureWaveMat.opacity = 0;
      bossRig.pressureWallMat.opacity = 0;
      state.playerQi = clamp(state.playerQi + 38, 0, 100);
      state.playerDao = clamp(state.playerDao + 26, 0, 100);

      feedback.triggerEdgeFlash(true, 0.25);
      feedback.requestHitstop(4, '完美闪避', {
        onRelease: () => feedback.addTrauma(0.32),
      });
      showBanner('✨ 缩地成寸 · 金身残影破除化神威压！（真元回复 · 道心×2）', 1.6);
      pushLog('完美闪避触发缩地成寸，留下金色分身并击碎化神威压，获双倍道心！', 'gold');
      spawnFloatText(state.playerPos.clone().add(new THREE.Vector3(0, 2.4, 0)), '破威压 · 道心×2！', '#ffe680', 1.32);
    } else {
      spawnFloatText(state.playerPos.clone().add(new THREE.Vector3(0, 2.1, 0)), '缩地成寸', '#7ef8f0', 1.05);
    }
  }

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
        s.diveDelay = 0.22 + (i % 12) * 0.048 + Math.floor(i / 12) * 0.14;
        s.burstId = burstId;
        s.hitDone = false;
      } else {
        s.state = 'orbit';
        s.hitDone = false;
      }
    }

    syncFormationUI();
    audio.playSwordChime(next * 2);

    if (next === 0) {
      showBanner('☯️ 两仪护体阵 · 36 飞剑阴阳护主截击反刺', 1.2);
      pushLog('切换【两仪护体阵】：36 柄飞剑环身护体并自动拦截妖尊魔弹。');
    } else if (next === 1) {
      showBanner('⚔️ 诛仙剑雨阵 · 36 飞剑万剑归宗倾泻（首剑2f / 余35剑0f）', 1.45);
      pushLog('切换【诛仙剑雨阵】：36 剑升空展阵倾泻，首剑 2f 顿帧、余 35 剑 0f 防崩！', 'gold');
    } else {
      showBanner('🌀 锁妖绞杀阵 · 36 飞剑双螺旋围猎破盾', 1.2);
      pushLog('切换【锁妖绞杀阵】：36 剑化作高速双螺旋剑流持续绞杀妖尊。');
    }
  }

  function triggerPantianSeal() {
    if (state.sealActive || feedback.hitstopRemaining > 0) {
      feedback.bufferInput('seal', '番天印');
      return;
    }
    state.sealActive = true;
    state.sealPhase = 'rise';
    state.sealTimer = 0;
    state.sealPos.set(state.bossPos.x, 9.6, state.bossPos.z);
    sealGroup.position.copy(state.sealPos);
    sealGroup.scale.setScalar(0.65);
    sealGroup.visible = true;
    state.playerQi = clamp(state.playerQi - 18, 0, 100);
    showBanner('🔱 本命法宝 · 番天印镇压九天！（7f 重顿帧 + 6 剑追击）', 1.5);
    pushLog('祭出本命法宝【番天印】：九天降印镇压妖尊灵罡护盾！', 'gold');
  }

  function triggerNinePalaceArray() {
    if (feedback.hitstopRemaining > 0) {
      feedback.bufferInput('array', '九宫困仙阵');
      return;
    }
    state.arrayTimer = 6.5;
    state.arrayPos.set(
      lerp(state.playerPos.x, state.bossPos.x, 0.55),
      0,
      lerp(state.playerPos.z, state.bossPos.z, 0.55)
    );
    ninePalaceGroup.position.copy(state.arrayPos);
    ninePalaceGroup.visible = true;
    audio.playSwordChime(2);
    spawnParticles(state.arrayPos.clone().add(new THREE.Vector3(0, 0.4, 0)), 0x5ce6df, 18, 5.2, 0.14);
    showBanner('💠 九宫聚灵·困仙阵成！（妖尊减速 45% · 持续回真元）', 1.35);
    pushLog('刻画【九宫困仙阵】：青金阵纹困锁妖尊并持续回复真元。');
  }

  function triggerTitanMode() {
    if (feedback.hitstopRemaining > 0) {
      feedback.bufferInput('titan', '法天象地');
      return;
    }
    state.titanTimer = 5.6;
    state.playerDao = 100;
    feedback.triggerEdgeFlash(true, 0.58);
    feedback.addTrauma(0.55);
    audio.playSealImpact();
    spawnParticles(state.playerPos.clone().add(new THREE.Vector3(0, 2.2, 0)), 0xffe27a, 28, 7.6, 0.22);
    showBanner('👑 终极神通 · 法天象地！（2.6× 金色巨神法相降临，挥剑硬撼九霄劫雷）', 1.85);
    pushLog('开启终极神通【法天象地】：化作 2.6× 擎天金色巨神，相机平滑拉远仰视！', 'gold');

    // 立刻引动九霄紫电劫雷，供巨神法相劈雷爽感！
    const midX = lerp(state.playerPos.x, state.bossPos.x, 0.55);
    const midZ = lerp(state.playerPos.z, state.bossPos.z, 0.55);
    spawnThunderBolt(midX, midZ, 0.42);
    spawnThunderBolt(midX + 2.0, midZ - 1.5, 0.62);
    spawnThunderBolt(midX - 1.8, midZ + 1.4, 0.78);
  }

  function syncFormationUI() {
    const f = FORMATIONS[state.formation];
    phaseBadgeEl.textContent = `${f.short}阵 · 36 飞剑运转`;
    hudFormationNameEl.textContent = `${f.name}（36 飞剑）`;
    hudFormationTipEl.textContent = f.tip;
    for (let i = 0; i < formBtnEls.length; i++) {
      formBtnEls[i].classList.toggle('active', Number(formBtnEls[i].dataset.form) === state.formation);
    }
  }

  // -------------------- 36 柄飞剑 InstancedMesh 实时编队驱动 --------------------
  const dummyObj = new THREE.Object3D();
  const tmpTarget = new THREE.Vector3();
  const tmpColor = new THREE.Color();

  function triggerSixSwordFollowUp() {
    const burstId = `seal-chase-${++state.burstSerial}`;
    for (let i = 0; i < 6; i++) {
      const s = swordStates[i * 6];
      s.state = 'chase';
      s.diveTimer = 0;
      s.diveDelay = i * 0.055;
      s.burstId = burstId;
      s.hitDone = false;
      const a = (i / 6) * Math.PI * 2;
      s.pos.set(state.bossPos.x + Math.cos(a) * 5.2, 4.6 + (i % 2) * 1.1, state.bossPos.z + Math.sin(a) * 5.2);
    }
    pushLog('番天印词条联动：自动召引 6 柄金虹飞剑追击穿刺妖尊！', 'gold');
  }

  function updateFlyingSwords(dt) {
    const t = state.simTime;
    const f = state.formation;
    skySwordCircleGroup.visible = (f === 1);
    if (f === 1) {
      skySwordCircleGroup.position.set(state.bossPos.x, 6.7, state.bossPos.z);
      skyRing1.rotation.z = t * 1.4;
      skyRing2.rotation.z = -t * 2.1;
    }

    const playerForward = new THREE.Vector3(Math.sin(state.playerRotY), 0, Math.cos(state.playerRotY));
    const playerRight = new THREE.Vector3(Math.cos(state.playerRotY), 0, -Math.sin(state.playerRotY));
    const bossCenter = state.bossPos.clone().add(new THREE.Vector3(0, 2.2, 0));

    // 两仪护体阵：检测妖尊飞弹并派遣空闲飞剑拦截
    if (f === 0) {
      for (let p = 0; p < bossProjectiles.length; p++) {
        const proj = bossProjectiles[p];
        if (!proj.intercepted && proj.pos.distanceTo(state.playerPos) < 6.4) {
          proj.intercepted = true;
          const guardIdx = (p * 5) % SWORD_COUNT;
          swordStates[guardIdx].state = 'intercept';
          swordStates[guardIdx].targetPos.copy(proj.pos);
          swordStates[guardIdx].diveTimer = 0;
          spawnParticles(proj.pos, 0x5ce6df, 12, 5.8, 0.14);
          spawnFloatText(proj.pos, '剑阵截击反刺！', '#5ce6df', 1.05);
          audio.playSwordChime(guardIdx);
          scene.remove(proj.mesh);
          bossProjectiles.splice(p, 1);
          p--;
          damageBoss(85, 0.85, {
            hitstopFrames: 0,
            sparkColor: 0x5ce6df,
            sparkCount: 6,
            silentFloat: true,
          });
        }
      }
    }

    for (let i = 0; i < SWORD_COUNT; i++) {
      const s = swordStates[i];
      let scaleBoost = state.titanTimer > 0 ? 1.38 : 1.0;

      if (s.state === 'chase') {
        s.diveTimer += dt;
        if (s.diveTimer >= s.diveDelay) {
          tmpTarget.copy(bossCenter);
          s.pos.lerp(tmpTarget, 1 - Math.exp(-15 * dt));
          dummyObj.position.copy(s.pos);
          dummyObj.lookAt(tmpTarget);
          tmpColor.setHex(0xffe066);
          scaleBoost = 1.45;
          if (!s.hitDone && s.pos.distanceTo(tmpTarget) < 1.15) {
            s.hitDone = true;
            damageBoss(95, 1.35, {
              hitstopFrames: 2, // 仅首剑停 2f，其余 5 剑由 burstId 置 0f
              burstId: s.burstId,
              label: '联动追击剑',
              chime: true,
              chimeStep: i % 6,
              sparkColor: 0xffe066,
              sparkCount: 6,
              silentFloat: i % 2 !== 0,
            });
            s.state = 'orbit';
          }
        } else {
          dummyObj.position.copy(s.pos);
          dummyObj.lookAt(bossCenter);
          tmpColor.setHex(0xffe066);
        }
      } else if (s.state === 'intercept') {
        s.diveTimer += dt;
        s.pos.lerp(bossCenter, 1 - Math.exp(-14 * dt));
        dummyObj.position.copy(s.pos);
        dummyObj.lookAt(bossCenter);
        tmpColor.setHex(0x88fff6);
        if (s.diveTimer > 0.34) s.state = 'orbit';
      } else if (f === 0) {
        // ① 两仪护体阵：内外两圈太极剑轮悬于仙修身后，剑尖直指妖尊
        const isOuter = i >= 16;
        const ringIdx = isOuter ? (i - 16) : i;
        const ringTotal = isOuter ? 20 : 16;
        const spin = isOuter ? t * 1.45 : -t * 2.05;
        const angle = (ringIdx / ringTotal) * Math.PI * 2 + spin;
        const radius = (isOuter ? 2.65 : 1.72) * (state.titanTimer > 0 ? 1.85 : 1.0);

        const baseCenter = state.playerPos.clone()
          .addScaledVector(playerForward, -1.15 * state.titanScale)
          .add(new THREE.Vector3(0, 2.25 * state.titanScale, 0));

        const desired = baseCenter
          .addScaledVector(playerRight, Math.cos(angle) * radius)
          .add(new THREE.Vector3(0, Math.sin(angle) * radius * 0.72, 0))
          .addScaledVector(playerForward, Math.sin(angle * 2) * 0.28);

        s.pos.lerp(desired, 1 - Math.exp(-11 * dt));
        dummyObj.position.copy(s.pos);
        dummyObj.lookAt(bossCenter);
        tmpColor.setHex(isOuter ? 0x5ce6df : 0xf5cc66);
      } else if (f === 1) {
        // ② 诛仙剑雨阵：升至高空金色剑阵，分波暴雨倾泻穿刺妖尊
        s.diveTimer += dt;
        const ringA = (i / SWORD_COUNT) * Math.PI * 2 + t * 0.85;
        const ringR = 1.6 + (i % 3) * 1.15;
        const skySpot = new THREE.Vector3(
          state.bossPos.x + Math.cos(ringA) * ringR,
          6.7 + Math.sin(t * 4 + i) * 0.22,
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
              state.bossPos.x + Math.cos(ringA) * 0.85,
              0.35,
              state.bossPos.z + Math.sin(ringA) * 0.85
            );
          }
        } else {
          // 暴雨高速俯冲
          const toGround = s.targetPos.clone().sub(s.pos);
          const dist = toGround.length();
          const stepDist = 26.0 * dt;
          if (dist <= stepDist || s.pos.y <= 0.5) {
            if (!s.hitDone) {
              s.hitDone = true;
              // 万剑归宗护栏：只停首剑 2f，其余 35 剑 0f！
              damageBoss(42, 1.15, {
                hitstopFrames: 2,
                burstId: s.burstId,
                label: '万剑归宗首剑',
                trauma: i === 0 ? 0.34 : 0.015,
                knockback: 0.08,
                chime: i % 2 === 0,
                chimeStep: Math.floor(i / 2) % PENTATONIC.length,
                sparkColor: 0xffdc70,
                sparkCount: i % 3 === 0 ? 4 : 2,
                silentFloat: i % 4 !== 0,
                floatColor: '#ffe07a',
              });
            }
            // 循环下一波剑雨
            if (s.diveTimer > s.diveDelay + 0.65) {
              s.state = 'rain_rise';
              s.diveTimer = 0;
              s.diveDelay = 0.22 + (i % 12) * 0.045;
              if (i === 0) {
                state.burstSerial++;
              }
              s.burstId = `rain-${state.burstSerial}`;
              s.pos.copy(skySpot);
            }
          } else {
            s.pos.addScaledVector(toGround.normalize(), stepDist);
          }
          dummyObj.position.copy(s.pos);
          dummyObj.lookAt(s.targetPos);
          tmpColor.setHex(0xfff0a3);
          scaleBoost = 1.25;
        }
      } else {
        // ③ 锁妖绞杀阵：双螺旋剑流高速环绕妖尊绞杀
        const strand = i % 2;
        const phase = (i / SWORD_COUNT) * Math.PI * 2 + t * (4.6 + strand * 0.6) + strand * Math.PI;
        const r = 2.45 + Math.sin(t * 5 + i) * 0.55;
        const y = 0.75 + ((i * 0.21 + t * 2.4) % 3.6);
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

        // 定期触发锁妖绞杀伤害（五声音阶递增）
        if (Math.floor((t + i * 0.09) * 3.2) !== Math.floor((t - dt + i * 0.09) * 3.2) && i % 6 === 0) {
          damageBoss(38, 1.25, {
            hitstopFrames: 0,
            chime: true,
            chimeStep: Math.floor(t * 5) % PENTATONIC.length,
            sparkColor: 0x7ef8ff,
            sparkCount: 3,
            silentFloat: i !== 0,
            floatColor: '#9ceeff',
          });
        }
      }

      if (state.titanTimer > 0) {
        tmpColor.lerp(cGold, 0.55);
      }

      dummyObj.scale.setScalar(scaleBoost);
      dummyObj.updateMatrix();
      swordInstanced.setMatrixAt(i, dummyObj.matrix);
      swordInstanced.setColorAt(i, tmpColor);

      dummyObj.scale.set(scaleBoost, scaleBoost, scaleBoost * (f === 1 && s.state === 'rain_dive' ? 1.85 : 1.15));
      dummyObj.updateMatrix();
      swordTrailInstanced.setMatrixAt(i, dummyObj.matrix);
      swordTrailInstanced.setColorAt(i, tmpColor);
    }

    swordInstanced.instanceMatrix.needsUpdate = true;
    if (swordInstanced.instanceColor) swordInstanced.instanceColor.needsUpdate = true;
    swordTrailInstanced.instanceMatrix.needsUpdate = true;
    if (swordTrailInstanced.instanceColor) swordTrailInstanced.instanceColor.needsUpdate = true;
  }

  // -------------------- 5 秒循环高光剧本（用于 ?autoscene=1 GIF 录帧与「5秒高光演示」） --------------------
  const SCRIPT_EVENTS = [
    {
      t: 0.05,
      run: () => {
        // 妖尊展开化神威压紫环 + 预警劫雷
        state.pressureActive = true;
        state.pressureRadius = 2.4;
        state.pressureHitChecked = false;
        bossRig.pressureWave.position.set(state.bossPos.x, 0.22, state.bossPos.z);
        bossRig.pressureWall.position.set(state.bossPos.x, 0.62, state.bossPos.z);
        spawnThunderBolt(state.playerPos.x + 1.2, state.playerPos.z - 0.6, 0.75);
      },
    },
    {
      t: 0.42,
      run: () => {
        // 完美闪避留金色分身破除威压 + 铺开九宫困仙阵
        state.pressureRadius = Math.max(1.2, state.playerPos.distanceTo(state.bossPos) - 0.35);
        triggerDodge();
      },
    },
    {
      t: 0.78,
      run: () => {
        triggerNinePalaceArray();
      },
    },
    {
      t: 1.18,
      run: () => {
        // 36 柄飞剑切换诛仙剑雨阵高空结阵倾泻
        setFormation(1);
      },
    },
    {
      t: 1.88,
      run: () => {
        // 祭出本命法宝番天印，九天镇压轰碎妖尊紫金灵罡盾 + 6 剑追击
        triggerPantianSeal();
      },
    },
    {
      t: 2.86,
      run: () => {
        // 开启终极神通法天象地（2.6× 擎天金色巨神法相，相机平滑拉远仰视）
        triggerTitanMode();
      },
    },
    {
      t: 3.55,
      run: () => {
        // 法天象地巨神挥动擎天巨剑劈碎九霄紫电劫雷
        triggerSlash();
      },
    },
    {
      t: 4.18,
      run: () => {
        // 追加一道紫电劫雷并二度法相巨剑斩碎收尾
        spawnThunderBolt(lerp(state.playerPos.x, state.bossPos.x, 0.5), lerp(state.playerPos.z, state.bossPos.z, 0.5), 0.22);
      },
    },
    {
      t: 4.38,
      run: () => {
        setFormation(2);
        triggerSlash();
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

  // -------------------- 主仿真步进 --------------------
  function stepSimulation(rawDt) {
    const dtClamped = clamp(rawDt, 0.001, 0.05);
    const simDt = feedback.stepRealTime(dtClamped);

    // 真实时间横幅/缓冲检测
    if (bannerTimer > 0) {
      bannerTimer -= dtClamped;
      if (bannerTimer <= 0) centerBannerEl.classList.remove('show');
    }

    // 120ms 输入缓冲消费（非顿帧时立刻消费，绝不吞键！）
    if (simDt > 0 && !state.autoPlay) {
      const buffered = feedback.consumeBuffered((act) => {
        if (act === 'slash') return state.slashCooldown <= 0;
        if (act === 'dodge') return state.dodgeCooldown <= 0;
        if (act === 'seal') return !state.sealActive;
        return true;
      });
      if (buffered) {
        if (buffered.action === 'slash') triggerSlash();
        else if (buffered.action === 'dodge') triggerDodge();
        else if (buffered.action === 'seal') triggerPantianSeal();
        else if (buffered.action === 'array') triggerNinePalaceArray();
        else if (buffered.action === 'titan') triggerTitanMode();
      }
    }

    // 顿帧时仍需更新相机震屏与 HUD，但角色/弹幕时间冻结
    if (simDt > 0) {
      state.simTime += simDt;

      if (state.autoPlay) {
        updateAutoScript(simDt);
      }

      // 冷却与增益倒计时
      state.slashCooldown = Math.max(0, state.slashCooldown - simDt);
      state.slashAnim = Math.max(0, state.slashAnim - simDt);
      state.dodgeCooldown = Math.max(0, state.dodgeCooldown - simDt);
      state.daoDoubleTimer = Math.max(0, state.daoDoubleTimer - simDt);
      state.bossPressureBrokenTimer = Math.max(0, state.bossPressureBrokenTimer - simDt);
      state.titanCleaveTimer = Math.max(0, state.titanCleaveTimer - simDt);
      state.playerQi = clamp(state.playerQi + (state.arrayTimer > 0 ? 15 : 5.5) * simDt, 0, 100);

      // 法天象地 2.6× 平滑变身插值
      if (state.titanTimer > 0) {
        state.titanTimer = Math.max(0, state.titanTimer - simDt);
        state.titanScale = damp(state.titanScale, 2.6, 5.5, simDt);
      } else {
        state.titanScale = damp(state.titanScale, 1.0, 5.5, simDt);
      }

      // 玩家御风身法移动（WASD 或闪避滑行）
      if (state.dodgeTimer > 0) {
        state.dodgeTimer = Math.max(0, state.dodgeTimer - simDt);
        state.playerPos.addScaledVector(state.dodgeDir, 18.5 * simDt);
      } else if (!state.autoPlay) {
        let mx = 0;
        let mz = 0;
        if (keys.KeyW || keys.ArrowUp) mz -= 1;
        if (keys.KeyS || keys.ArrowDown) mz += 1;
        if (keys.KeyA || keys.ArrowLeft) mx -= 1;
        if (keys.KeyD || keys.ArrowRight) mx += 1;
        if (mx !== 0 || mz !== 0) {
          const len = Math.hypot(mx, mz);
          const spd = state.bossPressureBrokenTimer > 0 ? 7.2 : 6.0;
          state.playerPos.x += (mx / len) * spd * simDt;
          state.playerPos.z += (mz / len) * spd * simDt;
          state.playerRotY = Math.atan2(mx, mz);
        }
      } else {
        // 自动演示模式下缓慢环绕优雅走位
        const orbitA = 2.42 + Math.sin(state.scriptTime * 0.9) * 0.45;
        const targetX = Math.cos(orbitA) * 4.8;
        const targetZ = Math.sin(orbitA) * 4.4;
        state.playerPos.x = damp(state.playerPos.x, targetX, 2.2, simDt);
        state.playerPos.z = damp(state.playerPos.z, targetZ, 2.2, simDt);
        state.playerRotY = Math.atan2(state.bossPos.x - state.playerPos.x, state.bossPos.z - state.playerPos.z);
      }

      // 限制在浮空玉石仙台内
      const pDist = Math.hypot(state.playerPos.x, state.playerPos.z);
      if (pDist > ARENA_RADIUS - 0.9) {
        state.playerPos.multiplyScalar((ARENA_RADIUS - 0.9) / pDist);
      }

      // Boss 位移、击退衰减与九宫阵减速
      const inArray = state.arrayTimer > 0 && state.bossPos.distanceTo(state.arrayPos) < 4.2;
      const bossSlow = inArray ? 0.55 : 1.0;

      state.bossPos.addScaledVector(state.bossKnockback, simDt * 3.6);
      state.bossKnockback.multiplyScalar(Math.exp(-7.5 * simDt));
      const bDist = Math.hypot(state.bossPos.x, state.bossPos.z);
      if (bDist > ARENA_RADIUS - 1.5) {
        state.bossPos.multiplyScalar((ARENA_RADIUS - 1.5) / bDist);
      }
      state.bossRotY = Math.atan2(state.playerPos.x - state.bossPos.x, state.playerPos.z - state.bossPos.z);

      // 妖尊滞后残影血条平滑追赶
      state.bossHpLag = damp(state.bossHpLag, state.bossHp, 3.5, simDt);
      if (state.bossShield <= 0) {
        state.bossShieldRegenDelay -= simDt;
        if (state.bossShieldRegenDelay <= 0 && !state.autoPlay) {
          state.bossShield = state.bossMaxShield;
          pushLog('化神妖尊重新凝结紫金灵罡护盾！', 'violet');
        }
      }

      // 妖尊自由 AI（非 autoscene 脚本时周期施放威压紫环、魔弹与九霄劫雷）
      if (!state.autoPlay) {
        state.bossAiTimer -= simDt * bossSlow;
        if (state.bossAiTimer <= 0) {
          state.bossAiTimer = 3.1;
          const roll = Math.floor(state.simTime) % 3;
          if (roll === 0) {
            state.pressureActive = true;
            state.pressureRadius = 1.6;
            state.pressureHitChecked = false;
            bossRig.pressureWave.position.set(state.bossPos.x, 0.22, state.bossPos.z);
            bossRig.pressureWall.position.set(state.bossPos.x, 0.62, state.bossPos.z);
            pushLog('化神妖尊释放境界威压紫环！按 Space 缩地成寸可完美破除！', 'violet');
          } else if (roll === 1) {
            for (let k = 0; k < 2; k++) {
              spawnThunderBolt(
                state.playerPos.x + (k === 0 ? 0.5 : -1.8),
                state.playerPos.z + (k === 0 ? -0.4 : 1.5),
                0.65 + k * 0.22
              );
            }
            pushLog('妖尊召引九霄紫电劫雷！', 'violet');
          } else {
            const origin = state.bossPos.clone().add(new THREE.Vector3(0, 2.6, 0));
            spawnBossProjectile(origin, state.playerPos.clone().add(new THREE.Vector3(0, 1.3, 0)));
          }
        }
      }

      // 更新化神威压扩散紫环
      if (state.pressureActive) {
        state.pressureRadius += 7.2 * simDt * bossSlow;
        bossRig.pressureWave.scale.setScalar(state.pressureRadius);
        bossRig.pressureWall.scale.set(state.pressureRadius, 1, state.pressureRadius);
        const fade = clamp(1 - state.pressureRadius / state.pressureMaxRadius, 0, 1);
        bossRig.pressureWaveMat.opacity = fade * 0.85;
        bossRig.pressureWallMat.opacity = fade * 0.36;

        const dToPlayer = state.playerPos.distanceTo(state.bossPos);
        if (!state.pressureHitChecked && Math.abs(state.pressureRadius - dToPlayer) < 0.7 && state.dodgeTimer <= 0 && !state.autoPlay) {
          state.pressureHitChecked = true;
          state.playerHp = Math.max(200, state.playerHp - 55);
          feedback.addTrauma(0.28);
          spawnFloatText(state.playerPos.clone().add(new THREE.Vector3(0, 2.2, 0)), '威压震荡 -55', '#ff7b93', 1.05);
        }
        if (state.pressureRadius >= state.pressureMaxRadius) {
          state.pressureActive = false;
          bossRig.pressureWaveMat.opacity = 0;
          bossRig.pressureWallMat.opacity = 0;
        }
      }

      // 更新番天印下落与镇压
      if (state.sealActive) {
        state.sealTimer += simDt;
        if (state.sealPhase === 'rise') {
          const p = clamp(state.sealTimer / 0.28, 0, 1);
          state.sealPos.set(state.bossPos.x, lerp(7.4, 5.4, p), state.bossPos.z);
          sealGroup.position.copy(state.sealPos);
          sealGroup.scale.setScalar(lerp(0.6, 1.15, p));
          sealGroup.rotation.y = state.simTime * 1.4;
          if (p >= 1) {
            state.sealPhase = 'slam';
            state.sealTimer = 0;
          }
        } else if (state.sealPhase === 'slam') {
          const p = clamp(state.sealTimer / 0.14, 0, 1);
          state.sealPos.set(state.bossPos.x, lerp(5.4, 1.45, p * p), state.bossPos.z);
          sealGroup.position.copy(state.sealPos);
          sealGroup.scale.setScalar(1.22);
          if (p >= 1) {
            state.sealPhase = 'fade';
            state.sealTimer = 0;
            state.sealShockTimer = 0.65;
            sealShockRing.position.set(state.bossPos.x, 0.16, state.bossPos.z);
            audio.playSealImpact();
            feedback.triggerEdgeFlash(true, 0.42);
            damageBoss(680, 2.2, {
              hitstopFrames: 7,
              label: '番天印镇压',
              trauma: 0.72,
              knockback: 2.2,
              crit: true,
              floatColor: '#ffe066',
              sparkColor: 0xffd15c,
              sparkCount: 22,
            });
            // 词条联动触发 6 剑追击
            triggerSixSwordFollowUp();
          }
        } else {
          const p = clamp(state.sealTimer / 0.62, 0, 1);
          sealGroup.position.y = 1.3 + p * 0.9;
          sealSideMat.opacity = (1 - p) * 0.85;
          sealBotMat.opacity = (1 - p) * 0.9;
          if (p >= 1) {
            state.sealActive = false;
            sealGroup.visible = false;
            sealSideMat.opacity = 0.9;
            sealBotMat.opacity = 0.95;
          }
        }
      }

      if (state.sealShockTimer > 0) {
        state.sealShockTimer = Math.max(0, state.sealShockTimer - simDt);
        const p = 1 - state.sealShockTimer / 0.65;
        sealShockRing.scale.setScalar(1 + p * 5.2);
        sealShockRing.material.opacity = (1 - p) * 0.92;
      } else {
        sealShockRing.material.opacity = 0;
      }

      // 更新九宫困仙阵
      if (state.arrayTimer > 0) {
        state.arrayTimer = Math.max(0, state.arrayTimer - simDt);
        ninePalaceDisc.rotation.z = state.simTime * 0.65;
        ninePalaceWall.rotation.y = -state.simTime * 0.9;
        const fade = clamp(state.arrayTimer / 0.8, 0, 1);
        ninePalaceDisc.material.opacity = 0.88 * fade;
        ninePalaceWall.material.opacity = 0.24 * fade;
        if (state.arrayTimer <= 0) ninePalaceGroup.visible = false;
      }

      // 更新九霄紫电劫雷柱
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
            feedback.triggerEdgeFlash(false, 0.55);
            feedback.addTrauma(0.38);
            spawnParticles(new THREE.Vector3(b.x, 0.6, b.z), 0xc97cff, 16, 7.2, 0.16);
          }
        }

        if (b.struck && !b.cleaved) {
          const strikeProgress = (b.timer - b.warnDur) / b.strikeDur;
          activeThunderGlow = Math.max(activeThunderGlow, (1 - strikeProgress) * 3.4);
          b.impactRing.scale.setScalar(1 + strikeProgress * 3.8);
          b.impactRing.material.opacity = Math.max(0, (1 - strikeProgress) * 0.95);
          // 锯齿闪电高频微颤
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

      // 更新妖尊飞弹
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

      // 更新缩地成寸金色残影分身
      for (let i = dodgeClones.length - 1; i >= 0; i--) {
        const cl = dodgeClones[i];
        cl.life -= simDt;
        const ratio = clamp(cl.life / cl.maxLife, 0, 1);
        cl.mat.opacity = ratio * 0.82;
        cl.ripple.scale.setScalar(1 + (1 - ratio) * 2.4);
        cl.ripple.material.opacity = ratio * 0.78;
        if (cl.life <= 0) {
          scene.remove(cl.group);
          dodgeClones.splice(i, 1);
        }
      }

      // 更新碎晶/火花粒子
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

      // 更新 36 柄飞剑编队
      updateFlyingSwords(simDt);

      // 环境动画：八卦浮环、灵柱长明火、浮空灵石、云海、天穹雷池
      outerRuneRing.rotation.z = state.simTime * 0.16;
      innerJadeRing.rotation.z = -state.simTime * 0.24;
      for (let i = 0; i < pillarFlames.length; i++) {
        const pf = pillarFlames[i];
        pf.mesh.position.y = pf.baseY + Math.sin(state.simTime * 2.6 + pf.phase) * 0.16;
        pf.mesh.rotation.y = state.simTime * 1.8 + pf.phase;
      }
      for (let i = 0; i < floatingRocks.length; i++) {
        const fr = floatingRocks[i];
        fr.mesh.position.y = fr.baseY + Math.sin(state.simTime * fr.speed + fr.phase) * 0.42;
        fr.mesh.rotation.y += simDt * 0.12;
      }
      for (let i = 0; i < cloudLayers.length; i++) {
        cloudLayers[i].mesh.rotation.z += cloudLayers[i].rotSpeed * simDt;
      }
      cloudRingGroup.rotation.y = state.simTime * 0.035;
      qiParticles.rotation.y = state.simTime * 0.05;
      thunderPoolGroup.rotation.y = state.simTime * (state.titanTimer > 0 || thunderBolts.length > 0 ? 1.8 : 0.42);
      vortexOuter.material.opacity = state.titanTimer > 0 || thunderBolts.length > 0 ? 0.78 : 0.36;

      // 仙修骨骼与姿态动画
      playerRig.root.position.copy(state.playerPos);
      playerRig.root.rotation.y = state.playerRotY;
      playerRig.root.scale.setScalar(state.titanScale);
      const isTitanVisual = state.titanScale > 1.22;
      playerRig.titanAuraGroup.visible = isTitanVisual;
      playerRig.titanGiantSword.visible = isTitanVisual;
      if (isTitanVisual) {
        playerRig.backHalo1.rotation.z = state.simTime * 1.4;
        playerRig.backHalo2.rotation.z = -state.simTime * 1.9;
        playerRig.haloSpokes.rotation.z = state.simTime * 0.9;
      }

      const hoverBob = Math.sin(state.simTime * 3.8) * 0.08;
      playerRig.bodyPivot.position.y = hoverBob;
      playerRig.ribbonL.rotation.x = 0.32 + Math.sin(state.simTime * 5.2) * 0.16;
      playerRig.ribbonR.rotation.x = 0.32 + Math.cos(state.simTime * 5.2) * 0.16;
      playerRig.footRing.rotation.z = state.simTime * 2.2;

      if (state.slashAnim > 0) {
        const sp = 1 - state.slashAnim / 0.28;
        playerRig.rightArm.rotation.x = lerp(-1.45, 0.85, sp);
        playerRig.rightArm.rotation.y = lerp(-0.9, 1.05, sp);
        playerRig.slashArcMat.opacity = Math.sin(sp * Math.PI) * 0.88;
        playerRig.slashArcMat.color.setHex(isTitanVisual ? 0xffe066 : 0x6df7ff);
        playerRig.slashArc.rotation.z = lerp(-0.8, 0.9, sp);
      } else {
        playerRig.rightArm.rotation.x = -0.25 + Math.sin(state.simTime * 3.2) * 0.08;
        playerRig.rightArm.rotation.y = 0.15;
        playerRig.slashArcMat.opacity = 0;
      }
      playerRig.leftArm.rotation.x = -0.4 + Math.cos(state.simTime * 3.2) * 0.1;

      goldenAuraLight.position.set(state.playerPos.x, 2.5 * state.titanScale, state.playerPos.z);
      goldenAuraLight.intensity = isTitanVisual ? 3.2 : 1.15;

      // 妖尊骨骼、灵罡护盾与受击边缘侧光提亮
      bossRig.root.position.copy(state.bossPos);
      bossRig.root.rotation.y = state.bossRotY;
      bossRig.body.position.y = Math.sin(state.simTime * 2.4) * 0.18;
      bossRig.demonWheel.rotation.z = state.simTime * 1.15;
      bossRig.baseHoverRing.rotation.z = -state.simTime * 1.4;
      bossRig.leftArm.rotation.x = -0.2 + Math.sin(state.simTime * 2.8) * 0.18;
      bossRig.rightArm.rotation.x = -0.35 + Math.cos(state.simTime * 2.8) * 0.22;

      // 通道 1：大体型 Boss 受击边缘紫金提亮（不做死白全屏闪烁）
      bossRig.armorMat.emissive.setHex(feedback.bossRimFlash > 0.1 ? 0xaa66ff : 0x250d47);
      bossRig.armorMat.emissiveIntensity = 0.45 + feedback.bossRimFlash * 1.35;

      const shieldRatio = state.bossShield / state.bossMaxShield;
      bossRig.shieldGroup.visible = shieldRatio > 0.005;
      if (bossRig.shieldGroup.visible) {
        bossRig.shieldSphere.rotation.y = state.simTime * 0.55;
        bossRig.shieldWire.rotation.y = -state.simTime * 0.72;
        bossRig.shieldWire.rotation.x = state.simTime * 0.28;
        const pulse = 1 + feedback.shieldFlash * 0.07;
        bossRig.shieldGroup.scale.setScalar(pulse);
        bossRig.shieldMat.opacity = 0.16 + shieldRatio * 0.22 + feedback.shieldFlash * 0.28;
        bossRig.shieldWireMat.opacity = 0.28 + shieldRatio * 0.3 + feedback.shieldFlash * 0.35;
      }
    }

    // ---- 3D 相机平滑构图 + 法天象地拉远仰视 + 仅 Pitch/Yaw 旋转震屏（平移严格=0） ----
    const isTitanCam = state.titanScale > 1.15;
    const midX = lerp(state.playerPos.x, state.bossPos.x, 0.46);
    const midZ = lerp(state.playerPos.z, state.bossPos.z, 0.46);
    const desiredCamX = midX + (isTitanCam ? -2.2 : -1.0);
    const desiredCamY = isTitanCam ? 5.6 : 7.4;
    const desiredCamZ = midZ + (isTitanCam ? 17.8 : 13.6);

    camera.position.x = damp(camera.position.x, desiredCamX, 4.0, dtClamped);
    camera.position.y = damp(camera.position.y, desiredCamY, 4.0, dtClamped);
    camera.position.z = damp(camera.position.z, desiredCamZ, 4.0, dtClamped);

    const lookY = isTitanCam ? 3.55 : 2.15;
    camera.lookAt(midX, lookY, midZ);
    // 严格遵守通道 3：仅施加 Pitch/Yaw 旋转震屏，不修改 camera.position！
    camera.rotation.x += THREE.MathUtils.degToRad(feedback.shakePitchDeg);
    camera.rotation.y += THREE.MathUtils.degToRad(feedback.shakeYawDeg);

    // 防光敏天空压暗氛围（替代高反差白闪）
    const dim = feedback.skyDimIntensity;
    sunLight.intensity = 1.45 - dim * 0.48;
    hemiLight.intensity = 0.85 - dim * 0.25;
    edgeGlowEl.style.opacity = feedback.edgeGlowAlpha.toFixed(2);
    edgeGlowEl.classList.toggle('gold-mode', feedback.edgeGlowGold);

    const activeFloats = updateFloatPool(dtClamped);
    updateHudDom(activeFloats);
    renderer.render(scene, camera);
  }

  // -------------------- HUD 与右侧七通道遥测面板更新 --------------------
  function updateHudDom(activeFloats) {
    const bossHpPct = clamp((state.bossHp / state.bossMaxHp) * 100, 0, 100);
    const bossLagPct = clamp((state.bossHpLag / state.bossMaxHp) * 100, 0, 100);
    const shieldPct = clamp((state.bossShield / state.bossMaxShield) * 100, 0, 100);

    bossHpFillEl.style.width = `${bossHpPct.toFixed(1)}%`;
    bossHpLagEl.style.width = `${bossLagPct.toFixed(1)}%`;
    bossShieldFillEl.style.width = `${shieldPct.toFixed(1)}%`;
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

    // 右侧七通道遥测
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

    mSwordCountEl.textContent = `${SWORD_COUNT} / ${SWORD_COUNT} 活跃`;
    mPoolStatEl.textContent = `飘字${activeFloats}/${FLOAT_POOL_SIZE} · 雷${thunderBolts.length}`;
  }

  // -------------------- 键盘与界面按钮交互绑定 --------------------
  window.addEventListener('keydown', (e) => {
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
      e.preventDefault();
    }
    keys[e.code] = true;
    if (e.repeat) return;

    if (state.autoPlay && !isAutosceneMode && ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'KeyJ', 'KeyK', 'Digit1', 'Digit2', 'KeyR'].includes(e.code)) {
      state.autoPlay = false;
      autoDemoBtn.classList.remove('demo-on');
      autoDemoBtn.textContent = '🎬 5秒高光演示';
    }

    if (e.code === 'KeyJ') triggerSlash();
    else if (e.code === 'Space') triggerDodge();
    else if (e.code === 'KeyK') setFormation(state.formation + 1);
    else if (e.code === 'Digit1') triggerPantianSeal();
    else if (e.code === 'Digit2') triggerNinePalaceArray();
    else if (e.code === 'KeyR') triggerTitanMode();
  });

  window.addEventListener('keyup', (e) => {
    keys[e.code] = false;
  });

  function stopAutoOnClick() {
    if (state.autoPlay && !isAutosceneMode) {
      state.autoPlay = false;
      autoDemoBtn.classList.remove('demo-on');
      autoDemoBtn.textContent = '🎬 5秒高光演示';
    }
  }

  document.getElementById('btnSlash').addEventListener('click', () => { stopAutoOnClick(); triggerSlash(); });
  document.getElementById('btnDodge').addEventListener('click', () => { stopAutoOnClick(); triggerDodge(); });
  document.getElementById('btnCycleForm').addEventListener('click', () => { stopAutoOnClick(); setFormation(state.formation + 1); });
  document.getElementById('btnSeal').addEventListener('click', () => { stopAutoOnClick(); triggerPantianSeal(); });
  document.getElementById('btnArray').addEventListener('click', () => { stopAutoOnClick(); triggerNinePalaceArray(); });
  document.getElementById('btnTitan').addEventListener('click', () => { stopAutoOnClick(); triggerTitanMode(); });

  document.getElementById('sideSlash').addEventListener('click', () => { stopAutoOnClick(); triggerSlash(); });
  document.getElementById('sideDodge').addEventListener('click', () => { stopAutoOnClick(); triggerDodge(); });
  document.getElementById('sideSeal').addEventListener('click', () => { stopAutoOnClick(); triggerPantianSeal(); });
  document.getElementById('sideArray').addEventListener('click', () => { stopAutoOnClick(); triggerNinePalaceArray(); });
  document.getElementById('sideTitan').addEventListener('click', () => { stopAutoOnClick(); triggerTitanMode(); });

  for (let i = 0; i < formBtnEls.length; i++) {
    formBtnEls[i].addEventListener('click', () => {
      stopAutoOnClick();
      setFormation(Number(formBtnEls[i].dataset.form));
    });
  }

  sfxToggleBtn.addEventListener('click', () => {
    audio.toggle();
    if (audio.enabled) {
      audio.playSwordChime(0);
    }
  });

  autoDemoBtn.addEventListener('click', () => {
    const next = !state.autoPlay;
    resetBattle(next);
    autoDemoBtn.classList.toggle('demo-on', next);
    autoDemoBtn.textContent = next ? '⏸ 停止高光演示' : '🎬 5秒高光演示';
  });

  resetBtn.addEventListener('click', () => {
    resetBattle(false);
    autoDemoBtn.classList.remove('demo-on');
    autoDemoBtn.textContent = '🎬 5秒高光演示';
    showBanner('☯️ 九霄浮空仙台已重置 · 36 柄飞剑就位', 1.2);
  });

  // -------------------- 启动与 ?autoscene=1 确定性 GIF 录帧接口 --------------------
  resetBattle(isAutosceneMode);
  // 首帧立刻渲染，保证页面加载后画布立即可见非黑屏
  stepSimulation(FRAME_SEC);

  if (isAutosceneMode) {
    // 停用 requestAnimationFrame 自由循环，暴露确定性步进接口供 record_gifs.py 录帧
    autoDemoBtn.classList.add('demo-on');
    autoDemoBtn.textContent = '🎬 Autoscene 确定性录帧';
    window.ACTION_DEMO = {
      ready: true,
      loopSec: AUTOSCENE_LOOP_SEC,
      step(dtSec) {
        const dt = typeof dtSec === 'number' && dtSec > 0 ? dtSec : FRAME_SEC;
        // 若外部步长大于 1/30s，细分以保证物理/剑阵平滑精确
        const steps = Math.max(1, Math.ceil(dt / (1 / 30)));
        const subDt = dt / steps;
        for (let i = 0; i < steps; i++) {
          stepSimulation(subDt);
        }
      },
    };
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
})();
