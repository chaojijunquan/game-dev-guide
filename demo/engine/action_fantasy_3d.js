(() => {
  'use strict';

  const THREE = window.THREE;
  if (!THREE) {
    throw new Error('Three.js (window.THREE) failed to load from ./vendor/three.min.js');
  }

  // =========================================================================
  // 1. 常量与 60fps 中世纪双手大剑（Zweihänder）动作帧规格
  // =========================================================================
  const FRAME_DT = 1 / 60;
  const ARENA_RADIUS = 8.4;
  const INPUT_BUFFER_MS = 120;
  const HITSTOP_BUDGET_MS_PER_SEC = 300;
  const FLASH_LIMIT_PER_SEC = 3;
  const AUTO_LOOP_DURATION = 6.4;

  const NEG_Y = new THREE.Vector3(0, -1, 0);

  const PLAYER_MOVES = {
    zornhau: {
      id: 'zornhau',
      name: 'I式 · 右肩斜劈 Zornhau',
      startup: 14, active: 5, recovery: 18, cancelAt: 24,
      dmg: 240, poise: 26, hitstopF: 3, reach: 3.55, trauma: 0.34,
      sound: 'cleave', grip: 'pommel',
    },
    unterhau: {
      id: 'unterhau',
      name: 'II式 · 回身逆撩 Unterhau',
      startup: 13, active: 5, recovery: 19, cancelAt: 23,
      dmg: 275, poise: 30, hitstopF: 4, reach: 3.6, trauma: 0.42,
      sound: 'cleave', grip: 'pommel',
    },
    wechselhau: {
      id: 'wechselhau',
      name: 'III式 · 踏步重横扫 Wechselhau',
      startup: 16, active: 6, recovery: 22, cancelAt: 32,
      dmg: 350, poise: 38, hitstopF: 5, reach: 3.85, trauma: 0.56,
      sound: 'heavyCleave', grip: 'pommel',
    },
    overhead: {
      id: 'overhead',
      name: '蓄力过顶重劈 · 霸体裂地',
      startup: 24, active: 6, recovery: 28, cancelAt: 48,
      specialKind: 'armor', specialStart: 8, specialEnd: 24,
      dmg: 620, poise: 68, hitstopF: 7, reach: 4.05, trauma: 0.84,
      sound: 'heavyCleave', grip: 'pommel', groundCrack: true,
    },
    quickstep: {
      id: 'quickstep',
      name: '垫步侧滑 Quickstep',
      startup: 3, active: 11, recovery: 8,
      specialKind: 'iframe', specialStart: 3, specialEnd: 14,
      grip: 'pommel',
    },
    roll: {
      id: 'roll',
      name: '团身斜肩翻滚 Tucked Roll',
      startup: 4, active: 13, recovery: 11,
      specialKind: 'iframe', specialStart: 4, specialEnd: 17,
      grip: 'pommel',
    },
    deflect: {
      id: 'deflect',
      name: '45° 斜剑精准偏斜 Deflect',
      startup: 4, active: 11, recovery: 14,
      specialKind: 'deflect', specialStart: 4, specialEnd: 15,
      grip: 'pommel',
    },
    guard_counter: {
      id: 'guard_counter',
      name: '360° 满月防御反击 Guard Counter',
      startup: 14, active: 6, recovery: 22, cancelAt: 34,
      dmg: 540, poise: 65, hitstopF: 7, reach: 4.0, trauma: 0.78,
      sound: 'heavyCleave', grip: 'pommel',
    },
    riposte: {
      id: 'riposte',
      name: '两段式半剑贯穿致命反击 Riposte',
      startup: 14, active: 26, recovery: 26,
      dmg1: 420, dmg2: 1260, totalDmg: 1680,
      hitstop1F: 4, hitstop2F: 10,
      grip: 'ricasso',
    },
  };

  const ENEMY_MOVES = {
    cleave: {
      id: 'cleave',
      label: '黑铁大剑斜劈（可格挡/偏斜）',
      startup: 24, active: 6, recovery: 26,
      dmg: 195, range: 3.9, danger: false,
    },
    overhead: {
      id: 'overhead',
      label: '【危技】黑铁过顶重劈',
      startup: 30, active: 6, recovery: 30,
      dmg: 270, range: 4.15, danger: true,
    },
    sweep: {
      id: 'sweep',
      label: '黑铁重剑横扫（可偏斜荡刃）',
      startup: 24, active: 6, recovery: 26,
      dmg: 185, range: 3.95, danger: false,
    },
  };

  // =========================================================================
  // 2. 确定性 PRNG 与辅助数学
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

  function easeInOutQuad(t) {
    const x = clamp(t, 0, 1);
    return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
  }

  // =========================================================================
  // 3. 程序化 Canvas 纹理（哥特棋盘石砖 / 石柱 / 圣殿法阵 / 石板放射裂纹）
  // =========================================================================
  function createFloorTexture() {
    const size = 512;
    const cv = document.createElement('canvas');
    cv.width = size;
    cv.height = size;
    const ctx = cv.getContext('2d');
    const rng = createRng(104729);
    const tiles = 4;
    const step = size / tiles;

    for (let gy = 0; gy < tiles; gy++) {
      for (let gx = 0; gx < tiles; gx++) {
        const dark = (gx + gy) % 2 === 0;
        const base = dark ? [35, 43, 60] : [56, 65, 84];
        ctx.fillStyle = `rgb(${base[0]},${base[1]},${base[2]})`;
        ctx.fillRect(gx * step, gy * step, step, step);
        ctx.strokeStyle = dark ? 'rgba(98,118,156,0.2)' : 'rgba(176,192,226,0.2)';
        ctx.lineWidth = 3;
        ctx.strokeRect(gx * step + 5, gy * step + 5, step - 10, step - 10);
        for (let i = 0; i < 36; i++) {
          const px = gx * step + 6 + rng() * (step - 12);
          const py = gy * step + 6 + rng() * (step - 12);
          const delta = (rng() - 0.5) * 24;
          ctx.fillStyle = `rgba(${clamp(base[0] + delta, 15, 130)},${clamp(base[1] + delta, 15, 140)},${clamp(base[2] + delta, 20, 165)},0.24)`;
          ctx.fillRect(px, py, 4 + rng() * 14, 2 + rng() * 7);
        }
      }
    }
    ctx.strokeStyle = '#111623';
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
    const tex = new THREE.CanvasTexture(cv);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(5, 5);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function createStoneTexture() {
    const cv = document.createElement('canvas');
    cv.width = 256;
    cv.height = 256;
    const ctx = cv.getContext('2d');
    const rng = createRng(88213);
    ctx.fillStyle = '#3a4257';
    ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 32) {
      ctx.fillStyle = y % 64 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.06)';
      ctx.fillRect(0, y, 256, 30);
      ctx.fillStyle = 'rgba(10,14,24,0.45)';
      ctx.fillRect(0, y + 30, 256, 2);
    }
    for (let i = 0; i < 200; i++) {
      const v = Math.floor(42 + rng() * 48);
      ctx.fillStyle = `rgba(${v},${v + 8},${v + 20},0.25)`;
      ctx.fillRect(rng() * 256, rng() * 256, 3 + rng() * 14, 2 + rng() * 6);
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(2, 4);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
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
    ctx.arc(0, 0, 186, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 118, 0, Math.PI * 2);
    ctx.stroke();
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 186, Math.sin(a) * 186);
      ctx.lineTo(Math.cos(a) * 222, Math.sin(a) * 222);
      ctx.stroke();
    }
    ctx.restore();
    const tex = new THREE.CanvasTexture(cv);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function createCrackDecalTexture() {
    const size = 512;
    const cv = document.createElement('canvas');
    cv.width = size;
    cv.height = size;
    const ctx = cv.getContext('2d');
    const rng = createRng(7719);
    const c = size / 2;

    ctx.save();
    ctx.translate(c, c);
    // 撞击焦点暖金余热 + 黑裂核
    const g = ctx.createRadialGradient(0, 0, 6, 0, 0, 180);
    g.addColorStop(0, 'rgba(255,190,82,0.85)');
    g.addColorStop(0.18, 'rgba(18,12,8,0.88)');
    g.addColorStop(0.55, 'rgba(10,12,18,0.35)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 185, 0, Math.PI * 2);
    ctx.fill();

    // 14 道放射状石板裂纹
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
      ctx.strokeStyle = 'rgba(255,176,72,0.62)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
    ctx.restore();
    const tex = new THREE.CanvasTexture(cv);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  // =========================================================================
  // 4. 通道 5：四套差异化 Web Audio 波形 + 拔剑低频轰鸣压 BGM 35%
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

      // 哥特圣殿低频环境底噪（重击/拔剑处决时自动压低 35%–65%）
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
        // 斩肉+破甲沉重斩击波形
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
        // 波形 2：半剑格挡低沉钢铁闷响（无尖锐高音，强调受击卸力厚重感）
        const osc = this.ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(185, t);
        osc.frequency.exponentialRampToValueAtTime(76, t + 0.18);
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'lowpass';
        bp.frequency.value = 460;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.45, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
        osc.connect(bp);
        bp.connect(g);
        g.connect(this.master);
        osc.start(t);
        osc.stop(t + 0.22);

        const clang = this.ctx.createOscillator();
        clang.type = 'square';
        clang.frequency.setValueAtTime(420, t);
        clang.frequency.exponentialRampToValueAtTime(290, t + 0.12);
        const clp = this.ctx.createBiquadFilter();
        clp.type = 'bandpass';
        clp.frequency.value = 540;
        clp.Q.value = 3.5;
        const cg = this.ctx.createGain();
        cg.gain.setValueAtTime(0.22, t);
        cg.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
        clang.connect(clp);
        clp.connect(cg);
        cg.connect(this.master);
        clang.start(t);
        clang.stop(t + 0.15);
        this._duckAmbient(0.62, 0.22);
        return;
      }

      if (kind === 'deflect') {
        // 波形 3：45° 斜剑偏斜清越长剑龙吟滑擦（高频滑音 + 三金属泛音长鸣）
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
        // 波形 4A：半剑贯穿刺入甲缝脆裂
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
        // 波形 4B：拔剑致命终结（40–70Hz 低频轰鸣 + 压 BGM 35%）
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

        const rip = this.ctx.createBufferSource();
        rip.buffer = this.noiseBuf;
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(1400, t);
        bp.frequency.exponentialRampToValueAtTime(320, t + 0.26);
        const rg = this.ctx.createGain();
        rg.gain.setValueAtTime(0.32, t);
        rg.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
        rip.connect(bp);
        bp.connect(rg);
        rg.connect(this.master);
        rip.start(t);
        rip.stop(t + 0.3);
        this._duckAmbient(0.65, 0.48); // 压低环境 BGM 35%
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
  // 5. 哥特圣殿遗迹 3D 场景（石砖/石柱/4座近景火盆/圣光穹顶）
  // =========================================================================
  function buildCathedralScene(scene) {
    scene.background = new THREE.Color(0x0b1020);
    scene.fog = new THREE.FogExp2(0x0c1224, 0.022);

    const floorTex = createFloorTexture();
    const stoneTex = createStoneTexture();
    const sanctumSigilTex = createRuneCircleTexture('#f4c867', 'rgba(244,200,103,0.16)');

    scene.add(new THREE.HemisphereLight(0x95b8ff, 0x261f33, 0.92));

    const sun = new THREE.DirectionalLight(0xffe6c0, 1.38);
    sun.position.set(7.5, 16, 8.5);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 36;
    const d = 12;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.bias = -0.0005;
    scene.add(sun);

    const rimBlue = new THREE.DirectionalLight(0x64beff, 0.75);
    rimBlue.position.set(-10, 8, -9);
    scene.add(rimBlue);

    // 通道 1 局部侧光提亮光源（不死白闪屏）
    const hitRimLight = new THREE.PointLight(0xffd27d, 0, 7.2, 1.5);
    scene.add(hitRimLight);

    const fxLight = new THREE.PointLight(0xffb454, 0, 12, 1.6);
    scene.add(fxLight);

    const floor = new THREE.Mesh(
      new THREE.CylinderGeometry(15.2, 16.0, 0.6, 40),
      new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.78, metalness: 0.14 })
    );
    floor.position.y = -0.3;
    floor.receiveShadow = true;
    scene.add(floor);

    const arenaRing = new THREE.Mesh(
      new THREE.TorusGeometry(ARENA_RADIUS + 0.25, 0.13, 10, 64),
      new THREE.MeshStandardMaterial({ color: 0x7c6742, roughness: 0.45, metalness: 0.68 })
    );
    arenaRing.rotation.x = Math.PI / 2;
    arenaRing.position.y = 0.03;
    scene.add(arenaRing);

    const sanctumDisc = new THREE.Mesh(
      new THREE.PlaneGeometry(7.2, 7.2),
      new THREE.MeshBasicMaterial({
        map: sanctumSigilTex,
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    sanctumDisc.rotation.x = -Math.PI / 2;
    sanctumDisc.position.y = 0.015;
    scene.add(sanctumDisc);

    // 8 根哥特石柱与残缺尖拱
    const pillarMat = new THREE.MeshStandardMaterial({ map: stoneTex, color: 0x6c768f, roughness: 0.82, metalness: 0.12 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x454e66, roughness: 0.65, metalness: 0.25 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x262b38, roughness: 0.45, metalness: 0.82 });

    const torches = [];
    const pillarTops = [];
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const px = Math.cos(ang) * 10.6;
      const pz = Math.sin(ang) * 10.6;
      const broken = i === 1 || i === 6;
      const h = broken ? 5.1 : 8.4;

      const pg = new THREE.Group();
      pg.position.set(px, 0, pz);
      pg.rotation.y = -ang;
      const base = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.72, 1.42), trimMat);
      base.position.y = 0.36;
      base.castShadow = true;
      base.receiveShadow = true;
      pg.add(base);
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.54, h, 8), pillarMat);
      shaft.position.y = 0.72 + h / 2;
      shaft.castShadow = true;
      shaft.receiveShadow = true;
      pg.add(shaft);
      if (!broken) {
        const cap = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.48, 1.32), trimMat);
        cap.position.y = 0.72 + h + 0.18;
        pg.add(cap);
      }
      scene.add(pg);
      pillarTops.push({ x: px, z: pz, broken, y: 0.72 + h + 0.24 });
    }

    for (let i = 0; i < 8; i++) {
      const a = pillarTops[i];
      const b = pillarTops[(i + 1) % 8];
      if (a.broken || b.broken) continue;
      const beam = new THREE.Mesh(
        new THREE.BoxGeometry(Math.hypot(b.x - a.x, b.z - a.z), 0.4, 0.5),
        trimMat
      );
      beam.position.set((a.x + b.x) / 2, a.y + 0.1, (a.z + b.z) / 2);
      beam.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x);
      scene.add(beam);
    }

    // 4 座近景立式哥特火盆
    [[-5.6, -3.3], [5.8, -3.2], [-5.8, 3.1], [5.8, 3.0]].forEach(([bx, bz], idx) => {
      const bg = new THREE.Group();
      bg.position.set(bx, 0, bz);
      const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.34, 1.3, 8), trimMat);
      ped.position.y = 0.65;
      ped.castShadow = true;
      bg.add(ped);
      const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.2, 0.32, 8), ironMat);
      dish.position.y = 1.44;
      bg.add(dish);
      const coal = new THREE.Mesh(new THREE.SphereGeometry(0.26, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff5a14 }));
      coal.position.y = 1.56;
      bg.add(coal);
      const fOuter = new THREE.Mesh(
        new THREE.ConeGeometry(0.3, 0.94, 7),
        new THREE.MeshBasicMaterial({ color: 0xff7720, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      fOuter.position.y = 2.02;
      bg.add(fOuter);
      const fInner = new THREE.Mesh(
        new THREE.ConeGeometry(0.15, 0.58, 6),
        new THREE.MeshBasicMaterial({ color: 0xfff099, transparent: true, opacity: 0.96, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      fInner.position.y = 1.9;
      bg.add(fInner);
      const bl = new THREE.PointLight(0xff8c38, 1.65, 13, 1.6);
      bl.position.y = 2.3;
      bg.add(bl);
      scene.add(bg);
      torches.push({ light: bl, flameOuter: fOuter, flameInner: fInner, phase: idx * 2.1 + 0.5 });
    });

    // 彩绘玫瑰穹顶 + 斜射圣光柱
    const roseRing = new THREE.Mesh(
      new THREE.TorusGeometry(3.2, 0.22, 10, 32),
      new THREE.MeshStandardMaterial({ color: 0x3b486b, metalness: 0.4, roughness: 0.6 })
    );
    roseRing.position.set(0, 8.2, -13.2);
    scene.add(roseRing);

    const rayMat = new THREE.MeshBasicMaterial({
      color: 0x9cd2ff,
      transparent: true,
      opacity: 0.052,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    for (let r = 0; r < 3; r++) {
      const ray = new THREE.Mesh(new THREE.ConeGeometry(2.5, 15, 16, 1, true), rayMat);
      ray.position.set(-2.4 + r * 2.6, 5.4, -3.5 - r * 1.4);
      ray.rotation.set(0.24, 0, -0.22);
      scene.add(ray);
    }

    // 漂浮尘埃微粒
    const rng = createRng(9931);
    const moteCount = 60;
    const motePositions = new Float32Array(moteCount * 3);
    for (let i = 0; i < moteCount; i++) {
      motePositions[i * 3] = (rng() - 0.5) * 18;
      motePositions[i * 3 + 1] = 0.4 + rng() * 8.2;
      motePositions[i * 3 + 2] = (rng() - 0.5) * 18;
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(motePositions, 3));
    const motes = new THREE.Points(
      moteGeo,
      new THREE.PointsMaterial({ color: 0xffd78c, size: 0.1, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    scene.add(motes);

    return { torches, hitRimLight, fxLight, sanctumDisc, motes, motePositions };
  }

  // =========================================================================
  // 6. 18 关节哥特板甲骑士骨骼 + 2.25m 双手大剑 Zweihänder + 实时左手 2-Bone IK
  // =========================================================================
  function createZweihanderMesh(isEnemy) {
    const group = new THREE.Group();
    const steelMat = new THREE.MeshStandardMaterial({
      color: isEnemy ? 0x454d5f : 0xd8e4f8,
      roughness: isEnemy ? 0.34 : 0.2,
      metalness: 0.94,
      emissive: isEnemy ? 0x26080d : 0x101c34,
      emissiveIntensity: isEnemy ? 0.25 : 0.12,
    });
    const fullerMat = new THREE.MeshStandardMaterial({
      color: isEnemy ? 0x1a1e28 : 0x7c8ca8,
      roughness: 0.42,
      metalness: 0.9,
    });
    const guardMat = new THREE.MeshStandardMaterial({
      color: isEnemy ? 0x8e2e36 : 0xe0b24e,
      roughness: 0.28,
      metalness: 0.9,
    });
    const leatherMat = new THREE.MeshStandardMaterial({
      color: isEnemy ? 0x241218 : 0x3b2218,
      roughness: 0.9,
      metalness: 0.06,
    });

    // 1) 八棱配重球 Pommel (y = -0.34)
    const pommel = new THREE.Mesh(new THREE.OctahedronGeometry(0.062, 0), guardMat);
    pommel.position.y = -0.33;
    group.add(pommel);

    // 2) 长双手皮革握柄 (y = -0.30 .. +0.08，右手握 y=0.00，左手 IK 握 y=-0.25)
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.38, 8), leatherMat);
    grip.position.y = -0.11;
    group.add(grip);

    // 3) 宽十字护手 + 双侧环（Side Rings）
    const crossguard = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.048, 0.06), guardMat);
    crossguard.position.y = 0.095;
    group.add(crossguard);
    [-0.19, 0.19].forEach((sx) => {
      const tip = new THREE.Mesh(new THREE.OctahedronGeometry(0.036, 0), guardMat);
      tip.position.set(sx * 1.25, 0.11, 0);
      group.add(tip);
    });
    [-0.08, 0.08].forEach((sz) => {
      const sideRing = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.014, 6, 14), guardMat);
      sideRing.position.set(0, 0.1, sz);
      group.add(sideRing);
    });

    // 4) 未开刃中段 Ricasso（半剑格挡/半剑突刺左手抓握区：y = 0.12 .. 0.46）
    const ricasso = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.34, 0.036), leatherMat);
    ricasso.position.y = 0.29;
    group.add(ricasso);

    // 5) 护手钩 Parierhaken（Zweihänder 标志性双曲棘钩：y = 0.46）
    [-1, 1].forEach((s) => {
      const fluke = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.18, 5), guardMat);
      fluke.position.set(s * 0.11, 0.48, 0);
      fluke.rotation.z = -s * 1.15;
      group.add(fluke);
    });

    // 6) 血槽阔刃 + 菱形剑尖（y = 0.46 .. 1.92，全长 2.25m！）
    const bladeMain = new THREE.Mesh(new THREE.BoxGeometry(0.105, 1.24, 0.026), steelMat);
    bladeMain.position.y = 1.08;
    bladeMain.castShadow = true;
    group.add(bladeMain);

    const fuller = new THREE.Mesh(new THREE.BoxGeometry(0.036, 1.08, 0.032), fullerMat);
    fuller.position.y = 1.06;
    group.add(fuller);

    const bladeTip = new THREE.Mesh(new THREE.ConeGeometry(0.068, 0.26, 4), steelMat);
    bladeTip.position.y = 1.83;
    bladeTip.rotation.y = Math.PI / 4;
    bladeTip.castShadow = true;
    group.add(bladeTip);

    // 大剑元素附魔外发光剑气罩（纯钢隐藏，火/冰附魔点亮）
    const enchantAuraMat = new THREE.MeshBasicMaterial({
      color: 0xff7b28,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const enchantAura = new THREE.Mesh(new THREE.BoxGeometry(0.15, 1.46, 0.065), enchantAuraMat);
    enchantAura.position.y = 1.2;
    group.add(enchantAura);

    // 左手二骨 IK 锚点：配重球 / 中段 Ricasso
    const pommelGripAnchor = new THREE.Object3D();
    pommelGripAnchor.position.set(0, -0.25, 0);
    group.add(pommelGripAnchor);

    const ricassoGripAnchor = new THREE.Object3D();
    ricassoGripAnchor.position.set(0, 0.31, 0);
    group.add(ricassoGripAnchor);

    // 3D 刀光丝带锚点
    const bladeBaseAnchor = new THREE.Object3D();
    bladeBaseAnchor.position.set(0, 0.46, 0);
    group.add(bladeBaseAnchor);

    const bladeTipAnchor = new THREE.Object3D();
    bladeTipAnchor.position.set(0, 1.92, 0);
    group.add(bladeTipAnchor);

    // 剑脊招架/偏斜火花接触点
    const bladeMidAnchor = new THREE.Object3D();
    bladeMidAnchor.position.set(0, 0.92, 0);
    group.add(bladeMidAnchor);

    return {
      group,
      steelMat,
      enchantAuraMat,
      pommelGripAnchor,
      ricassoGripAnchor,
      bladeBaseAnchor,
      bladeTipAnchor,
      bladeMidAnchor,
    };
  }

  function createKnight18Rig(cfg) {
    const isEnemy = !!cfg.isEnemy;
    const root = new THREE.Group();
    if (cfg.scale) root.scale.setScalar(cfg.scale);

    const plateMat = new THREE.MeshStandardMaterial({
      color: cfg.plateColor,
      roughness: isEnemy ? 0.38 : 0.26,
      metalness: 0.88,
      emissive: 0x000000,
      emissiveIntensity: 0,
    });
    const darkMat = new THREE.MeshStandardMaterial({
      color: cfg.darkColor,
      roughness: 0.48,
      metalness: 0.76,
      emissive: 0x000000,
      emissiveIntensity: 0,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: cfg.trimColor,
      roughness: 0.28,
      metalness: 0.9,
      emissive: 0x000000,
      emissiveIntensity: 0,
    });
    const clothMat = new THREE.MeshStandardMaterial({
      color: cfg.clothColor,
      roughness: 0.9,
      metalness: 0.05,
      side: THREE.DoubleSide,
    });

    // 脚底定位光环
    const footRing = new THREE.Mesh(
      new THREE.RingGeometry(0.48, 0.57, 28),
      new THREE.MeshBasicMaterial({
        color: isEnemy ? 0xff465c : 0x5ce1e6,
        transparent: true,
        opacity: isEnemy ? 0.32 : 0.42,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    footRing.rotation.x = -Math.PI / 2;
    footRing.position.y = 0.022;
    root.add(footRing);

    // Joint 2: pelvis（独立下蹲高度与翻滚倾角）
    const pelvis = new THREE.Group();
    pelvis.position.y = 0.86;
    root.add(pelvis);

    const hipGuard = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.24, 0.2, 8), darkMat);
    hipGuard.position.y = 0.02;
    hipGuard.castShadow = true;
    pelvis.add(hipGuard);

    // 战袍前后垂片 + 腿甲裙甲 Tassets
    [-0.17, 0.17].forEach((sx) => {
      const tasset = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.22, 0.24), plateMat);
      tasset.position.set(sx, -0.08, 0.02);
      tasset.rotation.z = sx > 0 ? -0.14 : 0.14;
      pelvis.add(tasset);
    });
    const frontTabard = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.34, 0.03), clothMat);
    frontTabard.position.set(0, -0.14, 0.17);
    pelvis.add(frontTabard);

    // Joint 3: waist（腰部独立扭转）
    const waist = new THREE.Group();
    waist.position.y = 0.1;
    pelvis.add(waist);

    const abdomen = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.17, 0.22, 8), darkMat);
    abdomen.position.y = 0.11;
    abdomen.castShadow = true;
    waist.add(abdomen);

    const belt = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.08, 0.29), trimMat);
    belt.position.y = 0.03;
    waist.add(belt);

    // Joint 4: chest（胸肩分离扭转 + 哥特板甲胸铠）
    const chest = new THREE.Group();
    chest.position.y = 0.22;
    waist.add(chest);

    const breastplate = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.42, 0.3), plateMat);
    breastplate.position.y = 0.2;
    breastplate.castShadow = true;
    chest.add(breastplate);

    const breastRidge = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.36, 0.34), trimMat);
    breastRidge.position.y = 0.21;
    chest.add(breastRidge);

    const gorget = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.21, 0.1, 8), plateMat);
    gorget.position.y = 0.43;
    chest.add(gorget);

    // 黑铁骑士胸口破绽处决靶心环（偏斜荡刃/破韧时亮金）
    const riposteHalo = new THREE.Mesh(
      new THREE.RingGeometry(0.24, 0.35, 24),
      new THREE.MeshBasicMaterial({
        color: 0xffe872,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    riposteHalo.position.set(0, 0.22, 0.24);
    chest.add(riposteHalo);

    // Joint 5 & 6: neck -> head（哥特全封闭面甲盔 + 红金羽饰）
    const neck = new THREE.Group();
    neck.position.set(0, 0.46, 0);
    chest.add(neck);

    const head = new THREE.Group();
    head.position.set(0, 0.05, 0);
    neck.add(head);

    const helm = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.155, 0.26, 8), plateMat);
    helm.position.y = 0.13;
    helm.castShadow = true;
    head.add(helm);

    const helmCrown = new THREE.Mesh(new THREE.ConeGeometry(0.135, 0.14, 8), plateMat);
    helmCrown.position.y = 0.31;
    head.add(helmCrown);

    // 哥特尖嘴面甲 + 呼吸孔槽
    const visorSnout = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.18, 4), plateMat);
    visorSnout.rotation.x = Math.PI / 2;
    visorSnout.rotation.y = Math.PI / 4;
    visorSnout.position.set(0, 0.13, 0.12);
    head.add(visorSnout);

    const eyeSlit = new THREE.Mesh(
      new THREE.BoxGeometry(0.17, 0.032, 0.05),
      new THREE.MeshBasicMaterial({ color: isEnemy ? 0xff2b47 : 0x0e1624 })
    );
    eyeSlit.position.set(0, 0.17, 0.15);
    head.add(eyeSlit);

    const crest = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.14, 0.26), trimMat);
    crest.position.set(0, 0.29, -0.02);
    head.add(crest);

    const plume = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.42, 6), clothMat);
    plume.position.set(0, 0.32, -0.2);
    plume.rotation.x = -1.1;
    head.add(plume);

    if (isEnemy) {
      // 黑铁冠军尖角冠饰
      [-1, 1].forEach((s) => {
        const horn = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.28, 6), trimMat);
        horn.position.set(s * 0.14, 0.29, 0.02);
        horn.rotation.z = -s * 0.52;
        head.add(horn);
      });
    }

    // Joint 17 & 18: 分段披风（随位移、回旋、翻滚飘动）
    const capeUpper = new THREE.Group();
    capeUpper.position.set(0, 0.38, -0.17);
    chest.add(capeUpper);
    const capeTopMesh = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.48, 0.032), clothMat);
    capeTopMesh.position.y = -0.24;
    capeTopMesh.castShadow = true;
    capeUpper.add(capeTopMesh);

    const capeLower = new THREE.Group();
    capeLower.position.set(0, -0.46, 0);
    capeUpper.add(capeLower);
    const capeBotMesh = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.48, 0.028), clothMat);
    capeBotMesh.position.y = -0.24;
    capeBotMesh.castShadow = true;
    capeLower.add(capeBotMesh);
    const capeGoldHem = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.045, 0.034), trimMat);
    capeGoldHem.position.y = -0.46;
    capeLower.add(capeGoldHem);

    // Joints 7–12: 双腿（thigh -> shin -> sabaton，真实屈膝弓步！）
    function buildLeg(side) {
      const thigh = new THREE.Group();
      thigh.position.set(side * 0.14, -0.02, 0);
      pelvis.add(thigh);
      const cuisse = new THREE.Mesh(new THREE.CylinderGeometry(0.092, 0.078, 0.42, 8), darkMat);
      cuisse.position.y = -0.21;
      cuisse.castShadow = true;
      thigh.add(cuisse);
      const thighPlate = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.32, 0.14), plateMat);
      thighPlate.position.set(0, -0.2, 0.03);
      thigh.add(thighPlate);

      const shin = new THREE.Group();
      shin.position.set(0, -0.42, 0);
      thigh.add(shin);
      const poleyn = new THREE.Mesh(new THREE.DodecahedronGeometry(0.088, 0), trimMat);
      poleyn.position.set(0, 0.0, 0.04);
      shin.add(poleyn);
      const greave = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.064, 0.42, 8), plateMat);
      greave.position.y = -0.21;
      greave.castShadow = true;
      shin.add(greave);

      const sabaton = new THREE.Group();
      sabaton.position.set(0, -0.42, 0);
      shin.add(sabaton);
      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.09, 0.26), darkMat);
      boot.position.set(0, -0.035, 0.06);
      boot.castShadow = true;
      sabaton.add(boot);
      const bootTip = new THREE.Mesh(new THREE.ConeGeometry(0.062, 0.12, 4), plateMat);
      bootTip.rotation.x = Math.PI / 2;
      bootTip.position.set(0, -0.035, 0.21);
      sabaton.add(bootTip);

      return { thigh, shin, sabaton };
    }
    const legL = buildLeg(-1);
    const legR = buildLeg(1);

    // Joints 13–16: 左右双臂（左臂由实时解析 2-Bone IK 驱动，右臂驱动大剑轨迹！）
    const L1 = 0.34;
    const L2 = 0.32;

    function buildArm(side) {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * 0.28, 0.34, 0);
      chest.add(shoulder);

      const pauldron = new THREE.Mesh(new THREE.DodecahedronGeometry(0.15, 0), plateMat);
      pauldron.scale.set(1.15, 0.92, 1.05);
      pauldron.castShadow = true;
      shoulder.add(pauldron);
      const pauldronRim = new THREE.Mesh(new THREE.TorusGeometry(0.125, 0.018, 6, 12), trimMat);
      pauldronRim.rotation.x = Math.PI / 2;
      pauldronRim.position.y = -0.05;
      shoulder.add(pauldronRim);

      const upperArm = new THREE.Group();
      shoulder.add(upperArm);
      const rerebrace = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.058, L1, 8), darkMat);
      rerebrace.position.y = -L1 / 2;
      rerebrace.castShadow = true;
      upperArm.add(rerebrace);

      const forearm = new THREE.Group();
      forearm.position.set(0, -L1, 0);
      upperArm.add(forearm);
      const couter = new THREE.Mesh(new THREE.SphereGeometry(0.066, 8, 8), trimMat);
      forearm.add(couter);
      const vambrace = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.05, L2, 8), plateMat);
      vambrace.position.y = -L2 / 2;
      vambrace.castShadow = true;
      forearm.add(vambrace);

      const gauntlet = new THREE.Group();
      gauntlet.position.set(0, -L2, 0);
      forearm.add(gauntlet);
      const glove = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.11, 0.1), trimMat);
      glove.castShadow = true;
      gauntlet.add(glove);

      return { shoulder, upperArm, forearm, gauntlet };
    }
    const armL = buildArm(-1);
    const armR = buildArm(1);

    // 右手挂载 2.25m 双手大剑 Zweihänder
    const swordMount = new THREE.Group();
    swordMount.position.set(0, -0.02, 0.03);
    armR.gauntlet.add(swordMount);
    const sword = createZweihanderMesh(isEnemy);
    swordMount.add(sword.group);

    // 金光高韧霸体环（过顶重劈 8f–24f 亮起）
    const hyperArmorMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.68, 0.82, 1.85, 16, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xffbe3d,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    hyperArmorMesh.position.y = 1.0;
    root.add(hyperArmorMesh);

    // 危技红光十字星（黑铁骑士过顶重劈前兆）
    const dangerStar = new THREE.Group();
    dangerStar.position.set(0, 1.65, 0);
    const starMat = new THREE.MeshBasicMaterial({
      color: 0xff2846,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    dangerStar.add(
      new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.24), starMat),
      new THREE.Mesh(new THREE.PlaneGeometry(0.24, 1.9), starMat)
    );
    sword.group.add(dangerStar);

    return {
      root,
      pelvis,
      waist,
      chest,
      neck,
      head,
      capeUpper,
      capeLower,
      legL,
      legR,
      armL,
      armR,
      swordMount,
      sword,
      hyperArmorMesh,
      riposteHalo,
      dangerStar,
      starMat,
      footRing,
      L1,
      L2,
      hitMaterials: [plateMat, darkMat, trimMat],
      _ikTargetWorld: new THREE.Vector3(),
      _ikPommelWorld: new THREE.Vector3(),
      _ikRicassoWorld: new THREE.Vector3(),
      _ikLocal: new THREE.Vector3(),
      _ikPole: new THREE.Vector3(-0.62, -0.52, -0.38),
      _ikDirU: new THREE.Vector3(),
      _ikDirV: new THREE.Vector3(),
      _ikElbow: new THREE.Vector3(),
      _ikForeLocal: new THREE.Vector3(),
      _ikQInv: new THREE.Quaternion(),
    };
  }

  // 解析 2-Bone IK：让左臂手甲每帧精确锁死在大剑配重球（ricassoBlend=0）或中段 Ricasso（ricassoBlend=1）！
  function solveLeftArmTwoBoneIK(rig, ricassoBlend) {
    // 复位肩部前伸偏移并更新矩阵，读取大剑目标握持点世界坐标
    rig.armL.shoulder.position.set(-0.28, 0.34, 0);
    rig.root.updateMatrixWorld(true);

    rig.sword.pommelGripAnchor.getWorldPosition(rig._ikPommelWorld);
    rig.sword.ricassoGripAnchor.getWorldPosition(rig._ikRicassoWorld);
    rig._ikTargetWorld.lerpVectors(rig._ikPommelWorld, rig._ikRicassoWorld, clamp(ricassoBlend, 0, 1));

    // 转换到左肩局部空间
    rig._ikLocal.copy(rig._ikTargetWorld);
    rig.armL.shoulder.worldToLocal(rig._ikLocal);

    const maxReach = rig.L1 + rig.L2 - 0.008;
    let d = rig._ikLocal.length();

    // 真实肩胛骨前伸补偿：大开大合挥砍时左肩轻微随大剑前移，确保左手绝不脱把悬空！
    if (d > maxReach) {
      const excess = Math.min(0.14, d - maxReach + 0.015);
      const pullDir = rig._ikLocal.clone().normalize();
      rig.armL.shoulder.position.x = -0.28 + clamp(pullDir.x * excess, -0.04, 0.12);
      rig.armL.shoulder.position.y = 0.34 + clamp(pullDir.y * excess, -0.06, 0.08);
      rig.armL.shoulder.position.z = clamp(pullDir.z * excess, -0.04, 0.14);
      rig.root.updateMatrixWorld(true);
      rig._ikLocal.copy(rig._ikTargetWorld);
      rig.armL.shoulder.worldToLocal(rig._ikLocal);
      d = rig._ikLocal.length();
    }

    const minReach = Math.abs(rig.L1 - rig.L2) + 0.03;
    const dist = clamp(d, minReach, maxReach);
    const L1 = rig.L1;
    const L2 = rig.L2;

    const a = (L1 * L1 + dist * dist - L2 * L2) / (2 * dist);
    const h = Math.sqrt(Math.max(0, L1 * L1 - a * a));

    rig._ikDirU.copy(rig._ikLocal).normalize();
    // 肘部极向量：半剑格挡/突刺时肘部更偏外下以护胸，常规挥砍偏左后下
    rig._ikPole.set(-0.68, -0.48 - ricassoBlend * 0.25, -0.36 + ricassoBlend * 0.22);
    const dot = rig._ikPole.dot(rig._ikDirU);
    rig._ikDirV.copy(rig._ikPole).addScaledVector(rig._ikDirU, -dot);
    if (rig._ikDirV.lengthSq() < 0.0001) rig._ikDirV.set(-1, 0, 0);
    rig._ikDirV.normalize();

    rig._ikElbow.copy(rig._ikDirU).multiplyScalar(a).addScaledVector(rig._ikDirV, h);

    // 上臂朝向肘部
    const upperDir = rig._ikElbow.clone().normalize();
    rig.armL.upperArm.quaternion.setFromUnitVectors(NEG_Y, upperDir);

    // 前臂从肘部精确指向目标握点
    rig._ikQInv.copy(rig.armL.upperArm.quaternion).invert();
    rig._ikForeLocal.copy(rig._ikLocal).sub(rig._ikElbow).normalize().applyQuaternion(rig._ikQInv);
    rig.armL.forearm.quaternion.setFromUnitVectors(NEG_Y, rig._ikForeLocal);

    rig.root.updateMatrixWorld(true);
  }

  // 真实屈膝落地腿部姿态辅助函数（hipPitch < 0 向前迈腿，kneeBend > 0 向后自然屈膝）
  function setLegPose(leg, hipPitch, kneeBend, hipRoll = 0) {
    leg.thigh.rotation.set(hipPitch, 0, hipRoll);
    leg.shin.rotation.set(Math.max(0.18, kneeBend), 0, 0);
    leg.sabaton.rotation.set(-(hipPitch + kneeBend) * 0.72, 0, -hipRoll * 0.5);
  }

  // =========================================================================
  // 7. 刀光丝带 / 3D 残影池 / 粒子碎石池 / 裂地贴花 / 飘字池
  // =========================================================================
  function createSlashRibbon(scene) {
    const segs = 18;
    const positions = new Float32Array((segs + 1) * 2 * 3);
    const colors = new Float32Array((segs + 1) * 2 * 3);
    const indices = [];
    for (let i = 0; i < segs; i++) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setIndex(indices);
    const mesh = new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.82,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    mesh.frustumCulled = false;
    scene.add(mesh);
    const history = [];
    const col = new THREE.Color(0xffe08a);

    return {
      clear() {
        history.length = 0;
        mesh.visible = false;
      },
      push(bV, tV, hex) {
        col.setHex(hex);
        history.unshift({ bx: bV.x, by: bV.y, bz: bV.z, tx: tV.x, ty: tV.y, tz: tV.z });
        if (history.length > segs + 1) history.pop();
        this._rebuild();
      },
      decay() {
        if (history.length > 0) {
          history.pop();
          this._rebuild();
        }
      },
      _rebuild() {
        if (history.length < 2) {
          mesh.visible = false;
          return;
        }
        mesh.visible = true;
        for (let i = 0; i <= segs; i++) {
          const s = history[Math.min(i, history.length - 1)];
          const fade = Math.max(0, 1 - i / Math.max(2, history.length));
          const idx = i * 6;
          positions[idx] = s.bx;
          positions[idx + 1] = s.by;
          positions[idx + 2] = s.bz;
          positions[idx + 3] = s.tx;
          positions[idx + 4] = s.ty;
          positions[idx + 5] = s.tz;
          colors[idx] = col.r * fade * 0.35;
          colors[idx + 1] = col.g * fade * 0.35;
          colors[idx + 2] = col.b * fade * 0.35;
          colors[idx + 3] = col.r * fade;
          colors[idx + 4] = col.g * fade;
          colors[idx + 5] = col.b * fade;
        }
        geo.attributes.position.needsUpdate = true;
        geo.attributes.color.needsUpdate = true;
      },
    };
  }

  function createAfterimagePool(scene) {
    const pool = [];
    const bodyGeo = new THREE.CylinderGeometry(0.18, 0.25, 0.96, 8);
    const headGeo = new THREE.SphereGeometry(0.15, 8, 8);
    for (let i = 0; i < 7; i++) {
      const g = new THREE.Group();
      const mat = new THREE.MeshBasicMaterial({
        color: 0x9ceeff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const b = new THREE.Mesh(bodyGeo, mat);
      b.position.y = 0.65;
      const h = new THREE.Mesh(headGeo, mat);
      h.position.y = 1.24;
      g.add(b, h);
      g.visible = false;
      scene.add(g);
      pool.push({ group: g, mat, life: 0, maxLife: 0.34 });
    }
    let idx = 0;
    return {
      spawn(pos, rotY, tiltX, scaleY, colorHex) {
        const it = pool[idx];
        idx = (idx + 1) % pool.length;
        it.group.position.copy(pos);
        it.group.rotation.set(tiltX, rotY, 0);
        it.group.scale.set(1, scaleY, 1);
        it.mat.color.setHex(colorHex);
        it.mat.opacity = 0.58;
        it.life = it.maxLife;
        it.group.visible = true;
      },
      update(dt) {
        for (let i = 0; i < pool.length; i++) {
          const it = pool[i];
          if (it.life <= 0) continue;
          it.life -= dt;
          if (it.life <= 0) it.group.visible = false;
          else it.mat.opacity = (it.life / it.maxLife) * 0.58;
        }
      },
      clear() {
        pool.forEach((it) => { it.life = 0; it.group.visible = false; });
      },
    };
  }

  function createVfxPools(scene, rng) {
    // 140 池化 3D 火花/碎石/烟尘粒子
    const sparks = [];
    const sparkGeo = new THREE.OctahedronGeometry(0.095, 0);
    for (let i = 0; i < 140; i++) {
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

    // 12 池化 3D 冲击波/满月防反光轮（纤细锐利，绝不遮挡双剑交锋主体）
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

    // 石板放射裂纹贴花（过顶重劈裂地效果）
    const crackTex = createCrackDecalTexture();
    const crackMat = new THREE.MeshBasicMaterial({
      map: crackTex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const crackMesh = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 4.2), crackMat);
    crackMesh.rotation.x = -Math.PI / 2;
    crackMesh.position.y = 0.025;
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
            point.x + (rng() - 0.5) * 0.25,
            Math.max(0.08, point.y + (rng() - 0.5) * 0.25),
            point.z + (rng() - 0.5) * 0.25
          );
          if (dirBias) {
            sp.vx = dirBias.x * spd + (rng() - 0.5) * speed * 0.55;
            sp.vy = dirBias.y * spd + (rng() - 0.2) * spreadY;
            sp.vz = dirBias.z * spd + (rng() - 0.5) * speed * 0.55;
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
          sp.mesh.position.set(point.x + (rng() - 0.5) * 0.2, 0.1, point.z + (rng() - 0.5) * 0.2);
          sp.vx = Math.cos(a) * (0.8 + rng() * 1.4);
          sp.vy = 0.6 + rng() * 1.1;
          sp.vz = Math.sin(a) * (0.8 + rng() * 1.4);
          sp.life = 0.38 + rng() * 0.22;
          sp.maxLife = sp.life;
          sp.gravity = 1.2;
          sp.baseScale = 1.65 + rng() * 0.9;
          sp.stretch = 1.0;
          sp.mat.color.setHex(0xcfd8e8);
          sp.mat.opacity = 0.55;
          sp.mesh.visible = true;
        }
      },
      spawnRing(point, colorHex, maxRadius = 3.2, rotX = Math.PI / 2, rotY = 0, maxLife = 0.42) {
        const r = rings[rIdx];
        rIdx = (rIdx + 1) % rings.length;
        r.mesh.position.copy(point);
        r.mesh.rotation.set(rotX, rotY, 0);
        r.maxRadius = maxRadius;
        r.life = maxLife;
        r.maxLife = maxLife;
        r.mat.color.setHex(colorHex);
        r.mat.opacity = 0.95;
        r.mesh.scale.setScalar(0.25);
        r.mesh.visible = true;
      },
      spawnGroundCrack(point) {
        crackMesh.position.set(point.x, 0.028, point.z);
        crackMesh.rotation.z = rng() * Math.PI * 2;
        crackMesh.visible = true;
        crackMat.opacity = 0.95;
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
          r.mat.opacity = (1 - t) * 0.92;
        }
        if (crackLife > 0) {
          crackLife = Math.max(0, crackLife - dt);
          crackMat.opacity = clamp(crackLife / 1.2, 0, 0.95);
          if (crackLife <= 0) crackMesh.visible = false;
        }
      },
      clear() {
        sparks.forEach((sp) => { sp.life = 0; sp.mesh.visible = false; });
        rings.forEach((r) => { r.life = 0; r.mesh.visible = false; });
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
  // 8. 原生内聚七通道 FeedbackDirector
  // =========================================================================
  class FeedbackDirector {
    constructor(audio, enemyRig, hitRimLight, fxLight) {
      this.audio = audio;
      this.enemyRig = enemyRig;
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
      this.rimColor = new THREE.Color(0xffd27d);
      this.fxLightTimer = 0;
      this.pendingImpulses = [];
      this.inputBuffer = [];
      this.bufferHits = 0;
      this.lastCallout = { main: '', sub: '', timer: 0 };
      this.hitRimLight.intensity = 0;
      this.fxLight.intensity = 0;
      this.enemyRig.hitMaterials.forEach((m) => { m.emissive.setHex(0x000000); m.emissiveIntensity = 0; });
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
      this.rimColor.setHex(colorHex);
      if (this.flashTimestamps.length < FLASH_LIMIT_PER_SEC) {
        this.flashTimestamps.push(this.simTime);
        this.rimTimer = 0.16;
        this.hitRimLight.color.setHex(colorHex);
        this.hitRimLight.position.set(hitPoint.x + 1.2, Math.max(1.2, hitPoint.y + 0.4), hitPoint.z + 1.2);
        this.hitRimLight.intensity = 4.4;
      } else {
        this.rimTimer = Math.max(this.rimTimer, 0.08);
        this.hitRimLight.intensity = Math.min(this.hitRimLight.intensity, 1.2);
      }
    }

    triggerFxLight(point, colorHex, intensity = 4.0, duration = 0.24) {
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
      if (wasFrozen && this.hitstopRemaining <= 0 && this.pendingImpulses.length > 0) {
        const list = this.pendingImpulses.splice(0);
        for (let i = 0; i < list.length; i++) list[i]();
      }

      this.trauma = Math.max(0, this.trauma - dt * 2.2);
      const shake = this.trauma * this.trauma;
      const n1 = Math.sin(this.simTime * 54.0) * 0.65 + Math.cos(this.simTime * 87.3) * 0.35;
      const n2 = Math.cos(this.simTime * 48.7) * 0.65 + Math.sin(this.simTime * 79.1) * 0.35;
      this.pitchKickDeg *= Math.pow(0.03, dt);
      this.shakePitchDeg = shake * 2.7 * n1 + this.pitchKickDeg;
      this.shakeYawDeg = shake * 3.3 * n2;
      this.fovPulse = Math.max(0, this.fovPulse - dt * 8.0);

      if (this.rimTimer > 0) {
        this.rimTimer = Math.max(0, this.rimTimer - dt);
        const k = this.rimTimer / 0.16;
        this.hitRimLight.intensity = k * 4.4;
        this.enemyRig.hitMaterials.forEach((m) => {
          m.emissive.copy(this.rimColor);
          m.emissiveIntensity = k * 0.22;
        });
      } else {
        this.hitRimLight.intensity = 0;
        this.enemyRig.hitMaterials.forEach((m) => { m.emissiveIntensity = 0; });
      }

      if (this.fxLightTimer > 0) {
        this.fxLightTimer = Math.max(0, this.fxLightTimer - dt);
        this.fxLight.intensity = Math.max(0, this.fxLight.intensity * Math.pow(0.05, dt));
      } else {
        this.fxLight.intensity = 0;
      }

      if (this.lastCallout.timer > 0) this.lastCallout.timer = Math.max(0, this.lastCallout.timer - dt);
      return this.hitstopRemaining > 0;
    }
  }

  // =========================================================================
  // 9. 中世纪双手大剑双骑士 3D 实验室主引擎
  // =========================================================================
  class MedievalGreatswordLab {
    constructor() {
      const params = new URLSearchParams(window.location.search);
      this.isAutoSceneParam = params.get('autoscene') === '1';

      this.canvas = document.getElementById('glCanvas');
      this.viewportWrap = document.getElementById('viewportWrap');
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
        combatTip: document.getElementById('combatTip'),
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

      this.rng = createRng(20261204);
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
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.15;
      this.renderer.outputEncoding = THREE.sRGBEncoding;

      this.scene = new THREE.Scene();
      this.camera = new THREE.PerspectiveCamera(44, 16 / 9.1, 0.1, 80);
      this.cameraBaseFov = 44;
      this.camPos = new THREE.Vector3(-0.4, 3.2, 7.2);
      this.camLook = new THREE.Vector3(0, 1.35, 0);

      // 360° 鼠标左键环绕视角参数
      this.orbitYaw = 0;
      this.orbitPitchDeg = 20;
      this.orbitDist = 6.9;
      this.isDraggingOrbit = false;
      this.dragLastX = 0;
      this.dragLastY = 0;

      this.env = buildCathedralScene(this.scene);

      // 主角：银钢红金 18 关节哥特板甲大剑骑士
      this.playerRig = createKnight18Rig({
        isEnemy: false,
        scale: 1.0,
        plateColor: 0xb0bfd8,
        darkColor: 0x353e55,
        trimColor: 0xe3b149,
        clothColor: 0x6b1121,
      });
      // 对手：黑铁猩红 18 关节重剑冠军骑士
      this.enemyRig = createKnight18Rig({
        isEnemy: true,
        scale: 1.07,
        plateColor: 0x2d3445,
        darkColor: 0x181c26,
        trimColor: 0x9c2838,
        clothColor: 0x3d0b18,
      });
      this.scene.add(this.playerRig.root);
      this.scene.add(this.enemyRig.root);

      this.playerRibbon = createSlashRibbon(this.scene);
      this.enemyRibbon = createSlashRibbon(this.scene);
      this.afterimages = createAfterimagePool(this.scene);
      this.vfx = createVfxPools(this.scene, this.rng);
      this.dmgPool = new DamageNumberPool(document.getElementById('dmgPool'));
      this.feedback = new FeedbackDirector(this.audio, this.enemyRig, this.env.hitRimLight, this.env.fxLight);

      this.keys = {};
      this.rmbHold = false;
      this.inspectMode = false;
      this.timeScale = 1.0;
      this.autoDemoActive = this.isAutoSceneParam;
      this.autoClock = 0;
      this.autoStepFlags = {};
      this.activeDemoScript = null;

      this._tmpBase = new THREE.Vector3();
      this._tmpTip = new THREE.Vector3();
      this._tmpMid = new THREE.Vector3();
      this._tmpFootL = new THREE.Vector3();
      this._tmpFootR = new THREE.Vector3();
      this._fpsFrames = 0;
      this._fpsTimer = 0;
      this._displayFps = 60;

      this.resetCombat(this.isAutoSceneParam);
      this._bindUI();
      this._resize();
      window.addEventListener('resize', () => this._resize());

      this._updateRigs(0);
      this._updateCamera(0);
      this.renderer.render(this.scene, this.camera);
      this._syncHUD();

      // 暴露 6.4s GIF 确定性录帧接口
      window.ACTION_DEMO = {
        ready: true,
        loopSec: AUTO_LOOP_DURATION,
        step: (dtSec) => this.deterministicStep(dtSec),
        reset: () => {
          this.resetCombat(true);
          this._updateRigs(0);
          this._updateCamera(0);
          this.renderer.render(this.scene, this.camera);
          this._syncHUD();
        },
        getState: () => ({
          autoClock: Number(this.autoClock.toFixed(3)),
          playerState: this.player.state,
          playerAction: this.player.actionDef ? this.player.actionDef.id : this.player.state,
          ricassoBlend: Number(this.player.ricassoBlend.toFixed(2)),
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
      this.rng = createRng(20261204);
      this.feedback.reset();
      this.playerRibbon.clear();
      this.enemyRibbon.clear();
      this.afterimages.clear();
      this.vfx.clear();
      this.dmgPool.clear();

      this.autoDemoActive = !!autoMode;
      this.autoClock = 0;
      this.autoStepFlags = {};
      this.activeDemoScript = null;

      this.player = {
        pos: new THREE.Vector3(-1.55, 0, 0.35),
        facing: Math.atan2(1.55 - -1.55, -0.35 - 0.35),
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
        guardCounterWindow: 0,
        deflectRiposteWindow: 0,
        blockSlideTimer: 0,
        blockSlideDir: new THREE.Vector3(-1, 0, 0),
        blockRecoilTimer: 0,
        dodgeDir: new THREE.Vector3(0, 0, 1),
        dodgedThisUse: false,
        afterimageTimer: 0,
        ricassoBlend: 0,
        walkCycle: 0,
        forceHoldBlock: false,
      };

      this.enemy = {
        pos: new THREE.Vector3(1.55, 0, -0.35),
        facing: Math.atan2(-1.55 - 1.55, 0.35 - -0.35),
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
        recoilTimer: 0,
        impaledTimer: 0,
        burnStack: 0,
        burnTick: 0,
        frostStack: 0,
        frostTimer: 0,
        ricassoBlend: 0,
        walkCycle: 0,
      };

      this.setEnchant('steel', true);
      this._updateModeButtons();
    }

    setEnchant(ench, silent = false) {
      this.player.enchant = ench;
      const mat = this.playerRig.sword.enchantAuraMat;
      if (ench === 'fire') {
        mat.color.setHex(0xff7426);
        mat.opacity = 0.42;
      } else if (ench === 'ice') {
        mat.color.setHex(0x62ecff);
        mat.opacity = 0.42;
      } else {
        mat.opacity = 0;
      }
      this.dom.enchSteelBtn.classList.toggle('active', ench === 'steel');
      this.dom.enchFireBtn.classList.toggle('active', ench === 'fire');
      this.dom.enchIceBtn.classList.toggle('active', ench === 'ice');
      if (!silent) {
        const label = ench === 'fire' ? '🔥 烈焰双手大剑附魔' : ench === 'ice' ? '❄️ 霜冻双手大剑附魔' : '⚔ 回归纯钢本刃';
        this.feedback.callout(label, '主武器保持 2.25m 中世纪双手大剑 Zweihänder', 1.15);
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

      // 鼠标左键 360° 环绕观察视角 + 右键按住持续半剑格挡 + 滚轮缩放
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
        this.orbitDist = clamp(this.orbitDist + Math.sign(e.deltaY) * 0.45, 4.6, 11.2);
      }, { passive: false });

      // 🎬 8 个动作一键单播演示按钮（含自动摆位与黑铁骑士配合喂招）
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
        this.feedback.callout('🎬 已切至动作检视台', '黑铁骑士待命配合喂招，可配 0.35× 慢放与左键 360° 环绕细看', 1.4);
      });
      this.dom.slowMoBtn.addEventListener('click', () => {
        this.timeScale = this.timeScale < 0.9 ? 1.0 : 0.35;
        this._updateModeButtons();
      });
      document.getElementById('resetCamBtn').addEventListener('click', () => {
        this.orbitYaw = 0;
        this.orbitPitchDeg = 20;
        this.orbitDist = 6.9;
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

    // 一键单播演示剧本（自动摆好理想距离并令黑铁骑士配合喂招）
    playSingleShowcase(kind) {
      const p = this.player;
      const e = this.enemy;
      p.pos.set(-1.38, 0, 0.25);
      e.pos.set(1.38, 0, -0.25);
      this._faceTowards(p, e.pos);
      this._faceTowards(e, p.pos);
      p.state = 'idle';
      p.actionDef = null;
      p.forceHoldBlock = false;
      p.blockSlideTimer = 0;
      e.state = 'idle';
      e.moveDef = null;
      e.deflectedTimer = 0;
      e.staggerTimer = 0;
      e.impaledTimer = 0;
      this.playerRibbon.clear();
      this.enemyRibbon.clear();

      this.activeDemoScript = { kind, t: 0, flags: {} };

      if (kind === 'combo3') {
        this._startPlayerMove('zornhau');
        this.feedback.callout('① 大剑三连斩演示', 'Zornhau 右肩斜劈 → Unterhau 回身逆撩 → Wechselhau 踏步重横扫', 1.8);
      } else if (kind === 'overhead') {
        this._startPlayerMove('overhead');
        this.feedback.callout('② 蓄力过顶重劈演示', '8f–24f 金光霸体满弓后仰 → 7f 重顿帧裂地碎石 → 双手拔剑回架', 1.8);
      } else if (kind === 'quickstep') {
        this._forceEnemyMove('overhead');
        this.feedback.callout('③A 垫步侧滑演示 (11f 无敌)', '猛压骨盆屈膝侧滑护肋 + 冷银残影避开黑铁重劈', 1.6);
      } else if (kind === 'roll') {
        this._forceEnemyMove('sweep');
        this.feedback.callout('③B 团身斜肩翻滚演示 (13f 无敌)', '前扑屈膝收颌、pelvis.y=0.38 贴地斜滚再单膝撑地起身', 1.6);
      } else if (kind === 'halfblock') {
        p.forceHoldBlock = true;
        this._forceEnemyMove('cleave');
        this.feedback.callout('④ 半剑横架格挡滑退演示', '左手 IK 抓握中段 Ricasso · 4f 闷响 + 擦火星滑退 0.45m', 1.8);
      } else if (kind === 'deflect') {
        this._forceEnemyMove('sweep');
        this.feedback.callout('⑤ 45° 斜剑偏斜荡刃演示', '不退反进 45° 迎刃 · 6f 龙吟长火花将黑铁大剑猛力荡飞！', 1.8);
      } else if (kind === 'guard_counter') {
        p.forceHoldBlock = true;
        this._forceEnemyMove('cleave');
        this.feedback.callout('⑥ 360° 格挡防御反击演示', '半剑受击滑退后借势蹬地 · 爆发 360° 满月回旋重斩 (7f)', 1.8);
      } else if (kind === 'riposte') {
        this._forceEnemyMove('sweep');
        this.feedback.callout('⑦ 偏斜两段式半剑贯穿反击演示', '偏斜荡刃开胸 → ① 半剑贯穿 4f 定格 → ② 蹬脚猛拔 10f 终结！', 2.2);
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
        once('qs', 0.36, () => {
          this._startDodge('quickstep', new THREE.Vector3(0.28, 0, 0.96).normalize());
        });
        once('end', 1.35, () => { this.activeDemoScript = null; });
      } else if (sc.kind === 'roll') {
        once('rl', 0.28, () => {
          this._startDodge('roll', new THREE.Vector3(0.65, 0, 0.76).normalize());
        });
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
        once('end', 2.25, () => { this.activeDemoScript = null; });
      }
    }

    // =========================================================================
    // 10. 6.4s 确定性演武剧本（?autoscene=1 与「6.4s 全套剑术演武」共用）
    // =========================================================================
    _driveAutoChoreography(dt) {
      this.autoClock += dt;
      if (this.autoClock >= AUTO_LOOP_DURATION) {
        this.resetCombat(true);
        return;
      }
      const t = this.autoClock;
      const once = (id, triggerT, fn) => {
        if (t >= triggerT && !this.autoStepFlags[id]) {
          this.autoStepFlags[id] = true;
          fn();
        }
      };

      // 0.02s–1.18s: 大剑斜劈 Zornhau → 回身逆撩 Unterhau
      once('act1_zornhau', 0.02, () => {
        this.player.pos.set(-1.32, 0, 0.25);
        this.enemy.pos.set(1.32, 0, -0.25);
        this._faceTowards(this.player, this.enemy.pos);
        this._faceTowards(this.enemy, this.player.pos);
        this._startPlayerMove('zornhau');
        this.feedback.callout('① 大剑斜劈 Zornhau → 回身逆撩', '双手紧握 2.25m 大剑 · 髋腰鞭打', 1.0);
      });
      once('act1_unterhau', 0.44, () => {
        this._faceTowards(this.player, this.enemy.pos);
        this._startPlayerMove('unterhau');
      });

      // 1.05s–1.95s: 黑铁重劈 → 主角 11f 垫步侧滑冷银残影极限闪避
      once('act2_enemyOverhead', 1.02, () => {
        this.player.pos.set(-1.42, 0, 0.25);
        this.enemy.pos.set(1.42, 0, -0.25);
        this._faceTowards(this.player, this.enemy.pos);
        this._forceEnemyMove('overhead');
      });
      once('act2_quickstep', 1.38, () => {
        this._startDodge('quickstep', new THREE.Vector3(0.32, 0, 0.94).normalize());
      });

      // 2.02s–3.35s: 半剑横架格挡（左手 IK 抓中段 Ricasso）擦火星滑退 + 360° 满月回旋防御反击
      once('act3_halfblock', 2.02, () => {
        this.player.pos.set(-1.32, 0, 0.22);
        this.enemy.pos.set(1.32, 0, -0.22);
        this._faceTowards(this.player, this.enemy.pos);
        this.player.forceHoldBlock = true;
        this._forceEnemyMove('cleave');
      });
      once('act3_guardCounter', 2.58, () => {
        this.player.forceHoldBlock = false;
        this._startPlayerMove('guard_counter');
      });

      // 3.45s–4.45s: 黑铁重剑横扫 → 45° 斜剑精准偏斜荡飞敌剑
      once('act4_enemySweep', 3.42, () => {
        this.player.pos.set(-1.35, 0, 0.24);
        this.enemy.pos.set(1.35, 0, -0.24);
        this._faceTowards(this.player, this.enemy.pos);
        this._forceEnemyMove('sweep');
      });
      once('act4_deflect', 3.71, () => {
        this._startPlayerMove('deflect');
      });

      // 4.22s–6.40s: 两段式半剑贯穿拔剑致命反击（4f 贯穿定格 + 10f 蹬脚猛拔收尾）
      once('act5_riposte', 4.22, () => {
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
      this._updateRigs(dt);
      this._updateCamera(rawDt);
      this.renderer.render(this.scene, this.camera);
      this.dmgPool.update(rawDt, this.camera, this.vpWidth || 880, this.vpHeight || 500);
      this._syncHUD();
    }

    _stepOneTick(rawDt, simDt) {
      this._updateEnvironment(simDt);
      const isFrozen = this.feedback.stepRealTime(rawDt);

      if (this.autoDemoActive && !isFrozen) {
        this._driveAutoChoreography(simDt);
      } else if (this.activeDemoScript && !isFrozen) {
        this._stepSingleShowcase(simDt);
      }

      if (!isFrozen) {
        this._updatePlayer(simDt);
        this._updateEnemy(simDt);
        this.vfx.update(simDt);
        this.afterimages.update(simDt);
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
        tc.light.intensity = 1.65 * fl;
        tc.flameOuter.scale.set(0.92 + (fl - 0.86), 0.9 + (fl - 0.84) * 1.35, 0.92 + (fl - 0.86));
        tc.flameInner.scale.set(0.95, 0.92 + (fl - 0.84) * 1.15, 0.95);
      }
      this.env.sanctumDisc.rotation.z += dt * 0.05;
      const arr = this.env.motePositions;
      for (let i = 0; i < arr.length; i += 3) {
        arr[i + 1] += dt * 0.3;
        if (arr[i + 1] > 8.6) arr[i + 1] = 0.4;
      }
      this.env.motes.geometry.attributes.position.needsUpdate = true;
    }

    _faceTowards(actor, targetPos) {
      actor.facing = Math.atan2(targetPos.x - actor.pos.x, targetPos.z - actor.pos.z);
    }

    // =========================================================================
    // 11. 主角动作状态机（三连斩 / 过顶重劈 / 垫步翻滚 / 半剑格挡滑退 / 45°偏斜 / 360°防反 / 两段贯穿）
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
      if (p.blockRecoilTimer > 0) p.blockRecoilTimer = Math.max(0, p.blockRecoilTimer - dt);

      // 半剑格挡受击滑退（0.45m 擦靴底火花与白烟！）
      if (p.blockSlideTimer > 0) {
        p.blockSlideTimer = Math.max(0, p.blockSlideTimer - dt);
        const slideSpeed = 2.05 * (p.blockSlideTimer / 0.24);
        p.pos.addScaledVector(p.blockSlideDir, slideSpeed * dt);
        this.playerRig.legL.sabaton.getWorldPosition(this._tmpFootL);
        this.playerRig.legR.sabaton.getWorldPosition(this._tmpFootR);
        this.vfx.spawnDust(this._tmpFootL, 1);
        this.vfx.spawnDust(this._tmpFootR, 1);
        if (this.rng() > 0.35) {
          this.vfx.burstSparks(this._tmpFootL, 1, 0xffaa44, 2.8, 1.4, 0.55);
          this.vfx.burstSparks(this._tmpFootR, 1, 0xffaa44, 2.8, 1.4, 0.55);
        }
      }

      const wantBlock = p.forceHoldBlock || this.keys.l || this.rmbHold;

      // 持续半剑格挡态
      if (p.state === 'block') {
        this._faceTowards(p, e.pos);
        // 格挡态可直接按 K 爆发 360° 防御反击，或松开回待机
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
        }
      } else if (p.state !== 'idle') {
        p.actionTime += dt;
        p.actionFrame = p.actionTime / FRAME_DT;
        const def = p.actionDef;
        const totalF = def.startup + def.active + def.recovery;

        if (p.state === 'quickstep') {
          const spd = p.actionFrame < 14 ? 7.6 : 1.8;
          p.pos.addScaledVector(p.dodgeDir, spd * dt);
          this._faceTowards(p, e.pos);
          if (p.actionFrame >= def.specialStart && p.actionFrame <= def.specialEnd) {
            p.afterimageTimer -= dt;
            if (p.afterimageTimer <= 0) {
              this.afterimages.spawn(p.pos, p.facing, 0.28, 0.85, 0xa8ecff);
              p.afterimageTimer = 0.045;
            }
          }
        } else if (p.state === 'roll') {
          const spd = p.actionFrame < 17 ? 6.8 : 1.5;
          p.pos.addScaledVector(p.dodgeDir, spd * dt);
          p.facing = Math.atan2(p.dodgeDir.x, p.dodgeDir.z);
          if (p.actionFrame >= def.specialStart && p.actionFrame <= def.specialEnd) {
            p.afterimageTimer -= dt;
            if (p.afterimageTimer <= 0) {
              this.afterimages.spawn(p.pos, p.facing, 0.72, 0.58, 0x72dcff);
              p.afterimageTimer = 0.05;
            }
          }
        } else if (p.state === 'deflect') {
          // 45° 斜剑偏斜：不退反进前踏半步！
          this._faceTowards(p, e.pos);
          if (p.actionFrame < 10 && p.pos.distanceTo(e.pos) > 1.85) {
            p.pos.x += Math.sin(p.facing) * 2.6 * dt;
            p.pos.z += Math.cos(p.facing) * 2.6 * dt;
          }
        } else if (p.state === 'attack') {
          const desired = Math.atan2(e.pos.x - p.pos.x, e.pos.z - p.pos.z);
          if (p.actionFrame < def.startup) {
            p.facing = lerpAngle(p.facing, desired, clamp(dt * 12, 0, 1));
            const lungeSpd = def.id === 'overhead' ? 3.2 : def.id === 'guard_counter' ? 3.6 : 2.3;
            if (p.pos.distanceTo(e.pos) > 2.15) {
              p.pos.x += Math.sin(p.facing) * lungeSpd * dt;
              p.pos.z += Math.cos(p.facing) * lungeSpd * dt;
            }
          }
          if (!p.hitDealt && p.actionFrame >= def.startup && p.actionFrame <= def.startup + def.active) {
            this._resolvePlayerStrike(def);
          }
        } else if (p.state === 'riposte') {
          // 两段式半剑贯穿反击：第一拍 f14 贯穿胸甲(4f) -> 第二拍 f38 蹬脚猛拔(10f)
          this._faceTowards(p, e.pos);
          const dist = p.pos.distanceTo(e.pos);
          if (p.actionFrame < 14 && dist > 1.88) {
            p.pos.x += Math.sin(p.facing) * 7.5 * dt;
            p.pos.z += Math.cos(p.facing) * 7.5 * dt;
          }
          if (!p.stage1Done && p.actionFrame >= 14) {
            p.stage1Done = true;
            this._resolveRiposteStage1();
          }
          if (!p.stage2Done && p.actionFrame >= 38) {
            p.stage2Done = true;
            this._resolveRiposteStage2();
          }
          if (p.actionFrame >= 38 && p.actionFrame < 48) {
            // 蹬脚借反作用力小步后撤旋斩
            p.pos.x -= Math.sin(p.facing) * 2.4 * dt;
            p.pos.z -= Math.cos(p.facing) * 2.4 * dt;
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
          p.state = wantBlock ? 'block' : 'idle';
          p.actionDef = null;
          p.actionFrame = 0;
          p.actionTime = 0;
        }
      }

      // 空闲态：切半剑格挡 / 消费缓冲 / WASD 步法
      if (p.state === 'idle') {
        if (wantBlock) {
          p.state = 'block';
          this._faceTowards(p, e.pos);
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
            mx /= len;
            mz /= len;
            p.pos.x += mx * 4.8 * dt;
            p.pos.z += mz * 4.8 * dt;
            p.facing = lerpAngle(p.facing, Math.atan2(mx, mz), clamp(dt * 12, 0, 1));
            p.walkCycle += dt * 10;
          } else {
            const desired = Math.atan2(e.pos.x - p.pos.x, e.pos.z - p.pos.z);
            p.facing = lerpAngle(p.facing, desired, clamp(dt * 6, 0, 1));
          }
        }
      }

      // 平滑更新左手 IK 握点混合因子（0 = 配重球 Pommel，1 = 中段未开刃 Ricasso）
      const wantRicasso = (p.state === 'block') || (p.state === 'riposte' && p.actionFrame < 39);
      p.ricassoBlend = lerp(p.ricassoBlend, wantRicasso ? 1 : 0, clamp(dt * 16, 0, 1));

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
          this.feedback.callout('需先偏斜荡刃或破韧', '按 F 45°斜剑偏斜荡开敌刃，或直接点⑦演示按钮！', 1.15);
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
      p.state = kind;
      p.actionDef = PLAYER_MOVES[kind];
      p.actionFrame = 0;
      p.actionTime = 0;
      p.dodgeDir.copy(dir);
      p.dodgedThisUse = false;
      p.afterimageTimer = 0;
      p.stamina = Math.max(0, p.stamina - (kind === 'quickstep' ? 14 : 18));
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
      p.hitDealt = false;
      p.stage1Done = false;
      p.stage2Done = false;
      p.stamina = Math.max(0, p.stamina - (moveId === 'deflect' ? 0 : moveId === 'overhead' ? 24 : 14));
      this.audio.play('swing');
    }

    _resolvePlayerStrike(def) {
      const p = this.player;
      const e = this.enemy;
      const dist = p.pos.distanceTo(e.pos);
      p.hitDealt = true;

      // 蓄力过顶重劈落地石板放射裂纹与碎石（即便挥空也砸裂地面！）
      if (def.groundCrack) {
        const slamPt = new THREE.Vector3(
          p.pos.x + Math.sin(p.facing) * 1.95,
          0.08,
          p.pos.z + Math.cos(p.facing) * 1.95
        );
        this.vfx.spawnGroundCrack(slamPt);
        this.vfx.spawnRing(slamPt, 0xffb84a, 3.8, Math.PI / 2, 0, 0.45);
        this.vfx.burstSparks(slamPt, 24, 0xffaa38, 7.6, 6.2, 1.15);
        this.vfx.spawnDust(slamPt, 12);
      }

      if (dist > def.reach) return;

      const hitPt = new THREE.Vector3(lerp(p.pos.x, e.pos.x, 0.65), 1.38, lerp(p.pos.z, e.pos.z, 0.65));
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
          this.vfx.spawnRing(new THREE.Vector3(p.pos.x, 1.15, p.pos.z), 0xffa838, 3.8, Math.PI / 2, 0, 0.44);
          this.vfx.spawnRing(new THREE.Vector3(p.pos.x, 1.18, p.pos.z), 0xff4c5e, 3.2, Math.PI / 2, 0, 0.38);
        });
        this.feedback.callout('🔥 360° 满月防御反击 · 7f 重顿帧！', '借滑退蹬地回旋满月重斩 · 巨额削韧', 1.45);
      }
    }

    _resolveRiposteStage1() {
      const e = this.enemy;
      const impalePt = new THREE.Vector3(e.pos.x, 1.32, e.pos.z);
      e.state = 'impaled';
      e.impaledTimer = 0.85;
      e.moveDef = null;

      // 第一拍：4f 半剑贯穿定格 + 火星飙血 + 镜头推近微倾
      this.feedback.requestHitstop(PLAYER_MOVES.riposte.hitstop1F);
      this.feedback.triggerEnemyRim(impalePt, 0xff6238);
      this.feedback.triggerFxLight(impalePt, 0xff8c38, 4.6, 0.28);
      this.feedback.addTrauma(0.5, 1.8, -1.6);
      this.audio.play('riposteImpale');
      this.dmgPool.spawn(new THREE.Vector3(impalePt.x, impalePt.y + 0.45, impalePt.z), `${PLAYER_MOVES.riposte.dmg1} 半剑贯穿!`, 'heavy', 0.78);
      this.vfx.burstSparks(impalePt, 20, 0xff5a38, 6.4, 4.5, 1.0);
      this.feedback.callout('⚔️ 一拍 · 半剑贯穿胸甲 (4f 定格)', '左手扶 Ricasso 欺身刺穿 · 蓄势蹬脚拔剑！', 1.0);
    }

    _resolveRiposteStage2() {
      const p = this.player;
      const e = this.enemy;
      const pt = new THREE.Vector3(e.pos.x, 1.45, e.pos.z);

      // 第二拍：10f 终结顿帧 + 40-70Hz 低频轰鸣压 BGM 35% + 蹬脚横拔旋斩！
      this._damageEnemy(
        PLAYER_MOVES.riposte.totalDmg,
        0,
        pt,
        0xffae38,
        PLAYER_MOVES.riposte.hitstop2F,
        0.96,
        'crit',
        `${PLAYER_MOVES.riposte.totalDmg} RIPOSTE!`,
        -2.6
      );
      this.feedback.addTrauma(0.45, 3.4, -2.2);
      this.feedback.triggerFxLight(pt, 0xffb842, 6.2, 0.44);
      this.audio.play('riposteExtract');
      this.feedback.callout('💀 二拍 · 蹬脚猛拔旋斩 (10f 终结顿帧)', '40–70Hz 低频轰鸣压 BGM 35% + 3D Pitch/Yaw 震屏！', 1.75);

      const pushDir = new THREE.Vector3().subVectors(e.pos, p.pos).setY(0).normalize();
      this.feedback.queuePostHitstop(() => {
        e.pos.addScaledVector(pushDir, 1.35);
        this._clampToArena(e.pos);
        e.state = 'idle';
        e.poise = e.maxPoise;
        e.impaledTimer = 0;
        e.deflectedTimer = 0;
        e.recoilTimer = 0.56;
        e.aiCooldown = 1.25;
        this.vfx.spawnRing(pt, 0xffe46b, 4.5, Math.PI / 2, 0, 0.52);
        this.vfx.spawnRing(pt, 0xff5842, 3.6, 0.4, 0.6, 0.46);
        this.vfx.burstSparks(pt, 42, 0xffaa38, 11.2, 7.6, 1.25);
        this.vfx.burstSparks(pt, 18, 0xff3b54, 8.8, 5.8, 1.05);
      });
    }

    _damageEnemy(dmg, poiseDmg, hitPoint, colorHex, hitstopF, trauma, cssClass, labelText, pitchKick = 0) {
      const e = this.enemy;
      e.hp = Math.max(0, e.hp - dmg);
      e.hpTrailHold = 0.26;
      if (e.hp <= 0) {
        e.hp = e.maxHp;
        e.hpTrail = e.maxHp;
        this.feedback.callout('🏆 黑铁冠军骑士已击破！', '圣殿自动刷新血量以便继续剑术演练', 1.6);
      }

      let brokePoise = false;
      if (e.state !== 'staggered' && e.state !== 'deflected' && e.state !== 'impaled' && poiseDmg > 0) {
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
        e.recoilTimer = hitstopF >= 7 ? 0.36 : 0.16;
        this.vfx.burstSparks(hitPoint, hitstopF >= 7 ? 28 : 14, colorHex, hitstopF >= 7 ? 9.2 : 6.2, 5.4, hitstopF >= 7 ? 1.15 : 0.85);
        if (brokePoise) {
          e.state = 'staggered';
          e.moveDef = null;
          e.staggerTimer = 3.2;
          this.player.deflectRiposteWindow = 3.2;
          this.feedback.callout('💥 破韧跪地 STAGGERED!', '按 R / J 发动两段式半剑贯穿致命反击！', 1.7);
        }
      });
    }

    // =========================================================================
    // 12. 黑铁重剑冠军骑士 AI 与 半剑格挡/45°斜剑偏斜/垫步翻滚 攻防结算
    // =========================================================================
    _forceEnemyMove(moveId) {
      const e = this.enemy;
      e.state = 'attack';
      e.moveDef = ENEMY_MOVES[moveId] || ENEMY_MOVES.cleave;
      e.moveFrame = 0;
      e.moveTime = 0;
      e.hitDealt = false;
      this._faceTowards(e, this.player.pos);
    }

    _updateEnemy(dt) {
      const e = this.enemy;
      const p = this.player;

      if (e.recoilTimer > 0) e.recoilTimer = Math.max(0, e.recoilTimer - dt);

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
        if (e.impaledTimer <= 0) e.state = 'idle';
        return;
      }

      if (e.state === 'deflected') {
        // 武器被 45° 偏斜荡飞、胸膛大开踉跄失衡态
        e.deflectedTimer -= dt;
        if (e.deflectedTimer <= 0 && !this.autoDemoActive) {
          e.state = 'idle';
          e.aiCooldown = 1.0;
        }
        return;
      }

      if (e.state === 'staggered') {
        e.staggerTimer -= dt;
        if (e.staggerTimer <= 0 && !this.autoDemoActive) {
          e.state = 'idle';
          e.poise = e.maxPoise;
          e.aiCooldown = 1.0;
        }
        return;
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
        }
        return;
      }

      // 空闲追踪（仅实战自由对决模式下主动进攻，动作检视台下待命配合喂招）
      const dist = e.pos.distanceTo(p.pos);
      const desired = Math.atan2(p.pos.x - e.pos.x, p.pos.z - e.pos.z);
      e.facing = lerpAngle(e.facing, desired, clamp(dt * 5.2, 0, 1));

      if (!this.autoDemoActive && !this.activeDemoScript && !this.inspectMode) {
        if (dist > 2.9) {
          e.pos.x += Math.sin(e.facing) * 2.4 * dt;
          e.pos.z += Math.cos(e.facing) * 2.4 * dt;
          e.walkCycle += dt * 5.6;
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
      if (e.moveFrame < def.startup) e._crackDone = false;

      if (dist > def.range) return;

      // 1) 优先判定：⑤ 45° 斜剑精准偏斜 Deflect（4f–15f 有效窗）
      if (p.state === 'deflect' && p.actionDef && p.actionFrame >= p.actionDef.specialStart && p.actionFrame <= p.actionDef.specialEnd) {
        e.hitDealt = true;
        e._crackDone = false;
        p.deflectRiposteWindow = 2.6;

        this.playerRig.sword.bladeMidAnchor.getWorldPosition(this._tmpMid);
        const clashPt = this._tmpMid.clone();

        // 6f 清脆偏斜顿帧 + 金白长束斜向刮擦火花 + 清越龙吟 + 零耗耐 + 巨额削韧 + 荡飞敌刃！
        this.feedback.requestHitstop(6);
        this.feedback.triggerEnemyRim(clashPt, 0xfff0a0);
        this.feedback.triggerFxLight(clashPt, 0xffe880, 5.6, 0.36);
        this.feedback.addTrauma(0.66, 2.2);
        this.audio.play('deflect');
        this.dmgPool.spawn(new THREE.Vector3(clashPt.x, clashPt.y + 0.35, clashPt.z), 'DEFLECT! 45° 偏斜荡刃', 'deflect', 0.92);

        const sparkJetDir = new THREE.Vector3(Math.cos(p.facing), 0.72, -Math.sin(p.facing)).normalize();
        this.feedback.queuePostHitstop(() => {
          this.vfx.burstSparks(clashPt, 36, 0xfff2a8, 12.2, 4.0, 0.95, sparkJetDir, 2.4);
          this.vfx.spawnRing(clashPt, 0xffe872, 3.8, 0.65, p.facing, 0.44);
          e.poise = Math.max(0, e.poise - 55);
          e.state = 'deflected';
          e.moveDef = null;
          e.deflectedTimer = 2.4;
          const kb = new THREE.Vector3().subVectors(e.pos, p.pos).setY(0).normalize();
          e.pos.addScaledVector(kb, 0.68);
          this._clampToArena(e.pos);
          this.feedback.callout('✨ 45° 斜剑偏斜成功 · 6f 龙吟荡刃！', '黑铁大剑被猛力荡飞胸膛大开 · 零耗耐 · 按 R 贯穿反击！', 1.75);
        });
        return;
      }

      // 2) 判定：④ 持续半剑横架格挡（左手 IK 抓握中段 Ricasso）
      if (p.state === 'block') {
        e.hitDealt = true;
        e._crackDone = false;
        p.stamina = Math.max(0, p.stamina - 16);
        const chip = Math.round(def.dmg * 0.15);
        p.hp = Math.max(120, p.hp - chip);
        p.hpTrailHold = 0.22;
        p.guardCounterWindow = 1.65;
        p.blockRecoilTimer = 0.26;

        const slideDir = new THREE.Vector3().subVectors(p.pos, e.pos).setY(0).normalize();
        p.blockSlideDir.copy(slideDir);

        this.playerRig.sword.bladeMidAnchor.getWorldPosition(this._tmpMid);
        const guardPt = this._tmpMid.clone();

        // 4f 沉厚格挡顿帧 + 低沉钢铁闷响 + 橙黄横向火花 + 顿帧首帧启动 0.45m 擦靴滑退！
        this.feedback.requestHitstop(4);
        this.feedback.triggerFxLight(guardPt, 0xff9a38, 3.8, 0.24);
        this.feedback.addTrauma(0.46, 0.8);
        this.audio.play('halfblock');
        this.dmgPool.spawn(new THREE.Vector3(guardPt.x, guardPt.y + 0.35, guardPt.z), `半剑格挡 -${chip} (免伤85%)`, 'block', 0.9);

        const sideJet = new THREE.Vector3(-Math.cos(p.facing), 0.25, Math.sin(p.facing)).normalize();
        this.feedback.queuePostHitstop(() => {
          p.blockSlideTimer = 0.24; // 约滑退 0.45m
          this.vfx.burstSparks(guardPt, 24, 0xffaa38, 8.6, 3.2, 0.95, sideJet, 1.8);
          this.vfx.spawnRing(guardPt, 0xffb347, 2.2, 0.3, p.facing, 0.32);
          this.feedback.callout('🛡️ 半剑横架格挡 · 4f 闷响滑退 0.45m！', '双靴擦出火花白烟 · 按 K 爆发 360° 防御反击！', 1.55);
        });
        return;
      }

      // 3) 判定：③ 垫步 11f / 团身翻滚 13f 无敌帧闪避
      if ((p.state === 'quickstep' || p.state === 'roll') && p.actionDef) {
        if (p.actionFrame >= p.actionDef.specialStart && p.actionFrame <= p.actionDef.specialEnd) {
          if (!p.dodgedThisUse) {
            p.dodgedThisUse = true;
            e.hitDealt = true;
            const pt = new THREE.Vector3(p.pos.x, 1.55, p.pos.z);
            const tag = p.state === 'quickstep' ? 'PERFECT QUICKSTEP · 11f' : 'PERFECT ROLL · 13f';
            this.dmgPool.spawn(pt, tag, 'dodge', 0.9);
            this.vfx.spawnRing(new THREE.Vector3(p.pos.x, 0.72, p.pos.z), 0x80eeff, 2.1, Math.PI / 2, 0, 0.32);
            this.audio.play('dodge');
            this.feedback.callout(
              p.state === 'quickstep' ? '💨 11f 垫步侧滑极限闪避！' : '💨 13f 团身斜滚极限闪避！',
              '残影无伤避开黑铁重剑判定',
              1.15
            );
          }
          return;
        }
      }

      if (p.state === 'riposte') return;

      // 4) 命中主角（检测 ② 蓄力过顶重劈 8f–24f 金色霸体窗）
      e.hitDealt = true;
      e._crackDone = false;
      const inArmor = p.state === 'attack'
        && p.actionDef
        && p.actionDef.specialKind === 'armor'
        && p.actionFrame >= p.actionDef.specialStart
        && p.actionFrame <= p.actionDef.specialEnd;

      const finalDmg = inArmor ? Math.round(def.dmg * 0.45) : def.dmg;
      p.hp = Math.max(100, p.hp - finalDmg);
      p.hpTrailHold = 0.25;
      if (p.hp <= 110) p.hp = p.maxHp;

      const hitPt = new THREE.Vector3(p.pos.x, 1.3, p.pos.z);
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
      const minDist = 1.55;
      if (dist < minDist && dist > 0.001) {
        const push = (minDist - dist) * 0.5;
        this.player.pos.x += (dx / dist) * push;
        this.player.pos.z += (dz / dist) * push;
        this.enemy.pos.x -= (dx / dist) * push * 0.5;
        this.enemy.pos.z -= (dz / dist) * push * 0.5;
      }
    }

    // =========================================================================
    // 13. 18 关节双骑士姿态编排 + 实时左手 2-Bone IK 锁定
    // =========================================================================
    _applyVomTagIdle(rig, t, walkCycle, isMoving) {
      // 标准中世纪 Vom Tag 战斗高架：左脚弓步前踏、双膝微屈、双手大剑斜架右肩！
      const breath = Math.sin(t * 2.8) * 0.015;
      rig.pelvis.position.set(0, 0.84 + breath, 0);
      rig.pelvis.rotation.set(0.05, -0.22, 0);
      rig.waist.rotation.set(0.06, -0.14, 0);
      rig.chest.rotation.set(0.08, -0.16, 0);
      rig.neck.rotation.set(-0.06, 0.25, 0);
      rig.head.rotation.set(0, 0.24, 0);

      if (isMoving) {
        const g = Math.sin(walkCycle);
        setLegPose(rig.legL, -0.28 + g * 0.45, 0.44 + Math.max(0, -g) * 0.35, -0.06);
        setLegPose(rig.legR, -0.18 - g * 0.45, 0.44 + Math.max(0, g) * 0.35, 0.06);
      } else {
        // 真实弓步屈膝，绝非木棍直腿！
        setLegPose(rig.legL, -0.44, 0.56, -0.07);
        setLegPose(rig.legR, 0.32, 0.42, 0.08);
      }

      // 右手持大剑高举斜架右肩（Vom Tag 战斗高架：剑尖斜指右上方，配重球垂于胸前供左手 2-Bone IK 紧握！）
      rig.armR.upperArm.rotation.set(-1.12 + breath * 1.4, -0.25, -0.42);
      rig.armR.forearm.rotation.set(-1.02, 0.12, 0.1);
      rig.armR.gauntlet.rotation.set(0, 0, 0);
      rig.swordMount.rotation.set(1.76, 0.12, -0.34);

      rig.capeUpper.rotation.x = 0.22 + (isMoving ? 0.34 : 0) + Math.sin(t * 3.8) * 0.05;
      rig.capeLower.rotation.x = 0.18 + Math.cos(t * 4.4) * 0.06;
    }

    _updateRigs(dt) {
      const t = this.feedback.simTime;
      const p = this.player;
      const pr = this.playerRig;
      const e = this.enemy;
      const er = this.enemyRig;

      // ---------- A. 主角 18 关节银钢骑士 ----------
      pr.root.position.copy(p.pos);
      pr.root.rotation.y = p.facing;
      const pMoving = p.state === 'idle' && (this.keys.w || this.keys.a || this.keys.s || this.keys.d);
      this._applyVomTagIdle(pr, t, p.walkCycle, pMoving);
      pr.hyperArmorMesh.material.opacity = 0;
      pr.footRing.material.color.setHex(0x5ce1e6);
      pr.footRing.material.opacity = 0.42;

      let recordPlayerTrail = false;
      let trailColor = p.enchant === 'fire' ? 0xff7c2c : p.enchant === 'ice' ? 0x62ecff : 0xf4d47c;

      if (p.state === 'block') {
        // ④ 持续半剑横架格挡（双膝深蹲沉重心、剑刃斜指左上方护胸、左手 IK 紧扣剑身中段 Ricasso！）
        const rec = p.blockRecoilTimer > 0 ? Math.sin((p.blockRecoilTimer / 0.26) * Math.PI) : 0;
        pr.pelvis.position.set(0, 0.72 - rec * 0.05, 0);
        pr.pelvis.rotation.set(0.14 - rec * 0.16, -0.22, 0);
        pr.waist.rotation.set(0.12 - rec * 0.14, 0.14, 0);
        pr.chest.rotation.set(0.1 - rec * 0.15, 0.2, 0);
        pr.neck.rotation.set(-0.12, -0.08, 0);
        pr.head.rotation.set(0, -0.05, 0);
        setLegPose(pr.legL, -0.78, 1.05, -0.14);
        setLegPose(pr.legR, 0.46, 0.72, 0.14);
        pr.armR.upperArm.rotation.set(-0.88 - rec * 0.22, 0.25, -0.28);
        pr.armR.forearm.rotation.set(-0.92 - rec * 0.28, 0.1, 0);
        pr.swordMount.rotation.set(2.05, 0.1, 0.72); // netX≈+0.25 剑刃斜上护胸，左手 IK 清晰紧握中段 Ricasso！
        pr.capeUpper.rotation.x = 0.45 + rec * 0.4;
        pr.footRing.material.color.setHex(0xffb44c);
        pr.footRing.material.opacity = 0.75;
      } else if (p.state === 'quickstep') {
        // ③A 垫步侧滑：猛压骨盆屈膝侧滑、上身伏低双手斜拖大剑护肋
        const f = p.actionFrame;
        const dive = f < 14 ? Math.sin(clamp(f / 14, 0, 1) * Math.PI) : 0;
        pr.pelvis.position.set(0, 0.62 - dive * 0.08, 0);
        pr.pelvis.rotation.set(0.28, -0.35, 0.22 * dive);
        pr.waist.rotation.set(0.24, -0.18, 0.12);
        pr.chest.rotation.set(0.22, -0.2, 0.08);
        setLegPose(pr.legL, -0.88, 1.24, -0.22);
        setLegPose(pr.legR, 0.56, 0.88, 0.22);
        pr.armR.upperArm.rotation.set(-0.52, -0.45, -0.38);
        pr.armR.forearm.rotation.set(-0.78, 0, 0);
        pr.swordMount.rotation.set(1.65, 0.2, -0.85);
        pr.capeUpper.rotation.x = 0.95;
        pr.footRing.material.color.setHex(0x88f2ff);
        pr.footRing.material.opacity = 0.88;
      } else if (p.state === 'roll') {
        // ③B 团身斜肩翻滚（绝非木板空翻！pelvis.y 贴低至 0.38，深度屈膝收颌沿肩背斜滚，再单膝撑地起身）
        const f = p.actionFrame;
        if (f < 4) {
          const w = f / 4;
          pr.pelvis.position.set(0, lerp(0.84, 0.44, w), 0);
          pr.pelvis.rotation.set(lerp(0.1, 0.78, w), 0, 0.18 * w);
          pr.waist.rotation.set(0.35 * w, 0, 0);
          pr.chest.rotation.set(0.38 * w, 0, 0);
          pr.neck.rotation.set(0.5 * w, 0, 0);
          setLegPose(pr.legL, -1.15 * w, 1.65 * w, -0.1);
          setLegPose(pr.legR, -0.95 * w, 1.45 * w, 0.1);
        } else if (f <= 18) {
          const u = (f - 4) / 14;
          pr.pelvis.position.set(0, 0.38 + Math.sin(u * Math.PI) * 0.12, 0);
          pr.pelvis.rotation.set(0.78 + u * (Math.PI * 2 - 0.78), 0, 0.36 * Math.sin(u * Math.PI));
          pr.waist.rotation.set(0.42, 0, 0);
          pr.chest.rotation.set(0.46, 0, 0);
          pr.neck.rotation.set(0.55, 0, 0);
          setLegPose(pr.legL, -1.38, 1.98, -0.08);
          setLegPose(pr.legR, -1.28, 1.92, 0.08);
          pr.armR.upperArm.rotation.set(-0.95, 0.35, -0.25);
          pr.armR.forearm.rotation.set(-1.25, 0, 0);
          pr.swordMount.rotation.set(1.65, 0.1, -0.55);
        } else {
          const r = clamp((f - 18) / 10, 0, 1);
          pr.pelvis.position.set(0, lerp(0.48, 0.84, easeOutCubic(r)), 0);
          pr.pelvis.rotation.set(lerp(0.38, 0.05, r), lerp(0, -0.22, r), 0);
          pr.waist.rotation.set(lerp(0.28, 0.06, r), 0, 0);
          pr.chest.rotation.set(lerp(0.24, 0.08, r), 0, 0);
          setLegPose(pr.legL, lerp(-1.12, -0.44, r), lerp(1.52, 0.56, r), -0.08);
          setLegPose(pr.legR, lerp(0.18, 0.32, r), lerp(1.42, 0.42, r), 0.08);
        }
        pr.capeUpper.rotation.x = 1.05;
        pr.footRing.material.color.setHex(0x7eeeff);
        pr.footRing.material.opacity = 0.88;
      } else if (p.state === 'deflect') {
        // ⑤ 45° 斜剑精准偏斜：不退反进前踏拧腰翻腕，剑刃 45° 斜上迎撞并将敌剑向外荡开！
        const def = p.actionDef;
        const f = p.actionFrame;
        const inWin = f >= def.specialStart && f <= def.specialEnd;
        const k = f < def.startup ? f / def.startup : inWin ? 1 : Math.max(0, 1 - (f - def.specialEnd) / def.recovery);
        pr.pelvis.position.set(0, lerp(0.84, 0.78, k), 0);
        pr.pelvis.rotation.set(0.12 * k, lerp(-0.22, 0.38, k), 0);
        pr.waist.rotation.set(0.08, lerp(-0.14, 0.32, k), 0);
        pr.chest.rotation.set(0.06, lerp(-0.16, 0.42, k), -0.08 * k);
        setLegPose(pr.legL, lerp(-0.44, -0.78, k), lerp(0.56, 0.94, k), -0.1);
        setLegPose(pr.legR, lerp(0.32, 0.56, k), lerp(0.42, 0.46, k), 0.1);
        pr.armR.upperArm.rotation.set(lerp(-1.12, -1.18, k), lerp(-0.25, 0.45, k), lerp(-0.42, 0.32, k));
        pr.armR.forearm.rotation.set(lerp(-1.02, -0.52, k), 0, 0);
        pr.swordMount.rotation.set(lerp(1.76, 2.38, k), 0.18, lerp(-0.34, 0.76, k)); // 剑刃斜上前方 45° 荡开敌刃！
        pr.footRing.material.color.setHex(inWin ? 0xffe872 : 0x5ce1e6);
        pr.footRing.material.opacity = inWin ? 0.92 : 0.42;
        if (inWin) {
          recordPlayerTrail = true;
          trailColor = 0xfff0a0;
        }
      } else if (p.state === 'attack' && p.actionDef) {
        const def = p.actionDef;
        const f = p.actionFrame;
        const sP = clamp(f / def.startup, 0, 1);
        const aP = clamp((f - def.startup) / def.active, 0, 1);
        const rP = clamp((f - def.startup - def.active) / def.recovery, 0, 1);

        if (def.id === 'zornhau') {
          // I式 右肩斜劈：髋腰先右拧高举蓄势 → 左脚踏步鞭打 45° 向前斜劈至左膝侧
          if (f < def.startup) {
            const w = easeOutCubic(sP);
            pr.pelvis.position.set(0, lerp(0.84, 0.79, w), 0);
            pr.pelvis.rotation.set(0.08, lerp(-0.22, -0.58, w), 0);
            pr.waist.rotation.set(-0.08 * w, -0.35 * w, 0);
            pr.chest.rotation.set(-0.14 * w, -0.42 * w, 0);
            setLegPose(pr.legL, -0.48, 0.64, -0.08);
            setLegPose(pr.legR, 0.42, 0.52, 0.1);
            pr.armR.upperArm.rotation.set(lerp(-1.12, -2.18, w), -0.38, -0.48);
            pr.armR.forearm.rotation.set(-0.72, 0, 0);
            pr.swordMount.rotation.set(lerp(1.76, 2.25, w), 0.12, -0.45);
          } else if (f <= def.startup + def.active) {
            const sw = easeOutCubic(aP);
            pr.pelvis.position.set(0, lerp(0.79, 0.73, sw), 0);
            pr.pelvis.rotation.set(0.18, lerp(-0.58, 0.56, sw), 0);
            pr.waist.rotation.set(0.16, lerp(-0.35, 0.42, sw), 0);
            pr.chest.rotation.set(0.22, lerp(-0.42, 0.52, sw), 0);
            setLegPose(pr.legL, lerp(-0.48, -0.82, sw), lerp(0.64, 0.96, sw), -0.1);
            setLegPose(pr.legR, lerp(0.42, 0.62, sw), 0.36, 0.1);
            pr.armR.upperArm.rotation.set(lerp(-2.18, -0.48, sw), lerp(-0.38, 0.68, sw), lerp(-0.48, 0.35, sw));
            pr.armR.forearm.rotation.set(lerp(-0.72, -0.25, sw), 0, 0);
            pr.swordMount.rotation.set(lerp(2.25, 2.75, sw), 0.12, lerp(-0.45, 0.52, sw));
            recordPlayerTrail = true;
          } else {
            pr.pelvis.position.set(0, lerp(0.73, 0.84, rP), 0);
            pr.pelvis.rotation.set(lerp(0.18, 0.05, rP), lerp(0.56, -0.22, rP), 0);
            pr.waist.rotation.set(lerp(0.16, 0.06, rP), lerp(0.42, -0.14, rP), 0);
            pr.chest.rotation.set(lerp(0.22, 0.08, rP), lerp(0.52, -0.16, rP), 0);
            setLegPose(pr.legL, lerp(-0.82, -0.44, rP), lerp(0.96, 0.56, rP), -0.08);
            setLegPose(pr.legR, lerp(0.62, 0.32, rP), lerp(0.36, 0.42, rP), 0.08);
            pr.armR.upperArm.rotation.set(lerp(-0.48, -1.12, rP), lerp(0.68, -0.25, rP), lerp(0.35, -0.42, rP));
            pr.armR.forearm.rotation.set(lerp(-0.25, -1.02, rP), 0, 0);
            pr.swordMount.rotation.set(lerp(2.75, 1.76, rP), 0.12, lerp(0.52, -0.34, rP));
          }
        } else if (def.id === 'unterhau') {
          // II式 回身逆撩：左下蓄沉 → 右上爆发挑斩
          if (f < def.startup) {
            const w = easeOutCubic(sP);
            pr.pelvis.position.set(0, lerp(0.78, 0.7, w), 0);
            pr.pelvis.rotation.set(0.2, lerp(0.35, 0.65, w), 0);
            pr.waist.rotation.set(0.18, 0.38 * w, 0);
            pr.chest.rotation.set(0.22, 0.44 * w, 0);
            setLegPose(pr.legL, -0.82, 1.04, -0.1);
            setLegPose(pr.legR, 0.54, 0.62, 0.1);
            pr.armR.upperArm.rotation.set(-0.38, 0.72, 0.36);
            pr.armR.forearm.rotation.set(-0.35, 0, 0);
            pr.swordMount.rotation.set(2.85, 0.1, 0.58);
          } else if (f <= def.startup + def.active) {
            const sw = easeOutCubic(aP);
            pr.pelvis.position.set(0, lerp(0.7, 0.86, sw), 0);
            pr.pelvis.rotation.set(lerp(0.2, -0.05, sw), lerp(0.65, -0.58, sw), 0);
            pr.waist.rotation.set(lerp(0.18, -0.1, sw), lerp(0.38, -0.38, sw), 0);
            pr.chest.rotation.set(lerp(0.22, -0.14, sw), lerp(0.44, -0.45, sw), 0);
            setLegPose(pr.legL, lerp(-0.82, -0.36, sw), lerp(1.04, 0.42, sw), -0.08);
            setLegPose(pr.legR, lerp(0.54, 0.36, sw), lerp(0.62, 0.38, sw), 0.08);
            pr.armR.upperArm.rotation.set(lerp(-0.38, -1.92, sw), lerp(0.72, -0.48, sw), lerp(0.36, -0.42, sw));
            pr.armR.forearm.rotation.set(-0.58, 0, 0);
            pr.swordMount.rotation.set(lerp(2.85, 2.05, sw), 0.12, lerp(0.58, -0.48, sw));
            recordPlayerTrail = true;
          } else {
            pr.pelvis.position.set(0, lerp(0.86, 0.84, rP), 0);
            pr.pelvis.rotation.set(0.05, lerp(-0.58, -0.22, rP), 0);
            pr.waist.rotation.set(0.06, lerp(-0.38, -0.14, rP), 0);
            pr.chest.rotation.set(0.08, lerp(-0.45, -0.16, rP), 0);
            pr.armR.upperArm.rotation.set(lerp(-1.92, -1.12, rP), lerp(-0.48, -0.25, rP), -0.42);
            pr.armR.forearm.rotation.set(lerp(-0.58, -1.02, rP), 0, 0);
            pr.swordMount.rotation.set(lerp(2.05, 1.76, rP), 0.12, lerp(-0.48, -0.34, rP));
          }
        } else if (def.id === 'wechselhau') {
          // III式 踏步重横扫：水平横斩前锋扫平胸口
          if (f < def.startup) {
            const w = easeOutCubic(sP);
            pr.pelvis.position.set(0, lerp(0.84, 0.76, w), 0);
            pr.pelvis.rotation.set(0.12, lerp(-0.22, -0.82, w), 0);
            pr.waist.rotation.set(0.08, -0.45 * w, 0);
            pr.chest.rotation.set(0.1, -0.52 * w, 0);
            setLegPose(pr.legL, -0.68, 0.82, -0.1);
            setLegPose(pr.legR, 0.48, 0.56, 0.1);
            pr.armR.upperArm.rotation.set(-1.05, -0.72, -0.52);
            pr.armR.forearm.rotation.set(-0.48, 0, 0);
            pr.swordMount.rotation.set(2.92, 0.1, -1.18);
          } else if (f <= def.startup + def.active) {
            const sw = easeOutCubic(aP);
            pr.pelvis.position.set(0, 0.74, 0);
            pr.pelvis.rotation.set(0.16, lerp(-0.82, 0.85, sw), 0);
            pr.waist.rotation.set(0.12, lerp(-0.45, 0.52, sw), 0);
            pr.chest.rotation.set(0.14, lerp(-0.52, 0.62, sw), 0);
            setLegPose(pr.legL, -0.86, 1.02, -0.12);
            setLegPose(pr.legR, 0.62, 0.42, 0.12);
            pr.armR.upperArm.rotation.set(-1.05, lerp(-0.72, 0.86, sw), lerp(-0.52, 0.48, sw));
            pr.armR.forearm.rotation.set(-0.22, 0, 0);
            pr.swordMount.rotation.set(2.85, 0.1, lerp(-1.18, 1.08, sw));
            recordPlayerTrail = true;
            trailColor = 0xffc656;
          } else {
            pr.pelvis.position.set(0, lerp(0.74, 0.84, rP), 0);
            pr.pelvis.rotation.set(0.06, lerp(0.85, -0.22, rP), 0);
            pr.waist.rotation.set(0.06, lerp(0.52, -0.14, rP), 0);
            pr.chest.rotation.set(0.08, lerp(0.62, -0.16, rP), 0);
            setLegPose(pr.legL, lerp(-0.86, -0.44, rP), lerp(1.02, 0.56, rP), -0.08);
            setLegPose(pr.legR, lerp(0.62, 0.32, rP), 0.42, 0.08);
            pr.armR.upperArm.rotation.set(lerp(-1.05, -1.12, rP), lerp(0.86, -0.25, rP), lerp(0.48, -0.42, rP));
            pr.armR.forearm.rotation.set(lerp(-0.22, -1.02, rP), 0, 0);
            pr.swordMount.rotation.set(lerp(2.85, 1.76, rP), 0.12, lerp(1.08, -0.34, rP));
          }
        } else if (def.id === 'overhead') {
          // ② 蓄力过顶重劈（8–24f 金色霸体满弓高举过顶 → 跃步竖劈裂石 → 双手从石缝拔剑回架）
          if (f >= def.specialStart && f <= def.specialEnd) {
            pr.hyperArmorMesh.material.opacity = 0.4 + Math.sin(t * 28) * 0.08;
            pr.hyperArmorMesh.rotation.y = t * 4.5;
          }
          if (f < def.startup) {
            const w = easeOutCubic(sP);
            pr.pelvis.position.set(0, lerp(0.84, 0.78, w), 0);
            pr.pelvis.rotation.set(lerp(0.05, -0.14, w), 0, 0);
            pr.waist.rotation.set(-0.18 * w, 0, 0);
            pr.chest.rotation.set(-0.24 * w, 0, 0);
            setLegPose(pr.legL, -0.58, 0.76, -0.1);
            setLegPose(pr.legR, 0.44, 0.56, 0.1);
            pr.armR.upperArm.rotation.set(lerp(-1.12, -2.55, w), 0, -0.14);
            pr.armR.forearm.rotation.set(-0.55, 0, 0);
            pr.swordMount.rotation.set(lerp(1.76, 2.38, w), 0, 0); // 双手高举大剑过顶后仰成满弓！
          } else if (f <= def.startup + def.active) {
            const sw = easeOutCubic(aP);
            pr.pelvis.position.set(0, lerp(0.96, 0.66, sw), 0);
            pr.pelvis.rotation.set(lerp(-0.14, 0.34, sw), 0, 0);
            pr.waist.rotation.set(lerp(-0.18, 0.26, sw), 0, 0);
            pr.chest.rotation.set(lerp(-0.24, 0.32, sw), 0, 0);
            setLegPose(pr.legL, lerp(-0.58, -0.96, sw), lerp(0.76, 1.18, sw), -0.12);
            setLegPose(pr.legR, lerp(0.44, 0.68, sw), 0.44, 0.12);
            pr.armR.upperArm.rotation.set(lerp(-2.55, -0.55, sw), 0, 0);
            pr.armR.forearm.rotation.set(-0.22, 0, 0);
            pr.swordMount.rotation.set(lerp(2.38, 2.98, sw), 0, 0); // 猛劈入石板！
            recordPlayerTrail = true;
            trailColor = 0xffae38;
          } else {
            const tug = rP < 0.45 ? Math.sin((rP / 0.45) * Math.PI) * 0.14 : 0;
            const rec = clamp((rP - 0.35) / 0.65, 0, 1);
            pr.pelvis.position.set(0, lerp(0.66, 0.84, easeInOutQuad(rec)), 0);
            pr.pelvis.rotation.set(lerp(0.34 - tug, 0.05, rec), lerp(0, -0.22, rec), 0);
            pr.waist.rotation.set(lerp(0.26 - tug, 0.06, rec), 0, 0);
            pr.chest.rotation.set(lerp(0.32 - tug * 1.4, 0.08, rec), 0, 0);
            setLegPose(pr.legL, lerp(-0.96, -0.44, rec), lerp(1.18, 0.56, rec), -0.1);
            setLegPose(pr.legR, lerp(0.68, 0.32, rec), 0.44, 0.1);
            pr.armR.upperArm.rotation.set(lerp(-0.55 - tug * 1.3, -1.12, rec), lerp(0, -0.25, rec), lerp(0, -0.42, rec));
            pr.armR.forearm.rotation.set(lerp(-0.22, -1.02, rec), 0, 0);
            pr.swordMount.rotation.set(lerp(2.98, 1.76, rec), 0.12 * rec, -0.34 * rec);
          }
        } else if (def.id === 'guard_counter') {
          // ⑥ 360° 满月回旋防御反击
          if (f < def.startup) {
            const w = easeOutCubic(sP);
            pr.pelvis.position.set(0, 0.72, 0);
            pr.pelvis.rotation.set(0.16, -0.85 * w, 0);
            pr.chest.rotation.set(0.14, -0.55 * w, 0);
            setLegPose(pr.legL, -0.84, 1.04, -0.12);
            setLegPose(pr.legR, 0.56, 0.62, 0.12);
            pr.armR.upperArm.rotation.set(-1.02, -0.68, -0.55);
            pr.armR.forearm.rotation.set(-0.32, 0, 0);
            pr.swordMount.rotation.set(2.85, 0, -1.12);
          } else if (f <= def.startup + def.active) {
            const sw = easeOutCubic(aP);
            pr.pelvis.position.set(0, 0.76, 0);
            pr.pelvis.rotation.set(0.14, -0.85 + sw * Math.PI * 2, 0);
            pr.waist.rotation.set(0.12, 0.35, 0);
            pr.chest.rotation.set(0.16, 0.42, 0);
            setLegPose(pr.legL, -0.78, 0.92, -0.12);
            setLegPose(pr.legR, 0.58, 0.52, 0.12);
            pr.armR.upperArm.rotation.set(-1.05, 0.35, 0.32);
            pr.armR.forearm.rotation.set(-0.18, 0, 0);
            pr.swordMount.rotation.set(2.82, 0, 1.12);
            pr.capeUpper.rotation.x = 0.95;
            recordPlayerTrail = true;
            trailColor = 0xff7e32;
          } else {
            pr.pelvis.position.set(0, lerp(0.76, 0.84, rP), 0);
            pr.pelvis.rotation.set(0.08, lerp(0.55, -0.22, rP), 0);
            pr.armR.upperArm.rotation.set(lerp(-1.05, -1.12, rP), lerp(0.35, -0.25, rP), lerp(0.32, -0.42, rP));
            pr.armR.forearm.rotation.set(lerp(-0.18, -1.02, rP), 0, 0);
            pr.swordMount.rotation.set(lerp(2.82, 1.76, rP), 0.12, lerp(1.12, -0.34, rP));
          }
        }
      } else if (p.state === 'riposte') {
        // ⑦ 两段式半剑贯穿反击（① 左手扶 Ricasso 水平直刺贯穿胸甲 -> ② 右脚前蹬双手猛力横拔大剑旋斩而出！）
        const f = p.actionFrame;
        if (f < 14) {
          const w = easeOutCubic(f / 14);
          pr.pelvis.position.set(0, lerp(0.84, 0.72, w), 0);
          pr.pelvis.rotation.set(0.2 * w, lerp(-0.22, 0.22, w), 0);
          pr.waist.rotation.set(0.16 * w, 0.2 * w, 0);
          pr.chest.rotation.set(0.22 * w, 0.22 * w, 0);
          setLegPose(pr.legL, -0.92 * w - 0.2, 1.1 * w + 0.2, -0.1);
          setLegPose(pr.legR, 0.65 * w, 0.42, 0.1);
          // 精准水平平刺：netX = -0.82 - 0.35 + 2.74 = +1.57 rad (正前方 90° 直刺入胸甲！)
          pr.armR.upperArm.rotation.set(-0.82, 0.12, -0.12);
          pr.armR.forearm.rotation.set(-0.35, 0, 0);
          pr.swordMount.rotation.set(2.74, 0, 0);
          recordPlayerTrail = f > 7;
          trailColor = 0xffc852;
        } else if (f < 34) {
          pr.pelvis.position.set(0, 0.7, 0);
          pr.pelvis.rotation.set(0.24, 0.25, 0);
          pr.waist.rotation.set(0.2, 0.22, 0);
          pr.chest.rotation.set(0.26, 0.24, 0);
          setLegPose(pr.legL, -1.04, 1.2, -0.1);
          setLegPose(pr.legR, 0.72, 0.38, 0.1);
          pr.armR.upperArm.rotation.set(-0.92, 0.1, -0.08);
          pr.armR.forearm.rotation.set(-0.22, 0, 0);
          pr.swordMount.rotation.set(2.71, 0, 0);
        } else if (f < 46) {
          const u = easeOutCubic((f - 34) / 12);
          pr.pelvis.position.set(0, lerp(0.7, 0.82, u), 0);
          pr.pelvis.rotation.set(lerp(0.24, -0.05, u), lerp(0.25, -0.95, u), 0);
          pr.waist.rotation.set(0.05, lerp(0.22, -0.52, u), 0);
          pr.chest.rotation.set(0.08, lerp(0.24, -0.58, u), 0);
          setLegPose(pr.legL, lerp(-1.04, -0.55, u), 0.72, -0.1);
          setLegPose(pr.legR, lerp(-0.68, 0.35, u), lerp(0.95, 0.45, u), 0.1);
          pr.armR.upperArm.rotation.set(-1.05, lerp(0.1, -0.92, u), lerp(-0.08, -0.62, u));
          pr.armR.forearm.rotation.set(-0.22, 0, 0);
          pr.swordMount.rotation.set(2.8, 0, lerp(0, -1.25, u));
          pr.capeUpper.rotation.x = 0.92;
          recordPlayerTrail = true;
          trailColor = 0xff6232;
        } else {
          const rec = clamp((f - 46) / 20, 0, 1);
          pr.pelvis.position.set(0, lerp(0.82, 0.84, rec), 0);
          pr.pelvis.rotation.set(0.06, lerp(-0.95, -0.22, rec), 0);
          pr.armR.upperArm.rotation.set(lerp(-1.05, -1.12, rec), lerp(-0.92, -0.25, rec), lerp(-0.62, -0.42, rec));
          pr.armR.forearm.rotation.set(lerp(-0.22, -1.02, rec), 0, 0);
          pr.swordMount.rotation.set(lerp(2.8, 1.76, rec), 0.12 * rec, lerp(-1.25, -0.34, rec));
        }
      }

      // 执行主角左手实时 2-Bone 解析 IK（每帧锁死配重球或 Ricasso！）
      solveLeftArmTwoBoneIK(pr, p.ricassoBlend);

      if (recordPlayerTrail) {
        pr.sword.bladeBaseAnchor.getWorldPosition(this._tmpBase);
        pr.sword.bladeTipAnchor.getWorldPosition(this._tmpTip);
        this.playerRibbon.push(this._tmpBase, this._tmpTip, trailColor);
      } else if (dt > 0) {
        this.playerRibbon.decay();
      }

      // ---------- B. 对手 18 关节黑铁重剑冠军骑士 ----------
      er.root.position.copy(e.pos);
      er.root.rotation.y = e.facing;
      this._applyVomTagIdle(er, t + 1.1, e.walkCycle, e.state === 'idle' && e.walkCycle > 0 && !this.inspectMode && !this.autoDemoActive);
      er.starMat.opacity = 0;
      er.riposteHalo.material.opacity = 0;

      let recordEnemyTrail = false;
      let enemyUseLeftIK = true;

      const recoil = e.recoilTimer > 0 ? Math.sin((e.recoilTimer / 0.36) * Math.PI) * 0.32 : 0;
      if (recoil > 0) {
        er.chest.rotation.x -= recoil;
        er.head.rotation.x -= recoil * 0.5;
      }

      if (e.state === 'impaled') {
        // 被半剑贯穿胸甲：挺胸后仰双手失力下垂
        er.pelvis.position.set(0, 0.8, 0);
        er.waist.rotation.set(-0.24, 0, 0);
        er.chest.rotation.set(-0.34, 0.12, 0);
        er.head.rotation.set(-0.42, 0, 0);
        setLegPose(er.legL, -0.52, 0.72, -0.1);
        setLegPose(er.legR, 0.48, 0.56, 0.1);
        er.armR.upperArm.rotation.set(0.25, -0.65, -0.85);
        er.armR.forearm.rotation.set(-0.25, 0, 0);
        er.swordMount.rotation.set(0.8, 0, -0.5);
        er.armL.upperArm.rotation.set(0.22, 0.55, 0.78);
        er.armL.forearm.rotation.set(-0.35, 0, 0);
        enemyUseLeftIK = false;
      } else if (e.state === 'deflected') {
        // ⑤ 专属「武器被 45° 偏斜荡飞、胸膛大开踉跄失衡」动画！
        const sway = Math.sin(t * 9.0) * 0.08;
        er.pelvis.position.set(0, 0.78, 0);
        er.pelvis.rotation.set(-0.12, -0.68, sway);
        er.waist.rotation.set(-0.16, -0.45, 0);
        er.chest.rotation.set(-0.22, -0.52, sway);
        er.head.rotation.set(-0.25, 0.45, 0);
        setLegPose(er.legL, -0.68, 0.86, -0.14);
        setLegPose(er.legR, 0.52, 0.66, 0.14);
        // 黑铁重剑被猛力荡甩至最右侧外张，胸膛门户大开！
        er.armR.upperArm.rotation.set(-0.75, -1.25, -1.18);
        er.armR.forearm.rotation.set(-0.18, 0, 0);
        er.swordMount.rotation.set(0.45, 0, -0.95);
        er.armL.upperArm.rotation.set(-0.42, 0.75, 0.92);
        er.armL.forearm.rotation.set(-0.55, 0, 0);
        enemyUseLeftIK = false;
        er.riposteHalo.material.opacity = 0.78 + Math.sin(t * 16) * 0.2;
        er.riposteHalo.scale.setScalar(1.0 + Math.sin(t * 14) * 0.12);
      } else if (e.state === 'staggered') {
        // 破韧单膝跪地垂首露破绽
        er.pelvis.position.set(0, 0.52, 0);
        er.pelvis.rotation.set(0.32, 0, 0);
        er.chest.rotation.set(0.38, 0, 0);
        er.head.rotation.set(0.42, 0, 0);
        setLegPose(er.legL, -1.08, 1.48, -0.12);
        setLegPose(er.legR, 0.22, 1.56, 0.12);
        er.armR.upperArm.rotation.set(-0.35, -0.35, -0.55);
        er.armR.forearm.rotation.set(-0.45, 0, 0);
        er.swordMount.rotation.set(1.25, 0, -0.4);
        er.riposteHalo.material.opacity = 0.78 + Math.sin(t * 16) * 0.2;
      } else if (e.state === 'attack' && e.moveDef) {
        const def = e.moveDef;
        const f = e.moveFrame;
        const sP = clamp(f / def.startup, 0, 1);
        const aP = clamp((f - def.startup) / def.active, 0, 1);
        const rP = clamp((f - def.startup - def.active) / def.recovery, 0, 1);

        if (def.danger && f < def.startup) {
          er.starMat.opacity = 0.68 + Math.sin(t * 32) * 0.32;
          er.dangerStar.rotation.z = t * 6;
        }

        if (def.id === 'overhead') {
          if (f < def.startup) {
            const w = easeOutCubic(sP);
            er.pelvis.position.set(0, lerp(0.84, 0.78, w), 0);
            er.chest.rotation.set(-0.28 * w, 0, 0);
            setLegPose(er.legL, -0.55, 0.72, -0.08);
            setLegPose(er.legR, 0.44, 0.54, 0.08);
            er.armR.upperArm.rotation.set(lerp(-1.12, -2.52, w), 0, -0.14);
            er.armR.forearm.rotation.set(-0.5, 0, 0);
            er.swordMount.rotation.set(lerp(1.76, 2.38, w), 0, 0);
          } else if (f <= def.startup + def.active) {
            const sw = easeOutCubic(aP);
            er.pelvis.position.set(0, lerp(0.92, 0.68, sw), 0);
            er.chest.rotation.set(lerp(-0.28, 0.36, sw), 0, 0);
            setLegPose(er.legL, -0.92, 1.12, -0.1);
            setLegPose(er.legR, 0.62, 0.45, 0.1);
            er.armR.upperArm.rotation.set(lerp(-2.52, -0.52, sw), 0, 0);
            er.armR.forearm.rotation.set(-0.22, 0, 0);
            er.swordMount.rotation.set(lerp(2.38, 2.95, sw), 0, 0);
            recordEnemyTrail = true;
          } else {
            er.pelvis.position.set(0, lerp(0.68, 0.84, rP), 0);
            er.chest.rotation.set(lerp(0.36, 0.08, rP), 0, 0);
            er.armR.upperArm.rotation.set(lerp(-0.52, -1.12, rP), 0, -0.42 * rP);
            er.armR.forearm.rotation.set(lerp(-0.22, -1.02, rP), 0, 0);
            er.swordMount.rotation.set(lerp(2.95, 1.76, rP), 0, -0.34 * rP);
          }
        } else {
          // 黑铁大剑斜劈 / 横扫
          if (f < def.startup) {
            const w = easeOutCubic(sP);
            er.pelvis.rotation.set(0.1, -0.78 * w, 0);
            er.chest.rotation.set(0.08, -0.52 * w, 0);
            setLegPose(er.legL, -0.62, 0.78, -0.08);
            setLegPose(er.legR, 0.48, 0.56, 0.08);
            er.armR.upperArm.rotation.set(-1.12, -0.72 * w, -0.52);
            er.armR.forearm.rotation.set(-0.52, 0, 0);
            er.swordMount.rotation.set(2.55, 0.1, -0.98);
          } else if (f <= def.startup + def.active) {
            const sw = easeOutCubic(aP);
            er.pelvis.rotation.set(0.16, lerp(-0.78, 0.78, sw), 0);
            er.chest.rotation.set(0.18, lerp(-0.52, 0.58, sw), 0);
            setLegPose(er.legL, -0.86, 1.02, -0.1);
            setLegPose(er.legR, 0.62, 0.44, 0.1);
            er.armR.upperArm.rotation.set(-1.02, lerp(-0.72, 0.86, sw), lerp(-0.52, 0.48, sw));
            er.armR.forearm.rotation.set(-0.22, 0, 0);
            er.swordMount.rotation.set(2.85, 0, lerp(-0.98, 1.02, sw));
            recordEnemyTrail = true;
          } else {
            er.pelvis.rotation.set(0.06, lerp(0.78, -0.22, rP), 0);
            er.chest.rotation.set(0.08, lerp(0.58, -0.16, rP), 0);
            er.armR.upperArm.rotation.set(lerp(-1.02, -1.12, rP), lerp(0.86, -0.25, rP), lerp(0.48, -0.42, rP));
            er.armR.forearm.rotation.set(lerp(-0.22, -1.02, rP), 0, 0);
            er.swordMount.rotation.set(lerp(2.85, 1.76, rP), 0.12, lerp(1.02, -0.34, rP));
          }
        }
      }

      if (enemyUseLeftIK) {
        solveLeftArmTwoBoneIK(er, 0);
      } else {
        er.root.updateMatrixWorld(true);
      }

      if (recordEnemyTrail) {
        er.sword.bladeBaseAnchor.getWorldPosition(this._tmpBase);
        er.sword.bladeTipAnchor.getWorldPosition(this._tmpTip);
        this.enemyRibbon.push(this._tmpBase, this._tmpTip, 0xff3b54);
      } else if (dt > 0) {
        this.enemyRibbon.decay();
      }
    }

    // =========================================================================
    // 14. 通道 3：360° 鼠标环绕 + 处决动态推近微倾 + 防眩晕 Pitch/Yaw 旋转震屏
    // =========================================================================
    _updateCamera(dt) {
      const midX = lerp(this.player.pos.x, this.enemy.pos.x, 0.48);
      const midZ = lerp(this.player.pos.z, this.enemy.pos.z, 0.48);
      const dist = this.player.pos.distanceTo(this.enemy.pos);

      // 两段贯穿处决特写推近微倾
      const inRiposte = this.player.state === 'riposte' && this.player.actionFrame >= 10 && this.player.actionFrame <= 50;
      this.feedback.cinematicZoom = lerp(this.feedback.cinematicZoom, inRiposte ? -1.85 : 0, dt <= 0 ? 1 : clamp(dt * 6.5, 0, 1));
      this.feedback.cinematicRollDeg = lerp(this.feedback.cinematicRollDeg, inRiposte ? 5.2 : 0, dt <= 0 ? 1 : clamp(dt * 6.5, 0, 1));

      const radius = clamp(this.orbitDist + dist * 0.22 + this.feedback.cinematicZoom, 4.1, 11.8);
      const pitchRad = THREE.MathUtils.degToRad(this.orbitPitchDeg);
      const yaw = this.orbitYaw;

      const desiredPos = new THREE.Vector3(
        midX + Math.sin(yaw) * Math.cos(pitchRad) * radius,
        1.15 + Math.sin(pitchRad) * radius,
        midZ + Math.cos(yaw) * Math.cos(pitchRad) * radius
      );
      const desiredLook = new THREE.Vector3(midX, 1.48, midZ);

      const alpha = dt <= 0 ? 1 : clamp(dt * 6.0, 0, 1);
      this.camPos.lerp(desiredPos, alpha);
      this.camLook.lerp(desiredLook, alpha);

      // 严禁平移相机做震屏！只叠加局部 Pitch/Yaw 旋转震屏 + 处决 Roll 微倾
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
    // 15. 右侧 60fps 帧表、左手 IK 与七通道遥测 HUD 同步
    // =========================================================================
    _syncHUD() {
      const e = this.enemy;
      const p = this.player;
      const fb = this.feedback;

      this.dom.bossHpFill.style.width = `${((e.hp / e.maxHp) * 100).toFixed(1)}%`;
      this.dom.bossHpTrail.style.width = `${((e.hpTrail / e.maxHp) * 100).toFixed(1)}%`;
      this.dom.bossHpText.textContent = `${Math.round(e.hp)} / ${e.maxHp}`;

      this.dom.bossPoiseFill.style.width = `${((e.poise / e.maxPoise) * 100).toFixed(1)}%`;
      this.dom.bossPoiseFill.classList.toggle('broken', e.state === 'deflected' || e.state === 'staggered');
      this.dom.bossPoiseText.textContent = e.state === 'deflected'
        ? `荡刃失衡 ${e.deflectedTimer.toFixed(1)}s`
        : e.state === 'staggered'
          ? `跪地硬直 ${e.staggerTimer.toFixed(1)}s`
          : `${Math.round(e.poise)} / ${e.maxPoise}`;

      if (e.state === 'deflected') {
        this.dom.bossStateTag.textContent = '★ 武器荡飞·胸膛大开 (按 R 贯穿反击)';
        this.dom.bossStateTag.className = 'boss-state-tag stagger';
      } else if (e.state === 'staggered') {
        this.dom.bossStateTag.textContent = '★ 破韧跪地 · 可致命反击';
        this.dom.bossStateTag.className = 'boss-state-tag stagger';
      } else if (e.state === 'impaled') {
        this.dom.bossStateTag.textContent = '💀 遭半剑贯穿处决！';
        this.dom.bossStateTag.className = 'boss-state-tag danger';
      } else if (e.state === 'attack' && e.moveDef) {
        this.dom.bossStateTag.textContent = `${e.moveDef.label} (${Math.floor(e.moveFrame)}f)`;
        this.dom.bossStateTag.className = e.moveDef.danger ? 'boss-state-tag danger' : 'boss-state-tag';
      } else {
        this.dom.bossStateTag.textContent = '高架对峙 Vom Tag';
        this.dom.bossStateTag.className = 'boss-state-tag';
      }

      const pills = [];
      if (e.state === 'deflected' || e.state === 'staggered') {
        pills.push('<span class="el-pill riposte">💀 按 R 发动两段式半剑贯穿反击</span>');
      }
      if (p.guardCounterWindow > 0) {
        pills.push('<span class="el-pill riposte">🔥 按 K 爆发 360° 格挡防御反击</span>');
      }
      if (e.burnStack > 0) pills.push(`<span class="el-pill fire">🔥 灼烧 ${Math.round(e.burnStack)}%</span>`);
      if (e.frostStack > 0) pills.push(`<span class="el-pill ice">❄️ 霜冻 ${Math.round(e.frostStack)}%</span>`);
      this.dom.bossStatusPills.innerHTML = pills.join('');

      // 主角状态条 + 左手 IK 握持徽章
      this.dom.playerHpFill.style.width = `${((p.hp / p.maxHp) * 100).toFixed(1)}%`;
      this.dom.playerHpTrail.style.width = `${((p.hpTrail / p.maxHp) * 100).toFixed(1)}%`;
      this.dom.playerHpText.textContent = `${Math.round(p.hp)} / ${p.maxHp}`;
      this.dom.playerStFill.style.width = `${((p.stamina / p.maxStamina) * 100).toFixed(1)}%`;

      const isRicasso = p.ricassoBlend > 0.45;
      const flags = [
        `<span class="pflag ik">左手IK: ${isRicasso ? '中段 Ricasso' : '配重球 Pommel'}</span>`,
      ];
      if ((p.state === 'quickstep' || p.state === 'roll') && p.actionDef && p.actionFrame >= p.actionDef.specialStart && p.actionFrame <= p.actionDef.specialEnd) {
        flags.push(`<span class="pflag iframe">${p.state === 'quickstep' ? '11f 垫步无敌' : '13f 翻滚无敌'}</span>`);
      }
      if (p.state === 'block') flags.push('<span class="pflag guard">半剑横架格挡</span>');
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

      this.dom.ikStatusBox.innerHTML = isRicasso
        ? '左手二骨解析 IK：<b>紧握中段未开刃 Ricasso</b>（半剑横架格挡 / 半剑贯穿突刺），双手实时贴合零穿模！'
        : '左手二骨解析 IK：<b>锁定八棱配重球 Pommel</b>（Vom Tag 高架 / 挥砍杠杆 / 45° 斜剑偏斜），实时贴合零悬空！';

      if (fb.lastCallout.timer > 0) {
        this.dom.calloutBanner.classList.add('show');
        this.dom.calloutMain.textContent = fb.lastCallout.main;
        this.dom.calloutSub.textContent = fb.lastCallout.sub;
      } else {
        this.dom.calloutBanner.classList.remove('show');
      }

      // 60fps 招式帧表进度条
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
        this.dom.frameActionName.textContent = '持续半剑横架格挡 (按住 L / 右键)';
        this.dom.framePhaseLabel.textContent = '阶段: 全程减伤 85% · 接招 4f 滑退';
        this.dom.frameCounter.textContent = 'HOLD';
        this.dom.fbStartup.style.width = '12%';
        this.dom.fbActive.style.width = '76%';
        this.dom.fbRecovery.style.width = '12%';
        this.dom.fbStartup.textContent = '举剑';
        this.dom.fbActive.textContent = '半剑横架 Ricasso';
        this.dom.fbRecovery.textContent = '收';
        this.dom.fbSpecial.style.display = 'block';
        this.dom.fbSpecial.className = 'fb-special guard';
        this.dom.fbSpecial.style.left = '12%';
        this.dom.fbSpecial.style.width = '76%';
        this.dom.fbCursor.style.left = '50%';
      } else {
        this.dom.frameActionName.textContent = '高架待机 Vom Tag';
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
      this.dom.mIkState.textContent = `${isRicasso ? 'Ricasso' : '配重球'} · ${e.state === 'deflected' ? '荡刃开胸!' : e.state === 'impaled' ? '贯穿处决!' : '对峙'}`;
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => new MedievalGreatswordLab());
  } else {
    new MedievalGreatswordLab();
  }
})();
