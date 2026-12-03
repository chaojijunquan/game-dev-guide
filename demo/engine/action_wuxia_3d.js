(function () {
  'use strict';

  if (typeof window === 'undefined' || !window.THREE) {
    console.error('[Wuxia3D] THREE.js 未加载，请确认 ./vendor/three.min.js 存在。');
    return;
  }

  const THREE = window.THREE;
  const FIXED_DT = 1 / 60;
  const ARENA_RADIUS = 10.2;

  const WEAPONS = {
    tangdao: {
      id: 'tangdao',
      name: '唐横刀 · 疾风拼刀',
      specialName: '切手·识破',
      lightDmg: 6,
      lightPosture: 9,
      lightRange: 3.3,
      lightStartup: 6,
      lightActive: 5,
      lightRecovery: 10,
      specialStartup: 2,
      specialActive: 11,
      specialRecovery: 14,
      parryPostureBonus: 1.0,
      taijiWindowBonus: 0,
      taijiPostureMult: 1.0,
      trailColor: 0xe6fff8,
      accentColor: 0x5fe0b5,
    },
    spear: {
      id: 'spear',
      name: '长枪 · 蓝霸体突刺',
      specialName: '蓝霸体贯刺',
      lightDmg: 8,
      lightPosture: 11,
      lightRange: 4.5,
      lightStartup: 9,
      lightActive: 6,
      lightRecovery: 13,
      specialStartup: 12,
      specialActive: 9,
      specialRecovery: 18,
      parryPostureBonus: 0.9,
      taijiWindowBonus: 0,
      taijiPostureMult: 1.0,
      trailColor: 0x6dd5ff,
      accentColor: 0x4fc3f7,
    },
    taiji: {
      id: 'taiji',
      name: '太极剑 · 卸势化劲',
      specialName: '两仪剑气',
      lightDmg: 6,
      lightPosture: 10,
      lightRange: 3.5,
      lightStartup: 7,
      lightActive: 5,
      lightRecovery: 11,
      specialStartup: 6,
      specialActive: 9,
      specialRecovery: 13,
      parryPostureBonus: 1.05,
      taijiWindowBonus: 0.14,
      taijiPostureMult: 1.35,
      trailColor: 0xc2fff0,
      accentColor: 0x8ef5d4,
    },
  };

  function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  // Deterministic PRNG for particles & reproducible autoscene
  function createRng(seed) {
    let s = seed >>> 0;
    return function next() {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  // =========================================================================
  // 1. Web Audio 东方武侠合成音效引擎（默认静音防 autoplay 报错）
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
          this.ctx.resume().catch(function () {});
        }
        return true;
      }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.32;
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
        this.playParry(1);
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
      filter.frequency.setValueAtTime(heavy ? 620 : 1250, now);
      filter.frequency.exponentialRampToValueAtTime(heavy ? 180 : 340, now + (heavy ? 0.2 : 0.12));
      filter.Q.value = heavy ? 1.8 : 2.6;

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(heavy ? 0.36 : 0.22, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.22 : 0.13));

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.master);
      src.start(now);
      src.stop(now + 0.25);
    }

    // 金属拼刀「叮！」泛音，随连弹次数递升 +40 cents
    playParry(streak) {
      if (!this.enabled || !this.ensureContext()) return;
      const now = this.ctx.currentTime;
      const cents = Math.min(streak - 1, 8) * 40;
      const pitchMult = Math.pow(2, cents / 1200);
      const freqs = [1180, 2410, 3890];

      freqs.forEach((base, idx) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = idx === 0 ? 'triangle' : 'sine';
        const f = base * pitchMult;
        osc.frequency.setValueAtTime(f * 1.03, now);
        osc.frequency.exponentialRampToValueAtTime(f, now + 0.04);
        const amp = idx === 0 ? 0.28 : idx === 1 ? 0.22 : 0.14;
        gain.gain.setValueAtTime(amp, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + (0.28 - idx * 0.05));
        osc.connect(gain);
        gain.connect(this.master);
        osc.start(now);
        osc.stop(now + 0.32);
      });

      this.playSlash(false);
    }

    playSeeThrough() {
      if (!this.enabled || !this.ensureContext()) return;
      const now = this.ctx.currentTime;
      [880, 1760, 2640].forEach((f, i) => {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = i === 0 ? 'sawtooth' : 'triangle';
        osc.frequency.setValueAtTime(f * 0.9, now);
        osc.frequency.exponentialRampToValueAtTime(f * 1.18, now + 0.16);
        g.gain.setValueAtTime(0.18 / (i + 1), now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
        osc.connect(g);
        g.connect(this.master);
        osc.start(now);
        osc.stop(now + 0.38);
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
      g.gain.setValueAtTime(0.38, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
      osc.connect(g);
      g.connect(this.master);
      osc.start(now);
      osc.stop(now + 0.4);
    }

    playDisarm() {
      if (!this.enabled || !this.ensureContext()) return;
      const now = this.ctx.currentTime;
      // 低频震击 + 裂铁铿锵
      const sub = this.ctx.createOscillator();
      const sg = this.ctx.createGain();
      sub.type = 'triangle';
      sub.frequency.setValueAtTime(160, now);
      sub.frequency.exponentialRampToValueAtTime(42, now + 0.32);
      sg.gain.setValueAtTime(0.45, now);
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
        g.gain.setValueAtTime(0.16 / (idx + 1), now);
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
      // 重鼓 + 墨刃裂帛
      const drum = this.ctx.createOscillator();
      const dg = this.ctx.createGain();
      drum.type = 'sine';
      drum.frequency.setValueAtTime(125, now);
      drum.frequency.exponentialRampToValueAtTime(34, now + 0.45);
      dg.gain.setValueAtTime(0.55, now);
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
      g.gain.setValueAtTime(0.18, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
      osc.connect(g);
      g.connect(this.master);
      osc.start(now);
      osc.stop(now + 0.28);
    }
  }

  // =========================================================================
  // 2. 程序化水墨与武侠纹理工厂（零外部图片依赖）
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

      const grad = ctx.createRadialGradient(cx, cy, 40, cx, cy, cx);
      grad.addColorStop(0, '#1e2f30');
      grad.addColorStop(0.56, '#152325');
      grad.addColorStop(0.88, '#101b1d');
      grad.addColorStop(1, '#091112');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);

      // 青石放射砖缝与同心圆纹
      ctx.strokeStyle = 'rgba(120, 185, 170, 0.22)';
      ctx.lineWidth = 2.6;
      [130, 240, 355, 455, 492].forEach((r) => {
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

      // 中央淡墨太极武道印纹
      ctx.save();
      ctx.translate(cx, cy);
      ctx.globalAlpha = 0.26;
      ctx.fillStyle = '#7fcab6';
      ctx.beginPath();
      ctx.arc(0, 0, 124, -Math.PI / 2, Math.PI / 2);
      ctx.arc(0, 62, 62, Math.PI / 2, -Math.PI / 2, true);
      ctx.arc(0, -62, 62, Math.PI / 2, -Math.PI / 2, false);
      ctx.fill();
      ctx.fillStyle = '#081012';
      ctx.beginPath();
      ctx.arc(0, -62, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#7fcab6';
      ctx.beginPath();
      ctx.arc(0, 62, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // 八卦短横纹
      ctx.save();
      ctx.translate(cx, cy);
      ctx.strokeStyle = 'rgba(218, 198, 134, 0.22)';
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

      // 水墨苍苔斑驳噪点
      const rng = createRng(4091);
      for (let i = 0; i < 420; i++) {
        const r = rng() * 485;
        const a = rng() * Math.PI * 2;
        const rad = 2 + rng() * 14;
        ctx.fillStyle = rng() > 0.5 ? 'rgba(90, 165, 135, 0.06)' : 'rgba(6, 12, 13, 0.14)';
        ctx.beginPath();
        ctx.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r, rad, 0, Math.PI * 2);
        ctx.fill();
      }

      const tex = new THREE.CanvasTexture(c);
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
      glow.addColorStop(0, 'rgba(130, 255, 224, 0.55)');
      glow.addColorStop(0.68, 'rgba(95, 224, 181, 0.26)');
      glow.addColorStop(1, 'rgba(95, 224, 181, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, s, s);

      ctx.save();
      ctx.translate(cx, cy);
      ctx.strokeStyle = '#d9fff5';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.arc(0, 0, 178, 0, Math.PI * 2);
      ctx.stroke();

      // 阴阳双鱼
      ctx.fillStyle = 'rgba(244, 255, 252, 0.88)';
      ctx.beginPath();
      ctx.arc(0, 0, 166, -Math.PI / 2, Math.PI / 2);
      ctx.arc(0, 83, 83, Math.PI / 2, -Math.PI / 2, true);
      ctx.arc(0, -83, 83, Math.PI / 2, -Math.PI / 2, false);
      ctx.fill();

      ctx.fillStyle = 'rgba(10, 22, 24, 0.88)';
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

      // 外圈气劲弧线
      ctx.strokeStyle = 'rgba(130, 255, 225, 0.85)';
      ctx.lineWidth = 5;
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.arc(0, 0, 214, i * Math.PI * 0.5 + 0.12, i * Math.PI * 0.5 + 0.85);
        ctx.stroke();
      }
      ctx.restore();

      return new THREE.CanvasTexture(c);
    },

    createDisarmRing() {
      const s = 512;
      const c = document.createElement('canvas');
      c.width = s;
      c.height = s;
      const ctx = c.getContext('2d');
      const cx = s / 2;
      const cy = s / 2;

      const grad = ctx.createRadialGradient(cx, cy, 20, cx, cy, 250);
      grad.addColorStop(0, 'rgba(255, 110, 95, 0.9)');
      grad.addColorStop(0.45, 'rgba(240, 45, 50, 0.55)');
      grad.addColorStop(1, 'rgba(240, 45, 50, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, s, s);

      ctx.save();
      ctx.translate(cx, cy);
      ctx.strokeStyle = '#ff6b6b';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.arc(0, 0, 185, 0, Math.PI * 2);
      ctx.stroke();

      // 交叉振刀锐芒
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
      return new THREE.CanvasTexture(c);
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

      return new THREE.CanvasTexture(c);
    },

    createExecutionBannerTexture() {
      const w = 1024;
      const h = 384;
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d');

      // 贯屏水墨黑红一闪放射刀轨
      ctx.save();
      ctx.translate(w / 2, h / 2);
      ctx.rotate(-0.11);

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

      // 绯红利刃核心裂光
      const redGrad = ctx.createLinearGradient(-480, 0, 480, 0);
      redGrad.addColorStop(0, 'rgba(255, 68, 68, 0)');
      redGrad.addColorStop(0.3, 'rgba(255, 70, 70, 0.95)');
      redGrad.addColorStop(0.5, '#fff5dc');
      redGrad.addColorStop(0.7, 'rgba(255, 70, 70, 0.95)');
      redGrad.addColorStop(1, 'rgba(255, 68, 68, 0)');
      ctx.fillStyle = redGrad;
      ctx.fillRect(-490, -7, 980, 14);
      ctx.restore();

      // 朱红印章框 + 书法大字「破绽·一闪」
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

      return new THREE.CanvasTexture(c);
    },

    createFloatingTextTexture(text, color, subText) {
      const w = 384;
      const h = 128;
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d');
      ctx.clearRect(0, 0, w, h);

      ctx.font = '900 54px "Microsoft YaHei", "Noto Sans SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 10;
      ctx.strokeStyle = 'rgba(7, 13, 14, 0.92)';
      ctx.strokeText(text, w / 2, subText ? 48 : 64);
      ctx.fillStyle = color;
      ctx.fillText(text, w / 2, subText ? 48 : 64);

      if (subText) {
        ctx.font = '800 28px Consolas, "Microsoft YaHei", sans-serif';
        ctx.lineWidth = 6;
        ctx.strokeText(subText, w / 2, 98);
        ctx.fillStyle = '#e7f8f4';
        ctx.fillText(subText, w / 2, 98);
      }

      const tex = new THREE.CanvasTexture(c);
      tex.needsUpdate = true;
      return tex;
    },
  };

  // =========================================================================
  // 3. 七通道 FeedbackDirector（严格遵循 game-hit-feel-guide 护栏）
  // =========================================================================
  class FeedbackDirector {
    constructor() {
      this.realTime = 0;
      this.hitstopRemaining = 0;
      this.hitstopFramesLast = 0;
      this.hitstopHistory = []; // { t, ms }
      this.flashHistory = []; // timestamps in realTime
      this.trauma = 0;
      this.pendingImpulses = [];
      this.inputBuffer = []; // { action, expiresAt }
      this.flashIntensity = 0;
      this.flashColor = 0xffffff;
      this.cameraZoomTarget = 0;
      this.cameraZoom = 0;
      this.cinematicBars = 0;
      this.cinematicTarget = 0;
    }

    reset() {
      this.realTime = 0;
      this.hitstopRemaining = 0;
      this.hitstopFramesLast = 0;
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
    }

    getHitstopBudgetUsedMs() {
      const cutoff = this.realTime - 1.0;
      let sum = 0;
      for (let i = this.hitstopHistory.length - 1; i >= 0; i--) {
        if (this.hitstopHistory[i].t >= cutoff) {
          sum += this.hitstopHistory[i].ms;
        }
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

    // 通道 2：真实时间分级顿帧，严格执行 1s <= 300ms 护栏
    requestHitstop(frames) {
      const reqMs = (frames / 60) * 1000;
      const usedMs = this.getHitstopBudgetUsedMs();
      const availMs = Math.max(0, 300 - usedMs);
      const grantedMs = Math.min(reqMs, availMs);
      if (grantedMs >= 8) {
        const grantedSec = grantedMs / 1000;
        if (grantedSec > this.hitstopRemaining) {
          this.hitstopRemaining = grantedSec;
        }
        this.hitstopFramesLast = Math.round((grantedMs / 1000) * 60);
        this.hitstopHistory.push({ t: this.realTime, ms: grantedMs });
      }
      return grantedMs;
    }

    // 通道 1：全屏闪光限流 <= 3 次/秒（WCAG 2.3.1）
    requestScreenFlash(colorHex, strength) {
      if (this.getFlashCountLastSecond() >= 3) {
        return false;
      }
      this.flashHistory.push(this.realTime);
      this.flashColor = colorHex;
      this.flashIntensity = Math.max(this.flashIntensity, clamp(strength, 0.1, 0.55));
      return true;
    }

    // 通道 3：只做 Pitch/Yaw 旋转震屏，严禁平移抖动防眩晕
    addTrauma(amount) {
      this.trauma = clamp(this.trauma + amount, 0, 1.0);
    }

    // 通道 4：顿帧结束后首帧释放物理冲量与粒子爆发
    queuePostHitstopImpulse(fn) {
      if (this.hitstopRemaining > 0.001) {
        this.pendingImpulses.push(fn);
      } else {
        fn();
      }
    }

    // 通道 6：120ms 真实时间输入缓冲队列（顿帧期间按键不吞键）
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
      while (this.hitstopHistory.length && this.hitstopHistory[0].t < cutoff) {
        this.hitstopHistory.shift();
      }
      while (this.flashHistory.length && this.flashHistory[0] < cutoff) {
        this.flashHistory.shift();
      }
      while (this.inputBuffer.length && this.inputBuffer[0].expiresAt < this.realTime) {
        this.inputBuffer.shift();
      }

      const wasFrozen = this.hitstopRemaining > 0;
      if (wasFrozen) {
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
        pitch: Math.sin(t * 1.13) * 0.052 * s,
        yaw: Math.cos(t * 1.47) * 0.068 * s,
      };
    }

    getBufferSummary() {
      if (!this.inputBuffer.length) return '空';
      const labels = { light: 'J斩', special: 'K技', parry: 'F弹', taiji: 'Q卸', disarm: 'E振', leap: '轻功' };
      return this.inputBuffer
        .map((it) => {
          const leftMs = Math.max(0, Math.round((it.expiresAt - this.realTime) * 1000));
          return (labels[it.action] || it.action) + ' ' + leftMs + 'ms';
        })
        .join(' · ');
    }
  }

  // =========================================================================
  // 4. 3D 水墨青竹林场景与多部件关节人物（Three.js r147）
  // =========================================================================
  class WuxiaScene3D {
    constructor(canvas) {
      this.canvas = canvas;
      this.rng = createRng(202609);

      this.renderer = new THREE.WebGLRenderer({
        canvas: canvas,
        antialias: true,
        preserveDrawingBuffer: true,
        powerPreference: 'high-performance',
      });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      this.renderer.outputEncoding = THREE.sRGBEncoding;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.02;

      this.scene = new THREE.Scene();
      this.scene.background = new THREE.Color(0x0b1618);
      this.scene.fog = new THREE.FogExp2(0x0d1a1c, 0.026);

      this.camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 140);
      this.camera.position.set(0, 4.4, 11.4);
      this.scene.add(this.camera);

      this.cameraLookTarget = new THREE.Vector3(0, 1.5, 0);
      this.envTime = 0;
      this.windGust = 0;

      this.slashes = [];
      this.sparks = [];
      this.floaters = [];

      this._initLights();
      this._initEnvironment();
      this._initBambooInstanced();
      this._initFallingLeaves();
      this._initCameraOverlays();
      this._initPlayerRig();
      this._initBossRig();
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

    _initLights() {
      const hemi = new THREE.HemisphereLight(0xcdece3, 0x162624, 1.0);
      this.scene.add(hemi);

      const dir = new THREE.DirectionalLight(0xfff2dc, 1.4);
      dir.position.set(9, 16, 10);
      dir.castShadow = true;
      dir.shadow.mapSize.width = 1024;
      dir.shadow.mapSize.height = 1024;
      dir.shadow.camera.near = 2;
      dir.shadow.camera.far = 36;
      const d = 13;
      dir.shadow.camera.left = -d;
      dir.shadow.camera.right = d;
      dir.shadow.camera.top = d;
      dir.shadow.camera.bottom = -d;
      dir.shadow.bias = -0.0005;
      this.scene.add(dir);

      // 青玉逆光轮廓灯，使白袍侠客与玄甲刀宗轮廓高反差立体
      const rim = new THREE.DirectionalLight(0x6ae8c4, 0.82);
      rim.position.set(-10, 7, -11);
      this.scene.add(rim);

      // 演武碰撞爆发动态点光源
      this.impactLight = new THREE.PointLight(0xffd275, 0, 12, 1.8);
      this.impactLight.position.set(0, 2.0, 0);
      this.scene.add(this.impactLight);
    }

    _initEnvironment() {
      // 青石演武圆台（双层台座）
      const floorTex = TextureFactory.createArenaFloor();
      const topGeo = new THREE.CylinderGeometry(ARENA_RADIUS + 0.5, ARENA_RADIUS + 0.9, 0.6, 48);
      const topMat = new THREE.MeshStandardMaterial({
        map: floorTex,
        roughness: 0.64,
        metalness: 0.14,
      });
      const platform = new THREE.Mesh(topGeo, topMat);
      platform.position.y = -0.3;
      platform.receiveShadow = true;
      this.scene.add(platform);

      const stepGeo = new THREE.CylinderGeometry(ARENA_RADIUS + 1.4, ARENA_RADIUS + 2.0, 0.55, 48);
      const stepMat = new THREE.MeshStandardMaterial({
        color: 0x162426,
        roughness: 0.85,
        metalness: 0.08,
      });
      const step = new THREE.Mesh(stepGeo, stepMat);
      step.position.y = -0.82;
      step.receiveShadow = true;
      this.scene.add(step);

      // 外围幽潭水墨地面
      const ground = new THREE.Mesh(
        new THREE.CircleGeometry(62, 48),
        new THREE.MeshStandardMaterial({ color: 0x0b1617, roughness: 0.92, metalness: 0.06 })
      );
      ground.rotation.x = -Math.PI / 2;
      ground.position.y = -1.1;
      this.scene.add(ground);

      // 水墨远山剪影环（两层高低错落山峦）
      const addMountainRing = (radius, heightBase, amp, color, opacity, yOff) => {
        const segs = 64;
        const geo = new THREE.CylinderGeometry(radius, radius + 3, heightBase, segs, 1, true);
        const pos = geo.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          const y = pos.getY(i);
          if (y > 0) {
            const x = pos.getX(i);
            const z = pos.getZ(i);
            const a = Math.atan2(z, x);
            const ridge =
              Math.sin(a * 5 + yOff) * amp +
              Math.cos(a * 11 - 0.8) * (amp * 0.45) +
              Math.sin(a * 17) * (amp * 0.22);
            pos.setY(i, y + ridge);
          }
        }
        geo.computeVertexNormals();
        const mat = new THREE.MeshBasicMaterial({
          color: color,
          side: THREE.BackSide,
          transparent: true,
          opacity: opacity,
          fog: false,
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.y = heightBase * 0.35 + yOff;
        this.scene.add(mesh);
      };
      addMountainRing(44, 14, 4.2, 0x132629, 0.72, -1.0);
      addMountainRing(56, 20, 6.0, 0x1c373a, 0.45, 0.5);

      // 淡雅水墨皓月（挂于竹林远空）
      const moon = new THREE.Mesh(
        new THREE.CircleGeometry(4.4, 32),
        new THREE.MeshBasicMaterial({ color: 0xe6f7ee, transparent: true, opacity: 0.82, fog: false })
      );
      moon.position.set(-14, 13.5, -36);
      this.scene.add(moon);

      const moonHalo = new THREE.Mesh(
        new THREE.CircleGeometry(8.5, 32),
        new THREE.MeshBasicMaterial({ color: 0x6ddbc0, transparent: true, opacity: 0.14, fog: false })
      );
      moonHalo.position.set(-14, 13.5, -36.2);
      this.scene.add(moonHalo);

      // 四角古典青石灯笼柱（带微暖烛光点亮武道场边界）
      const lanternMat = new THREE.MeshStandardMaterial({ color: 0x293b3c, roughness: 0.82 });
      const glowMat = new THREE.MeshBasicMaterial({ color: 0xffd584 });
      const lanternAngles = [Math.PI * 0.24, Math.PI * 0.76, -Math.PI * 0.26, -Math.PI * 0.74];
      lanternAngles.forEach((ang, idx) => {
        const r = ARENA_RADIUS + 0.5;
        const g = new THREE.Group();
        g.position.set(Math.cos(ang) * r, 0, Math.sin(ang) * r);

        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 2.2, 8), lanternMat);
        post.position.y = 1.1;
        post.castShadow = true;
        g.add(post);

        const core = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.42, 0.32), glowMat);
        core.position.y = 2.35;
        g.add(core);

        const roof = new THREE.Mesh(new THREE.ConeGeometry(0.54, 0.36, 4), lanternMat);
        roof.position.y = 2.74;
        roof.rotation.y = Math.PI / 4;
        g.add(roof);

        if (idx < 2) {
          const pt = new THREE.PointLight(0xffcb74, 0.72, 9.5, 1.8);
          pt.position.y = 2.45;
          g.add(pt);
        }
        this.scene.add(g);
      });
    }

    // 48 株摇曳多节 3D 青竹林（InstancedMesh：修长连贯竹竿 + 竹节环 + 东方细长青竹叶簇）
    _initBambooInstanced() {
      const count = 48;
      this.bambooMeta = [];
      const segsPerStalk = 5;

      const stalkGeo = new THREE.CylinderGeometry(0.095, 0.125, 11.2, 7);
      stalkGeo.translate(0, 5.6, 0);
      const stalkMat = new THREE.MeshStandardMaterial({
        color: 0x245e47,
        roughness: 0.56,
        metalness: 0.08,
      });
      this.bambooStalks = new THREE.InstancedMesh(stalkGeo, stalkMat, count);
      this.bambooStalks.castShadow = true;
      this.scene.add(this.bambooStalks);

      const nodeGeo = new THREE.TorusGeometry(0.122, 0.022, 5, 10);
      nodeGeo.rotateX(Math.PI / 2);
      const nodeMat = new THREE.MeshStandardMaterial({ color: 0x58a880, roughness: 0.58 });
      this.bambooNodes = new THREE.InstancedMesh(nodeGeo, nodeMat, count * segsPerStalk);
      this.scene.add(this.bambooNodes);

      // 细长柳叶状青竹叶簇（告别圆锥松树感）
      const leafBladeGeo = new THREE.PlaneGeometry(0.18, 1.35);
      leafBladeGeo.translate(0, 0.65, 0);
      const crownMat = new THREE.MeshStandardMaterial({
        color: 0x35825f,
        emissive: 0x0d281f,
        emissiveIntensity: 0.35,
        roughness: 0.68,
        side: THREE.DoubleSide,
      });
      this.bambooCrowns = new THREE.InstancedMesh(leafBladeGeo, crownMat, count * 6);
      this.scene.add(this.bambooCrowns);

      for (let i = 0; i < count; i++) {
        // 留出正前方镜头走廊（z > 4.5 且 |x| < 6.4 不放竹子挡视野）
        const ang = (i / count) * Math.PI * 2 + (this.rng() - 0.5) * 0.1;
        const rad = ARENA_RADIUS + 1.9 + this.rng() * 7.8;
        let x = Math.cos(ang) * rad;
        let z = Math.sin(ang) * rad;
        if (z > 4.2 && Math.abs(x) < 6.4) {
          x += x >= 0 ? 6.4 : -6.4;
        }
        const scale = 0.85 + this.rng() * 0.45;
        const phase = this.rng() * Math.PI * 2;
        const leanX = (this.rng() - 0.5) * 0.06;
        const leanZ = (this.rng() - 0.5) * 0.06;
        this.bambooMeta.push({ x, z, scale, phase, leanX, leanZ });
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

        // 整根平滑连续青竹竿
        dummy.position.set(b.x, baseY, b.z);
        dummy.rotation.set(rotX, b.phase, rotZ);
        dummy.scale.set(b.scale, b.scale, b.scale);
        dummy.updateMatrix();
        this.bambooStalks.setMatrixAt(i, dummy.matrix);

        // 沿竹竿方向精准排布 5 个竹节环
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

        // 上半段飘逸细长青竹叶簇（6 片扇形斜出）
        for (let k = 0; k < 6; k++) {
          const h = (5.2 + (k % 3) * 1.85) * b.scale;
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

    // 140 片飘落青竹叶（InstancedMesh）
    _initFallingLeaves() {
      const count = 140;
      const geo = new THREE.PlaneGeometry(0.32, 0.09);
      const mat = new THREE.MeshStandardMaterial({
        color: 0x67d8a7,
        emissive: 0x164433,
        emissiveIntensity: 0.4,
        side: THREE.DoubleSide,
        roughness: 0.5,
      });
      this.leavesMesh = new THREE.InstancedMesh(geo, mat, count);
      this.scene.add(this.leavesMesh);

      this.leavesData = [];
      for (let i = 0; i < count; i++) {
        this.leavesData.push({
          x: (this.rng() - 0.5) * 24,
          y: 0.5 + this.rng() * 11,
          z: (this.rng() - 0.5) * 20,
          vx: 0.35 + this.rng() * 0.5,
          vy: -(0.45 + this.rng() * 0.65),
          vz: (this.rng() - 0.5) * 0.4,
          rx: this.rng() * Math.PI,
          ry: this.rng() * Math.PI,
          rz: this.rng() * Math.PI,
          spin: 1.5 + this.rng() * 2.8,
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
          const push = (power * 3.8) / dist;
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
        lf.x += (lf.vx + Math.sin(this.envTime * 1.5 + i) * 0.45) * dt;
        lf.y += lf.vy * dt;
        lf.z += lf.vz * dt;
        lf.vx = lerp(lf.vx, 0.42 + this.windGust * 1.1, dt * 1.5);
        lf.vy = lerp(lf.vy, -0.62, dt * 1.6);
        lf.vz = lerp(lf.vz, 0.1, dt * 1.5);
        lf.rx += lf.spin * dt;
        lf.ry += lf.spin * 0.7 * dt;

        if (lf.y < 0.06 || Math.abs(lf.x) > 14 || Math.abs(lf.z) > 13 || lf.z > 5.8) {
          lf.x = (this.rng() - 0.5) * 20;
          lf.y = 8.2 + this.rng() * 4.5;
          lf.z = -9.5 + this.rng() * 14.2;
          lf.vx = 0.35 + this.rng() * 0.4;
          lf.vy = -(0.45 + this.rng() * 0.55);
          lf.vz = (this.rng() - 0.5) * 0.28;
        }

        dummy.position.set(lf.x, lf.y, lf.z);
        dummy.rotation.set(lf.rx, lf.ry, lf.rz);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        this.leavesMesh.setMatrixAt(i, dummy.matrix);
      }
      this.leavesMesh.instanceMatrix.needsUpdate = true;
    }

    // 相机前水墨电影黑边、防光敏受限闪光膜 & 朱红「破绽·一闪」大印
    _initCameraOverlays() {
      const barMat = new THREE.MeshBasicMaterial({
        color: 0x05090a,
        transparent: true,
        opacity: 0.96,
        depthTest: false,
        depthWrite: false,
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

      const execTex = TextureFactory.createExecutionBannerTexture();
      this.execBanner = new THREE.Mesh(
        new THREE.PlaneGeometry(1.92, 0.72),
        new THREE.MeshBasicMaterial({
          map: execTex,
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

    // 多部件关节 3D 斗笠白袍侠客（Player）
    _initPlayerRig() {
      const root = new THREE.Group();
      this.scene.add(root);

      const robeMat = new THREE.MeshStandardMaterial({ color: 0xeef5f2, roughness: 0.56, metalness: 0.06 });
      const innerMat = new THREE.MeshStandardMaterial({ color: 0x1a3033, roughness: 0.65 });
      const jadeMat = new THREE.MeshStandardMaterial({ color: 0x4bc9a0, roughness: 0.32, metalness: 0.35 });
      const goldMat = new THREE.MeshStandardMaterial({ color: 0xe4bf66, roughness: 0.28, metalness: 0.72 });
      const hatMat = new THREE.MeshStandardMaterial({ color: 0xc2a063, roughness: 0.76, metalness: 0.06 });
      const bootMat = new THREE.MeshStandardMaterial({ color: 0x182123, roughness: 0.78 });
      const skinMat = new THREE.MeshStandardMaterial({ color: 0xe9cbb4, roughness: 0.65 });

      const body = new THREE.Group();
      root.add(body);

      // 腿部关节
      const makeLeg = (xOff) => {
        const hip = new THREE.Group();
        hip.position.set(xOff, 0.86, 0);
        const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.1, 0.48, 8), innerMat);
        upper.position.y = -0.24;
        upper.castShadow = true;
        hip.add(upper);
        const boot = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.11, 0.42, 8), bootMat);
        boot.position.y = -0.66;
        boot.castShadow = true;
        hip.add(boot);
        body.add(hip);
        return hip;
      };
      const leftLeg = makeLeg(-0.18);
      const rightLeg = makeLeg(0.18);

      // 躯干与素白长袍
      const torso = new THREE.Group();
      torso.position.y = 0.88;
      body.add(torso);

      const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.23, 0.74, 10), robeMat);
      chest.position.y = 0.38;
      chest.castShadow = true;
      torso.add(chest);

      const sash = new THREE.Mesh(new THREE.CylinderGeometry(0.255, 0.26, 0.16, 10), innerMat);
      sash.position.y = 0.08;
      torso.add(sash);

      const jadeBelt = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.08), jadeMat);
      jadeBelt.position.set(0, 0.08, 0.23);
      torso.add(jadeBelt);

      // 前后动态长袍衣摆与飘带
      const skirtBack = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.68, 0.08), robeMat);
      skirtBack.position.set(0, -0.32, -0.18);
      skirtBack.castShadow = true;
      torso.add(skirtBack);

      const skirtFront = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.54, 0.06), robeMat);
      skirtFront.position.set(0, -0.26, 0.19);
      torso.add(skirtFront);

      const ribbonMat = new THREE.MeshStandardMaterial({
        color: 0xdff8f0,
        emissive: 0x2a695b,
        emissiveIntensity: 0.25,
        side: THREE.DoubleSide,
      });
      const ribbonL = new THREE.Mesh(new THREE.PlaneGeometry(0.13, 0.92), ribbonMat);
      ribbonL.position.set(-0.2, 0.18, -0.28);
      torso.add(ribbonL);

      const ribbonR = new THREE.Mesh(new THREE.PlaneGeometry(0.13, 0.98), ribbonMat);
      ribbonR.position.set(0.2, 0.16, -0.28);
      torso.add(ribbonR);

      // 头部与宽檐斗笠
      const headGroup = new THREE.Group();
      headGroup.position.y = 0.88;
      torso.add(headGroup);

      const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), skinMat);
      head.castShadow = true;
      headGroup.add(head);

      const hatCone = new THREE.Mesh(new THREE.ConeGeometry(0.68, 0.28, 20), hatMat);
      hatCone.position.y = 0.2;
      hatCone.castShadow = true;
      headGroup.add(hatCone);

      const hatRim = new THREE.Mesh(new THREE.TorusGeometry(0.67, 0.028, 6, 24), goldMat);
      hatRim.rotation.x = Math.PI / 2;
      hatRim.position.y = 0.07;
      headGroup.add(hatRim);

      const hatVeil = new THREE.Mesh(
        new THREE.CylinderGeometry(0.62, 0.68, 0.22, 18, 1, true),
        new THREE.MeshStandardMaterial({
          color: 0x5fe0b5,
          transparent: true,
          opacity: 0.24,
          side: THREE.DoubleSide,
        })
      );
      hatVeil.position.y = -0.04;
      headGroup.add(hatVeil);

      // 双臂关节
      const makeArm = (side) => {
        const shoulder = new THREE.Group();
        shoulder.position.set(side * 0.34, 0.66, 0);
        const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.08, 0.42, 8), robeMat);
        upper.position.y = -0.18;
        upper.castShadow = true;
        shoulder.add(upper);

        const elbow = new THREE.Group();
        elbow.position.y = -0.38;
        shoulder.add(elbow);

        const fore = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.065, 0.38, 8), innerMat);
        fore.position.y = -0.18;
        fore.castShadow = true;
        elbow.add(fore);

        const hand = new THREE.Group();
        hand.position.y = -0.38;
        elbow.add(hand);

        torso.add(shoulder);
        return { shoulder, elbow, hand };
      };
      const leftArm = makeArm(-1);
      const rightArm = makeArm(1);

      // 3 套精细 3D 兵器挂载于右手
      const steelMat = new THREE.MeshStandardMaterial({
        color: 0xeef8ff,
        emissive: 0x203b3e,
        emissiveIntensity: 0.25,
        roughness: 0.2,
        metalness: 0.88,
      });

      // ① 唐横刀
      const tangdao = new THREE.Group();
      const tdGrip = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.028, 0.34, 8), innerMat);
      tangdao.add(tdGrip);
      const tdGuard = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.035, 0.1), goldMat);
      tdGuard.position.y = 0.17;
      tangdao.add(tdGuard);
      const tdBlade = new THREE.Mesh(new THREE.BoxGeometry(0.026, 1.48, 0.072), steelMat);
      tdBlade.position.y = 0.92;
      tdBlade.castShadow = true;
      tangdao.add(tdBlade);
      tangdao.rotation.x = Math.PI * 0.45;
      rightArm.hand.add(tangdao);

      // ② 长枪
      const spear = new THREE.Group();
      const spShaft = new THREE.Mesh(
        new THREE.CylinderGeometry(0.032, 0.034, 2.75, 8),
        new THREE.MeshStandardMaterial({ color: 0x2c1f1a, roughness: 0.65 })
      );
      spShaft.position.y = 0.65;
      spear.add(spShaft);
      const spTassel = new THREE.Mesh(
        new THREE.ConeGeometry(0.11, 0.28, 8),
        new THREE.MeshStandardMaterial({ color: 0xd9383a, emissive: 0x450b0b })
      );
      spTassel.position.y = 1.92;
      spTassel.rotation.x = Math.PI;
      spear.add(spTassel);
      const spTip = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.44, 4), steelMat);
      spTip.position.y = 2.24;
      spear.add(spTip);
      spear.rotation.x = Math.PI * 0.47;
      spear.visible = false;
      rightArm.hand.add(spear);

      // ③ 太极剑
      const taiji = new THREE.Group();
      const tjGrip = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.026, 0.28, 8), innerMat);
      taiji.add(tjGrip);
      const tjGuard = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.018, 6, 14), goldMat);
      tjGuard.position.y = 0.15;
      taiji.add(tjGuard);
      const tjBlade = new THREE.Mesh(new THREE.BoxGeometry(0.022, 1.38, 0.058), steelMat);
      tjBlade.position.y = 0.85;
      taiji.add(tjBlade);
      const tjTassel = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.04, 0.28, 6), jadeMat);
      tjTassel.position.y = -0.26;
      taiji.add(tjTassel);
      taiji.rotation.x = Math.PI * 0.45;
      taiji.visible = false;
      rightArm.hand.add(taiji);

      // 玩家蓝霸体长枪气焰罩
      const playerBlueAura = new THREE.Mesh(
        new THREE.CylinderGeometry(0.68, 0.86, 2.05, 18, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0x54c5ff,
          transparent: true,
          opacity: 0,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      playerBlueAura.position.y = 1.1;
      root.add(playerBlueAura);

      this.playerRig = {
        root,
        body,
        torso,
        headGroup,
        leftLeg,
        rightLeg,
        leftArm,
        rightArm,
        ribbonL,
        ribbonR,
        skirtBack,
        weapons: { tangdao, spear, taiji },
        playerBlueAura,
      };
    }

    setPlayerWeaponMesh(weaponId) {
      Object.keys(this.playerRig.weapons).forEach((k) => {
        this.playerRig.weapons[k].visible = k === weaponId;
      });
    }

    // 多部件关节 3D 玄甲刀宗 Boss（含可震飞主刀 + 蓝霸体光罩 + 头顶红「危」+ 胸前破绽点）
    _initBossRig() {
      const root = new THREE.Group();
      root.scale.setScalar(1.22);
      this.scene.add(root);

      const armorMat = new THREE.MeshStandardMaterial({
        color: 0x1e252b,
        emissive: 0x091116,
        emissiveIntensity: 0.35,
        roughness: 0.38,
        metalness: 0.72,
      });
      const trimMat = new THREE.MeshStandardMaterial({
        color: 0xb98d44,
        roughness: 0.3,
        metalness: 0.8,
      });
      const cloakMat = new THREE.MeshStandardMaterial({
        color: 0x6b1c23,
        roughness: 0.76,
        side: THREE.DoubleSide,
      });
      const eyeMat = new THREE.MeshBasicMaterial({ color: 0xff4c4c });
      const bladeMat = new THREE.MeshStandardMaterial({
        color: 0xd8e6f0,
        emissive: 0x1a2836,
        emissiveIntensity: 0.3,
        roughness: 0.22,
        metalness: 0.9,
      });

      this.bossArmorMat = armorMat;
      this.bossBladeMat = bladeMat;

      const body = new THREE.Group();
      root.add(body);

      const makeLeg = (xOff) => {
        const hip = new THREE.Group();
        hip.position.set(xOff, 0.88, 0);
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.12, 0.86, 8), armorMat);
        leg.position.y = -0.43;
        leg.castShadow = true;
        hip.add(leg);
        const knee = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, 0.2), trimMat);
        knee.position.set(0, -0.42, 0.08);
        hip.add(knee);
        body.add(hip);
        return hip;
      };
      const leftLeg = makeLeg(-0.22);
      const rightLeg = makeLeg(0.22);

      const torso = new THREE.Group();
      torso.position.y = 0.9;
      body.add(torso);

      const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.29, 0.82, 10), armorMat);
      chest.position.y = 0.42;
      chest.castShadow = true;
      torso.add(chest);

      const breastplate = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.48, 0.16), trimMat);
      breastplate.position.set(0, 0.46, 0.24);
      torso.add(breastplate);

      // 宽大战袍披风
      const cloak = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 1.38, 2, 3), cloakMat);
      cloak.position.set(0, 0.14, -0.34);
      cloak.rotation.x = 0.12;
      torso.add(cloak);

      // 玄铁兜鍪头盔与双赤目
      const headGroup = new THREE.Group();
      headGroup.position.y = 0.96;
      torso.add(headGroup);

      const helm = new THREE.Mesh(new THREE.SphereGeometry(0.23, 12, 10), armorMat);
      helm.castShadow = true;
      headGroup.add(helm);

      const crest = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.42, 6), cloakMat);
      crest.position.set(0, 0.34, -0.05);
      crest.rotation.x = -0.35;
      headGroup.add(crest);

      const brow = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.07, 0.26), trimMat);
      brow.position.set(0, 0.08, 0.11);
      headGroup.add(brow);

      const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.025, 0.04), eyeMat);
      eyeL.position.set(-0.07, 0.01, 0.21);
      headGroup.add(eyeL);
      const eyeR = eyeL.clone();
      eyeR.position.x = 0.07;
      headGroup.add(eyeR);

      // 宽厚肩甲 + 双臂 + 双玄铁重刀
      const makeArm = (side) => {
        const shoulder = new THREE.Group();
        shoulder.position.set(side * 0.44, 0.72, 0);

        const pauldron = new THREE.Mesh(new THREE.SphereGeometry(0.21, 10, 8), armorMat);
        pauldron.scale.set(1.15, 0.78, 1.05);
        pauldron.castShadow = true;
        shoulder.add(pauldron);

        const pauldronTrim = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.028, 6, 12), trimMat);
        pauldronTrim.rotation.x = Math.PI / 2;
        shoulder.add(pauldronTrim);

        const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.095, 0.44, 8), armorMat);
        upper.position.y = -0.22;
        upper.castShadow = true;
        shoulder.add(upper);

        const elbow = new THREE.Group();
        elbow.position.y = -0.44;
        shoulder.add(elbow);

        const fore = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.08, 0.4, 8), armorMat);
        fore.position.y = -0.2;
        elbow.add(fore);

        const hand = new THREE.Group();
        hand.position.y = -0.4;
        elbow.add(hand);

        torso.add(shoulder);
        return { shoulder, elbow, hand };
      };
      const leftArm = makeArm(-1);
      const rightArm = makeArm(1);

      const createBossBlade = (len) => {
        const g = new THREE.Group();
        const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.035, 0.36, 8), trimMat);
        g.add(grip);
        const guard = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.05, 0.14), trimMat);
        guard.position.y = 0.18;
        g.add(guard);
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.04, len, 0.11), bladeMat);
        blade.position.y = 0.18 + len * 0.5;
        blade.castShadow = true;
        g.add(blade);
        g.rotation.x = Math.PI * 0.44;
        return g;
      };

      const offhandBlade = createBossBlade(1.32);
      leftArm.hand.add(offhandBlade);

      const mainBlade = createBossBlade(1.62);
      rightArm.hand.add(mainBlade);

      // 独立飞出物理刀（红光振刀时隐藏手里的 mainBlade，激活这把旋转飞出插地！）
      const flyingBlade = createBossBlade(1.88);
      flyingBlade.visible = false;
      this.scene.add(flyingBlade);

      // 蓝霸体蓄力光罩与脚底符文环
      const blueAura = new THREE.Mesh(
        new THREE.CylinderGeometry(0.92, 1.15, 2.25, 20, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0x3ec6ff,
          transparent: true,
          opacity: 0,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      blueAura.position.y = 1.15;
      root.add(blueAura);

      const blueRing = new THREE.Mesh(
        new THREE.RingGeometry(1.0, 1.42, 32),
        new THREE.MeshBasicMaterial({
          color: 0x79dcff,
          transparent: true,
          opacity: 0,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      blueRing.rotation.x = -Math.PI / 2;
      blueRing.position.y = 0.06;
      root.add(blueRing);

      // 头顶立体「危」字红光警告 Sprite
      const perilTex = TextureFactory.createKanjiSpriteTexture('危', '#ff4949', 'rgba(255, 65, 65, 0.85)', false);
      const perilSprite = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: perilTex, transparent: true, opacity: 0, depthTest: false })
      );
      perilSprite.position.set(0, 2.85, 0);
      perilSprite.scale.set(1.45, 1.45, 1);
      perilSprite.renderOrder = 60;
      root.add(perilSprite);

      // 破防跪地时胸前朱红「破绽」锁点圆印
      const breakTex = TextureFactory.createKanjiSpriteTexture('破', '#ffdd88', 'rgba(235, 38, 42, 0.95)', true);
      const breakPoint = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: breakTex, transparent: true, opacity: 0, depthTest: false })
      );
      breakPoint.position.set(0, 1.25, 0.55);
      breakPoint.scale.set(1.05, 1.05, 1);
      breakPoint.renderOrder = 65;
      root.add(breakPoint);

      this.bossRig = {
        root,
        body,
        torso,
        headGroup,
        leftLeg,
        rightLeg,
        leftArm,
        rightArm,
        cloak,
        mainBlade,
        offhandBlade,
        flyingBlade,
        blueAura,
        blueRing,
        perilSprite,
        breakPoint,
      };
    }

    // 太极卸势旋转盘、红光振刀阵、踏竹气环
    _initCombatVfx() {
      this.taijiDisc = new THREE.Mesh(
        new THREE.PlaneGeometry(4.2, 4.2),
        new THREE.MeshBasicMaterial({
          map: TextureFactory.createTaijiDisc(),
          transparent: true,
          opacity: 0,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      this.taijiDisc.rotation.x = -Math.PI / 2;
      this.taijiDisc.position.y = 0.14;
      this.taijiDisc.renderOrder = 30;
      this.scene.add(this.taijiDisc);

      // 垂直太极气劲偏转环（半透明外缘偏转护盾，不遮黑白色阴阳鱼）
      this.taijiVertical = new THREE.Mesh(
        new THREE.RingGeometry(1.38, 1.72, 36),
        new THREE.MeshBasicMaterial({
          color: 0x7efae0,
          transparent: true,
          opacity: 0,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      this.taijiVertical.renderOrder = 32;
      this.scene.add(this.taijiVertical);

      this.disarmRing = new THREE.Mesh(
        new THREE.PlaneGeometry(3.8, 3.8),
        new THREE.MeshBasicMaterial({
          map: TextureFactory.createDisarmRing(),
          transparent: true,
          opacity: 0,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      this.disarmRing.renderOrder = 45;
      this.scene.add(this.disarmRing);

      this.leapRing = new THREE.Mesh(
        new THREE.RingGeometry(0.45, 1.2, 24),
        new THREE.MeshBasicMaterial({
          color: 0x6ff5c8,
          transparent: true,
          opacity: 0,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      this.leapRing.rotation.x = -Math.PI / 2;
      this.scene.add(this.leapRing);

      this.taijiTimer = 0;
      this.disarmTimer = 0;
      this.leapRingTimer = 0;
    }

    _initSparkPool() {
      const count = 90;
      const geo = new THREE.BoxGeometry(0.06, 0.06, 0.36);
      for (let i = 0; i < count; i++) {
        const mat = new THREE.MeshBasicMaterial({
          color: 0xffe082,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const m = new THREE.Mesh(geo, mat);
        m.visible = false;
        this.scene.add(m);
        this.sparks.push({
          mesh: m,
          vel: new THREE.Vector3(),
          life: 0,
          maxLife: 0.35,
          gravity: 11,
        });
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
        const elev = (this.rng() - 0.15) * 1.4;
        const spd = speed * (0.45 + this.rng() * 0.85);
        s.vel.set(Math.cos(a) * spd, Math.max(0.6, elev * spd), Math.sin(a) * spd);
        s.maxLife = 0.24 + this.rng() * 0.26;
        s.life = s.maxLife;
        s.gravity = gravity !== undefined ? gravity : 12;
        spawned++;
      }
    }

    // 3D 水墨/金红/冰蓝弧形刀光
    spawnSlashArc(pos, yaw, pitch, roll, radius, colorHex, duration, thick) {
      const inner = Math.max(0.25, radius - (thick || 0.45));
      const geo = new THREE.RingGeometry(inner, radius, 22, 1, -Math.PI * 0.42, Math.PI * 0.84);
      const mat = new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.copy(pos);
      mesh.rotation.set(pitch, yaw, roll, 'YXZ');
      this.scene.add(mesh);
      this.slashes.push({ mesh, life: duration || 0.2, maxLife: duration || 0.2 });
    }

    // 3D 场景池化飘字 Sprite（自动垂直错位防叠字，确保 GIF 录屏清晰可读）
    spawnFloatingText(pos, text, color, subText, scaleMult) {
      const tex = TextureFactory.createFloatingTextTexture(text, color, subText);
      const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 1, depthTest: false });
      const sp = new THREE.Sprite(mat);
      const adjusted = pos.clone();
      for (let i = 0; i < this.floaters.length; i++) {
        const other = this.floaters[i].sprite.position;
        if (Math.hypot(other.x - adjusted.x, other.z - adjusted.z) < 2.2 && Math.abs(other.y - adjusted.y) < 0.72) {
          adjusted.y = other.y + 0.76;
        }
      }
      sp.position.copy(adjusted);
      const sc = scaleMult || 1.0;
      sp.scale.set(2.3 * sc, 0.78 * sc, 1);
      sp.renderOrder = 120;
      this.scene.add(sp);
      this.floaters.push({ sprite: sp, tex, life: 0.92, maxLife: 0.92, vy: 1.15 });
      if (this.floaters.length > 8) {
        const old = this.floaters.shift();
        this.scene.remove(old.sprite);
        old.sprite.material.dispose();
        old.tex.dispose();
      }
    }

    triggerTaijiEffect(pos) {
      this.taijiTimer = 0.65;
      this.taijiDisc.position.set(pos.x, 0.14, pos.z);
      this.taijiVertical.position.set(pos.x, pos.y + 1.35, pos.z);
      this.impactLight.color.setHex(0x6fffe0);
      this.impactLight.intensity = 4.0;
      this.impactLight.position.set(pos.x, 1.8, pos.z);
      this.burstLeaves(pos, 1.6);
    }

    triggerDisarmEffect(pos) {
      this.disarmTimer = 0.62;
      this.disarmRing.position.set(pos.x, 1.45, pos.z);
      this.impactLight.color.setHex(0xff4646);
      this.impactLight.intensity = 5.4;
      this.impactLight.position.set(pos.x, 1.9, pos.z);
      this.burstLeaves(pos, 2.2);
    }

    triggerLeapRing(pos) {
      this.leapRingTimer = 0.42;
      this.leapRing.position.set(pos.x, Math.max(0.12, pos.y), pos.z);
      this.burstLeaves(pos, 1.0);
    }

    triggerExecutionVisual(playerPos, bossPos) {
      this.execBannerTimer = 1.05;
      const mid = new THREE.Vector3().addVectors(playerPos, bossPos).multiplyScalar(0.5);
      mid.y = 1.5;
      // 多道水墨黑红放射一闪弧光
      this.spawnSlashArc(mid, 0.3, Math.PI * 0.45, 0.35, 3.8, 0xff4048, 0.48, 0.85);
      this.spawnSlashArc(mid, -0.6, Math.PI * 0.48, -0.55, 4.2, 0xfff0d4, 0.42, 0.45);
      this.spawnSparks(mid, 0xff4949, 28, 9.5, 6);
      this.spawnSparks(mid, 0xffe49c, 22, 8.2, 10);
      this.impactLight.color.setHex(0xff3838);
      this.impactLight.intensity = 6.5;
      this.impactLight.position.copy(mid);
      this.burstLeaves(mid, 3.0);
    }

    updateVfx(dt, sim, feedback) {
      this.envTime += dt;
      this.windGust = Math.max(0, this.windGust - dt * 1.4);
      this._updateBamboo(this.envTime);
      this._updateLeaves(dt);

      if (this.impactLight.intensity > 0.01) {
        this.impactLight.intensity = Math.max(0, this.impactLight.intensity - dt * 12);
      }

      // 更新弧形刀光
      for (let i = this.slashes.length - 1; i >= 0; i--) {
        const sl = this.slashes[i];
        sl.life -= dt;
        if (sl.life <= 0) {
          this.scene.remove(sl.mesh);
          sl.mesh.geometry.dispose();
          sl.mesh.material.dispose();
          this.slashes.splice(i, 1);
        } else {
          const p = sl.life / sl.maxLife;
          sl.mesh.material.opacity = p * 0.92;
          const sc = 1 + (1 - p) * 0.25;
          sl.mesh.scale.set(sc, sc, sc);
        }
      }

      // 更新火星粒子
      for (let i = 0; i < this.sparks.length; i++) {
        const s = this.sparks[i];
        if (s.life <= 0) continue;
        s.life -= dt;
        if (s.life <= 0) {
          s.mesh.visible = false;
          continue;
        }
        s.vel.y -= s.gravity * dt;
        s.mesh.position.addScaledVector(s.vel, dt);
        if (s.mesh.position.y < 0.04) {
          s.mesh.position.y = 0.04;
          s.vel.y = Math.abs(s.vel.y) * 0.45;
          s.vel.x *= 0.72;
          s.vel.z *= 0.72;
        }
        const dir = s.mesh.position.clone().add(s.vel);
        s.mesh.lookAt(dir);
        s.mesh.material.opacity = s.life / s.maxLife;
      }

      // 更新 3D 飘字
      for (let i = this.floaters.length - 1; i >= 0; i--) {
        const f = this.floaters[i];
        f.life -= dt;
        if (f.life <= 0) {
          this.scene.remove(f.sprite);
          f.sprite.material.dispose();
          f.tex.dispose();
          this.floaters.splice(i, 1);
        } else {
          f.sprite.position.y += f.vy * dt;
          f.vy *= 0.94;
          const p = f.life / f.maxLife;
          f.sprite.material.opacity = p < 0.3 ? p / 0.3 : 1;
        }
      }

      // 太极卸势光盘
      if (this.taijiTimer > 0) {
        this.taijiTimer = Math.max(0, this.taijiTimer - dt);
        const p = this.taijiTimer / 0.65;
        this.taijiDisc.material.opacity = Math.min(1, p * 1.5) * 0.92;
        this.taijiDisc.rotation.z += dt * 4.8;
        const sc = 0.85 + (1 - p) * 0.45;
        this.taijiDisc.scale.set(sc, sc, 1);

        this.taijiVertical.material.opacity = Math.min(1, p * 1.3) * 0.65;
        this.taijiVertical.lookAt(this.camera.position);
        this.taijiVertical.rotation.z -= dt * 5.2;
      } else {
        this.taijiDisc.material.opacity = 0;
        this.taijiVertical.material.opacity = 0;
      }

      // 红光振刀阵
      if (this.disarmTimer > 0) {
        this.disarmTimer = Math.max(0, this.disarmTimer - dt);
        const p = this.disarmTimer / 0.62;
        this.disarmRing.material.opacity = Math.min(1, p * 1.7);
        this.disarmRing.lookAt(this.camera.position);
        const sc = 0.72 + (1 - p) * 0.95;
        this.disarmRing.scale.set(sc, sc, 1);
      } else {
        this.disarmRing.material.opacity = 0;
      }

      // 踏竹轻功环
      if (this.leapRingTimer > 0) {
        this.leapRingTimer = Math.max(0, this.leapRingTimer - dt);
        const p = this.leapRingTimer / 0.42;
        this.leapRing.material.opacity = p * 0.9;
        const sc = 0.8 + (1 - p) * 1.6;
        this.leapRing.scale.set(sc, sc, 1);
      } else {
        this.leapRing.material.opacity = 0;
      }

      // 电影黑边、闪光膜 & 朱红「破绽·一闪」大印
      const barY = lerp(1.05, 0.62, feedback.cinematicBars);
      this.topBar.position.y = barY;
      this.bottomBar.position.y = -barY;
      this.topBar.visible = feedback.cinematicBars > 0.01;
      this.bottomBar.visible = feedback.cinematicBars > 0.01;

      this.flashQuad.material.color.setHex(feedback.flashColor);
      this.flashQuad.material.opacity = feedback.flashIntensity;
      this.flashQuad.visible = feedback.flashIntensity > 0.005;

      if (this.execBannerTimer > 0) {
        this.execBannerTimer = Math.max(0, this.execBannerTimer - dt);
        const p = this.execBannerTimer / 1.05;
        this.execBanner.material.opacity = p > 0.8 ? (1 - p) / 0.2 : p < 0.28 ? p / 0.28 : 1;
        const sc = 0.94 + (1 - p) * 0.14;
        this.execBanner.scale.set(sc, sc, 1);
        this.execBanner.visible = true;
      } else {
        this.execBanner.visible = false;
      }

      this._syncCharacterRigs(sim);
      this._updateCamera(dt, sim, feedback);
    }

    _syncCharacterRigs(sim) {
      const p = sim.player;
      const b = sim.boss;
      const pr = this.playerRig;
      const br = this.bossRig;
      const t = this.envTime;

      // 玩家变换与动作姿态插值
      pr.root.position.set(p.x, p.y, p.z);
      pr.root.rotation.y = p.yaw;

      const moveWave = Math.sin(t * 11) * p.moveSpeedRatio;
      pr.leftLeg.rotation.x = moveWave * 0.55;
      pr.rightLeg.rotation.x = -moveWave * 0.55;
      pr.ribbonL.rotation.x = 0.18 + Math.sin(t * 4.2) * 0.16 + p.moveSpeedRatio * 0.35;
      pr.ribbonR.rotation.x = 0.22 + Math.cos(t * 3.8) * 0.16 + p.moveSpeedRatio * 0.35;
      pr.skirtBack.rotation.x = 0.12 + p.moveSpeedRatio * 0.24;

      // 默认战斗戒备架势
      let rShX = -0.75;
      let rShZ = -0.25;
      let lShX = -0.45;
      let lShZ = 0.35;
      let torsoY = 0.88 + Math.sin(t * 3.4) * 0.025;
      let torsoRotY = -0.28;
      let torsoRotX = 0.08;

      if (p.state === 'light') {
        const prog = clamp(p.stateTimer / p.stateDuration, 0, 1);
        const swing = Math.sin(prog * Math.PI);
        const comboDir = p.comboStep % 2 === 0 ? 1 : -1;
        rShX = -1.6 + swing * 1.45;
        rShZ = comboDir * (-0.95 + swing * 1.85);
        torsoRotY = comboDir * (-0.65 + swing * 1.35);
        torsoRotX = 0.18;
      } else if (p.state === 'special') {
        const prog = clamp(p.stateTimer / p.stateDuration, 0, 1);
        const thrust = Math.sin(prog * Math.PI);
        rShX = -1.55 - thrust * 0.35;
        rShZ = -0.15;
        lShX = -1.1;
        torsoRotY = 0.72 * thrust - 0.3;
        torsoRotX = 0.24;
      } else if (p.state === 'parry') {
        // 1f 零前摇横刀格挡起手
        rShX = -1.35;
        rShZ = 0.78;
        lShX = -1.25;
        lShZ = -0.55;
        torsoRotY = 0.25;
        torsoRotX = 0.14;
      } else if (p.state === 'taiji') {
        const spin = p.stateTimer * 10;
        rShX = -1.15 + Math.sin(spin) * 0.4;
        rShZ = -0.75 + Math.cos(spin) * 0.65;
        lShX = -1.15 - Math.sin(spin) * 0.4;
        lShZ = 0.75 - Math.cos(spin) * 0.65;
        torsoRotY = Math.sin(spin * 0.8) * 0.7;
      } else if (p.state === 'disarm') {
        // 红光振刀双臂交叉架开
        rShX = -1.65;
        rShZ = 0.65;
        lShX = -1.65;
        lShZ = -0.65;
        torsoRotX = -0.06;
      } else if (p.state === 'leap') {
        rShX = p.vy < 0 ? -2.3 : -1.2;
        lShX = -1.4;
        torsoRotX = p.vy < 0 ? 0.38 : -0.16;
      } else if (p.state === 'execute') {
        const prog = clamp(p.stateTimer / p.stateDuration, 0, 1);
        rShX = -1.8 + prog * 1.9;
        rShZ = -1.1 + prog * 2.2;
        torsoRotY = -0.9 + prog * 1.8;
        torsoRotX = 0.32;
      } else if (p.state === 'hurt') {
        torsoRotX = -0.35;
        rShX = -0.3;
      }

      pr.rightArm.shoulder.rotation.set(rShX, 0, rShZ);
      pr.rightArm.elbow.rotation.x = -0.45;
      pr.leftArm.shoulder.rotation.set(lShX, 0, lShZ);
      pr.leftArm.elbow.rotation.x = -0.55;
      pr.torso.position.y = torsoY;
      pr.torso.rotation.set(torsoRotX, torsoRotY, 0);
      pr.playerBlueAura.material.opacity = p.blueArmor ? 0.42 + Math.sin(t * 20) * 0.12 : 0;
      pr.playerBlueAura.rotation.y = t * 4.5;

      // Boss 变换与动作姿态插值
      br.root.position.set(b.x, 0, b.z);
      br.root.rotation.y = b.yaw;
      br.cloak.rotation.x = 0.16 + Math.sin(t * 3.2) * 0.1 + b.moveSpeedRatio * 0.25;

      const bWave = Math.sin(t * 8.5) * b.moveSpeedRatio;
      br.leftLeg.rotation.x = bWave * 0.42;
      br.rightLeg.rotation.x = -bWave * 0.42;

      let brShX = -0.68;
      let brShZ = -0.32;
      let blShX = -0.62;
      let blShZ = 0.32;
      let bTorsoY = 0.9 + Math.sin(t * 2.4) * 0.02;
      let bTorsoRotX = 0.05;
      let bTorsoRotY = 0.18;

      if (b.state === 'windup_flurry' || b.state === 'windup_perilous' || b.state === 'windup_blue') {
        const prog = clamp(b.stateTimer / Math.max(0.05, b.stateDuration), 0, 1);
        brShX = -0.9 - prog * 1.55;
        brShZ = -0.45 - prog * 0.55;
        blShX = -0.9 - prog * 0.9;
        bTorsoRotY = -0.55 * prog;
        bTorsoRotX = -0.16 * prog;
      } else if (b.state === 'strike_flurry' || b.state === 'strike_perilous' || b.state === 'strike_blue') {
        const prog = clamp(b.stateTimer / Math.max(0.05, b.stateDuration), 0, 1);
        const swing = Math.sin(prog * Math.PI);
        const alt = b.flurryStep % 2 === 0 ? 1 : -1;
        brShX = -2.2 + swing * 2.15;
        brShZ = alt * (-0.95 + swing * 1.95);
        blShX = -1.6 + swing * 1.4;
        bTorsoRotY = alt * (-0.6 + swing * 1.4);
        bTorsoRotX = 0.28 * swing;
      } else if (b.state === 'staggered') {
        // 破架势单膝跪地！
        bTorsoY = 0.58;
        bTorsoRotX = 0.42;
        brShX = -0.25;
        blShX = -0.25;
        br.leftLeg.rotation.x = -0.85;
        br.rightLeg.rotation.x = 0.65;
      } else if (b.state === 'deflected' || b.state === 'disarmed_recoil') {
        bTorsoRotX = -0.34;
        bTorsoRotY = 0.65;
        brShX = -1.95;
        brShZ = -0.95;
        blShX = -1.45;
      }

      br.rightArm.shoulder.rotation.set(brShX, 0, brShZ);
      br.rightArm.elbow.rotation.x = -0.38;
      br.leftArm.shoulder.rotation.set(blShX, 0, blShZ);
      br.leftArm.elbow.rotation.x = -0.42;
      br.torso.position.y = bTorsoY;
      br.torso.rotation.set(bTorsoRotX, bTorsoRotY, 0);

      // 受击侧光提亮（大体型 Boss 不用死白闪屏，仅做适度边缘金/红提亮）
      if (b.rimFlash > 0) {
        this.bossArmorMat.emissive.setHex(b.rimFlashColor);
        this.bossArmorMat.emissiveIntensity = 0.28 + b.rimFlash * 0.52;
      } else if (b.blueArmor) {
        this.bossArmorMat.emissive.setHex(0x1f7db5);
        this.bossArmorMat.emissiveIntensity = 0.72;
      } else {
        this.bossArmorMat.emissive.setHex(0x091116);
        this.bossArmorMat.emissiveIntensity = 0.25;
      }

      // 蓝霸体护罩与符文环
      const showBlue = b.blueArmor;
      br.blueAura.material.opacity = showBlue ? 0.38 + Math.sin(t * 22) * 0.14 : 0;
      br.blueAura.rotation.y = -t * 3.8;
      br.blueRing.material.opacity = showBlue ? 0.72 + Math.sin(t * 18) * 0.18 : 0;
      br.blueRing.rotation.z = t * 2.8;
      this.bossBladeMat.emissive.setHex(showBlue ? 0x3ec6ff : 0x1a2836);
      this.bossBladeMat.emissiveIntensity = showBlue ? 1.4 : 0.3;

      // 头顶「危」字红光前兆
      if (b.perilWarning > 0) {
        br.perilSprite.material.opacity = Math.min(1, b.perilWarning * 2.2);
        const s = 1.25 + Math.sin(t * 24) * 0.18;
        br.perilSprite.scale.set(s, s, 1);
      } else {
        br.perilSprite.material.opacity = 0;
      }

      // 胸前朱红「破绽」圆印（破防跪地时脉动显示）
      if (b.state === 'staggered') {
        br.breakPoint.material.opacity = 0.96;
        const ps = 0.98 + Math.sin(t * 14) * 0.16;
        br.breakPoint.scale.set(ps, ps, 1);
      } else {
        br.breakPoint.material.opacity = 0;
      }

      // 震飞主刀状态同步
      br.mainBlade.visible = !b.disarmed;
      br.flyingBlade.visible = b.disarmed;
      if (b.disarmed) {
        br.flyingBlade.position.set(b.flyingBladePos.x, b.flyingBladePos.y, b.flyingBladePos.z);
        br.flyingBlade.rotation.set(b.flyingBladeRot.x, b.flyingBladeRot.y, b.flyingBladeRot.z);
      }
    }

    _updateCamera(dt, sim, feedback) {
      const midX = (sim.player.x + sim.boss.x) * 0.5;
      const midZ = (sim.player.z + sim.boss.z) * 0.5;
      const sep = Math.hypot(sim.player.x - sim.boss.x, sim.player.z - sim.boss.z);

      // 平滑环绕构图，确保双侠正面/侧45°清晰入画
      const dist = clamp(8.6 + sep * 0.42 - feedback.cameraZoom * 2.1, 6.2, 12.2);
      const camX = midX + Math.sin(this.envTime * 0.16) * 1.1;
      const camY = 3.95 - feedback.cameraZoom * 0.65 + sim.player.y * 0.25;
      const camZ = midZ + dist;

      this.camera.position.x = lerp(this.camera.position.x, camX, clamp(dt * 5.2, 0, 1));
      this.camera.position.y = lerp(this.camera.position.y, camY, clamp(dt * 5.2, 0, 1));
      this.camera.position.z = lerp(this.camera.position.z, camZ, clamp(dt * 5.2, 0, 1));

      this.cameraLookTarget.x = lerp(this.cameraLookTarget.x, midX, clamp(dt * 7.5, 0, 1));
      this.cameraLookTarget.y = lerp(this.cameraLookTarget.y, 1.48 + sim.player.y * 0.2, clamp(dt * 7.5, 0, 1));
      this.cameraLookTarget.z = lerp(this.cameraLookTarget.z, midZ, clamp(dt * 7.5, 0, 1));

      this.camera.lookAt(this.cameraLookTarget);

      // 通道 3：3D 相机只做 Pitch/Yaw trauma² 旋转震屏（严禁平移防晕动）
      const shake = feedback.getRotationShake();
      this.camera.rotateX(shake.pitch);
      this.camera.rotateY(shake.yaw);
    }

    render() {
      this.renderer.render(this.scene, this.camera);
    }
  }

  // =========================================================================
  // 5. 武侠拼刀卸势 60Hz 核心战斗引擎 + 5 秒确定性高光剧本
  // =========================================================================
  class WuxiaCombatSim {
    constructor(scene3d, feedback, audio, onLog) {
      this.scene3d = scene3d;
      this.feedback = feedback;
      this.audio = audio;
      this.onLog = onLog || function () {};
      this.keys = Object.create(null);
      this.weaponId = 'tangdao';
      this.autoDemoMode = false;
      this.demoTime = 0;
      this.demoFired = Object.create(null);
      this.bannerText = '按 F 精准 1f 弹反 · 按 Q 卸势危技 · 按 E 红光振飞蓝霸体！';
      this.simTime = 0;
      this.reset();
    }

    reset() {
      this.feedback.reset();
      this.simTime = 0;
      this.demoTime = 0;
      this.demoFired = Object.create(null);

      this.player = {
        x: -2.15,
        y: 0,
        z: 0.35,
        vx: 0,
        vy: 0,
        vz: 0,
        yaw: Math.PI * 0.5,
        hp: 100,
        maxHp: 100,
        qi: 45,
        state: 'idle',
        stateTimer: 0,
        stateDuration: 0,
        comboStep: 0,
        hitDealt: false,
        moveSpeedRatio: 0,
        jumpsUsed: 0,
        blueArmor: false,
        seeThroughWindow: 0,
        parryActiveTime: 0,
        parryWindowFrames: 12,
        parrySpamTimestamps: [],
        parryStreak: 0,
        taijiActiveTime: 0,
        disarmActiveTime: 0,
        invulnTime: 0,
      };

      this.boss = {
        x: 2.15,
        z: -0.2,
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
        aiCooldown: 0.75,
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
        flyingBladePos: { x: 2.15, y: 1.5, z: -0.2 },
        flyingBladeVel: { x: 0, y: 0, z: 0 },
        flyingBladeRot: { x: 0, y: 0, z: 0 },
        flyingBladeSpin: { x: 0, y: 0, z: 0 },
      };

      this.bannerText = '青竹演武：F 1f弹反 · Q 太极卸势 · E 红光振刀 · Space 踏竹轻功';
      this.scene3d.setPlayerWeaponMesh(this.weaponId);
    }

    setWeapon(weaponId) {
      if (!WEAPONS[weaponId]) return;
      this.weaponId = weaponId;
      this.scene3d.setPlayerWeaponMesh(weaponId);
      const w = WEAPONS[weaponId];
      this.bannerText = '切换兵器：' + w.name + '（K 键释放「' + w.specialName + '」）';
      this.onLog('切换兵器 → ' + w.name, 'gold');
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

    triggerAction(action) {
      // 顿帧中按键入 120ms 真实时间输入缓冲，绝不吞键
      if (this.feedback.hitstopRemaining > 0.001) {
        this.feedback.bufferInput(action);
        return;
      }
      this._executeAction(action);
    }

    _executeAction(action) {
      const p = this.player;
      const b = this.boss;
      const w = WEAPONS[this.weaponId];

      // 破防跪地时，按 J / K / F 立即触发「破绽·一闪」终结处决
      if (b.state === 'staggered' && (action === 'light' || action === 'special' || action === 'parry')) {
        this._performExecution();
        return;
      }

      if (action === 'parry') {
        // 1f 零前摇瞬发弹反（可在 idle / 轻斩后摇取消）
        if (p.state === 'execute' || p.state === 'hurt') {
          this.feedback.bufferInput(action);
          return;
        }
        const winFrames = this.getCurrentParryWindowFrames();
        p.parryWindowFrames = winFrames;
        p.parryActiveTime = winFrames / 60;
        p.state = 'parry';
        p.stateTimer = 0;
        p.stateDuration = 0.24;
        // 预先记录本次按键时间戳，若成功弹反会清除本次衰减惩罚
        p.parrySpamTimestamps.push(this.simTime);
        p.parrySpamTimestamps = p.parrySpamTimestamps.filter((ts) => ts >= this.simTime - 0.45);
        this.faceTarget(p, b);
        this.audio.playSlash(false);
        this.bannerText = '1f 零前摇弹反！当前窗口 ' + winFrames + 'f（0.4s 连按衰减防瞎按）';
        return;
      }

      if (action === 'taiji') {
        if (p.state === 'execute') return;
        p.state = 'taiji';
        p.stateTimer = 0;
        p.stateDuration = 0.48;
        p.taijiActiveTime = 0.34 + w.taijiWindowBonus;
        this.faceTarget(p, b);
        this.scene3d.triggerTaijiEffect(new THREE.Vector3(p.x, p.y, p.z));
        this.audio.playTaiji();
        this.bannerText = '太极卸势展开！圆弧牵引敌方重击冲量并借力反震';
        this.onLog('Q 太极卸势：展开旋转太极气劲光环', '');
        return;
      }

      if (action === 'disarm') {
        if (p.state === 'execute') return;
        p.state = 'disarm';
        p.stateTimer = 0;
        p.stateDuration = 0.44;
        p.disarmActiveTime = 0.34;
        this.faceTarget(p, b);
        this.scene3d.triggerDisarmEffect(new THREE.Vector3((p.x + b.x) * 0.5, 1.3, (p.z + b.z) * 0.5));
        this.audio.playSlash(true);
        this.bannerText = '红光振刀架势！精准克制 Boss 蓝霸体蓄力夺飞兵刃';
        this.onLog('E 红光振刀：赤红振刀架势开启（克蓝霸体）', 'red');
        return;
      }

      if (action === 'leap') {
        if (p.jumpsUsed < 2) {
          p.jumpsUsed++;
          p.state = 'leap';
          p.stateTimer = 0;
          p.stateDuration = 0.65;
          p.vy = p.jumpsUsed === 1 ? 7.4 : 8.4;
          p.invulnTime = 0.32;
          p.hitDealt = false;
          this.faceTarget(p, b);
          const dx = b.x - p.x;
          const dz = b.z - p.z;
          const dist = Math.hypot(dx, dz) || 1;
          p.vx = (dx / dist) * 4.2;
          p.vz = (dz / dist) * 4.2;
          this.scene3d.triggerLeapRing(new THREE.Vector3(p.x, p.y, p.z));
          this.audio.playSlash(false);
          this.bannerText = p.jumpsUsed === 1 ? '踏竹轻功腾空！空中再按 Space 二段凌空下劈' : '二段踏竹凌空下劈！无视地面横扫重压架势';
          if (p.jumpsUsed === 2) {
            this.onLog('Space 踏竹二段轻功凌空下劈！', '');
          }
        }
        return;
      }

      if (action === 'special') {
        // 唐横刀可在轻连斩中直接派生《黑神话》式「切手技·识破」
        const canSeeThroughCancel = this.weaponId === 'tangdao' && p.state === 'light';
        if (p.state !== 'idle' && !canSeeThroughCancel) {
          this.feedback.bufferInput(action);
          return;
        }
        p.state = 'special';
        p.stateTimer = 0;
        p.stateDuration = (w.specialStartup + w.specialActive + w.specialRecovery) / 60;
        p.hitDealt = false;
        this.faceTarget(p, b);

        if (this.weaponId === 'tangdao') {
          p.seeThroughWindow = 0.28;
          p.invulnTime = 0.24;
          this.bannerText = '切手技·识破（See-Through）！化解来袭并瞬间爆发反斩';
          this.onLog('K 切手技·识破发动（攻防一体化解反斩）', 'gold');
        } else if (this.weaponId === 'spear') {
          p.blueArmor = true;
          this.bannerText = '长枪·蓝霸体贯刺蓄力！霸体强压敌方架势';
          this.onLog('K 长枪蓝霸体突刺蓄力压制', 'blue');
        } else {
          p.taijiActiveTime = 0.22;
          this.bannerText = '太极两仪剑气斩出！清风化劲兼顾格挡';
          this.onLog('K 太极两仪剑气斩击', '');
        }
        this.audio.playSlash(true);
        return;
      }

      if (action === 'light') {
        if (p.y > 0.4 && p.state === 'leap') {
          p.vy = -12.5;
          return;
        }
        if (p.state !== 'idle' && !(p.state === 'light' && p.stateTimer > (w.lightStartup + w.lightActive) / 60)) {
          this.feedback.bufferInput(action);
          return;
        }
        p.comboStep = (p.comboStep + 1) % 3;
        p.state = 'light';
        p.stateTimer = 0;
        p.stateDuration = (w.lightStartup + w.lightActive + w.lightRecovery) / 60;
        p.hitDealt = false;
        this.faceTarget(p, b);
        // 轻微垫步贴近
        const dx = b.x - p.x;
        const dz = b.z - p.z;
        const d = Math.hypot(dx, dz) || 1;
        if (d > 2.2) {
          p.vx = (dx / d) * 4.5;
          p.vz = (dz / d) * 4.5;
        }
        this.audio.playSlash(false);
      }
    }

    // 快捷喂招（帮助玩家立刻检验三类核心交互）
    feedBossPattern(type) {
      this.autoDemoMode = false;
      const b = this.boss;
      const p = this.player;
      // 把双方摆到最佳交锋距离
      const dx = b.x - p.x;
      const dz = b.z - p.z;
      const d = Math.hypot(dx, dz) || 1;
      if (d > 3.6 || d < 1.8) {
        b.x = p.x + (dx / d) * 2.85;
        b.z = p.z + (dz / d) * 2.85;
      }
      this.faceTarget(b, p);
      this.faceTarget(p, b);
      b.disarmed = false;
      b.blueArmor = false;
      b.perilWarning = 0;

      if (type === 'flurry') {
        this._startBossFlurry(3);
        this.bannerText = '刀宗施展疾风 3 连斩！连续看准刀光按 F 触发 1f 连弹叮当';
      } else if (type === 'perilous') {
        this._startBossPerilous();
        this.bannerText = '头顶红「危」警告！立刻按 Q 太极卸势或 Space 踏竹凌空';
      } else if (type === 'blue') {
        this._startBossBlueCharge();
        this.bannerText = '刀宗开启蓝霸体蓄力！立刻按 E 红光振刀夺飞兵刃！';
      } else if (type === 'execute') {
        b.posture = b.maxPosture;
        this._enterBossStagger();
        this.bannerText = 'Boss 架势已打满！按 J / K / F 立即施展「破绽·一闪」绝杀！';
      }
    }

    _startBossFlurry(total) {
      const b = this.boss;
      b.flurryStep = 0;
      b.flurryTotal = total || 3;
      b.state = 'windup_flurry';
      b.stateTimer = 0;
      b.stateDuration = 0.28;
      b.strikeResolved = false;
      b.blueArmor = false;
      b.perilWarning = 0;
      this.faceTarget(b, this.player);
    }

    _startBossPerilous() {
      const b = this.boss;
      b.state = 'windup_perilous';
      b.stateTimer = 0;
      b.stateDuration = 0.56;
      b.strikeResolved = false;
      b.blueArmor = false;
      b.perilWarning = 0.65;
      this.faceTarget(b, this.player);
      this.audio.playWarning();
      this.onLog('刀宗起手红「危」裂地重劈！（推荐 Q 太极卸势 / Space 踏竹）', 'red');
    }

    _startBossBlueCharge() {
      const b = this.boss;
      b.state = 'windup_blue';
      b.stateTimer = 0;
      b.stateDuration = 0.66;
      b.strikeResolved = false;
      b.blueArmor = true;
      b.perilWarning = 0;
      this.faceTarget(b, this.player);
      this.audio.playWarning();
      this.onLog('刀宗爆发【蓝霸体蓄力】！（推荐 E 红光振刀夺飞兵刃）', 'blue');
    }

    _enterBossStagger() {
      const b = this.boss;
      b.state = 'staggered';
      b.stateTimer = 0;
      b.stateDuration = 3.2;
      b.blueArmor = false;
      b.perilWarning = 0;
      b.posture = b.maxPosture;
      this.scene3d.spawnFloatingText(
        new THREE.Vector3(b.x, 2.7, b.z),
        '架势崩解!',
        '#ffe066',
        '按 J 触发「破绽·一闪」',
        1.08
      );
      this.onLog('Boss 架势槽 100% 崩解跪地！可施展「破绽·一闪」', 'gold');
    }

    _performExecution() {
      const p = this.player;
      const b = this.boss;
      p.state = 'execute';
      p.stateTimer = 0;
      p.stateDuration = 0.85;
      p.invulnTime = 1.0;

      // 瞬身穿斩越过 Boss
      const dx = b.x - p.x;
      const dz = b.z - p.z;
      const d = Math.hypot(dx, dz) || 1;
      const nx = dx / d;
      const nz = dz / d;
      const prevPos = new THREE.Vector3(p.x, 1.3, p.z);
      p.x = clamp(b.x + nx * 1.9, -ARENA_RADIUS + 1, ARENA_RADIUS - 1);
      p.z = clamp(b.z + nz * 1.9, -ARENA_RADIUS + 1, ARENA_RADIUS - 1);
      this.faceTarget(p, b);

      // 通道 1–7 巅峰演出：10f 爆发顿帧 + 水墨黑边 + 朱红一闪大印 + 旋转震屏
      this.feedback.cinematicTarget = 1.0;
      this.feedback.cameraZoomTarget = 1.0;
      this.feedback.requestHitstop(10);
      this.feedback.requestScreenFlash(0xff4242, 0.34);
      this.feedback.addTrauma(0.92);
      this.audio.playExecute();

      this.feedback.queuePostHitstopImpulse(() => {
        b.hp = Math.max(8, b.hp - 36);
        b.posture = 0;
        b.state = 'deflected';
        b.stateTimer = 0;
        b.stateDuration = 0.85;
        b.rimFlash = 1.0;
        b.rimFlashColor = 0xff5252;
        b.vx = -nx * 5.2;
        b.vz = -nz * 5.2;
        this.scene3d.triggerExecutionVisual(prevPos, new THREE.Vector3(b.x, 1.3, b.z));
        this.scene3d.spawnFloatingText(
          new THREE.Vector3(b.x, 2.8, b.z),
          '破绽 · 一闪!',
          '#ff6e6e',
          '-36 气血 · 10f 顿帧',
          1.22
        );
      });

      this.bannerText = '朱红「破绽·一闪」绝杀！10f 巅峰顿帧 + 水墨放射刀轨！';
      this.onLog('✦ 破绽·一闪绝杀命中！-36 HP（10f 顿帧 + 水墨黑边）', 'red');
    }

    faceTarget(actor, target) {
      actor.yaw = Math.atan2(target.x - actor.x, target.z - actor.z);
    }

    // 5 秒高光确定性剧本（供 ?autoscene=1 录 GIF 与顶部演示按钮使用）
    _stepAutosceneScript(dt) {
      this.demoTime += dt;
      if (this.demoTime >= 5.0) {
        this.demoTime %= 5.0;
        this.demoFired = Object.create(null);
        // 平滑重置回舞台中央交锋位
        this.player.x = -1.65;
        this.player.y = 0;
        this.player.z = 0.2;
        this.player.vx = 0;
        this.player.vy = 0;
        this.player.vz = 0;
        this.player.hp = 100;
        this.player.qi = 55;
        this.player.parryStreak = 0;
        this.player.parrySpamTimestamps.length = 0;
        this.player.state = 'idle';
        this.boss.x = 1.55;
        this.boss.z = -0.15;
        this.boss.vx = 0;
        this.boss.vz = 0;
        this.boss.hp = 68;
        this.boss.posture = 12;
        this.boss.disarmed = false;
        this.boss.blueArmor = false;
        this.boss.perilWarning = 0;
        this.boss.state = 'idle';
        this.feedback.cinematicTarget = 0;
        this.feedback.cameraZoomTarget = 0;
      }

      const fire = (id, tTrigger, fn) => {
        if (!this.demoFired[id] && this.demoTime >= tTrigger) {
          this.demoFired[id] = true;
          fn();
        }
      };

      const p = this.player;
      const b = this.boss;

      // 阶段 1 (0.00–1.55s): 疾速 3 连叮当弹反迸火星涨满架势
      fire('init_pose', 0.0, () => {
        p.x = -1.6;
        p.z = 0.2;
        b.x = 1.45;
        b.z = -0.1;
        b.hp = 62; // 处于 50% 恢复区间，展示气血-架势联动
        b.posture = 14;
        b.disarmed = false;
        this.faceTarget(p, b);
        this.faceTarget(b, p);
        this._startBossFlurry(3);
        b.stateDuration = 0.20;
        this.bannerText = '【高光 1/4】疾速 3 连 1f 叮当弹反（2f 丝滑顿帧 + 音高递增 +40¢）';
      });
      fire('parry_1', 0.20, () => this._executeAction('parry'));
      fire('parry_2', 0.66, () => this._executeAction('parry'));
      fire('parry_3', 1.12, () => this._executeAction('parry'));

      // 阶段 2 (1.55–2.50s): 头顶「危」字重劈 → 太极圆弧卸势化劲反震
      fire('peril_start', 1.56, () => {
        b.x = p.x + 2.5;
        b.z = p.z - 0.15;
        this._startBossPerilous();
        b.stateDuration = 0.34;
        this.bannerText = '【高光 2/4】红「危」重劈来袭 → 太极双鱼圆弧卸势化劲反震！';
      });
      fire('taiji_cast', 1.84, () => this._executeAction('taiji'));

      // 阶段 3 (2.50–3.50s): Boss 蓝霸体蓄力 → 红光振刀夺飞兵刃 + 9f 顿帧
      fire('blue_start', 2.48, () => {
        b.x = p.x + 2.65;
        b.z = p.z;
        this._startBossBlueCharge();
        b.stateDuration = 0.40;
        this.bannerText = '【高光 3/4】蓝霸体蓄力 → 红光振刀克制夺飞兵刃（9f 爆发顿帧）！';
      });
      fire('disarm_cast', 2.82, () => this._executeAction('disarm'));

      // 阶段 4 (3.55–5.00s): 架势爆满跪地 → 水墨红印「破绽·一闪」绝杀
      fire('exec_cast', 3.55, () => {
        if (b.state !== 'staggered') {
          b.posture = 100;
          this._enterBossStagger();
        }
        this._performExecution();
        this.bannerText = '【高光 4/4】水墨黑边 + 朱红「破绽·一闪」终结处决（10f 顿帧）！';
      });
      fire('exec_end', 4.65, () => {
        this.feedback.cinematicTarget = 0;
        this.feedback.cameraZoomTarget = 0;
      });
    }

    step(dt) {
      const clampedDt = Math.min(dt, 0.05);
      this.feedback.update(clampedDt);

      // 顿帧中冻结战斗逻辑，仅持续更新视角震屏与水墨微风
      if (this.feedback.hitstopRemaining > 0.001) {
        this.scene3d.updateVfx(clampedDt * 0.18, this, this.feedback);
        return;
      }

      // 顿帧刚结束或恢复自由态时，立刻消费 120ms 输入缓冲队列
      if (this.player.state === 'idle' || this.player.state === 'light') {
        const buffered = this.feedback.consumeBufferedInput(() => true);
        if (buffered) this._executeAction(buffered);
      }

      this.simTime += clampedDt;
      if (this.autoDemoMode) {
        this._stepAutosceneScript(clampedDt);
      }

      this._updatePlayer(clampedDt);
      this._updateBoss(clampedDt);
      this._updateFlyingBlade(clampedDt);
      this._resolveSeparation();
      this.scene3d.updateVfx(clampedDt, this, this.feedback);
    }

    _updatePlayer(dt) {
      const p = this.player;
      const b = this.boss;
      const w = WEAPONS[this.weaponId];

      p.parryActiveTime = Math.max(0, p.parryActiveTime - dt);
      p.taijiActiveTime = Math.max(0, p.taijiActiveTime - dt);
      p.disarmActiveTime = Math.max(0, p.disarmActiveTime - dt);
      p.seeThroughWindow = Math.max(0, p.seeThroughWindow - dt);
      p.invulnTime = Math.max(0, p.invulnTime - dt);

      // 玩家 WASD 疾步立回
      let mx = 0;
      let mz = 0;
      if (!this.autoDemoMode && (p.state === 'idle' || p.state === 'leap')) {
        if (this.keys['KeyW'] || this.keys['ArrowUp']) mz -= 1;
        if (this.keys['KeyS'] || this.keys['ArrowDown']) mz += 1;
        if (this.keys['KeyA'] || this.keys['ArrowLeft']) mx -= 1;
        if (this.keys['KeyD'] || this.keys['ArrowRight']) mx += 1;
      }
      const mLen = Math.hypot(mx, mz);
      if (mLen > 0.01) {
        mx /= mLen;
        mz /= mLen;
        const speed = 6.2;
        p.vx = lerp(p.vx, mx * speed, clamp(dt * 12, 0, 1));
        p.vz = lerp(p.vz, mz * speed, clamp(dt * 12, 0, 1));
        p.yaw = Math.atan2(mx, mz);
        p.moveSpeedRatio = 1;
      } else {
        p.vx *= Math.pow(0.06, dt);
        p.vz *= Math.pow(0.06, dt);
        p.moveSpeedRatio = clamp(Math.hypot(p.vx, p.vz) / 5.5, 0, 1);
      }

      // 跳跃重力与踏竹下劈落地判定
      if (p.y > 0 || p.vy > 0) {
        p.vy -= 21 * dt;
        p.y += p.vy * dt;
        if (p.y <= 0) {
          p.y = 0;
          const wasAirSlam = p.jumpsUsed >= 2 || p.vy < -8;
          p.vy = 0;
          p.jumpsUsed = 0;
          if (wasAirSlam) {
            this._resolveAirSlamHit();
          }
          if (p.state === 'leap') {
            p.state = 'idle';
          }
        }
      }

      p.x += p.vx * dt;
      p.z += p.vz * dt;
      const pr = Math.hypot(p.x, p.z);
      if (pr > ARENA_RADIUS - 0.8) {
        p.x = (p.x / pr) * (ARENA_RADIUS - 0.8);
        p.z = (p.z / pr) * (ARENA_RADIUS - 0.8);
      }

      // 状态推进
      if (p.state !== 'idle' && p.state !== 'leap') {
        p.stateTimer += dt;
        if (p.state === 'light' && !p.hitDealt && p.stateTimer >= w.lightStartup / 60) {
          p.hitDealt = true;
          this._resolvePlayerAttack(false);
        }
        if (p.state === 'special' && !p.hitDealt && p.stateTimer >= w.specialStartup / 60) {
          p.hitDealt = true;
          this._resolvePlayerAttack(true);
        }
        if (p.stateTimer >= p.stateDuration) {
          if (p.state === 'execute') {
            this.feedback.cinematicTarget = 0;
            this.feedback.cameraZoomTarget = 0;
          }
          p.state = 'idle';
          p.blueArmor = false;
        }
      } else if (p.state === 'idle' && mLen < 0.01) {
        this.faceTarget(p, b);
      }
    }

    _resolvePlayerAttack(isSpecial) {
      const p = this.player;
      const b = this.boss;
      const w = WEAPONS[this.weaponId];
      const dist = Math.hypot(b.x - p.x, b.z - p.z);

      const slashPos = new THREE.Vector3(
        p.x + Math.sin(p.yaw) * 1.1,
        1.3 + p.y,
        p.z + Math.cos(p.yaw) * 1.1
      );
      this.scene3d.spawnSlashArc(
        slashPos,
        p.yaw,
        Math.PI * 0.48,
        p.comboStep % 2 === 0 ? 0.32 : -0.32,
        isSpecial ? w.lightRange * 0.72 : w.lightRange * 0.56,
        isSpecial ? w.accentColor : w.trailColor,
        isSpecial ? 0.28 : 0.18,
        isSpecial ? 0.65 : 0.42
      );

      if (dist > w.lightRange + (isSpecial ? 0.85 : 0.25)) return;

      const dmg = isSpecial ? w.lightDmg * 1.85 : w.lightDmg;
      const postureAdd = isSpecial ? w.lightPosture * 1.9 : w.lightPosture;

      this.feedback.requestHitstop(isSpecial ? 5 : 2);
      this.feedback.addTrauma(isSpecial ? 0.42 : 0.18);

      this.feedback.queuePostHitstopImpulse(() => {
        b.hp = Math.max(5, b.hp - dmg);
        this._addBossPosture(postureAdd);
        b.rimFlash = 0.85;
        b.rimFlashColor = isSpecial ? w.accentColor : 0xdffff4;
        p.qi = clamp(p.qi + (isSpecial ? 14 : 7), 0, 100);
        const hitPos = new THREE.Vector3((p.x + b.x) * 0.5, 1.45, (p.z + b.z) * 0.5);
        this.scene3d.spawnSparks(hitPos, isSpecial ? w.accentColor : 0xffe49c, isSpecial ? 18 : 10, 6.2, 11);
        this.scene3d.spawnFloatingText(
          new THREE.Vector3(b.x, 2.45, b.z),
          isSpecial ? w.specialName + '!' : '-' + Math.round(dmg),
          isSpecial ? '#6ff5c8' : '#f4f8f7',
          '+' + Math.round(postureAdd) + ' 架势',
          isSpecial ? 0.96 : 0.78
        );
      });
    }

    _resolveAirSlamHit() {
      const p = this.player;
      const b = this.boss;
      const dist = Math.hypot(b.x - p.x, b.z - p.z);
      const pos = new THREE.Vector3(p.x, 0.4, p.z);
      this.scene3d.triggerLeapRing(pos);
      this.scene3d.spawnSlashArc(
        new THREE.Vector3(p.x, 1.0, p.z),
        p.yaw,
        0.1,
        0,
        2.6,
        0x6ff5c8,
        0.28,
        0.55
      );
      if (dist <= 3.6) {
        this.feedback.requestHitstop(4);
        this.feedback.addTrauma(0.36);
        this.audio.playSlash(true);
        this.feedback.queuePostHitstopImpulse(() => {
          b.hp = Math.max(5, b.hp - 12);
          this._addBossPosture(22);
          b.rimFlash = 0.9;
          b.rimFlashColor = 0x5fe0b5;
          this.scene3d.spawnSparks(new THREE.Vector3(b.x, 1.1, b.z), 0x7ef7cb, 16, 6.8, 10);
          this.scene3d.spawnFloatingText(
            new THREE.Vector3(b.x, 2.55, b.z),
            '踏竹下劈!',
            '#6ff5c8',
            '+22 架势',
            0.96
          );
        });
      }
    }

    _addBossPosture(amount) {
      const b = this.boss;
      b.posture = clamp(b.posture + amount, 0, b.maxPosture);
      b.postureDecayDelay = 2.6;
      if (b.posture >= b.maxPosture && b.state !== 'staggered') {
        this._enterBossStagger();
      }
    }

    _updateBoss(dt) {
      const b = this.boss;
      const p = this.player;

      b.rimFlash = Math.max(0, b.rimFlash - dt * 3.8);
      b.perilWarning = Math.max(0, b.perilWarning - dt);

      if (b.disarmed) {
        b.disarmRecoverTimer -= dt;
        if (b.disarmRecoverTimer <= 0 && b.state !== 'staggered') {
          b.disarmed = false;
          this.onLog('玄甲刀宗凌空召回主刀', '');
        }
      }

      // 架势-气血联动自然恢复：血越低恢复越慢（100% → 50% → 20%）
      if (b.state !== 'staggered') {
        if (b.postureDecayDelay > 0) {
          b.postureDecayDelay -= dt;
        } else if (b.posture > 0) {
          const regenMult = this.getPostureRegenMultiplier();
          b.posture = Math.max(0, b.posture - 10.5 * regenMult * dt);
        }
      }

      b.x += b.vx * dt;
      b.z += b.vz * dt;
      b.vx *= Math.pow(0.05, dt);
      b.vz *= Math.pow(0.05, dt);
      const br = Math.hypot(b.x, b.z);
      if (br > ARENA_RADIUS - 0.9) {
        b.x = (b.x / br) * (ARENA_RADIUS - 0.9);
        b.z = (b.z / br) * (ARENA_RADIUS - 0.9);
      }
      b.moveSpeedRatio = clamp(Math.hypot(b.vx, b.vz) / 4.2, 0, 1);

      // 状态机
      if (b.state === 'idle') {
        this.faceTarget(b, p);
        const dx = p.x - b.x;
        const dz = p.z - b.z;
        const dist = Math.hypot(dx, dz) || 1;
        if (!this.autoDemoMode) {
          if (dist > 3.1) {
            b.vx = lerp(b.vx, (dx / dist) * 3.6, clamp(dt * 6, 0, 1));
            b.vz = lerp(b.vz, (dz / dist) * 3.6, clamp(dt * 6, 0, 1));
          } else {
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
            b.stateDuration = this.autoDemoMode ? 0.24 : 0.34;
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
        // 蓝霸体蓄力期间若玩家提前施展红光振刀也即时触发克制！
        const dist = Math.hypot(p.x - b.x, p.z - b.z);
        if (p.disarmActiveTime > 0 && dist < 4.5 && b.stateTimer >= b.stateDuration * 0.45) {
          this._triggerRedDisarmCounter();
          return;
        }
        if (b.stateTimer >= b.stateDuration) {
          b.state = 'strike_blue';
          b.stateTimer = 0;
          b.stateDuration = 0.34;
          b.strikeResolved = false;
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
      } else if (b.state === 'staggered' || b.state === 'deflected' || b.state === 'disarmed_recoil') {
        if (b.stateTimer >= b.stateDuration) {
          if (b.state === 'staggered') {
            b.posture = b.maxPosture * 0.4;
          }
          b.state = 'idle';
          b.aiCooldown = 1.0;
        }
      }
    }

    _resolveBossStrike(kind) {
      const b = this.boss;
      const p = this.player;
      const w = WEAPONS[this.weaponId];
      const dist = Math.hypot(p.x - b.x, p.z - b.z);

      const slashColor = kind === 'blue' ? 0x54c5ff : kind === 'perilous' ? 0xff5252 : 0xdcebf5;
      this.scene3d.spawnSlashArc(
        new THREE.Vector3(b.x + Math.sin(b.yaw) * 1.2, 1.45, b.z + Math.cos(b.yaw) * 1.2),
        b.yaw,
        Math.PI * 0.48,
        b.flurryStep % 2 === 0 ? -0.35 : 0.35,
        kind === 'flurry' ? 2.5 : 3.2,
        slashColor,
        0.24,
        0.55
      );

      if (dist > 4.4) return;

      const clashPos = new THREE.Vector3((p.x + b.x) * 0.5, 1.45, (p.z + b.z) * 0.5);

      // ① 最高优先：红光振刀克制蓝霸体蓄力！
      if (kind === 'blue' && p.disarmActiveTime > 0) {
        this._triggerRedDisarmCounter();
        return;
      }

      // ② 太极卸势偏转重击/危技并借力反震！
      if (p.taijiActiveTime > 0) {
        const postureGain = Math.round((kind === 'perilous' ? 32 : 22) * w.taijiPostureMult);
        this.feedback.requestHitstop(5);
        this.feedback.addTrauma(0.55);
        this.audio.playTaiji();
        this.scene3d.triggerTaijiEffect(new THREE.Vector3(p.x, p.y, p.z));

        this.feedback.queuePostHitstopImpulse(() => {
          b.blueArmor = false;
          b.perilWarning = 0;
          b.state = 'deflected';
          b.stateTimer = 0;
          b.stateDuration = 0.65;
          b.rimFlash = 1.0;
          b.rimFlashColor = 0x6fffe0;
          // 圆弧牵引偏转：Boss 侧向失衡滑出
          const dx = b.x - p.x;
          const dz = b.z - p.z;
          const d = Math.hypot(dx, dz) || 1;
          b.vx = (dx / d) * 4.2 - (dz / d) * 3.4;
          b.vz = (dz / d) * 4.2 + (dx / d) * 3.4;
          this._addBossPosture(postureGain);
          p.qi = clamp(p.qi + 20, 0, 100);
          this.scene3d.spawnSparks(clashPos, 0x8efae0, 22, 7.6, 7);
          this.scene3d.spawnFloatingText(
            new THREE.Vector3(clashPos.x, 2.55, clashPos.z),
            '太极卸势!',
            '#73ffda',
            '偏转反震 +' + postureGain + ' 架势',
            1.1
          );
        });
        this.bannerText = '太极卸势化劲！重击冲量顺圆弧牵引偏转并反震 Boss 失衡';
        this.onLog('✦ Q 太极卸势成功！偏转冲量反震 +' + postureGain + ' 架势（5f 顿帧）', '');
        return;
      }

      // ③ 唐横刀「切手技·识破」（See-Through）化解反斩！
      if (p.seeThroughWindow > 0) {
        this.feedback.requestHitstop(8);
        this.feedback.requestScreenFlash(0xf0c96a, 0.22);
        this.feedback.addTrauma(0.68);
        this.audio.playSeeThrough();
        this.feedback.queuePostHitstopImpulse(() => {
          b.hp = Math.max(5, b.hp - 16);
          this._addBossPosture(30);
          b.blueArmor = false;
          b.state = 'deflected';
          b.stateTimer = 0;
          b.stateDuration = 0.6;
          b.rimFlash = 1.0;
          b.rimFlashColor = 0xffd260;
          this.scene3d.spawnSlashArc(clashPos, p.yaw, Math.PI * 0.45, 0.5, 3.2, 0xffd260, 0.34, 0.72);
          this.scene3d.spawnSparks(clashPos, 0xffd260, 26, 8.8, 9);
          this.scene3d.spawnFloatingText(
            new THREE.Vector3(clashPos.x, 2.65, clashPos.z),
            '切手 · 识破!',
            '#ffe075',
            '8f 顿帧 · +30 架势',
            1.14
          );
        });
        this.bannerText = '切手技·识破（See-Through）触发！攻防一体瞬间反斩（8f 顿帧）';
        this.onLog('✦ K 切手技·识破成功！-16 HP / +30 架势（8f 顿帧）', 'gold');
        return;
      }

      // ④ 1f 零前摇精准弹反！（普通连斩与蓝霸体均可弹，危技不可直接普通弹反）
      if (p.parryActiveTime > 0 && kind !== 'perilous') {
        // 成功弹反不计空按衰减
        if (p.parrySpamTimestamps.length > 0) {
          p.parrySpamTimestamps.pop();
        }
        p.parryStreak++;
        const postureGain = Math.round(19 * w.parryPostureBonus);
        // 高频连弹严格控制单次顿帧 2f（33ms），保证叮当节奏丝滑不卡顿！
        this.feedback.requestHitstop(2);
        this.feedback.addTrauma(0.28);
        this.audio.playParry(p.parryStreak);
        this.scene3d.impactLight.color.setHex(0xffd26a);
        this.scene3d.impactLight.intensity = 4.6;
        this.scene3d.impactLight.position.copy(clashPos);

        const streakNow = p.parryStreak;
        const cents = Math.min(streakNow - 1, 8) * 40;
        this.feedback.queuePostHitstopImpulse(() => {
          this._addBossPosture(postureGain);
          b.rimFlash = 0.8;
          b.rimFlashColor = 0xffe075;
          p.qi = clamp(p.qi + 12, 0, 100);
          this.scene3d.spawnSlashArc(clashPos, p.yaw, 0.15, 0.78, 1.9, 0xffe58c, 0.2, 0.35);
          this.scene3d.spawnSparks(clashPos, 0xffe066, 20, 8.2, 11);
          this.scene3d.burstLeaves(clashPos, 1.1);
          this.scene3d.spawnFloatingText(
            new THREE.Vector3(clashPos.x, 2.35, clashPos.z),
            '叮! 弹反 ×' + streakNow,
            '#ffe37a',
            '+' + cents + '¢ · +' + postureGain + ' 架势',
            1.02
          );
        });
        this.bannerText = '完美 1f 弹反 ×' + streakNow + '！叮音 +' + cents + ' cents（2f 轻顿帧丝滑连弹）';
        this.onLog('叮! 1f 完美弹反 ×' + streakNow + '（2f 顿帧 / +' + cents + '¢ / +' + postureGain + ' 架势）', 'gold');
        return;
      }

      // ⑤ 踏竹轻功凌空越过地面危技或无敌帧闪避
      if (p.y > 0.75 || p.invulnTime > 0) {
        this.scene3d.spawnFloatingText(new THREE.Vector3(p.x, p.y + 2.3, p.z), '轻功闪避!', '#7ef7cb', '', 0.9);
        return;
      }

      // ⑥ 玩家受击
      p.parryStreak = 0;
      const dmg = kind === 'perilous' ? 18 : kind === 'blue' ? 15 : 9;
      if (!p.blueArmor) {
        p.hp = Math.max(15, p.hp - dmg);
        p.state = 'hurt';
        p.stateTimer = 0;
        p.stateDuration = 0.28;
      } else {
        p.hp = Math.max(15, p.hp - Math.round(dmg * 0.45));
      }
      this.feedback.requestHitstop(3);
      this.feedback.addTrauma(0.45);
      this.scene3d.spawnSparks(clashPos, 0xff6b6b, 14, 6.0, 12);
      this.scene3d.spawnFloatingText(new THREE.Vector3(p.x, 2.3, p.z), '-' + dmg, '#ff7d7d', '', 0.85);
      this.onLog('受击 -' + dmg + ' HP（蓝霸体用 E 振刀，红危用 Q 卸势）', 'red');
    }

    _triggerRedDisarmCounter() {
      const b = this.boss;
      const p = this.player;
      const clashPos = new THREE.Vector3((p.x + b.x) * 0.5, 1.5, (p.z + b.z) * 0.5);

      b.blueArmor = false;
      b.strikeResolved = true;
      b.disarmed = true;
      b.disarmRecoverTimer = 4.2;

      // 震飞 Boss 主刀物理初速度
      const dx = b.x - p.x;
      const dz = b.z - p.z;
      const d = Math.hypot(dx, dz) || 1;
      b.flyingBladePos.x = b.x;
      b.flyingBladePos.y = 1.65;
      b.flyingBladePos.z = b.z;
      b.flyingBladeVel.x = (dx / d) * 5.8 + 2.4;
      b.flyingBladeVel.y = 7.6;
      b.flyingBladeVel.z = (dz / d) * 5.8 - 2.6;
      b.flyingBladeSpin.x = 16;
      b.flyingBladeSpin.y = 9;
      b.flyingBladeSpin.z = 12;

      // 9f 爆发顿帧 + 红光振刀光阵 + 强旋转震屏
      this.feedback.requestHitstop(9);
      this.feedback.requestScreenFlash(0xff4a4a, 0.28);
      this.feedback.addTrauma(0.84);
      this.audio.playDisarm();
      this.scene3d.triggerDisarmEffect(clashPos);

      this.feedback.queuePostHitstopImpulse(() => {
        b.hp = Math.max(8, b.hp - 14);
        b.rimFlash = 1.0;
        b.rimFlashColor = 0xff5252;
        b.vx = (dx / d) * 5.6;
        b.vz = (dz / d) * 5.6;
        b.state = 'disarmed_recoil';
        b.stateTimer = 0;
        b.stateDuration = 0.72;
        this._addBossPosture(42);
        this.scene3d.spawnSparks(clashPos, 0xff5a5a, 30, 9.6, 8);
        this.scene3d.spawnSparks(clashPos, 0xffe49c, 18, 8.2, 11);
        this.scene3d.spawnFloatingText(
          new THREE.Vector3(clashPos.x, 2.7, clashPos.z),
          '红光振刀 · 夺刃!',
          '#ff7272',
          '9f 顿帧 · 兵刃震飞',
          1.18
        );
      });

      this.bannerText = '红光振刀克制蓝霸体！9f 爆发顿帧并将刀宗主刀震飞旋转落地！';
      this.onLog('✦ E 红光振刀破蓝霸体！主刀震飞落地（9f 顿帧 / +42 架势）', 'red');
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

        if (pos.y <= 0.22) {
          pos.y = 0.22;
          if (Math.abs(vel.y) > 2.2) {
            vel.y = Math.abs(vel.y) * 0.42;
            vel.x *= 0.55;
            vel.z *= 0.55;
            spin.x *= 0.6;
            spin.y *= 0.6;
            spin.z *= 0.6;
            this.scene3d.spawnSparks(new THREE.Vector3(pos.x, 0.2, pos.z), 0xffe075, 10, 4.5, 11);
          } else {
            vel.x = vel.y = vel.z = 0;
            spin.x = spin.y = spin.z = 0;
            // 斜插在青石台上
            rot.x = 0.35;
            rot.z = 0.45;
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
      const minDist = 1.55;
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
  // 6. 页面 DOM 绑定、遥测刷新 & ?autoscene=1 确定性录帧接口
  // =========================================================================
  const canvas = document.getElementById('wuxiaCanvas');
  if (!canvas) return;

  const audio = new WuxiaAudio();
  const feedback = new FeedbackDirector();
  const scene3d = new WuxiaScene3D(canvas);

  const el = {
    audioBtn: document.getElementById('audioToggleBtn'),
    demoBtn: document.getElementById('demoToggleBtn'),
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
    telHitstop: document.getElementById('telHitstop'),
    telBudget: document.getElementById('telBudget'),
    telTrauma: document.getElementById('telTrauma'),
    telFlash: document.getElementById('telFlash'),
    telBuffer: document.getElementById('telBuffer'),
    telRegen: document.getElementById('telRegen'),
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
    if (el.postureText) el.postureText.textContent = Math.round(posPct) + '% · 恢复倍率 ' + regenPct + '%';

    if (el.bossStateBadge) {
      let label = '立回试探';
      let cls = 'boss-state';
      if (b.state === 'staggered') {
        label = '破绽跪地 · 可一闪';
        cls += ' broken';
      } else if (b.blueArmor) {
        label = '蓝霸体蓄力 (E振刀)';
        cls += ' blue';
      } else if (b.perilWarning > 0 || b.state === 'strike_perilous') {
        label = '红「危」重劈 (Q卸势)';
        cls += ' danger';
      } else if (b.disarmed) {
        label = '主刀震飞 · 失衡';
        cls += ' broken';
      } else if (b.state === 'windup_flurry' || b.state === 'strike_flurry') {
        label = '疾风连斩 (F弹反)';
      }
      el.bossStateBadge.textContent = label;
      el.bossStateBadge.className = cls;
    }

    if (el.playerHpText) el.playerHpText.textContent = Math.round(p.hp) + ' / ' + p.maxHp;
    if (el.playerHpFill) el.playerHpFill.style.width = clamp((p.hp / p.maxHp) * 100, 0, 100) + '%';
    if (el.playerQiText) el.playerQiText.textContent = Math.round(p.qi) + '%';
    if (el.playerQiFill) el.playerQiFill.style.width = clamp(p.qi, 0, 100) + '%';

    const cents = p.parryStreak > 0 ? Math.min(p.parryStreak - 1, 8) * 40 : 0;
    if (el.comboCount) el.comboCount.textContent = '连弹 ×' + p.parryStreak;
    if (el.pitchShiftText) el.pitchShiftText.textContent = '叮音 +' + cents + '¢';
    if (el.sceneBanner) el.sceneBanner.textContent = sim.bannerText;

    // 1f 弹反连按衰减监测仪
    const curWin = sim.getCurrentParryWindowFrames();
    if (el.parryWindowReadout) {
      el.parryWindowReadout.textContent = curWin + 'f (' + Math.round((curWin / 60) * 1000) + 'ms)';
      el.parryWindowReadout.style.color = curWin === 12 ? '#5fe0b5' : curWin === 6 ? '#f0c96a' : '#ff8a8a';
    }
    if (el.decayStep0) el.decayStep0.className = 'decay-step' + (curWin === 12 ? ' active-good' : '');
    if (el.decayStep1) el.decayStep1.className = 'decay-step' + (curWin === 6 ? ' active-mid' : '');
    if (el.decayStep2) el.decayStep2.className = 'decay-step' + (curWin === 3 ? ' active-low' : '');

    // 七通道 FeedbackDirector 遥测
    const hsMs = Math.round(feedback.hitstopRemaining * 1000);
    const hsF = Math.round(feedback.hitstopRemaining * 60);
    if (el.telHitstop) el.telHitstop.textContent = hsF + 'f / ' + hsMs + 'ms';

    const budgetMs = Math.round(feedback.getHitstopBudgetUsedMs());
    if (el.telBudget) {
      el.telBudget.textContent = budgetMs + ' / 300ms';
      el.telBudget.className = 'v ' + (budgetMs >= 260 ? 'warn' : 'ok');
    }

    const trSq = feedback.trauma * feedback.trauma;
    if (el.telTrauma) el.telTrauma.textContent = trSq.toFixed(2);

    const flashCnt = feedback.getFlashCountLastSecond();
    if (el.telFlash) {
      el.telFlash.textContent = flashCnt + ' / 3 s⁻¹';
      el.telFlash.className = 'v ' + (flashCnt >= 3 ? 'danger' : 'ok');
    }

    if (el.telBuffer) el.telBuffer.textContent = feedback.getBufferSummary();
    if (el.telRegen) {
      el.telRegen.textContent = regenPct + '%';
      el.telRegen.className = 'v ' + (regenPct <= 20 ? 'danger' : regenPct <= 50 ? 'warn' : 'ok');
    }
  }

  // 事件绑定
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
    } else if (e.code === 'KeyQ') {
      sim.autoDemoMode = false;
      sim.triggerAction('taiji');
    } else if (e.code === 'KeyE') {
      sim.autoDemoMode = false;
      sim.triggerAction('disarm');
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

  document.querySelectorAll('.mini-btn[data-feed]').forEach((btn) => {
    btn.addEventListener('click', () => {
      sim.feedBossPattern(btn.getAttribute('data-feed'));
      syncDemoBtn();
    });
  });

  if (el.audioBtn) {
    el.audioBtn.addEventListener('click', () => {
      const on = audio.toggle();
      el.audioBtn.textContent = on ? '🔊 音效: 开' : '🔇 音效: 关';
      el.audioBtn.classList.toggle('on', on);
    });
  }

  function syncDemoBtn() {
    if (!el.demoBtn) return;
    el.demoBtn.textContent = sim.autoDemoMode ? '⏹ 停止演示' : '🎬 高光演示: 关';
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
      updateHudDom();
      pushLog('已重置水墨青竹林比武演武场', '');
    });
  }

  // 检测 ?autoscene=1：停用 rAF 自由循环并暴露 window.ACTION_DEMO 确定性录帧接口
  const params = new URLSearchParams(window.location.search);
  const isAutoscene = params.get('autoscene') === '1';

  window.ACTION_DEMO = {
    ready: true,
    step: function (dtSec) {
      const total = Math.max(0, Number(dtSec) || FIXED_DT);
      let remain = total;
      while (remain > 0.0001) {
        const chunk = Math.min(remain, FIXED_DT);
        sim.step(chunk);
        remain -= chunk;
      }
      updateHudDom();
      scene3d.render();
    },
    getState: function () {
      return {
        demoTime: sim.demoTime,
        weapon: sim.weaponId,
        playerState: sim.player.state,
        bossState: sim.boss.state,
        bossHp: sim.boss.hp,
        bossPosture: sim.boss.posture,
        parryStreak: sim.player.parryStreak,
        disarmed: sim.boss.disarmed,
        hitstopMs: Math.round(feedback.hitstopRemaining * 1000),
      };
    },
  };

  if (isAutoscene) {
    sim.autoDemoMode = true;
    syncDemoBtn();
    // 预步进 1 帧渲染首帧稳定画面
    window.ACTION_DEMO.step(FIXED_DT);
  } else {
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
    // 首帧渲染前先同步角色与相机位置，确保绝不重叠
    scene3d.updateVfx(FIXED_DT, sim, feedback);
    updateHudDom();
    scene3d.render();
    requestAnimationFrame(frame);
  }
})();
