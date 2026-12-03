(() => {
  'use strict';

  const THREE = window.THREE;
  if (!THREE) {
    throw new Error('Three.js (window.THREE) failed to load from ./vendor/three.min.js');
  }

  // =========================================================================
  // 1. 常量与 60fps 帧数据规格（对齐 game-hit-feel-guide 七通道）
  // =========================================================================
  const FRAME_DT = 1 / 60;
  const ARENA_RADIUS = 8.4;
  const INPUT_BUFFER_MS = 120;
  const HITSTOP_BUDGET_MS_PER_SEC = 300;
  const FLASH_LIMIT_PER_SEC = 3;
  const AUTO_LOOP_DURATION = 5.0;

  const STYLES = {
    sword_shield: {
      id: 'sword_shield',
      name: '剑盾·弹反流',
      shortName: '剑盾',
      tip: '直剑 12f/4f/18f 快斩 + 小圆盾 6f 前摇 + 12f 有效弹反窗；成功弹反后接 K 触发金色防御反击，或破韧跪地后按 J/R 发动致命处决！',
      light: [
        { name: '直剑横斩 I', startup: 12, active: 4, recovery: 18, cancelAt: 24, dmg: 145, poise: 15, hitstopF: 2, reach: 3.1, arc: 'right', tier: 'light', trauma: 0.24 },
        { name: '直剑反撩 II', startup: 11, active: 4, recovery: 18, cancelAt: 23, dmg: 165, poise: 18, hitstopF: 2, reach: 3.2, arc: 'left', tier: 'light', trauma: 0.28 },
        { name: '圣殿突刺 III', startup: 13, active: 5, recovery: 20, cancelAt: 28, dmg: 220, poise: 24, hitstopF: 4, reach: 3.55, arc: 'thrust', tier: 'heavy', trauma: 0.42 },
      ],
      heavy: { name: '盾击反斩', startup: 16, active: 5, recovery: 22, cancelAt: 34, dmg: 290, poise: 38, hitstopF: 5, reach: 3.35, arc: 'overhead', tier: 'heavy', trauma: 0.52 },
      guardCounter: { name: '防御反击 Guard Counter', startup: 13, active: 5, recovery: 20, cancelAt: 30, dmg: 440, poise: 62, hitstopF: 7, reach: 3.65, arc: 'overhead', tier: 'crit', trauma: 0.68 },
      parry: { name: '小圆盾弹反', startup: 6, active: 12, recovery: 14, specialKind: 'parry', specialStart: 6, specialEnd: 18 },
    },
    greatsword: {
      id: 'greatsword',
      name: '特大巨剑·霸体削韧流',
      shortName: '特大巨剑',
      tip: '特大巨剑蓄力重劈（26f/6f/32f）在 10f–26f 亮起金光高韧霸体，硬扛重锤不打断并减伤 55%，重劈砸地造成 66 巨额削韧与 7f 重顿帧！',
      light: [
        { name: '巨剑沉重横扫 I', startup: 18, active: 5, recovery: 24, cancelAt: 35, dmg: 280, poise: 34, hitstopF: 4, reach: 3.85, arc: 'right', tier: 'heavy', trauma: 0.46 },
        { name: '巨剑逆斩 II', startup: 19, active: 5, recovery: 26, cancelAt: 38, dmg: 330, poise: 40, hitstopF: 5, reach: 3.95, arc: 'left', tier: 'heavy', trauma: 0.54 },
      ],
      heavy: {
        name: '蓄力霸体重劈',
        startup: 26, active: 6, recovery: 32, cancelAt: 52,
        specialKind: 'armor', specialStart: 10, specialEnd: 26,
        dmg: 580, poise: 66, hitstopF: 7, reach: 4.1, arc: 'overhead', tier: 'heavy', trauma: 0.78,
      },
      parry: { name: '巨剑横架招架', startup: 6, active: 10, recovery: 16, specialKind: 'parry', specialStart: 6, specialEnd: 16 },
    },
    spellblade: {
      id: 'spellblade',
      name: '魔剑士·咏唱附魔流',
      shortName: '魔剑士',
      tip: '按 E 切换烈焰🔥/霜冻❄️附魔改变 3D 剑光与元素异常，火冰交替引爆「热震融化」反应！按 K 展开 3D 旋转法阵召唤陨石轰击！',
      light: [
        { name: '魔剑附魔斩 I', startup: 12, active: 4, recovery: 18, cancelAt: 24, dmg: 165, poise: 15, hitstopF: 2, reach: 3.35, arc: 'right', tier: 'element', trauma: 0.28 },
        { name: '魔剑弧光斩 II', startup: 12, active: 4, recovery: 18, cancelAt: 24, dmg: 190, poise: 18, hitstopF: 3, reach: 3.45, arc: 'left', tier: 'element', trauma: 0.34 },
      ],
      heavy: {
        name: '法阵咏唱·陨石轰击',
        startup: 20, active: 6, recovery: 22, cancelAt: 40,
        dmg: 540, poise: 52, hitstopF: 7, reach: 7.5, arc: 'cast', tier: 'element', trauma: 0.82,
      },
      parry: { name: '奥术符文盾反', startup: 6, active: 12, recovery: 14, specialKind: 'parry', specialStart: 6, specialEnd: 18 },
    },
  };

  const ROLL_DEF = {
    name: '13f 无敌帧翻滚',
    startup: 4,
    active: 13,
    recovery: 11,
    specialKind: 'iframe',
    specialStart: 4,
    specialEnd: 17,
  };

  const RIPOSTE_DEF = {
    name: '致命处决 Riposte',
    startup: 10,
    active: 8,
    recovery: 24,
    dmg: 1480,
    poise: 0,
    hitstopF: 10,
    trauma: 0.94,
  };

  const BOSS_MOVES = {
    sweep: {
      id: 'sweep',
      label: '重锤横扫（可弹反/翻滚）',
      startup: 26,
      active: 6,
      recovery: 28,
      dmg: 180,
      range: 4.1,
      danger: false,
      parryable: true,
    },
    slam: {
      id: 'slam',
      label: '【红光危技】陨星重砸',
      startup: 34,
      active: 7,
      recovery: 34,
      dmg: 270,
      range: 4.5,
      danger: true,
      parryable: true,
    },
    bash: {
      id: 'bash',
      label: '重铠铁拳冲撞',
      startup: 22,
      active: 6,
      recovery: 24,
      dmg: 150,
      range: 3.7,
      danger: false,
      parryable: true,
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
  // 3. 程序化 Canvas 纹理（零外部图片依赖）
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
        const base = dark ? [36, 44, 62] : [58, 66, 86];
        ctx.fillStyle = `rgb(${base[0]},${base[1]},${base[2]})`;
        ctx.fillRect(gx * step, gy * step, step, step);

        // 内嵌石板倒角与微纹理
        ctx.strokeStyle = dark ? 'rgba(98,118,156,0.22)' : 'rgba(176,192,226,0.22)';
        ctx.lineWidth = 3;
        ctx.strokeRect(gx * step + 5, gy * step + 5, step - 10, step - 10);

        for (let i = 0; i < 42; i++) {
          const px = gx * step + 6 + rng() * (step - 12);
          const py = gy * step + 6 + rng() * (step - 12);
          const rw = 4 + rng() * 16;
          const rh = 2 + rng() * 8;
          const delta = (rng() - 0.5) * 26;
          ctx.fillStyle = `rgba(${clamp(base[0] + delta, 15, 130)},${clamp(base[1] + delta, 15, 140)},${clamp(base[2] + delta, 20, 165)},0.25)`;
          ctx.fillRect(px, py, rw, rh);
        }

        // 偶尔的石砖裂痕
        if (rng() > 0.45) {
          ctx.strokeStyle = 'rgba(12,16,26,0.45)';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          const sx = gx * step + 18 + rng() * (step - 36);
          const sy = gy * step + 18 + rng() * (step - 36);
          ctx.moveTo(sx, sy);
          ctx.lineTo(sx + (rng() - 0.5) * 34, sy + (rng() - 0.5) * 34);
          ctx.lineTo(sx + (rng() - 0.5) * 44, sy + (rng() - 0.5) * 44);
          ctx.stroke();
        }
      }
    }

    // 缝隙灰浆线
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

    ctx.fillStyle = '#3b4358';
    ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 32) {
      ctx.fillStyle = y % 64 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.06)';
      ctx.fillRect(0, y, 256, 30);
      ctx.fillStyle = 'rgba(10,14,24,0.45)';
      ctx.fillRect(0, y + 30, 256, 2);
    }
    for (let i = 0; i < 240; i++) {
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

    ctx.clearRect(0, 0, size, size);
    ctx.save();
    ctx.translate(c, c);

    // 柔光底晕
    const grad = ctx.createRadialGradient(0, 0, 12, 0, 0, 240);
    grad.addColorStop(0, glowHex);
    grad.addColorStop(0.55, 'rgba(0,0,0,0)');
    grad.addColorStop(0.84, glowHex);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, 242, 0, Math.PI * 2);
    ctx.fill();

    // 同心符文环
    ctx.strokeStyle = primaryHex;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(0, 0, 224, 0, Math.PI * 2);
    ctx.stroke();

    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 192, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 0, 122, 0, Math.PI * 2);
    ctx.stroke();

    // 六芒星法阵几何
    for (let s = 0; s < 2; s++) {
      ctx.beginPath();
      for (let i = 0; i <= 3; i++) {
        const a = (i * Math.PI * 2) / 3 + (s * Math.PI) / 3;
        const x = Math.cos(a) * 190;
        const y = Math.sin(a) * 190;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    // 刻度符文
    ctx.lineWidth = 4;
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      ctx.save();
      ctx.rotate(a);
      ctx.beginPath();
      ctx.moveTo(196, 0);
      ctx.lineTo(219, 0);
      if (i % 2 === 0) {
        ctx.moveTo(207, -7);
        ctx.lineTo(207, 7);
      }
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();

    const tex = new THREE.CanvasTexture(cv);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  // =========================================================================
  // 4. 通道 5：Web Audio 零依赖分层打击音效 + 环境底噪 Ducking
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
        if (this.ctx && this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
        if (this.master) {
          this.master.gain.setTargetAtTime(0.65, this.ctx.currentTime, 0.03);
        }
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
      this.master.gain.value = 0.65;
      this.master.connect(this.ctx.destination);

      // 噪声缓冲
      const len = this.ctx.sampleRate * 0.5;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noiseBuf.getChannelData(0);
      let s = 1234567;
      for (let i = 0; i < len; i++) {
        s = (s * 16807) % 2147483647;
        data[i] = (s / 2147483647) * 2 - 1;
      }

      // 圣殿低沉环境风声底噪（用于重击 Ducking）
      const drone = this.ctx.createOscillator();
      drone.type = 'triangle';
      drone.frequency.value = 54;
      const droneFilter = this.ctx.createBiquadFilter();
      droneFilter.type = 'lowpass';
      droneFilter.frequency.value = 140;
      this.ambientGain = this.ctx.createGain();
      this.ambientGain.gain.value = 0.14;
      drone.connect(droneFilter);
      droneFilter.connect(this.ambientGain);
      this.ambientGain.connect(this.master);
      drone.start();
    }

    _duckAmbient(depth, releaseSec) {
      if (!this.ambientGain || !this.ctx) return;
      const t = this.ctx.currentTime;
      this.ambientGain.gain.cancelScheduledValues(t);
      this.ambientGain.gain.setValueAtTime(this.ambientGain.gain.value, t);
      this.ambientGain.gain.linearRampToValueAtTime(0.14 * depth, t + 0.015);
      this.ambientGain.gain.linearRampToValueAtTime(0.14, t + releaseSec);
    }

    play(kind) {
      if (!this.enabled || !this.ctx || !this.master) return;
      const t = this.ctx.currentTime;

      if (kind === 'swing') {
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuf;
        const flt = this.ctx.createBiquadFilter();
        flt.type = 'bandpass';
        flt.frequency.setValueAtTime(700, t);
        flt.frequency.exponentialRampToValueAtTime(240, t + 0.13);
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.16, t + 0.025);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
        src.connect(flt);
        flt.connect(g);
        g.connect(this.master);
        src.start(t);
        src.stop(t + 0.15);
        return;
      }

      if (kind === 'lightHit' || kind === 'heavyHit' || kind === 'riposte' || kind === 'meteor') {
        const heavy = kind !== 'lightHit';
        const osc = this.ctx.createOscillator();
        osc.type = heavy ? 'sawtooth' : 'triangle';
        osc.frequency.setValueAtTime(heavy ? 155 : 220, t);
        osc.frequency.exponentialRampToValueAtTime(heavy ? 36 : 70, t + (heavy ? 0.24 : 0.11));

        const lp = this.ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(heavy ? 620 : 900, t);
        lp.frequency.exponentialRampToValueAtTime(120, t + 0.22);

        const g = this.ctx.createGain();
        const peak = kind === 'riposte' || kind === 'meteor' ? 0.52 : heavy ? 0.38 : 0.24;
        g.gain.setValueAtTime(peak, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + (heavy ? 0.28 : 0.12));

        osc.connect(lp);
        lp.connect(g);
        g.connect(this.master);
        osc.start(t);
        osc.stop(t + 0.3);

        // 金属/护甲碎裂高频瞬态
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuf;
        const hp = this.ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = heavy ? 1100 : 1800;
        const ng = this.ctx.createGain();
        ng.gain.setValueAtTime(heavy ? 0.28 : 0.14, t);
        ng.gain.exponentialRampToValueAtTime(0.001, t + (heavy ? 0.18 : 0.08));
        src.connect(hp);
        hp.connect(ng);
        ng.connect(this.master);
        src.start(t);
        src.stop(t + 0.2);

        if (heavy) this._duckAmbient(0.28, 0.3);
        return;
      }

      if (kind === 'parry') {
        // 小圆盾弹反清脆金属钟鸣（三非谐波泛音）
        const freqs = [1180, 1890, 2960];
        freqs.forEach((f, idx) => {
          const osc = this.ctx.createOscillator();
          osc.type = idx === 0 ? 'triangle' : 'sine';
          osc.frequency.setValueAtTime(f, t);
          osc.frequency.exponentialRampToValueAtTime(f * 0.96, t + 0.45);
          const g = this.ctx.createGain();
          g.gain.setValueAtTime(0.28 / (idx + 1), t);
          g.gain.exponentialRampToValueAtTime(0.0008, t + 0.46 - idx * 0.08);
          osc.connect(g);
          g.connect(this.master);
          osc.start(t);
          osc.stop(t + 0.48);
        });
        this._duckAmbient(0.2, 0.36);
        return;
      }

      if (kind === 'roll' || kind === 'dodge') {
        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(kind === 'dodge' ? 520 : 280, t);
        osc.frequency.exponentialRampToValueAtTime(kind === 'dodge' ? 920 : 140, t + 0.14);
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.15, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
        osc.connect(g);
        g.connect(this.master);
        osc.start(t);
        osc.stop(t + 0.16);
      }
    }
  }

  // =========================================================================
  // 5. 构建哥特圣殿遗迹 3D 场景
  // =========================================================================
  function buildCathedralScene(scene) {
    scene.background = new THREE.Color(0x0b1020);
    scene.fog = new THREE.FogExp2(0x0c1224, 0.022);

    const floorTex = createFloorTexture();
    const stoneTex = createStoneTexture();
    const sanctumSigilTex = createRuneCircleTexture('#f4c867', 'rgba(244,200,103,0.16)');

    // 环境与圣光照明
    const hemi = new THREE.HemisphereLight(0x95b8ff, 0x261f33, 0.92);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xffe6c0, 1.38);
    sun.position.set(7.5, 16, 8.5);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 36;
    const d = 12.5;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.bias = -0.0005;
    scene.add(sun);

    const rimBlue = new THREE.DirectionalLight(0x64beff, 0.72);
    rimBlue.position.set(-10, 8, -9);
    scene.add(rimBlue);

    // 通道 1 专用 Boss 受击局部侧光（不死白闪屏）
    const bossRimLight = new THREE.PointLight(0xffd27d, 0, 7.5, 1.5);
    bossRimLight.position.set(2, 2.5, 0);
    scene.add(bossRimLight);

    // 动态技能闪光点光源（弹反金光 / 陨石 / 附魔）
    const fxLight = new THREE.PointLight(0xffb454, 0, 12, 1.6);
    fxLight.position.set(0, 2.2, 0);
    scene.add(fxLight);

    // 哥特棋盘石砖地板
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.78,
      metalness: 0.14,
    });
    const floor = new THREE.Mesh(new THREE.CylinderGeometry(15.2, 16.0, 0.6, 40), floorMat);
    floor.position.y = -0.3;
    floor.receiveShadow = true;
    scene.add(floor);

    // 竞技场外沿青铜石环
    const ringMat = new THREE.MeshStandardMaterial({
      color: 0x7c6742,
      roughness: 0.45,
      metalness: 0.65,
    });
    const arenaRing = new THREE.Mesh(new THREE.TorusGeometry(ARENA_RADIUS + 0.25, 0.14, 10, 64), ringMat);
    arenaRing.rotation.x = Math.PI / 2;
    arenaRing.position.y = 0.03;
    arenaRing.receiveShadow = true;
    scene.add(arenaRing);

    // 中央圣殿地纹法阵（微亮金纹）
    const sanctumDisc = new THREE.Mesh(
      new THREE.PlaneGeometry(7.2, 7.2),
      new THREE.MeshBasicMaterial({
        map: sanctumSigilTex,
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    sanctumDisc.rotation.x = -Math.PI / 2;
    sanctumDisc.position.y = 0.015;
    scene.add(sanctumDisc);

    // 四周 8 根哥特石柱 + 残缺尖拱 + 4 座动态火炬
    const pillarMat = new THREE.MeshStandardMaterial({
      map: stoneTex,
      color: 0x6c768f,
      roughness: 0.82,
      metalness: 0.12,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0x454e66,
      roughness: 0.65,
      metalness: 0.25,
    });
    const ironMat = new THREE.MeshStandardMaterial({
      color: 0x262b38,
      roughness: 0.45,
      metalness: 0.8,
    });

    const torches = [];
    const pillarCount = 8;
    const pillarRadius = 10.6;
    const pillarTops = [];

    for (let i = 0; i < pillarCount; i++) {
      const ang = (i / pillarCount) * Math.PI * 2 + Math.PI / 8;
      const px = Math.cos(ang) * pillarRadius;
      const pz = Math.sin(ang) * pillarRadius;
      const broken = i === 1 || i === 6;
      const height = broken ? 5.1 : 8.4;

      const pg = new THREE.Group();
      pg.position.set(px, 0, pz);
      pg.rotation.y = -ang;

      // 柱础
      const base = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.75, 1.45), trimMat);
      base.position.y = 0.375;
      base.castShadow = true;
      base.receiveShadow = true;
      pg.add(base);

      // 八棱凹槽柱身
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.56, height, 8), pillarMat);
      shaft.position.y = 0.75 + height / 2;
      shaft.castShadow = true;
      shaft.receiveShadow = true;
      pg.add(shaft);

      // 哥特柱头或断柱斜茬
      if (!broken) {
        const cap = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.5, 1.35), trimMat);
        cap.position.y = 0.75 + height + 0.2;
        pg.add(cap);
      } else {
        const shard = new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.9, 6), pillarMat);
        shard.position.set(0.12, 0.75 + height + 0.35, -0.08);
        shard.rotation.z = 0.28;
        pg.add(shard);
      }

      // 4 根主视柱挂动态铁制火炬
      if (i % 2 === 0) {
        const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.12, 0.14), ironMat);
        bracket.position.set(-0.72, 3.1, 0);
        pg.add(bracket);

        const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.16, 0.34, 8), ironMat);
        bowl.position.set(-1.02, 3.28, 0);
        pg.add(bowl);

        const ember = new THREE.Mesh(
          new THREE.SphereGeometry(0.2, 8, 8),
          new THREE.MeshBasicMaterial({ color: 0xff6218 })
        );
        ember.position.set(-1.02, 3.44, 0);
        pg.add(ember);

        const flameOuter = new THREE.Mesh(
          new THREE.ConeGeometry(0.24, 0.78, 7),
          new THREE.MeshBasicMaterial({
            color: 0xff7b24,
            transparent: true,
            opacity: 0.88,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          })
        );
        flameOuter.position.set(-1.02, 3.82, 0);
        pg.add(flameOuter);

        const flameInner = new THREE.Mesh(
          new THREE.ConeGeometry(0.12, 0.48, 6),
          new THREE.MeshBasicMaterial({
            color: 0xfff0a0,
            transparent: true,
            opacity: 0.95,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          })
        );
        flameInner.position.set(-1.02, 3.74, 0);
        pg.add(flameInner);

        const light = new THREE.PointLight(0xff8e3c, 1.95, 16, 1.55);
        light.position.set(-1.05, 4.15, 0);
        pg.add(light);

        torches.push({ light, flameOuter, flameInner, phase: i * 1.7 });
      }

      scene.add(pg);
      pillarTops.push({ x: px, z: pz, broken, y: 0.75 + height + 0.25 });
    }

    // 柱间哥特飞拱横梁（仅连接完整石柱）
    for (let i = 0; i < pillarCount; i++) {
      const a = pillarTops[i];
      const b = pillarTops[(i + 1) % pillarCount];
      if (a.broken || b.broken) continue;
      const midX = (a.x + b.x) / 2;
      const midZ = (a.z + b.z) / 2;
      const dist = Math.hypot(b.x - a.x, b.z - a.z);
      const beam = new THREE.Mesh(new THREE.BoxGeometry(dist, 0.42, 0.52), trimMat);
      beam.position.set(midX, a.y + 0.1, midZ);
      beam.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x);
      scene.add(beam);
    }

    // 4 座近景立式哥特铁火盆（清晰入镜烘托温暖动态火光）
    const brazierCoords = [
      [-5.6, -3.4],
      [5.8, -3.2],
      [-5.9, 3.1],
      [5.9, 3.0],
    ];
    brazierCoords.forEach(([bx, bz], idx) => {
      const bg = new THREE.Group();
      bg.position.set(bx, 0, bz);
      const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.36, 1.35, 8), trimMat);
      ped.position.y = 0.675;
      ped.castShadow = true;
      bg.add(ped);
      const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.22, 0.34, 8), ironMat);
      dish.position.y = 1.48;
      dish.castShadow = true;
      bg.add(dish);
      const coal = new THREE.Mesh(
        new THREE.SphereGeometry(0.28, 8, 8),
        new THREE.MeshBasicMaterial({ color: 0xff5a14 })
      );
      coal.position.y = 1.62;
      bg.add(coal);
      const fOuter = new THREE.Mesh(
        new THREE.ConeGeometry(0.32, 0.98, 7),
        new THREE.MeshBasicMaterial({
          color: 0xff7720,
          transparent: true,
          opacity: 0.9,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      fOuter.position.y = 2.08;
      bg.add(fOuter);
      const fInner = new THREE.Mesh(
        new THREE.ConeGeometry(0.16, 0.62, 6),
        new THREE.MeshBasicMaterial({
          color: 0xfff099,
          transparent: true,
          opacity: 0.96,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      fInner.position.y = 1.96;
      bg.add(fInner);
      const bl = new THREE.PointLight(0xff8c38, 1.65, 13, 1.6);
      bl.position.y = 2.35;
      bg.add(bl);
      scene.add(bg);
      torches.push({ light: bl, flameOuter: fOuter, flameInner: fInner, phase: idx * 2.1 + 0.8 });
    });

    // 远景圣殿彩绘玫瑰穹顶与斜射圣光柱
    const roseRing = new THREE.Mesh(
      new THREE.TorusGeometry(3.2, 0.22, 10, 32),
      new THREE.MeshStandardMaterial({ color: 0x3b486b, metalness: 0.4, roughness: 0.6 })
    );
    roseRing.position.set(0, 8.2, -13.2);
    scene.add(roseRing);

    const roseGlass = new THREE.Mesh(
      new THREE.CircleGeometry(3.05, 24),
      new THREE.MeshBasicMaterial({
        color: 0x5ea2ff,
        transparent: true,
        opacity: 0.22,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    roseGlass.position.set(0, 8.2, -13.15);
    scene.add(roseGlass);

    const rayMat = new THREE.MeshBasicMaterial({
      color: 0x9cd2ff,
      transparent: true,
      opacity: 0.055,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    for (let r = 0; r < 3; r++) {
      const ray = new THREE.Mesh(new THREE.ConeGeometry(2.6, 15, 16, 1, true), rayMat);
      ray.position.set(-2.5 + r * 2.8, 5.4, -3.5 - r * 1.4);
      ray.rotation.z = -0.22;
      ray.rotation.x = 0.24;
      scene.add(ray);
    }

    // 碎裂石块点缀外圈
    const rng = createRng(9931);
    for (let i = 0; i < 16; i++) {
      const a = rng() * Math.PI * 2;
      const rad = 9.4 + rng() * 4.4;
      const rubble = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.28 + rng() * 0.45, 0),
        pillarMat
      );
      rubble.position.set(Math.cos(a) * rad, 0.16, Math.sin(a) * rad);
      rubble.rotation.set(rng() * 3, rng() * 3, rng() * 3);
      rubble.scale.set(1.2, 0.55, 1.0);
      rubble.castShadow = true;
      rubble.receiveShadow = true;
      scene.add(rubble);
    }

    // 漂浮圣殿尘埃/火星微粒
    const moteCount = 65;
    const motePositions = new Float32Array(moteCount * 3);
    for (let i = 0; i < moteCount; i++) {
      motePositions[i * 3] = (rng() - 0.5) * 18;
      motePositions[i * 3 + 1] = 0.5 + rng() * 8.5;
      motePositions[i * 3 + 2] = (rng() - 0.5) * 18;
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(motePositions, 3));
    const moteMat = new THREE.PointsMaterial({
      color: 0xffd78c,
      size: 0.11,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const motes = new THREE.Points(moteGeo, moteMat);
    scene.add(motes);

    return { torches, bossRimLight, fxLight, sanctumDisc, motes, motePositions };
  }

  // =========================================================================
  // 6. 多部件关节 3D 骑士模型（三流派武器 + 披风 + 霸体环 + 剑光锚点）
  // =========================================================================
  function createKnightRig() {
    const root = new THREE.Group();
    const steelMat = new THREE.MeshStandardMaterial({ color: 0xa4b4ce, roughness: 0.28, metalness: 0.86 });
    const darkSteelMat = new THREE.MeshStandardMaterial({ color: 0x333c52, roughness: 0.44, metalness: 0.76 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xdfa944, roughness: 0.28, metalness: 0.9 });
    const clothMat = new THREE.MeshStandardMaterial({ color: 0x5c0e1c, roughness: 0.9, metalness: 0.05, side: THREE.DoubleSide });
    const leatherMat = new THREE.MeshStandardMaterial({ color: 0x2e1f17, roughness: 0.88, metalness: 0.08 });

    // 脚底定位光圈
    const footRing = new THREE.Mesh(
      new THREE.RingGeometry(0.52, 0.62, 28),
      new THREE.MeshBasicMaterial({ color: 0x5ce1e6, transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false })
    );
    footRing.rotation.x = -Math.PI / 2;
    footRing.position.y = 0.025;
    root.add(footRing);

    const bodyPivot = new THREE.Group();
    bodyPivot.position.y = 0.98;
    root.add(bodyPivot);

    // 躯干与圣殿胸甲
    const torso = new THREE.Group();
    bodyPivot.add(torso);

    const cuirass = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.62, 0.34), steelMat);
    cuirass.position.y = 0.32;
    cuirass.castShadow = true;
    torso.add(cuirass);

    const chestCrossV = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.34, 0.37), goldMat);
    chestCrossV.position.y = 0.34;
    torso.add(chestCrossV);

    const chestCrossH = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.07, 0.37), goldMat);
    chestCrossH.position.y = 0.4;
    torso.add(chestCrossH);

    const belt = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.13, 0.36), leatherMat);
    belt.position.y = 0.02;
    torso.add(belt);

    const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.36, 0.28, 8), darkSteelMat);
    skirt.position.y = -0.12;
    skirt.castShadow = true;
    torso.add(skirt);

    // 哥特尖顶头盔 + 红羽顶翎
    const head = new THREE.Group();
    head.position.set(0, 0.72, 0);
    torso.add(head);

    const helm = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.21, 0.32, 8), steelMat);
    helm.position.y = 0.14;
    helm.castShadow = true;
    head.add(helm);

    const helmTop = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.18, 8), steelMat);
    helmTop.position.y = 0.36;
    head.add(helmTop);

    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.06, 0.23), new THREE.MeshBasicMaterial({ color: 0x101828 }));
    visor.position.set(0, 0.16, 0.08);
    head.add(visor);

    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.04, 0.36), goldMat);
    brow.position.y = 0.24;
    head.add(brow);

    const plume = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.45, 6), clothMat);
    plume.position.set(0, 0.42, -0.18);
    plume.rotation.x = -1.05;
    head.add(plume);

    // 分段披风（随位移和翻滚自然摆动）
    const capeUpper = new THREE.Group();
    capeUpper.position.set(0, 0.58, -0.19);
    torso.add(capeUpper);
    const capeTopMesh = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.56, 0.04), clothMat);
    capeTopMesh.position.y = -0.28;
    capeTopMesh.castShadow = true;
    capeUpper.add(capeTopMesh);

    const capeLower = new THREE.Group();
    capeLower.position.set(0, -0.54, 0);
    capeUpper.add(capeLower);
    const capeBotMesh = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.52, 0.035), clothMat);
    capeBotMesh.position.y = -0.26;
    capeBotMesh.castShadow = true;
    capeLower.add(capeBotMesh);
    const capeTrim = new THREE.Mesh(new THREE.BoxGeometry(0.61, 0.05, 0.04), goldMat);
    capeTrim.position.y = -0.5;
    capeLower.add(capeTrim);

    // 左臂 + 小圆盾 / 奥术护符
    const leftArm = new THREE.Group();
    leftArm.position.set(-0.37, 0.56, 0);
    torso.add(leftArm);

    const lPauldron = new THREE.Mesh(new THREE.SphereGeometry(0.17, 8, 8), steelMat);
    lPauldron.castShadow = true;
    leftArm.add(lPauldron);
    const lUpper = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.075, 0.38, 7), darkSteelMat);
    lUpper.position.y = -0.2;
    leftArm.add(lUpper);

    const leftForearm = new THREE.Group();
    leftForearm.position.set(0, -0.38, 0);
    leftArm.add(leftForearm);
    const lLower = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.065, 0.34, 7), steelMat);
    lLower.position.y = -0.16;
    leftForearm.add(lLower);

    // 小圆盾（Buckler）
    const bucklerGroup = new THREE.Group();
    bucklerGroup.position.set(-0.08, -0.24, 0.14);
    bucklerGroup.rotation.y = -Math.PI / 2;
    leftForearm.add(bucklerGroup);

    const shieldRim = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.06, 16), goldMat);
    shieldRim.rotation.z = Math.PI / 2;
    shieldRim.castShadow = true;
    bucklerGroup.add(shieldRim);

    const shieldFace = new THREE.Mesh(
      new THREE.CylinderGeometry(0.3, 0.3, 0.075, 16),
      new THREE.MeshStandardMaterial({ color: 0x1e3660, roughness: 0.38, metalness: 0.72 })
    );
    shieldFace.rotation.z = Math.PI / 2;
    bucklerGroup.add(shieldFace);

    const shieldBoss = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), goldMat);
    shieldBoss.position.x = 0.05;
    bucklerGroup.add(shieldBoss);

    const parryAura = new THREE.Mesh(
      new THREE.RingGeometry(0.38, 0.62, 24),
      new THREE.MeshBasicMaterial({
        color: 0xffe472,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    parryAura.rotation.y = Math.PI / 2;
    parryAura.position.x = 0.08;
    bucklerGroup.add(parryAura);

    // 右臂 + 三流派武器组
    const rightArm = new THREE.Group();
    rightArm.position.set(0.37, 0.56, 0);
    torso.add(rightArm);

    const rPauldron = new THREE.Mesh(new THREE.SphereGeometry(0.17, 8, 8), steelMat);
    rPauldron.castShadow = true;
    rightArm.add(rPauldron);
    const rUpper = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.075, 0.38, 7), darkSteelMat);
    rUpper.position.y = -0.2;
    rightArm.add(rUpper);

    const rightForearm = new THREE.Group();
    rightForearm.position.set(0, -0.38, 0);
    rightArm.add(rightForearm);
    const rLower = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.065, 0.34, 7), steelMat);
    rLower.position.y = -0.16;
    rightForearm.add(rLower);

    const weaponMount = new THREE.Group();
    weaponMount.position.set(0, -0.32, 0.08);
    weaponMount.rotation.x = Math.PI / 2;
    rightForearm.add(weaponMount);

    // 1) 直剑模型
    const swordGroup = new THREE.Group();
    const swGrip = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.28, 8), leatherMat);
    swGrip.position.y = -0.12;
    swordGroup.add(swGrip);
    const swGuard = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.06, 0.08), goldMat);
    swGuard.position.y = 0.02;
    swordGroup.add(swGuard);
    const swBlade = new THREE.Mesh(
      new THREE.BoxGeometry(0.075, 1.32, 0.028),
      new THREE.MeshStandardMaterial({ color: 0xdce8ff, roughness: 0.2, metalness: 0.94, emissive: 0x162644, emissiveIntensity: 0.35 })
    );
    swBlade.position.y = 0.7;
    swBlade.castShadow = true;
    swordGroup.add(swBlade);
    weaponMount.add(swordGroup);

    // 2) 特大巨剑模型（宽刃符文巨剑）
    const greatswordGroup = new THREE.Group();
    const gsGrip = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.52, 8), leatherMat);
    gsGrip.position.y = -0.24;
    greatswordGroup.add(gsGrip);
    const gsGuard = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.1, 0.14), goldMat);
    gsGuard.position.y = 0.05;
    greatswordGroup.add(gsGuard);
    const gsBladeMat = new THREE.MeshStandardMaterial({
      color: 0x9aa9c4,
      roughness: 0.26,
      metalness: 0.92,
      emissive: 0xffaa2b,
      emissiveIntensity: 0.08,
    });
    const gsBlade = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.05, 0.055), gsBladeMat);
    gsBlade.position.y = 1.12;
    gsBlade.castShadow = true;
    greatswordGroup.add(gsBlade);
    const gsRune = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 1.65, 0.064),
      new THREE.MeshBasicMaterial({ color: 0xffc75f })
    );
    gsRune.position.y = 1.05;
    greatswordGroup.add(gsRune);
    greatswordGroup.visible = false;
    weaponMount.add(greatswordGroup);

    // 3) 魔剑士附魔魔剑（火/冰可切）
    const spellbladeGroup = new THREE.Group();
    const sbGrip = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.32, 8), leatherMat);
    sbGrip.position.y = -0.14;
    spellbladeGroup.add(sbGrip);
    const sbGuard = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.03, 8, 16), goldMat);
    sbGuard.rotation.x = Math.PI / 2;
    sbGuard.position.y = 0.04;
    spellbladeGroup.add(sbGuard);
    const sbBladeMat = new THREE.MeshStandardMaterial({
      color: 0xffb36b,
      roughness: 0.18,
      metalness: 0.65,
      emissive: 0xff5a18,
      emissiveIntensity: 1.15,
    });
    const sbBlade = new THREE.Mesh(new THREE.BoxGeometry(0.11, 1.56, 0.04), sbBladeMat);
    sbBlade.position.y = 0.84;
    sbBlade.castShadow = true;
    spellbladeGroup.add(sbBlade);
    const sbAura = new THREE.Mesh(
      new THREE.BoxGeometry(0.19, 1.64, 0.09),
      new THREE.MeshBasicMaterial({
        color: 0xff7b29,
        transparent: true,
        opacity: 0.38,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    sbAura.position.y = 0.85;
    spellbladeGroup.add(sbAura);
    spellbladeGroup.visible = false;
    weaponMount.add(spellbladeGroup);

    // 刀光采样锚点（剑根 / 剑尖）
    const bladeBaseAnchor = new THREE.Object3D();
    bladeBaseAnchor.position.set(0, 0.14, 0);
    weaponMount.add(bladeBaseAnchor);

    const bladeTipAnchor = new THREE.Object3D();
    bladeTipAnchor.position.set(0, 1.48, 0);
    weaponMount.add(bladeTipAnchor);

    // 双腿关节（步态插值）
    function makeLeg(side) {
      const hip = new THREE.Group();
      hip.position.set(side * 0.17, -0.02, 0);
      bodyPivot.add(hip);
      const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.09, 0.48, 8), darkSteelMat);
      thigh.position.y = -0.24;
      thigh.castShadow = true;
      hip.add(thigh);
      const knee = new THREE.Mesh(new THREE.SphereGeometry(0.105, 8, 8), steelMat);
      knee.position.y = -0.48;
      hip.add(knee);
      const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.075, 0.46, 8), steelMat);
      shin.position.y = -0.72;
      shin.castShadow = true;
      hip.add(shin);
      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 0.28), darkSteelMat);
      boot.position.set(0, -0.92, 0.05);
      hip.add(boot);
      return hip;
    }
    const leftLeg = makeLeg(-1);
    const rightLeg = makeLeg(1);

    // 金光高韧霸体环（特大巨剑 10f–26f 亮起）
    const hyperArmorMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.76, 0.88, 1.85, 16, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xffbe3d,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    hyperArmorMesh.position.y = 1.05;
    root.add(hyperArmorMesh);

    return {
      root,
      bodyPivot,
      torso,
      head,
      capeUpper,
      capeLower,
      leftArm,
      leftForearm,
      rightArm,
      rightForearm,
      weaponMount,
      bucklerGroup,
      parryAura,
      swordGroup,
      greatswordGroup,
      gsBladeMat,
      spellbladeGroup,
      sbBladeMat,
      sbAura,
      bladeBaseAnchor,
      bladeTipAnchor,
      leftLeg,
      rightLeg,
      hyperArmorMesh,
      footRing,
      steelMat,
    };
  }

  // =========================================================================
  // 7. 3D 重铠遗迹巨像 Boss（头部/躯干弱点发光环 + 破城巨锤 + 红光危技前兆）
  // =========================================================================
  function createBossRig() {
    const root = new THREE.Group();
    const armorMat = new THREE.MeshStandardMaterial({
      color: 0x3b4254,
      roughness: 0.42,
      metalness: 0.82,
      emissive: 0x000000,
      emissiveIntensity: 0,
    });
    const darkIronMat = new THREE.MeshStandardMaterial({
      color: 0x222736,
      roughness: 0.52,
      metalness: 0.75,
      emissive: 0x000000,
      emissiveIntensity: 0,
    });
    const bronzeMat = new THREE.MeshStandardMaterial({
      color: 0xb68443,
      roughness: 0.36,
      metalness: 0.84,
      emissive: 0x000000,
      emissiveIntensity: 0,
    });
    const weakpointMat = new THREE.MeshBasicMaterial({
      color: 0xffb84a,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    const pelvis = new THREE.Group();
    pelvis.position.y = 1.55;
    root.add(pelvis);

    const torso = new THREE.Group();
    pelvis.add(torso);

    // 巨型重铠躯干（多层哥特肋甲与暗铜包边，立体轮廓绝非单方块）
    const chest = new THREE.Mesh(new THREE.BoxGeometry(1.42, 1.32, 0.86), armorMat);
    chest.position.y = 0.72;
    chest.castShadow = true;
    chest.receiveShadow = true;
    torso.add(chest);

    const chestBevelTop = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.28, 0.96), bronzeMat);
    chestBevelTop.position.y = 1.28;
    chestBevelTop.castShadow = true;
    torso.add(chestBevelTop);

    const chestRibL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.15, 0.96), darkIronMat);
    chestRibL.position.set(-0.54, 0.72, 0);
    torso.add(chestRibL);

    const chestRibR = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.15, 0.96), darkIronMat);
    chestRibR.position.set(0.54, 0.72, 0);
    torso.add(chestRibR);

    const backCape = new THREE.Mesh(
      new THREE.BoxGeometry(1.16, 1.55, 0.06),
      new THREE.MeshStandardMaterial({ color: 0x2b1526, roughness: 0.92, side: THREE.DoubleSide })
    );
    backCape.position.set(0, 0.42, -0.49);
    backCape.rotation.x = 0.14;
    torso.add(backCape);

    const waist = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.74, 0.56, 8), darkIronMat);
    waist.position.y = 0.02;
    waist.castShadow = true;
    torso.add(waist);

    // 胸口弱点发光环（受击 / 处决核心目标）
    const chestWeakRing = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.05, 10, 24), weakpointMat);
    chestWeakRing.position.set(0, 0.76, 0.49);
    torso.add(chestWeakRing);

    const chestCore = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 12, 12),
      new THREE.MeshBasicMaterial({ color: 0xff9238 })
    );
    chestCore.position.set(0, 0.76, 0.46);
    torso.add(chestCore);

    // 跪地处决专属金色靶心环
    const riposteHalo = new THREE.Mesh(
      new THREE.RingGeometry(0.45, 0.64, 28),
      new THREE.MeshBasicMaterial({
        color: 0xffe872,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    riposteHalo.position.set(0, 0.76, 0.58);
    torso.add(riposteHalo);

    // 重盔头部 + 头部弱点光环 + 红眼
    const head = new THREE.Group();
    head.position.set(0, 1.54, 0.08);
    torso.add(head);

    const helm = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.42, 0.64, 8), armorMat);
    helm.position.y = 0.25;
    helm.castShadow = true;
    head.add(helm);

    const hornL = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.56, 6), bronzeMat);
    hornL.position.set(-0.34, 0.54, 0);
    hornL.rotation.z = 0.55;
    head.add(hornL);

    const hornR = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.56, 6), bronzeMat);
    hornR.position.set(0.34, 0.54, 0);
    hornR.rotation.z = -0.55;
    head.add(hornR);

    const headWeakRing = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.036, 8, 24), weakpointMat);
    headWeakRing.rotation.x = Math.PI / 2;
    headWeakRing.position.y = 0.64;
    head.add(headWeakRing);

    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xff3b54 });
    const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.06, 0.08), eyeMat);
    eyeL.position.set(-0.14, 0.28, 0.37);
    head.add(eyeL);
    const eyeR = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.06, 0.08), eyeMat);
    eyeR.position.set(0.14, 0.28, 0.37);
    head.add(eyeR);

    // 巨型尖刺肩甲与双臂
    const leftArm = new THREE.Group();
    leftArm.position.set(-0.96, 1.24, 0);
    torso.add(leftArm);
    const lPauldron = new THREE.Mesh(new THREE.DodecahedronGeometry(0.46, 0), bronzeMat);
    lPauldron.castShadow = true;
    leftArm.add(lPauldron);
    const lArmMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.2, 1.15, 8), darkIronMat);
    lArmMesh.position.y = -0.62;
    lArmMesh.castShadow = true;
    leftArm.add(lArmMesh);
    const lGauntlet = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.68, 0.56), armorMat);
    lGauntlet.position.set(-0.04, -1.25, 0.1);
    lGauntlet.castShadow = true;
    leftArm.add(lGauntlet);

    const rightArm = new THREE.Group();
    rightArm.position.set(0.96, 1.24, 0);
    torso.add(rightArm);
    const rPauldron = new THREE.Mesh(new THREE.DodecahedronGeometry(0.48, 0), bronzeMat);
    rPauldron.castShadow = true;
    rightArm.add(rPauldron);
    const rArmMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.2, 1.12, 8), darkIronMat);
    rArmMesh.position.y = -0.6;
    rArmMesh.castShadow = true;
    rightArm.add(rArmMesh);

    // 破城巨锤
    const hammerGroup = new THREE.Group();
    hammerGroup.position.set(0, -1.16, 0.22);
    hammerGroup.rotation.x = Math.PI / 2;
    rightArm.add(hammerGroup);

    const hShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 2.95, 8), bronzeMat);
    hShaft.position.y = 0.85;
    hShaft.castShadow = true;
    hammerGroup.add(hShaft);

    const hammerHeadMat = new THREE.MeshStandardMaterial({
      color: 0x2c3242,
      roughness: 0.36,
      metalness: 0.86,
      emissive: 0xff2842,
      emissiveIntensity: 0.12,
    });
    const hHead = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.68, 1.12), hammerHeadMat);
    hHead.position.y = 2.28;
    hHead.castShadow = true;
    hammerGroup.add(hHead);

    const hGlowBand = new THREE.Mesh(
      new THREE.BoxGeometry(0.8, 0.18, 1.16),
      new THREE.MeshBasicMaterial({ color: 0xff465c })
    );
    hGlowBand.position.y = 2.28;
    hammerGroup.add(hGlowBand);

    const hammerTipAnchor = new THREE.Object3D();
    hammerTipAnchor.position.set(0, 2.35, 0);
    hammerGroup.add(hammerTipAnchor);

    // 红光危技十字预警星芒
    const dangerStar = new THREE.Group();
    dangerStar.position.set(0, 2.35, 0);
    const starMat = new THREE.MeshBasicMaterial({
      color: 0xff2442,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const starA = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.36), starMat);
    const starB = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 2.6), starMat);
    dangerStar.add(starA, starB);
    hammerGroup.add(dangerStar);

    // 地面红光危技预警圈
    const groundWarning = new THREE.Mesh(
      new THREE.RingGeometry(0.3, 4.1, 40),
      new THREE.MeshBasicMaterial({
        color: 0xff2d49,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    groundWarning.rotation.x = -Math.PI / 2;
    groundWarning.position.y = 0.04;
    root.add(groundWarning);

    // 双重装腿部
    function makeBossLeg(side) {
      const leg = new THREE.Group();
      leg.position.set(side * 0.44, -0.05, 0);
      pelvis.add(leg);
      const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.24, 0.78, 8), darkIronMat);
      upper.position.y = -0.39;
      upper.castShadow = true;
      leg.add(upper);
      const knee = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 0), bronzeMat);
      knee.position.set(0, -0.78, 0.08);
      leg.add(knee);
      const lower = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.29, 0.74, 8), armorMat);
      lower.position.y = -1.16;
      lower.castShadow = true;
      leg.add(lower);
      return leg;
    }
    const leftLeg = makeBossLeg(-1);
    const rightLeg = makeBossLeg(1);

    return {
      root,
      pelvis,
      torso,
      head,
      leftArm,
      rightArm,
      hammerGroup,
      hammerHeadMat,
      hammerTipAnchor,
      dangerStar,
      starMat,
      groundWarning,
      chestWeakRing,
      headWeakRing,
      riposteHalo,
      leftLeg,
      rightLeg,
      hitMaterials: [armorMat, darkIronMat, bronzeMat],
    };
  }

  // =========================================================================
  // 8. 3D 刀光丝带、残影池、粒子池、冲击波池与陨石法阵
  // =========================================================================
  function createSlashRibbon(scene) {
    const segs = 16;
    const positions = new Float32Array((segs + 1) * 2 * 3);
    const colors = new Float32Array((segs + 1) * 2 * 3);
    const indices = [];
    for (let i = 0; i < segs; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setIndex(indices);

    const mat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    scene.add(mesh);

    const history = [];
    const col = new THREE.Color(0x66dcff);

    return {
      clear() {
        history.length = 0;
        mesh.visible = false;
      },
      push(baseV, tipV, hexColor) {
        col.setHex(hexColor);
        history.unshift({ bx: baseV.x, by: baseV.y, bz: baseV.z, tx: tipV.x, ty: tipV.y, tz: tipV.z });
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
          const sample = history[Math.min(i, history.length - 1)];
          const fade = Math.max(0, 1 - i / Math.max(2, history.length));
          const idx = i * 6;
          positions[idx] = sample.bx;
          positions[idx + 1] = sample.by;
          positions[idx + 2] = sample.bz;
          positions[idx + 3] = sample.tx;
          positions[idx + 4] = sample.ty;
          positions[idx + 5] = sample.tz;

          const cBase = fade * 0.35;
          const cTip = fade * 1.0;
          colors[idx] = col.r * cBase;
          colors[idx + 1] = col.g * cBase;
          colors[idx + 2] = col.b * cBase;
          colors[idx + 3] = col.r * cTip;
          colors[idx + 4] = col.g * cTip;
          colors[idx + 5] = col.b * cTip;
        }
        geo.attributes.position.needsUpdate = true;
        geo.attributes.color.needsUpdate = true;
      },
    };
  }

  function createAfterimagePool(scene) {
    const pool = [];
    const geoBody = new THREE.CylinderGeometry(0.24, 0.32, 1.32, 8);
    const geoHead = new THREE.SphereGeometry(0.19, 8, 8);
    for (let i = 0; i < 6; i++) {
      const g = new THREE.Group();
      const mat = new THREE.MeshBasicMaterial({
        color: 0x7de8ff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const b = new THREE.Mesh(geoBody, mat);
      b.position.y = 0.88;
      const h = new THREE.Mesh(geoHead, mat);
      h.position.y = 1.66;
      g.add(b, h);
      g.visible = false;
      scene.add(g);
      pool.push({ group: g, mat, life: 0, maxLife: 0.34 });
    }
    let cursor = 0;
    return {
      spawn(pos, rotY, tiltX) {
        const item = pool[cursor];
        cursor = (cursor + 1) % pool.length;
        item.group.position.copy(pos);
        item.group.rotation.set(tiltX, rotY, 0);
        item.life = item.maxLife;
        item.mat.opacity = 0.62;
        item.group.visible = true;
      },
      update(dt) {
        for (let i = 0; i < pool.length; i++) {
          const item = pool[i];
          if (item.life <= 0) continue;
          item.life -= dt;
          if (item.life <= 0) {
            item.group.visible = false;
          } else {
            item.mat.opacity = (item.life / item.maxLife) * 0.62;
          }
        }
      },
      clear() {
        for (let i = 0; i < pool.length; i++) {
          pool[i].life = 0;
          pool[i].group.visible = false;
        }
      },
    };
  }

  function createVfxPools(scene, rng) {
    // 110 池化 3D 火花/碎甲/火焰碎片
    const sparks = [];
    const sparkGeo = new THREE.OctahedronGeometry(0.11, 0);
    for (let i = 0; i < 110; i++) {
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
      sparks.push({
        mesh,
        mat,
        vx: 0, vy: 0, vz: 0,
        life: 0, maxLife: 0.5,
        gravity: 14,
        baseScale: 1,
      });
    }
    let sparkIdx = 0;

    // 10 池化 3D 冲击波环
    const rings = [];
    const ringGeo = new THREE.TorusGeometry(1.0, 0.08, 8, 32);
    for (let i = 0; i < 10; i++) {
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
      rings.push({ mesh, mat, life: 0, maxLife: 0.4, maxRadius: 3.0, horizontal: true });
    }
    let ringIdx = 0;

    // 魔剑士 3D 旋转法阵 + 坠落陨石
    const fireCircleTex = createRuneCircleTexture('#ff8b38', 'rgba(255,105,36,0.34)');
    const iceCircleTex = createRuneCircleTexture('#72eeff', 'rgba(84,225,255,0.34)');
    const spellCircleMat = new THREE.MeshBasicMaterial({
      map: fireCircleTex,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const spellCircle = new THREE.Mesh(new THREE.PlaneGeometry(5.8, 5.8), spellCircleMat);
    spellCircle.rotation.x = -Math.PI / 2;
    spellCircle.position.y = 0.06;
    spellCircle.visible = false;
    scene.add(spellCircle);

    const meteorGroup = new THREE.Group();
    const meteorCoreMat = new THREE.MeshStandardMaterial({
      color: 0x4b1d14,
      emissive: 0xff5a18,
      emissiveIntensity: 1.5,
      roughness: 0.5,
    });
    const meteorCore = new THREE.Mesh(new THREE.DodecahedronGeometry(0.86, 1), meteorCoreMat);
    const meteorAuraMat = new THREE.MeshBasicMaterial({
      color: 0xff9438,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const meteorAura = new THREE.Mesh(new THREE.SphereGeometry(1.22, 12, 12), meteorAuraMat);
    meteorGroup.add(meteorCore, meteorAura);
    meteorGroup.visible = false;
    scene.add(meteorGroup);

    return {
      fireCircleTex,
      iceCircleTex,
      spellCircle,
      spellCircleMat,
      meteorGroup,
      meteorCoreMat,
      meteorAuraMat,
      burstSparks(point, count, colorHex, speed = 7.5, spreadY = 5.5, scale = 1.0) {
        for (let i = 0; i < count; i++) {
          const sp = sparks[sparkIdx];
          sparkIdx = (sparkIdx + 1) % sparks.length;
          const a = rng() * Math.PI * 2;
          const spd = speed * (0.45 + rng() * 0.95);
          sp.mesh.position.set(
            point.x + (rng() - 0.5) * 0.45,
            Math.max(0.15, point.y + (rng() - 0.5) * 0.45),
            point.z + (rng() - 0.5) * 0.45
          );
          sp.vx = Math.cos(a) * spd;
          sp.vy = 1.5 + rng() * spreadY;
          sp.vz = Math.sin(a) * spd;
          sp.life = 0.34 + rng() * 0.36;
          sp.maxLife = sp.life;
          sp.baseScale = scale * (0.7 + rng() * 0.95);
          sp.mat.color.setHex(colorHex);
          sp.mat.opacity = 1;
          sp.mesh.visible = true;
        }
      },
      spawnRing(point, colorHex, maxRadius = 3.2, horizontal = true, maxLife = 0.42) {
        const r = rings[ringIdx];
        ringIdx = (ringIdx + 1) % rings.length;
        r.mesh.position.copy(point);
        if (horizontal) {
          r.mesh.rotation.set(Math.PI / 2, 0, 0);
        } else {
          r.mesh.rotation.set(0, rng() * Math.PI, 0);
        }
        r.maxRadius = maxRadius;
        r.life = maxLife;
        r.maxLife = maxLife;
        r.mat.color.setHex(colorHex);
        r.mat.opacity = 0.95;
        r.mesh.scale.setScalar(0.25);
        r.mesh.visible = true;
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
          if (sp.mesh.position.y < 0.08) {
            sp.mesh.position.y = 0.08;
            sp.vy *= -0.45;
            sp.vx *= 0.72;
            sp.vz *= 0.72;
          }
          sp.mesh.rotation.x += dt * 9;
          sp.mesh.rotation.y += dt * 7;
          const ratio = sp.life / sp.maxLife;
          sp.mat.opacity = ratio;
          sp.mesh.scale.setScalar(sp.baseScale * (0.35 + ratio * 0.85));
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
          const s = 0.25 + easeOutCubic(t) * r.maxRadius;
          r.mesh.scale.setScalar(s);
          r.mat.opacity = (1 - t) * 0.9;
        }
      },
      clear() {
        for (let i = 0; i < sparks.length; i++) {
          sparks[i].life = 0;
          sparks[i].mesh.visible = false;
        }
        for (let i = 0; i < rings.length; i++) {
          rings[i].life = 0;
          rings[i].mesh.visible = false;
        }
        spellCircle.visible = false;
        meteorGroup.visible = false;
      },
    };
  }

  // =========================================================================
  // 9. 通道 7：3D 投影池化伤害飘字系统
  // =========================================================================
  class DamageNumberPool {
    constructor(containerEl) {
      this.container = containerEl;
      this.pool = [];
      this.cursor = 0;
      this.tmp = new THREE.Vector3();
      for (let i = 0; i < 24; i++) {
        const el = document.createElement('div');
        el.className = 'dmg-num normal';
        containerEl.appendChild(el);
        this.pool.push({
          el,
          worldPos: new THREE.Vector3(),
          vy: 1.8,
          life: 0,
          maxLife: 0.95,
          scale: 1,
        });
      }
    }

    spawn(worldPos, text, cssClass = 'normal', maxLife = 0.95) {
      const item = this.pool[this.cursor];
      this.cursor = (this.cursor + 1) % this.pool.length;
      item.worldPos.copy(worldPos);
      item.vy = cssClass === 'crit' ? 1.55 : 1.35;
      item.life = maxLife;
      item.maxLife = maxLife;
      item.el.textContent = text;
      item.el.className = `dmg-num ${cssClass}`;
      item.el.style.display = 'block';
      item.el.style.opacity = '1';
    }

    update(dt, camera, width, height) {
      for (let i = 0; i < this.pool.length; i++) {
        const item = this.pool[i];
        if (item.life <= 0) continue;
        item.life -= dt;
        if (item.life <= 0) {
          item.el.style.display = 'none';
          continue;
        }
        item.worldPos.y += item.vy * dt;
        item.vy *= Math.pow(0.28, dt);

        this.tmp.copy(item.worldPos).project(camera);
        if (this.tmp.z > 1) {
          item.el.style.display = 'none';
          continue;
        }
        const sx = (this.tmp.x * 0.5 + 0.5) * width;
        const sy = (-this.tmp.y * 0.5 + 0.5) * height;
        const progress = 1 - item.life / item.maxLife;
        const popScale = progress < 0.14 ? 0.7 + (progress / 0.14) * 0.48 : 1.18 - (progress - 0.14) * 0.28;
        const alpha = progress > 0.68 ? Math.max(0, 1 - (progress - 0.68) / 0.32) : 1;

        item.el.style.display = 'block';
        item.el.style.opacity = alpha.toFixed(3);
        item.el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -50%) scale(${popScale.toFixed(2)})`;
      }
    }

    clear() {
      for (let i = 0; i < this.pool.length; i++) {
        this.pool[i].life = 0;
        this.pool[i].el.style.display = 'none';
      }
    }
  }

  // =========================================================================
  // 10. 七通道 FeedbackDirector（顿帧预算 / 防眩晕旋转震屏 / 首帧释放 / 缓冲 / 频控）
  // =========================================================================
  class FeedbackDirector {
    constructor(audio, vfx, dmgPool, bossRig, bossRimLight, fxLight) {
      this.audio = audio;
      this.vfx = vfx;
      this.dmgPool = dmgPool;
      this.bossRig = bossRig;
      this.bossRimLight = bossRimLight;
      this.fxLight = fxLight;

      this.simTime = 0;
      this.hitstopRemaining = 0;
      this.hitstopTotal = 0;
      this.hitstopHistory = [];
      this.flashTimestamps = [];
      this.trauma = 0;
      this.shakePitchDeg = 0;
      this.shakeYawDeg = 0;
      this.fovPulse = 0;

      this.bossRimTimer = 0;
      this.bossRimColor = new THREE.Color(0xffd27d);
      this.fxLightTimer = 0;

      this.pendingImpulses = [];
      this.inputBuffer = [];
      this.bufferHits = 0;
      this.lastCallout = { main: '', sub: '', timer: 0 };
    }

    reset() {
      this.simTime = 0;
      this.hitstopRemaining = 0;
      this.hitstopTotal = 0;
      this.hitstopHistory.length = 0;
      this.flashTimestamps.length = 0;
      this.trauma = 0;
      this.shakePitchDeg = 0;
      this.shakeYawDeg = 0;
      this.fovPulse = 0;
      this.bossRimTimer = 0;
      this.fxLightTimer = 0;
      this.pendingImpulses.length = 0;
      this.inputBuffer.length = 0;
      this.lastCallout = { main: '', sub: '', timer: 0 };
      this.bossRimLight.intensity = 0;
      this.fxLight.intensity = 0;
      this.bossRig.hitMaterials.forEach((m) => {
        m.emissive.setHex(0x000000);
        m.emissiveIntensity = 0;
      });
    }

    // 通道 6：120ms 真实时间输入缓冲
    pushInput(action) {
      this.inputBuffer.push({ action, timeMs: this.simTime * 1000 });
      if (this.inputBuffer.length > 6) this.inputBuffer.shift();
    }

    consumeInput(allowedActions) {
      const nowMs = this.simTime * 1000;
      this.inputBuffer = this.inputBuffer.filter((it) => nowMs - it.timeMs <= INPUT_BUFFER_MS);
      for (let i = 0; i < this.inputBuffer.length; i++) {
        if (allowedActions.includes(this.inputBuffer[i].action)) {
          const picked = this.inputBuffer.splice(i, 1)[0];
          if (nowMs - picked.timeMs >= 8) this.bufferHits += 1;
          return picked.action;
        }
      }
      return null;
    }

    // 通道 2：真实时间分级顿帧（严格 1s <= 300ms 预算）
    requestHitstop(frames) {
      const reqMs = frames * FRAME_DT * 1000;
      this._pruneWindows();
      const usedMs = this.getHitstopBudgetUsedMs();
      const availMs = Math.max(0, HITSTOP_BUDGET_MS_PER_SEC - usedMs);
      const grantedMs = Math.min(reqMs, availMs);
      if (grantedMs > 4) {
        const sec = grantedMs / 1000;
        if (sec > this.hitstopRemaining) {
          this.hitstopRemaining = sec;
          this.hitstopTotal = sec;
        }
        this.hitstopHistory.push({ t: this.simTime, ms: grantedMs });
      }
      return grantedMs;
    }

    getHitstopBudgetUsedMs() {
      let sum = 0;
      for (let i = 0; i < this.hitstopHistory.length; i++) sum += this.hitstopHistory[i].ms;
      return Math.min(HITSTOP_BUDGET_MS_PER_SEC, sum);
    }

    // 通道 1：大体型 Boss 边缘侧光受击提亮 + 闪光频控 <= 3/s
    triggerBossSideRim(hitPoint, colorHex) {
      this._pruneWindows();
      const allowed = this.flashTimestamps.length < FLASH_LIMIT_PER_SEC;
      this.bossRimColor.setHex(colorHex);
      if (allowed) {
        this.flashTimestamps.push(this.simTime);
        this.bossRimTimer = 0.17;
        this.bossRimLight.color.setHex(colorHex);
        this.bossRimLight.position.set(hitPoint.x + 1.4, Math.max(1.4, hitPoint.y + 0.5), hitPoint.z + 1.4);
        this.bossRimLight.intensity = 3.2;
      } else {
        // 超出 <=3/s 闸门：柔和衰减不闪屏
        this.bossRimTimer = Math.max(this.bossRimTimer, 0.08);
        this.bossRimLight.intensity = Math.min(this.bossRimLight.intensity, 1.1);
      }
    }

    triggerFxLight(point, colorHex, intensity = 3.6, duration = 0.24) {
      this.fxLight.color.setHex(colorHex);
      this.fxLight.position.set(point.x, Math.max(1.0, point.y), point.z);
      this.fxLight.intensity = intensity;
      this.fxLightTimer = duration;
    }

    // 通道 3：3D 相机旋转震屏（严禁平移）
    addTrauma(amount, fovKick = 0) {
      this.trauma = clamp(this.trauma + amount, 0, 1);
      if (fovKick > this.fovPulse) this.fovPulse = fovKick;
    }

    // 通道 4：顿帧结束后首帧再释放击退与粒子
    queuePostHitstopImpulse(fn) {
      if (this.hitstopRemaining > 0.001) {
        this.pendingImpulses.push(fn);
      } else {
        fn();
      }
    }

    callout(main, sub, duration = 1.45) {
      this.lastCallout.main = main;
      this.lastCallout.sub = sub;
      this.lastCallout.timer = duration;
    }

    _pruneWindows() {
      const cutoff = this.simTime - 1.0;
      while (this.hitstopHistory.length && this.hitstopHistory[0].t < cutoff) this.hitstopHistory.shift();
      while (this.flashTimestamps.length && this.flashTimestamps[0] < cutoff) this.flashTimestamps.shift();
    }

    stepRealTime(dt) {
      this.simTime += dt;
      this._pruneWindows();
      const nowMs = this.simTime * 1000;
      this.inputBuffer = this.inputBuffer.filter((it) => nowMs - it.timeMs <= INPUT_BUFFER_MS);

      const wasFrozen = this.hitstopRemaining > 0;
      if (this.hitstopRemaining > 0) {
        this.hitstopRemaining = Math.max(0, this.hitstopRemaining - dt);
      }
      const unfrozeThisTick = wasFrozen && this.hitstopRemaining <= 0;
      if (unfrozeThisTick && this.pendingImpulses.length > 0) {
        const list = this.pendingImpulses.splice(0);
        for (let i = 0; i < list.length; i++) list[i]();
      }

      // Trauma 衰减与旋转角度计算
      this.trauma = Math.max(0, this.trauma - dt * 2.15);
      const shake = this.trauma * this.trauma;
      const n1 = Math.sin(this.simTime * 54.0) * 0.65 + Math.cos(this.simTime * 87.3) * 0.35;
      const n2 = Math.cos(this.simTime * 48.7) * 0.65 + Math.sin(this.simTime * 79.1) * 0.35;
      this.shakePitchDeg = shake * 2.8 * n1;
      this.shakeYawDeg = shake * 3.4 * n2;
      this.fovPulse = Math.max(0, this.fovPulse - dt * 8.5);

      // Boss 侧光边缘提亮平滑衰减（侧光源为主，避免正面死白过曝）
      if (this.bossRimTimer > 0) {
        this.bossRimTimer = Math.max(0, this.bossRimTimer - dt);
        const k = this.bossRimTimer / 0.17;
        this.bossRimLight.intensity = k * 4.6;
        this.bossRig.hitMaterials.forEach((m) => {
          m.emissive.copy(this.bossRimColor);
          m.emissiveIntensity = k * 0.2;
        });
      } else {
        this.bossRimLight.intensity = 0;
        this.bossRig.hitMaterials.forEach((m) => {
          m.emissiveIntensity = 0;
        });
      }

      if (this.fxLightTimer > 0) {
        this.fxLightTimer = Math.max(0, this.fxLightTimer - dt);
        this.fxLight.intensity = Math.max(0, this.fxLight.intensity * Math.pow(0.06, dt));
      } else {
        this.fxLight.intensity = 0;
      }

      if (this.lastCallout.timer > 0) {
        this.lastCallout.timer = Math.max(0, this.lastCallout.timer - dt);
      }

      return this.hitstopRemaining > 0;
    }
  }

  // =========================================================================
  // 11. 主实验室引擎（集成实时交互 + ?autoscene=1 5 秒高光剧本）
  // =========================================================================
  class ActionFantasyLab {
    constructor() {
      const params = new URLSearchParams(window.location.search);
      this.isAutoSceneParam = params.get('autoscene') === '1';

      this.canvas = document.getElementById('glCanvas');
      this.viewportWrap = document.getElementById('viewportWrap');
      this.dom = {
        modeBadge: document.getElementById('modeBadge'),
        styleBadge: document.getElementById('styleBadge'),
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
        mPoise: document.getElementById('mPoise'),
        combatTip: document.getElementById('combatTip'),
        btnRiposte: document.getElementById('btnRiposte'),
        autoDemoBtn: document.getElementById('autoDemoBtn'),
        sfxToggle: document.getElementById('sfxToggle'),
        themeToggle: document.getElementById('themeToggle'),
        enchFireBtn: document.getElementById('enchFireBtn'),
        enchIceBtn: document.getElementById('enchIceBtn'),
      };

      this.rng = createRng(20261203);
      this.audio = new CombatAudio();

      // Three.js WebGLRenderer（离线 r147 + preserveDrawingBuffer 防截图黑屏）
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
      this.camera = new THREE.PerspectiveCamera(46, 16 / 9.2, 0.1, 80);
      this.cameraBaseFov = 46;
      this.camPos = new THREE.Vector3(0, 4.4, 8.6);
      this.camLook = new THREE.Vector3(0, 1.5, 0);

      this.env = buildCathedralScene(this.scene);
      this.knightRig = createKnightRig();
      this.bossRig = createBossRig();
      this.scene.add(this.knightRig.root);
      this.scene.add(this.bossRig.root);

      this.slashRibbon = createSlashRibbon(this.scene);
      this.afterimages = createAfterimagePool(this.scene);
      this.vfx = createVfxPools(this.scene, this.rng);
      this.dmgPool = new DamageNumberPool(document.getElementById('dmgPool'));
      this.feedback = new FeedbackDirector(
        this.audio,
        this.vfx,
        this.dmgPool,
        this.bossRig,
        this.env.bossRimLight,
        this.env.fxLight
      );

      this.keys = {};
      this.autoDemoActive = this.isAutoSceneParam;
      this.autoClock = 0;
      this.autoStepFlags = {};

      this.meteorState = {
        active: false,
        element: 'fire',
        timer: 0,
        duration: 0.72,
        impacted: false,
        startPos: new THREE.Vector3(),
        targetPos: new THREE.Vector3(),
      };

      this._tmpBase = new THREE.Vector3();
      this._tmpTip = new THREE.Vector3();
      this._tmpHit = new THREE.Vector3();
      this._fpsFrames = 0;
      this._fpsTimer = 0;
      this._displayFps = 60;

      this.resetCombat(this.isAutoSceneParam);
      this._bindUI();
      this._resize();
      window.addEventListener('resize', () => this._resize());

      // 立即渲染首帧（确保截屏零黑屏）
      this._updateRigs(0);
      this._updateCamera(0);
      this.renderer.render(this.scene, this.camera);
      this._syncHUD();

      // 暴露 GIF 确定性录帧接口
      window.ACTION_DEMO = {
        ready: true,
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
          style: this.player.style,
          enchant: this.player.enchant,
          playerState: this.player.state,
          bossState: this.boss.state,
          bossHp: Math.round(this.boss.hp),
          bossPoise: Math.round(this.boss.poise),
          hitstopMs: Math.round(this.feedback.hitstopRemaining * 1000),
          budgetMs: Math.round(this.feedback.getHitstopBudgetUsedMs()),
        }),
      };

      // 非 autoscene 才开启 rAF 自由循环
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
      const w = Math.max(320, Math.floor(rect.width));
      const h = Math.max(240, Math.floor(rect.height));
      this.vpWidth = w;
      this.vpHeight = h;
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
    }

    resetCombat(autoMode = this.autoDemoActive) {
      this.rng = createRng(20261203);
      this.feedback.reset();
      this.slashRibbon.clear();
      this.afterimages.clear();
      this.vfx.clear();
      this.dmgPool.clear();

      this.autoDemoActive = !!autoMode;
      this.autoClock = 0;
      this.autoStepFlags = {};

      this.player = {
        pos: new THREE.Vector3(-2.35, 0, 0.95),
        vel: new THREE.Vector3(),
        facing: Math.atan2(2.05 - -2.35, -0.55 - 0.95),
        hp: 1000,
        maxHp: 1000,
        hpTrail: 1000,
        hpTrailHold: 0,
        stamina: 100,
        maxStamina: 100,
        style: 'sword_shield',
        enchant: 'fire',
        state: 'idle',
        actionDef: null,
        actionFrame: 0,
        actionTime: 0,
        comboIdx: 0,
        comboResetTimer: 0,
        hitDealt: false,
        guardCounterWindow: 0,
        parrySucceeded: false,
        rollDir: new THREE.Vector3(1, 0, 0),
        rollDodgedThisUse: false,
        afterimageTimer: 0,
        walkCycle: 0,
        hurtTimer: 0,
      };

      this.boss = {
        pos: new THREE.Vector3(2.05, 0, -0.55),
        vel: new THREE.Vector3(),
        facing: Math.atan2(-2.35 - 2.05, 0.95 - -0.55),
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
        aiCooldown: 1.05,
        aiPattern: 0,
        staggerTimer: 0,
        recoilTimer: 0,
        burnStack: 0,
        burnTick: 0,
        frostStack: 0,
        frostTimer: 0,
        walkCycle: 0,
      };

      this.meteorState.active = false;
      this.vfx.spellCircle.visible = false;
      this.vfx.meteorGroup.visible = false;

      this.setStyle('sword_shield', true);
      this.setEnchant('fire', true);
      this._updateAutoButtonUI();
    }

    setStyle(styleId, silent = false) {
      if (!STYLES[styleId]) return;
      this.player.style = styleId;
      this.player.comboIdx = 0;

      this.knightRig.swordGroup.visible = styleId === 'sword_shield';
      this.knightRig.greatswordGroup.visible = styleId === 'greatsword';
      this.knightRig.spellbladeGroup.visible = styleId === 'spellblade';
      this.knightRig.bucklerGroup.visible = styleId !== 'greatsword';

      // 调整剑尖锚点长度以匹配武器
      if (styleId === 'greatsword') {
        this.knightRig.bladeTipAnchor.position.y = 2.18;
      } else if (styleId === 'spellblade') {
        this.knightRig.bladeTipAnchor.position.y = 1.66;
      } else {
        this.knightRig.bladeTipAnchor.position.y = 1.44;
      }

      document.querySelectorAll('#styleGrid .style-btn').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.style === styleId);
      });
      this.dom.styleBadge.textContent = STYLES[styleId].name;
      this.dom.playerStyleLabel.textContent = `圣殿骑士 · ${STYLES[styleId].shortName}`;
      this.dom.combatTip.textContent = STYLES[styleId].tip;

      if (!silent) {
        this.feedback.callout(`切换流派 · ${STYLES[styleId].name}`, STYLES[styleId].tip.slice(0, 34), 1.3);
      }
    }

    setEnchant(element, silent = false) {
      this.player.enchant = element === 'ice' ? 'ice' : 'fire';
      const isFire = this.player.enchant === 'fire';
      this.knightRig.sbBladeMat.color.setHex(isFire ? 0xffbe78 : 0xa0f4ff);
      this.knightRig.sbBladeMat.emissive.setHex(isFire ? 0xff5a18 : 0x26c6ff);
      this.knightRig.sbAura.material.color.setHex(isFire ? 0xff7b29 : 0x5ceeff);

      this.dom.enchFireBtn.classList.toggle('active', isFire);
      this.dom.enchIceBtn.classList.toggle('active', !isFire);

      if (!silent) {
        this.vfx.burstSparks(
          new THREE.Vector3(this.player.pos.x, 1.35, this.player.pos.z),
          14,
          isFire ? 0xff7b28 : 0x64eeff,
          4.2,
          3.8,
          0.95
        );
        this.feedback.callout(isFire ? '🔥 烈焰剑刃附魔' : '❄️ 霜冻剑刃附魔', '改变 3D 剑光与元素异常，火冰交替触发融化爆伤', 1.15);
      }
    }

    _updateAutoButtonUI() {
      const btn = this.dom.autoDemoBtn;
      if (!btn) return;
      btn.classList.toggle('demo-on', this.autoDemoActive);
      btn.textContent = this.autoDemoActive ? '⏸ 停止自动连招' : '▶ 自动高光连招';
      this.dom.modeBadge.textContent = this.isAutoSceneParam
        ? 'GIF 确定性录帧 (?autoscene=1)'
        : this.autoDemoActive
          ? '5s 高光连招演示中'
          : '实时可玩模式';
    }

    _bindUI() {
      const stopAutoIfInteractive = () => {
        if (this.autoDemoActive && !this.isAutoSceneParam) {
          this.autoDemoActive = false;
          this._updateAutoButtonUI();
        }
      };

      window.addEventListener('keydown', (e) => {
        if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
        const k = e.key.toLowerCase();
        if ([' ', 'w', 'a', 's', 'd', 'j', 'k', 'f', 'r', '1', '2', '3', 'e'].includes(k)) {
          if (k === ' ') e.preventDefault();
          stopAutoIfInteractive();
        }
        this.keys[k] = true;
        if (e.repeat) return;

        if (k === '1') this.setStyle('sword_shield');
        else if (k === '2') this.setStyle('greatsword');
        else if (k === '3') this.setStyle('spellblade');
        else if (k === 'e') this.setEnchant(this.player.enchant === 'fire' ? 'ice' : 'fire');
        else if (k === 'j') this.feedback.pushInput('light');
        else if (k === 'k') this.feedback.pushInput('heavy');
        else if (k === 'f') this.feedback.pushInput('parry');
        else if (k === ' ') this.feedback.pushInput('roll');
        else if (k === 'r') this.feedback.pushInput('riposte');
      });

      window.addEventListener('keyup', (e) => {
        this.keys[e.key.toLowerCase()] = false;
      });

      document.querySelectorAll('#styleGrid .style-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          stopAutoIfInteractive();
          this.setStyle(btn.dataset.style);
        });
      });

      this.dom.enchFireBtn.addEventListener('click', () => {
        stopAutoIfInteractive();
        this.setEnchant('fire');
      });
      this.dom.enchIceBtn.addEventListener('click', () => {
        stopAutoIfInteractive();
        this.setEnchant('ice');
      });

      document.getElementById('btnLight').addEventListener('click', () => {
        stopAutoIfInteractive();
        this.feedback.pushInput('light');
      });
      document.getElementById('btnHeavy').addEventListener('click', () => {
        stopAutoIfInteractive();
        this.feedback.pushInput('heavy');
      });
      document.getElementById('btnParry').addEventListener('click', () => {
        stopAutoIfInteractive();
        this.feedback.pushInput('parry');
      });
      document.getElementById('btnRoll').addEventListener('click', () => {
        stopAutoIfInteractive();
        this.feedback.pushInput('roll');
      });
      document.getElementById('btnRiposte').addEventListener('click', () => {
        stopAutoIfInteractive();
        this.feedback.pushInput('riposte');
      });
      document.getElementById('btnBossAttack').addEventListener('click', () => {
        stopAutoIfInteractive();
        this._forceBossMove('slam');
      });

      this.dom.autoDemoBtn.addEventListener('click', () => {
        if (this.isAutoSceneParam) return;
        this.autoDemoActive = !this.autoDemoActive;
        if (this.autoDemoActive) {
          this.resetCombat(true);
        } else {
          this._updateAutoButtonUI();
        }
      });

      document.getElementById('resetBtn').addEventListener('click', () => {
        this.resetCombat(this.autoDemoActive);
      });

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
    // 12. 确定性录帧步进（供 ?autoscene=1 与 record_gifs.py 调用）
    // =========================================================================
    deterministicStep(dtSec) {
      const clamped = clamp(Number(dtSec) || FRAME_DT, 0.001, 0.25);
      this._advanceFixed(clamped);
    }

    _advanceFixed(dt) {
      // 按 60Hz 固定子步切分，确保 2f / 7f / 10f 帧判定与顿帧在任意录帧率下完全一致
      const steps = Math.max(1, Math.round(dt / FRAME_DT));
      const subDt = dt / steps;
      for (let i = 0; i < steps; i++) {
        this._stepOneTick(subDt);
      }
      this._updateRigs(dt);
      this._updateCamera(dt);
      this.renderer.render(this.scene, this.camera);
      this.dmgPool.update(dt, this.camera, this.vpWidth || 900, this.vpHeight || 510);
      this._syncHUD();
    }

    // 5 秒循环高光剧本：13f翻滚闪重锤 → 小圆盾6f+12f精准弹反破韧10f顿帧 → 切烈焰附魔大剑致命处决 + 陨石咏唱轰击收尾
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

      // 0.02s: Boss 发动红光危技陨星重砸（侧景清晰可见高举巨锤红光十字星与地面红圈）
      once('bossSlam', 0.02, () => {
        this.player.pos.set(-2.15, 0, 0.85);
        this.boss.pos.set(1.85, 0, -0.45);
        this._faceTowards(this.player, this.boss.pos);
        this.setStyle('sword_shield', true);
        this._forceBossMove('slam');
        this.feedback.callout('👹 红光危技预警 · 13f 翻滚准备', '巨像高举破城巨锤（34f 前摇红光危技）', 0.9);
      });

      // 0.36s: 骑士侧前方发动 13f 蓝白残影翻滚，正好在 0.56s 锤落瞬间无伤穿过！
      once('rollDodge', 0.36, () => {
        this._startRoll(new THREE.Vector3(0.86, 0, -0.51).normalize());
      });

      // 0.88s: 翻滚起身后直剑快斩一击（2f 轻顿帧 + 银蓝刀光）
      once('quickSlash', 0.88, () => {
        this._faceTowards(this.player, this.boss.pos);
        this._startPlayerAttack('light');
      });

      // 1.18s: Boss 怒吼重锤横扫
      once('bossSweep', 1.18, () => {
        this.boss.pos.set(1.55, 0, -0.35);
        this.player.pos.set(-1.05, 0, 0.55);
        this._faceTowards(this.player, this.boss.pos);
        this._forceBossMove('sweep');
      });

      // 1.45s: 骑士精准小圆盾弹反（6f 前摇 + 12f 有效窗，在 1.60s 接住横扫触发 10f 顿帧 + 金光爆散 + 一键清韧跪地！）
      once('bucklerParry', 1.45, () => {
        this._faceTowards(this.player, this.boss.pos);
        this._startParry();
      });

      // 2.02s: 切换烈焰附魔特大巨剑发动致命处决 Riposte（10f 终结顿帧 + 1480 暴击 + 烈焰冲击波）
      once('switchFlameRiposte', 2.02, () => {
        this.setStyle('greatsword', true);
        this.setEnchant('fire', true);
        this.knightRig.gsBladeMat.emissive.setHex(0xff5e18);
        this.knightRig.gsBladeMat.emissiveIntensity = 0.88;
        this._startRiposte();
      });

      // 2.95s: 切魔剑士·烈焰附魔 + 咏唱旋转 3D 法阵召唤炽焰陨石于 ~3.85s 轰击引爆收尾！
      once('meteorFinale', 2.95, () => {
        this.knightRig.gsBladeMat.emissive.setHex(0xffaa2b);
        this.knightRig.gsBladeMat.emissiveIntensity = 0.08;
        this.player.pos.set(-2.55, 0, 1.05);
        this._faceTowards(this.player, this.boss.pos);
        this.setStyle('spellblade', true);
        this.setEnchant('fire', true);
        this._startPlayerAttack('heavy');
      });
    }

    _stepOneTick(dt) {
      // 环境火炬与尘埃微粒始终平稳运行
      this._updateEnvironment(dt);

      // 七通道实时时间推进（顿帧期间冻结战斗逻辑，但输入缓冲、相机抖动与侧光衰减持续工作）
      const isFrozen = this.feedback.stepRealTime(dt);

      if (this.autoDemoActive && !isFrozen) {
        this._driveAutoChoreography(dt);
      }

      if (!isFrozen) {
        this._updatePlayer(dt);
        this._updateBoss(dt);
        this._updateMeteor(dt);
        this.vfx.update(dt);
        this.afterimages.update(dt);
      }

      // 滞后残影血条（实时平滑更新）
      this._updateTrailBar(this.boss, dt);
      this._updateTrailBar(this.player, dt);
    }

    _updateTrailBar(entity, dt) {
      if (entity.hpTrailHold > 0) {
        entity.hpTrailHold = Math.max(0, entity.hpTrailHold - dt);
      } else if (entity.hpTrail > entity.hp) {
        entity.hpTrail = Math.max(entity.hp, entity.hpTrail - entity.maxHp * 0.42 * dt);
      } else {
        entity.hpTrail = entity.hp;
      }
    }

    _updateEnvironment(dt) {
      const t = this.feedback.simTime;
      for (let i = 0; i < this.env.torches.length; i++) {
        const tc = this.env.torches[i];
        const flick = 0.86 + Math.sin(t * 11.4 + tc.phase) * 0.1 + Math.cos(t * 19.7 + tc.phase) * 0.06;
        tc.light.intensity = 1.95 * flick;
        tc.flameOuter.scale.set(0.92 + (flick - 0.86), 0.9 + (flick - 0.84) * 1.4, 0.92 + (flick - 0.86));
        tc.flameInner.scale.set(0.95, 0.92 + (flick - 0.84) * 1.2, 0.95);
      }
      this.env.sanctumDisc.rotation.z += dt * 0.06;

      const arr = this.env.motePositions;
      for (let i = 0; i < arr.length; i += 3) {
        arr[i + 1] += dt * 0.32;
        if (arr[i + 1] > 9.0) arr[i + 1] = 0.4;
      }
      this.env.motes.geometry.attributes.position.needsUpdate = true;
    }

    _faceTowards(actor, targetPos) {
      actor.facing = Math.atan2(targetPos.x - actor.pos.x, targetPos.z - actor.pos.z);
    }

    // =========================================================================
    // 13. 玩家状态机与招式判定
    // =========================================================================
    _updatePlayer(dt) {
      const p = this.player;
      p.stamina = Math.min(p.maxStamina, p.stamina + (p.state === 'idle' ? 28 : 9) * dt);
      if (p.guardCounterWindow > 0) p.guardCounterWindow = Math.max(0, p.guardCounterWindow - dt);
      if (p.comboResetTimer > 0) {
        p.comboResetTimer = Math.max(0, p.comboResetTimer - dt);
        if (p.comboResetTimer === 0) p.comboIdx = 0;
      }
      if (p.hurtTimer > 0) p.hurtTimer = Math.max(0, p.hurtTimer - dt);

      // 动作状态推进
      if (p.state !== 'idle') {
        p.actionTime += dt;
        p.actionFrame = p.actionTime / FRAME_DT;

        const def = p.actionDef;
        const totalF = def.startup + def.active + def.recovery;

        if (p.state === 'roll') {
          const speed = p.actionFrame < 17 ? 7.4 : 2.1;
          p.pos.addScaledVector(p.rollDir, speed * dt);
          p.facing = Math.atan2(p.rollDir.x, p.rollDir.z);

          // 4f–17f 无敌帧期间每隔 3 帧生成蓝白 3D 残影
          if (p.actionFrame >= ROLL_DEF.specialStart && p.actionFrame <= ROLL_DEF.specialEnd) {
            p.afterimageTimer -= dt;
            if (p.afterimageTimer <= 0) {
              this.afterimages.spawn(p.pos, p.facing, 0.35);
              p.afterimageTimer = 0.048;
            }
          }
        } else if (p.state === 'attack') {
          // 起手小步踏前 + 面向 Boss
          if (p.actionFrame < def.startup) {
            const desired = Math.atan2(this.boss.pos.x - p.pos.x, this.boss.pos.z - p.pos.z);
            p.facing = lerpAngle(p.facing, desired, clamp(dt * 12, 0, 1));
            if (def.arc !== 'cast' && p.pos.distanceTo(this.boss.pos) > 2.35) {
              p.pos.x += Math.sin(p.facing) * 2.2 * dt;
              p.pos.z += Math.cos(p.facing) * 2.2 * dt;
            }
          }
          // 判定帧命中检测
          if (!p.hitDealt && p.actionFrame >= def.startup && p.actionFrame <= def.startup + def.active) {
            if (def.arc === 'cast') {
              p.hitDealt = true;
              this._launchMeteor();
            } else {
              this._resolvePlayerMeleeHit(def);
            }
          }
        } else if (p.state === 'riposte') {
          const dist = p.pos.distanceTo(this.boss.pos);
          if (p.actionFrame < def.startup && dist > 2.05) {
            this._faceTowards(p, this.boss.pos);
            p.pos.x += Math.sin(p.facing) * 8.5 * dt;
            p.pos.z += Math.cos(p.facing) * 8.5 * dt;
          }
          if (!p.hitDealt && p.actionFrame >= def.startup) {
            p.hitDealt = true;
            this._resolveRiposteImpact();
          }
        } else if (p.state === 'parry') {
          this._faceTowards(p, this.boss.pos);
        }

        // 检查取消窗口消费 120ms 缓冲队列
        const canCancel = def.cancelAt ? p.actionFrame >= def.cancelAt : p.actionFrame >= totalF - 3;
        if (canCancel && !this.autoDemoActive) {
          const buffered = this.feedback.consumeInput(['riposte', 'roll', 'parry', 'heavy', 'light']);
          if (buffered) {
            this._executePlayerAction(buffered);
            return;
          }
        }

        if (p.actionFrame >= totalF) {
          p.state = 'idle';
          p.actionDef = null;
          p.actionFrame = 0;
          p.actionTime = 0;
        }
      }

      // 空闲态：消费缓冲队列 + WASD 移动
      if (p.state === 'idle') {
        if (!this.autoDemoActive) {
          const buffered = this.feedback.consumeInput(['riposte', 'roll', 'parry', 'heavy', 'light']);
          if (buffered) {
            this._executePlayerAction(buffered);
            return;
          }
        }

        let mx = 0;
        let mz = 0;
        if (!this.autoDemoActive) {
          if (this.keys.w) mz -= 1;
          if (this.keys.s) mz += 1;
          if (this.keys.a) mx -= 1;
          if (this.keys.d) mx += 1;
        }
        const len = Math.hypot(mx, mz);
        if (len > 0.01) {
          mx /= len;
          mz /= len;
          const moveSpeed = 5.4;
          p.pos.x += mx * moveSpeed * dt;
          p.pos.z += mz * moveSpeed * dt;
          p.facing = lerpAngle(p.facing, Math.atan2(mx, mz), clamp(dt * 14, 0, 1));
          p.walkCycle += dt * 11;
        } else {
          const desired = Math.atan2(this.boss.pos.x - p.pos.x, this.boss.pos.z - p.pos.z);
          p.facing = lerpAngle(p.facing, desired, clamp(dt * 6, 0, 1));
        }
      }

      // 保持竞技场半径与角色碰撞分离
      this._clampToArena(p.pos);
      this._separateActors();
    }

    _executePlayerAction(act) {
      if (act === 'riposte') {
        if (this.boss.state === 'staggered') {
          this._startRiposte();
        } else {
          this.feedback.callout('需先破韧跪地', '用小圆盾 F 弹反或特大巨剑重劈清空 Boss 韧性后即可处决', 1.1);
        }
        return;
      }
      if (act === 'roll') {
        let dx = 0;
        let dz = 0;
        if (this.keys.w) dz -= 1;
        if (this.keys.s) dz += 1;
        if (this.keys.a) dx -= 1;
        if (this.keys.d) dx += 1;
        const dir = Math.hypot(dx, dz) > 0.01
          ? new THREE.Vector3(dx, 0, dz).normalize()
          : new THREE.Vector3(Math.sin(this.player.facing), 0, Math.cos(this.player.facing));
        this._startRoll(dir);
        return;
      }
      if (act === 'parry') {
        this._startParry();
        return;
      }
      if (act === 'light' && this.boss.state === 'staggered' && this.player.pos.distanceTo(this.boss.pos) < 4.4) {
        this._startRiposte();
        return;
      }
      if (act === 'light' || act === 'heavy') {
        this._startPlayerAttack(act);
      }
    }

    _startRoll(dir) {
      const p = this.player;
      p.state = 'roll';
      p.actionDef = ROLL_DEF;
      p.actionFrame = 0;
      p.actionTime = 0;
      p.rollDir.copy(dir);
      p.rollDodgedThisUse = false;
      p.afterimageTimer = 0;
      p.stamina = Math.max(0, p.stamina - 18);
      this.audio.play('roll');
    }

    _startParry() {
      const p = this.player;
      const def = STYLES[p.style].parry;
      p.state = 'parry';
      p.actionDef = def;
      p.actionFrame = 0;
      p.actionTime = 0;
      p.parrySucceeded = false;
      p.stamina = Math.max(0, p.stamina - 14);
      this.audio.play('swing');
    }

    _startPlayerAttack(kind) {
      const p = this.player;
      const st = STYLES[p.style];
      let def;
      if (kind === 'light') {
        def = st.light[p.comboIdx % st.light.length];
        p.comboIdx = (p.comboIdx + 1) % st.light.length;
        p.comboResetTimer = 1.2;
      } else {
        if (p.style === 'sword_shield' && p.guardCounterWindow > 0) {
          def = st.guardCounter;
          p.guardCounterWindow = 0;
          this.feedback.callout('⚡ 防御反击 GUARD COUNTER!', '金色高削韧反斩触发', 1.2);
        } else {
          def = st.heavy;
        }
        p.comboIdx = 0;
      }

      p.state = 'attack';
      p.actionDef = def;
      p.actionFrame = 0;
      p.actionTime = 0;
      p.hitDealt = false;
      p.stamina = Math.max(0, p.stamina - (kind === 'heavy' ? 26 : 12));
      this.audio.play('swing');

      // 魔剑士咏唱：起手立即在 Boss 脚下展开 3D 旋转符文法阵
      if (def.arc === 'cast') {
        const isFire = p.enchant === 'fire';
        this.vfx.spellCircleMat.map = isFire ? this.vfx.fireCircleTex : this.vfx.iceCircleTex;
        this.vfx.spellCircleMat.needsUpdate = true;
        this.vfx.spellCircle.position.set(this.boss.pos.x, 0.06, this.boss.pos.z);
        this.vfx.spellCircle.visible = true;
        this.vfx.spellCircleMat.opacity = 0.92;
        this.feedback.callout(
          isFire ? '🔥 法阵咏唱 · 炽焰陨石' : '❄️ 法阵咏唱 · 极冰陨星',
          '3D 旋转法阵锁定 Boss 坐标',
          1.25
        );
      }
    }

    _startRiposte() {
      const p = this.player;
      p.state = 'riposte';
      p.actionDef = RIPOSTE_DEF;
      p.actionFrame = 0;
      p.actionTime = 0;
      p.hitDealt = false;
      this.audio.play('swing');
      this.feedback.callout('⚔️ 致命处决 RIPOSTE!', '贯穿遗迹巨像胸口弱点核心 · 10f 终结顿帧', 1.65);
    }

    _resolvePlayerMeleeHit(def) {
      const p = this.player;
      const b = this.boss;
      const dist = p.pos.distanceTo(b.pos);
      if (dist > def.reach + 0.55) return;

      p.hitDealt = true;
      const hitPoint = new THREE.Vector3(
        lerp(p.pos.x, b.pos.x, 0.68),
        1.75,
        lerp(p.pos.z, b.pos.z, 0.68)
      );

      let dmg = def.dmg;
      let labelClass = def.tier === 'crit' ? 'crit' : def.tier === 'heavy' ? 'heavy' : 'normal';
      let sparkColor = def.tier === 'crit' ? 0xffe46b : def.tier === 'heavy' ? 0xffb347 : 0x8beeff;

      // 魔剑士元素附魔与火/冰状态反应
      let reactionText = null;
      if (p.style === 'spellblade') {
        const isFire = p.enchant === 'fire';
        labelClass = isFire ? 'fire' : 'ice';
        sparkColor = isFire ? 0xff7b2c : 0x62ecff;
        if (isFire) {
          if (b.frostStack >= 30) {
            b.frostStack = 0;
            dmg += 320;
            reactionText = '🔥×❄️ 融化热震 +320!';
            labelClass = 'react';
          } else {
            b.burnStack = Math.min(100, b.burnStack + 40);
          }
        } else {
          if (b.burnStack >= 30) {
            b.burnStack = 0;
            dmg += 320;
            reactionText = '❄️×🔥 骤冷碎裂 +320!';
            labelClass = 'react';
          } else {
            b.frostStack = Math.min(100, b.frostStack + 40);
            b.frostTimer = 5.0;
          }
        }
      }

      // 应用伤害与削韧
      this._damageBoss(dmg, def.poise, hitPoint, sparkColor, def.hitstopF, def.trauma, labelClass, `${dmg}`);
      if (reactionText) {
        this.dmgPool.spawn(new THREE.Vector3(hitPoint.x, hitPoint.y + 0.72, hitPoint.z), reactionText, 'react', 1.15);
      }
      this.audio.play(def.hitstopF >= 5 ? 'heavyHit' : 'lightHit');
    }

    _resolveRiposteImpact() {
      const b = this.boss;
      const hitPoint = new THREE.Vector3(b.pos.x + 0.15, 2.35, b.pos.z);
      const isFire = this.player.enchant === 'fire';
      const color = isFire ? 0xff9a38 : 0xffe56b;

      this._damageBoss(
        RIPOSTE_DEF.dmg,
        0,
        hitPoint,
        color,
        RIPOSTE_DEF.hitstopF,
        RIPOSTE_DEF.trauma,
        'crit',
        `${RIPOSTE_DEF.dmg} RIPOSTE!`
      );
      this.feedback.addTrauma(0.45, 3.2);
      this.feedback.triggerFxLight(hitPoint, 0xffaa38, 5.2, 0.36);
      this.audio.play('riposte');

      // 顿帧释放首帧冲击波 + 巨像起身后退
      this.feedback.queuePostHitstopImpulse(() => {
        this.vfx.spawnRing(new THREE.Vector3(b.pos.x, 1.85, b.pos.z), 0xffe46b, 4.4, false, 0.48);
        this.vfx.spawnRing(new THREE.Vector3(b.pos.x, 0.12, b.pos.z), 0xff7b28, 4.8, true, 0.52);
        this.vfx.burstSparks(hitPoint, 36, 0xff9d38, 10.5, 7.5, 1.35);
        this.vfx.burstSparks(hitPoint, 18, 0xfff0a0, 8.2, 6.2, 1.0);
        b.state = 'idle';
        b.poise = b.maxPoise;
        b.aiCooldown = 1.15;
        b.recoilTimer = 0.48;
      });
    }

    _launchMeteor() {
      const isFire = this.player.enchant === 'fire';
      this.meteorState.active = true;
      this.meteorState.element = this.player.enchant;
      this.meteorState.timer = 0;
      this.meteorState.duration = 0.54;
      this.meteorState.impacted = false;
      this.meteorState.targetPos.set(this.boss.pos.x, 0.25, this.boss.pos.z);
      this.meteorState.startPos.set(this.boss.pos.x - 4.2, 12.2, this.boss.pos.z - 2.6);

      this.vfx.meteorCoreMat.emissive.setHex(isFire ? 0xff5a18 : 0x38d8ff);
      this.vfx.meteorAuraMat.color.setHex(isFire ? 0xff9636 : 0x7ef2ff);
      this.vfx.meteorGroup.position.copy(this.meteorState.startPos);
      this.vfx.meteorGroup.visible = true;
    }

    _updateMeteor(dt) {
      const m = this.meteorState;
      if (this.vfx.spellCircle.visible) {
        this.vfx.spellCircle.rotation.z += dt * 2.4;
      }
      if (!m.active) {
        if (this.vfx.spellCircle.visible && this.player.state !== 'attack') {
          this.vfx.spellCircleMat.opacity = Math.max(0, this.vfx.spellCircleMat.opacity - dt * 1.8);
          if (this.vfx.spellCircleMat.opacity <= 0.02) this.vfx.spellCircle.visible = false;
        }
        return;
      }

      m.timer += dt;
      const t = clamp(m.timer / m.duration, 0, 1);
      const eased = t * t;
      this.vfx.meteorGroup.position.lerpVectors(m.startPos, m.targetPos, eased);
      this.vfx.meteorGroup.rotation.x += dt * 7;
      this.vfx.meteorGroup.rotation.y += dt * 5;

      // 陨石坠落尾焰粒子
      const isFire = m.element === 'fire';
      this.vfx.burstSparks(this.vfx.meteorGroup.position, 2, isFire ? 0xff7c28 : 0x78f0ff, 2.2, 1.5, 0.85);

      if (t >= 1 && !m.impacted) {
        m.impacted = true;
        m.active = false;
        this.vfx.meteorGroup.visible = false;

        const impact = new THREE.Vector3(m.targetPos.x, 1.5, m.targetPos.z);
        const col = isFire ? 0xff7b28 : 0x62eeff;
        const dmg = 860;

        if (isFire) this.boss.burnStack = Math.min(100, this.boss.burnStack + 60);
        else {
          this.boss.frostStack = Math.min(100, this.boss.frostStack + 60);
          this.boss.frostTimer = 5.5;
        }

        this._damageBoss(
          dmg,
          52,
          impact,
          col,
          7,
          0.86,
          isFire ? 'fire' : 'ice',
          `${dmg} METEOR!`
        );
        this.feedback.addTrauma(0.38, 2.8);
        this.feedback.triggerFxLight(impact, col, 5.6, 0.42);
        this.audio.play('meteor');
        this.feedback.callout(
          isFire ? '☄️ 炽焰陨石轰击 · 7f 重顿帧' : '❄️ 极冰陨星轰击 · 7f 重顿帧',
          '顿帧首帧引爆冲击波 + 碎甲火花 + 灼烧/霜冻异常',
          1.45
        );

        this.feedback.queuePostHitstopImpulse(() => {
          this.vfx.spawnRing(new THREE.Vector3(m.targetPos.x, 0.15, m.targetPos.z), col, 5.4, true, 0.56);
          this.vfx.spawnRing(new THREE.Vector3(m.targetPos.x, 1.2, m.targetPos.z), 0xffe88c, 3.6, false, 0.44);
          this.vfx.burstSparks(impact, 40, col, 11.0, 8.2, 1.35);
        });
      }
    }

    _damageBoss(dmg, poiseDmg, hitPoint, sparkColor, hitstopF, trauma, cssClass, labelText) {
      const b = this.boss;
      b.hp = Math.max(0, b.hp - dmg);
      b.hpTrailHold = 0.26;
      if (b.hp <= 0) {
        // 实验室循环体验：击破归零时自动刷新 Boss 血量继续演练并提示斩杀
        b.hp = b.maxHp;
        b.hpTrail = b.maxHp;
        this.feedback.callout('🏆 铁陨巨像已击破！', '圣殿重置 Boss 血量以便继续连段实测', 1.7);
      }

      // 削韧计算（跪地状态不重复破韧）
      let brokePoise = false;
      if (b.state !== 'staggered' && poiseDmg > 0) {
        b.poise = Math.max(0, b.poise - poiseDmg);
        b.poiseRegenDelay = 2.8;
        if (b.poise <= 0) {
          brokePoise = true;
        }
      }

      // 通道 1/2/3/4/7 同步调度
      this.feedback.triggerBossSideRim(hitPoint, sparkColor);
      this.feedback.requestHitstop(hitstopF);
      this.feedback.addTrauma(trauma, hitstopF >= 7 ? 2.2 : 0.7);
      this.dmgPool.spawn(hitPoint, labelText, cssClass, cssClass === 'crit' ? 1.25 : 0.95);

      const kbDir = new THREE.Vector3().subVectors(b.pos, this.player.pos);
      kbDir.y = 0;
      if (kbDir.lengthSq() < 0.001) kbDir.set(1, 0, 0);
      kbDir.normalize();
      const kbStrength = hitstopF >= 7 ? 0.65 : 0.24;

      // 通道 4：顿帧结束后首帧才释放击退与碎甲火花！
      this.feedback.queuePostHitstopImpulse(() => {
        b.pos.addScaledVector(kbDir, kbStrength);
        this._clampToArena(b.pos);
        b.recoilTimer = hitstopF >= 7 ? 0.34 : 0.16;
        this.vfx.burstSparks(hitPoint, hitstopF >= 7 ? 26 : 12, sparkColor, hitstopF >= 7 ? 9.0 : 6.0, 5.8, hitstopF >= 7 ? 1.15 : 0.85);
        if (hitstopF >= 7) {
          this.vfx.spawnRing(hitPoint, sparkColor, 3.0, false, 0.36);
        }
        if (brokePoise) {
          this._triggerBossStagger('💥 韧性击破 STAGGERED!', '巨像双膝跪地 · 按 J / R 发动致命处决 Riposte！');
        }
      });
    }

    _triggerBossStagger(mainText, subText) {
      const b = this.boss;
      b.state = 'staggered';
      b.moveDef = null;
      b.poise = 0;
      b.staggerTimer = 3.6;
      this.feedback.callout(mainText, subText, 1.85);
    }

    // =========================================================================
    // 14. Boss AI、红光危技与精准弹反/13f 无敌帧交互判定
    // =========================================================================
    _forceBossMove(moveId) {
      const def = BOSS_MOVES[moveId] || BOSS_MOVES.slam;
      const b = this.boss;
      b.state = 'attack';
      b.moveDef = def;
      b.moveFrame = 0;
      b.moveTime = 0;
      b.hitDealt = false;
      this._faceTowards(b, this.player.pos);
    }

    _updateBoss(dt) {
      const b = this.boss;
      const p = this.player;

      if (b.recoilTimer > 0) b.recoilTimer = Math.max(0, b.recoilTimer - dt);

      // 元素灼烧/霜冻持续状态
      if (b.burnStack > 0) {
        b.burnTick += dt;
        if (b.burnTick >= 0.7) {
          b.burnTick = 0;
          b.burnStack = Math.max(0, b.burnStack - 14);
          b.hp = Math.max(1, b.hp - 48);
          this.dmgPool.spawn(new THREE.Vector3(b.pos.x + 0.4, 2.35, b.pos.z), '48 灼烧', 'fire', 0.72);
        }
      }
      if (b.frostTimer > 0) {
        b.frostTimer = Math.max(0, b.frostTimer - dt);
        if (b.frostTimer === 0) b.frostStack = 0;
      }

      // 隐性韧性恢复（2.8s 未受击开始缓慢恢复）
      if (b.state !== 'staggered') {
        if (b.poiseRegenDelay > 0) {
          b.poiseRegenDelay = Math.max(0, b.poiseRegenDelay - dt);
        } else if (b.poise < b.maxPoise) {
          b.poise = Math.min(b.maxPoise, b.poise + 18 * dt);
        }
      }

      // 跪地处决硬直态
      if (b.state === 'staggered') {
        b.staggerTimer -= dt;
        if (b.staggerTimer <= 0 && !this.autoDemoActive) {
          b.state = 'idle';
          b.poise = b.maxPoise;
          b.aiCooldown = 1.0;
        }
        return;
      }

      // Boss 攻击招式推进
      if (b.state === 'attack' && b.moveDef) {
        const speedMult = b.frostStack >= 35 ? 0.85 : 1.0;
        b.moveTime += dt * speedMult;
        b.moveFrame = b.moveTime / FRAME_DT;
        const def = b.moveDef;
        const totalF = def.startup + def.active + def.recovery;

        if (b.moveFrame < def.startup * 0.72) {
          const desired = Math.atan2(p.pos.x - b.pos.x, p.pos.z - b.pos.z);
          b.facing = lerpAngle(b.facing, desired, clamp(dt * 4.2, 0, 1));
        }

        // 砸地特效在判定帧首帧触发
        if (!b.hitDealt && b.moveFrame >= def.startup && b.moveFrame <= def.startup + def.active) {
          this._resolveBossAttackCheck(def);
        }

        if (b.moveFrame >= totalF) {
          b.state = 'idle';
          b.moveDef = null;
          b.moveFrame = 0;
          b.moveTime = 0;
          b.aiCooldown = 1.25;
        }
        return;
      }

      // 空闲追击与出招节奏（非 autoscene 下由 AI 自主出招）
      const dist = b.pos.distanceTo(p.pos);
      const desired = Math.atan2(p.pos.x - b.pos.x, p.pos.z - b.pos.z);
      b.facing = lerpAngle(b.facing, desired, clamp(dt * 5.0, 0, 1));

      if (!this.autoDemoActive) {
        if (dist > 3.1) {
          const spd = b.frostStack >= 35 ? 1.8 : 2.35;
          b.pos.x += Math.sin(b.facing) * spd * dt;
          b.pos.z += Math.cos(b.facing) * spd * dt;
          b.walkCycle += dt * 5.2;
        }
        b.aiCooldown -= dt;
        if (b.aiCooldown <= 0 && dist < 4.55) {
          const order = ['sweep', 'slam', 'bash'];
          const pick = order[b.aiPattern % order.length];
          b.aiPattern++;
          this._forceBossMove(pick);
        }
      }

      this._clampToArena(b.pos);
    }

    _resolveBossAttackCheck(def) {
      const b = this.boss;
      const p = this.player;
      const dist = b.pos.distanceTo(p.pos);

      // 锤头砸地地面震波视觉
      if (def.id === 'slam' && b.moveFrame >= def.startup && !b._slamRingSpawned) {
        b._slamRingSpawned = true;
        const slamPt = new THREE.Vector3(
          b.pos.x + Math.sin(b.facing) * 2.1,
          0.12,
          b.pos.z + Math.cos(b.facing) * 2.1
        );
        this.vfx.spawnRing(slamPt, 0xff5166, 4.2, true, 0.45);
        this.vfx.burstSparks(slamPt, 20, 0xff7b42, 7.5, 5.2, 1.05);
        this.feedback.addTrauma(0.32, 0.8);
        this.audio.play('heavyHit');
      }
      if (b.moveFrame < def.startup) b._slamRingSpawned = false;

      if (dist > def.range) return;

      // 1) 优先判定：玩家正处于小圆盾弹反有效窗（6f–18f）
      if (p.state === 'parry' && def.parryable) {
        const pd = p.actionDef;
        if (p.actionFrame >= pd.specialStart && p.actionFrame <= pd.specialEnd) {
          b.hitDealt = true;
          b._slamRingSpawned = false;
          p.parrySucceeded = true;
          p.guardCounterWindow = 1.6;

          const clashPt = new THREE.Vector3(
            lerp(p.pos.x, b.pos.x, 0.45),
            1.55,
            lerp(p.pos.z, b.pos.z, 0.45)
          );

          // 精准弹反：10f 顿帧 + 金色火花爆散 + 一键清韧跪地！
          this.feedback.requestHitstop(10);
          this.feedback.triggerBossSideRim(clashPt, 0xffe46b);
          this.feedback.triggerFxLight(clashPt, 0xffe872, 5.8, 0.42);
          this.feedback.addTrauma(0.82, 3.0);
          this.audio.play('parry');
          this.dmgPool.spawn(clashPt, 'PARRY! 弹反破韧', 'parry', 0.72);

          this.feedback.queuePostHitstopImpulse(() => {
            this.vfx.spawnRing(clashPt, 0xffe872, 4.6, false, 0.5);
            this.vfx.spawnRing(new THREE.Vector3(p.pos.x, 0.14, p.pos.z), 0x7ef2ff, 3.8, true, 0.44);
            this.vfx.burstSparks(clashPt, 38, 0xffe266, 11.2, 7.4, 1.25);
            this.vfx.burstSparks(clashPt, 16, 0x86f0ff, 8.6, 5.2, 0.95);
            this._triggerBossStagger('🛡 精准弹反 PARRY · 10f 顿帧！', 'Boss 韧性清零跪地 · 按 J / R 处决或按 K 防御反击！');
          });
          return;
        }
      }

      // 2) 判定：玩家处于翻滚 13f 无敌帧（4f–17f）
      if (p.state === 'roll' && p.actionFrame >= ROLL_DEF.specialStart && p.actionFrame <= ROLL_DEF.specialEnd) {
        if (!p.rollDodgedThisUse) {
          p.rollDodgedThisUse = true;
          b.hitDealt = true; // 魂系标准无敌帧穿越：成功 i-frame 穿过本次攻击判定后，同招剩余判定帧不再二次命中
          const pt = new THREE.Vector3(p.pos.x, 1.85, p.pos.z);
          this.dmgPool.spawn(pt, 'PERFECT DODGE · 13f i-frame', 'parry', 0.92);
          this.vfx.spawnRing(new THREE.Vector3(p.pos.x, 0.85, p.pos.z), 0x72eaff, 2.2, false, 0.35);
          this.feedback.triggerFxLight(pt, 0x72eaff, 2.8, 0.2);
          this.audio.play('dodge');
          this.feedback.callout('💨 13f 无敌帧极限闪避！', '蓝白残影零伤穿过重锤判定', 1.15);
        }
        return;
      }

      // 3) 处决无敌保护
      if (p.state === 'riposte') return;

      // 4) 命中玩家（检查特大巨剑 10f–26f 高韧金光霸体窗）
      b.hitDealt = true;
      b._slamRingSpawned = false;
      const inHyperArmor = p.state === 'attack'
        && p.actionDef
        && p.actionDef.specialKind === 'armor'
        && p.actionFrame >= p.actionDef.specialStart
        && p.actionFrame <= p.actionDef.specialEnd;

      const finalDmg = inHyperArmor ? Math.round(def.dmg * 0.45) : def.dmg;
      p.hp = Math.max(80, p.hp - finalDmg);
      p.hpTrailHold = 0.25;
      p.hurtTimer = inHyperArmor ? 0.1 : 0.28;
      if (p.hp <= 100) p.hp = p.maxHp; // 实验室防死亡中断

      const hitPt = new THREE.Vector3(p.pos.x, 1.35, p.pos.z);
      this.dmgPool.spawn(hitPt, inHyperArmor ? `-${finalDmg} 霸体硬扛!` : `-${finalDmg}`, inHyperArmor ? 'heavy' : 'player-hit', 1.0);
      this.vfx.burstSparks(hitPt, 16, inHyperArmor ? 0xffc852 : 0xff5a6f, 6.8, 4.5, 1.0);
      this.feedback.addTrauma(inHyperArmor ? 0.42 : 0.56, 1.0);
      this.audio.play('heavyHit');

      if (inHyperArmor) {
        this.feedback.callout('🛡️ 金光霸体硬扛换血！', '10f–26f 高韧窗减伤 55% 且不打断蓄力重劈', 1.3);
      } else {
        const push = new THREE.Vector3().subVectors(p.pos, b.pos).setY(0).normalize();
        p.pos.addScaledVector(push, 0.72);
      }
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
      const dx = this.player.pos.x - this.boss.pos.x;
      const dz = this.player.pos.z - this.boss.pos.z;
      const dist = Math.hypot(dx, dz);
      const minDist = 1.75;
      if (dist < minDist && dist > 0.001) {
        const push = (minDist - dist) * 0.5;
        const nx = dx / dist;
        const nz = dz / dist;
        this.player.pos.x += nx * push;
        this.player.pos.z += nz * push;
        this.boss.pos.x -= nx * push * 0.4;
        this.boss.pos.z -= nz * push * 0.4;
      }
    }

    // =========================================================================
    // 15. 3D 关节动画与刀光丝带驱动
    // =========================================================================
    _updateRigs(dt) {
      const t = this.feedback.simTime;
      const p = this.player;
      const k = this.knightRig;

      k.root.position.copy(p.pos);
      k.root.rotation.y = p.facing;

      // 默认姿势复位
      k.bodyPivot.position.y = 0.98 + Math.sin(t * 3.4) * 0.02;
      k.bodyPivot.rotation.set(0, 0, 0);
      k.torso.rotation.set(0.06, 0, 0);
      k.leftArm.rotation.set(0.32, 0.2, 0.16);
      k.leftForearm.rotation.set(-0.7, 0, 0);
      k.rightArm.rotation.set(0.18, -0.15, -0.18);
      k.rightForearm.rotation.set(-0.45, 0, 0);
      k.weaponMount.rotation.set(Math.PI / 2, 0, 0);
      k.parryAura.material.opacity = 0;
      k.hyperArmorMesh.material.opacity = 0;

      // 步态插值
      const moving = p.state === 'idle' && (this.keys.w || this.keys.a || this.keys.s || this.keys.d);
      const gait = moving ? Math.sin(p.walkCycle) : 0;
      k.leftLeg.rotation.x = gait * 0.62;
      k.rightLeg.rotation.x = -gait * 0.62;
      k.capeUpper.rotation.x = 0.22 + Math.abs(gait) * 0.35 + Math.sin(t * 4.5) * 0.05;
      k.capeLower.rotation.x = 0.18 + Math.abs(gait) * 0.25 + Math.cos(t * 5.2) * 0.06;

      let recordTrail = false;
      let trailColor = 0x72dcff;
      if (p.style === 'greatsword') trailColor = 0xffc456;
      if (p.style === 'spellblade') trailColor = p.enchant === 'fire' ? 0xff7828 : 0x62ecff;

      if (p.state === 'roll') {
        const prog = clamp(p.actionFrame / 28, 0, 1);
        const inIframe = p.actionFrame >= ROLL_DEF.specialStart && p.actionFrame <= ROLL_DEF.specialEnd;
        k.bodyPivot.rotation.x = prog * Math.PI * 2;
        k.bodyPivot.position.y = 0.72 + Math.sin(prog * Math.PI) * 0.32;
        k.capeUpper.rotation.x = 1.1;
        k.footRing.material.color.setHex(inIframe ? 0x7ef2ff : 0x5ce1e6);
        k.footRing.material.opacity = inIframe ? 0.9 : 0.42;
      } else if (p.state === 'parry') {
        const pd = p.actionDef;
        const inWin = p.actionFrame >= pd.specialStart && p.actionFrame <= pd.specialEnd;
        const swing = inWin ? 1 : p.actionFrame < pd.specialStart ? p.actionFrame / pd.specialStart : Math.max(0, 1 - (p.actionFrame - pd.specialEnd) / pd.recovery);
        k.torso.rotation.y = lerp(-0.35, 0.55, swing);
        k.leftArm.rotation.set(-1.15 * swing, 0.55 * swing, 0.45);
        k.leftForearm.rotation.set(-0.35, 0.2, 0);
        k.rightArm.rotation.set(0.4, -0.5, -0.45);
        k.parryAura.material.opacity = inWin ? 0.92 : 0;
        k.parryAura.rotation.z = t * 8;
        k.footRing.material.color.setHex(inWin ? 0xffe46b : 0x5ce1e6);
      } else if (p.state === 'attack' && p.actionDef) {
        const def = p.actionDef;
        const f = p.actionFrame;
        const sProg = clamp(f / def.startup, 0, 1);
        const aProg = clamp((f - def.startup) / def.active, 0, 1);
        const rProg = clamp((f - def.startup - def.active) / def.recovery, 0, 1);

        // 特大巨剑 10f–26f 金光高韧霸体环
        if (def.specialKind === 'armor' && f >= def.specialStart && f <= def.specialEnd) {
          k.hyperArmorMesh.material.opacity = 0.42 + Math.sin(t * 28) * 0.1;
          k.hyperArmorMesh.rotation.y = t * 4.5;
          k.gsBladeMat.emissiveIntensity = 0.72;
        } else if (!this.autoDemoActive) {
          k.gsBladeMat.emissiveIntensity = 0.1;
        }

        if (def.arc === 'cast') {
          // 咏唱举剑指天
          const lift = f < def.startup ? easeOutCubic(sProg) : 1 - easeInOutQuad(rProg);
          k.rightArm.rotation.set(-2.35 * lift, 0, -0.25);
          k.leftArm.rotation.set(-1.4 * lift, 0.4, 0.3);
          k.torso.rotation.x = -0.18 * lift;
        } else if (def.arc === 'overhead') {
          if (f < def.startup) {
            const w = easeOutCubic(sProg);
            k.rightArm.rotation.set(-2.55 * w, -0.15, -0.12);
            k.torso.rotation.x = -0.28 * w;
          } else if (f <= def.startup + def.active) {
            const sw = easeOutCubic(aProg);
            k.rightArm.rotation.set(lerp(-2.55, 0.95, sw), 0, 0);
            k.torso.rotation.x = lerp(-0.28, 0.42, sw);
            recordTrail = true;
          } else {
            k.rightArm.rotation.set(lerp(0.95, 0.18, rProg), 0, 0);
            k.torso.rotation.x = lerp(0.42, 0.06, rProg);
          }
        } else if (def.arc === 'thrust') {
          if (f < def.startup) {
            k.torso.rotation.y = -0.45 * sProg;
            k.rightArm.rotation.set(0.45, -0.4, -0.2);
          } else if (f <= def.startup + def.active) {
            k.torso.rotation.y = lerp(-0.45, 0.55, aProg);
            k.rightArm.rotation.set(-1.35, 0, 0);
            k.torso.rotation.x = 0.28;
            recordTrail = true;
          } else {
            k.torso.rotation.y = lerp(0.55, 0, rProg);
            k.rightArm.rotation.set(lerp(-1.35, 0.18, rProg), 0, 0);
          }
        } else {
          // 左右横斩
          const sign = def.arc === 'left' ? -1 : 1;
          if (f < def.startup) {
            k.torso.rotation.y = -0.75 * sign * sProg;
            k.rightArm.rotation.set(-0.85 * sProg, -0.7 * sign * sProg, -0.65 * sign * sProg);
          } else if (f <= def.startup + def.active) {
            const sw = easeOutCubic(aProg);
            k.torso.rotation.y = lerp(-0.75 * sign, 0.95 * sign, sw);
            k.rightArm.rotation.set(-1.05, lerp(-0.7 * sign, 0.95 * sign, sw), -0.45 * sign);
            recordTrail = true;
          } else {
            k.torso.rotation.y = lerp(0.95 * sign, 0, rProg);
            k.rightArm.rotation.set(lerp(-1.05, 0.18, rProg), lerp(0.95 * sign, -0.15, rProg), -0.18);
          }
        }
      } else if (p.state === 'riposte') {
        const f = p.actionFrame;
        if (f < 10) {
          const w = f / 10;
          k.torso.rotation.x = 0.35 * w;
          k.rightArm.rotation.set(-1.55 * w, 0, 0);
          k.bodyPivot.position.y = 0.92;
        } else if (f < 22) {
          k.torso.rotation.x = 0.45;
          k.rightArm.rotation.set(-1.62, 0, 0);
          k.leftArm.rotation.set(-0.9, 0.4, 0.3);
          recordTrail = true;
          trailColor = 0xff922e;
        } else {
          const r = clamp((f - 22) / 20, 0, 1);
          k.torso.rotation.x = lerp(0.45, 0.06, r);
          k.rightArm.rotation.set(lerp(-1.62, 0.18, r), 0, 0);
        }
      } else {
        k.footRing.material.color.setHex(0x5ce1e6);
        k.footRing.material.opacity = 0.42;
      }

      // 更新矩阵并推送 3D 刀光丝带
      k.root.updateMatrixWorld(true);
      if (recordTrail) {
        k.bladeBaseAnchor.getWorldPosition(this._tmpBase);
        k.bladeTipAnchor.getWorldPosition(this._tmpTip);
        this.slashRibbon.push(this._tmpBase, this._tmpTip, trailColor);
      } else if (dt > 0) {
        this.slashRibbon.decay();
      }

      // Boss 3D 关节动画
      const b = this.boss;
      const br = this.bossRig;
      br.root.position.copy(b.pos);
      br.root.rotation.y = b.facing;

      const recoil = b.recoilTimer > 0 ? Math.sin((b.recoilTimer / 0.34) * Math.PI) * 0.28 : 0;
      br.pelvis.position.y = 1.55 + Math.sin(t * 2.2) * 0.03;
      br.torso.rotation.set(-recoil, 0, 0);
      br.head.rotation.set(recoil * 0.6, 0, 0);
      br.leftArm.rotation.set(0.25, 0.15, 0.22);
      br.rightArm.rotation.set(0.15, -0.15, -0.22);
      br.leftLeg.rotation.x = Math.sin(b.walkCycle) * 0.42;
      br.rightLeg.rotation.x = -Math.sin(b.walkCycle) * 0.42;
      br.starMat.opacity = 0;
      br.groundWarning.material.opacity = 0;
      br.riposteHalo.material.opacity = 0;
      br.hammerHeadMat.emissiveIntensity = 0.14 + Math.sin(t * 4) * 0.06;

      // 弱点光环脉动
      br.chestWeakRing.rotation.z = t * 1.4;
      br.headWeakRing.rotation.z = -t * 1.8;

      if (b.state === 'staggered') {
        // 破韧双膝跪地 + 垂首露胸口金色处决环
        br.pelvis.position.y = 0.98;
        br.torso.rotation.x = 0.42;
        br.head.rotation.x = 0.55;
        br.leftLeg.rotation.x = -0.95;
        br.rightLeg.rotation.x = 0.65;
        br.rightArm.rotation.set(0.65, 0, -0.42);
        br.leftArm.rotation.set(0.55, 0, 0.35);
        br.riposteHalo.material.opacity = 0.72 + Math.sin(t * 14) * 0.24;
        br.riposteHalo.scale.setScalar(1 + Math.sin(t * 12) * 0.12);
      } else if (b.state === 'attack' && b.moveDef) {
        const def = b.moveDef;
        const f = b.moveFrame;
        const sProg = clamp(f / def.startup, 0, 1);
        const aProg = clamp((f - def.startup) / def.active, 0, 1);
        const rProg = clamp((f - def.startup - def.active) / def.recovery, 0, 1);

        if (def.danger && f < def.startup) {
          // 红光危技前兆星芒 + 地面红圈预警
          const pulse = 0.65 + Math.sin(t * 32) * 0.35;
          br.starMat.opacity = pulse;
          br.dangerStar.rotation.z = t * 6;
          br.hammerHeadMat.emissiveIntensity = 1.65;
          br.groundWarning.material.opacity = 0.25 + sProg * 0.42;
          br.groundWarning.scale.setScalar(0.55 + sProg * 0.5);
        }

        if (def.id === 'slam') {
          if (f < def.startup) {
            const w = easeOutCubic(sProg);
            br.rightArm.rotation.set(-2.65 * w, 0, -0.25);
            br.leftArm.rotation.set(-1.35 * w, 0.3, 0.2);
            br.torso.rotation.x = -0.35 * w;
          } else if (f <= def.startup + def.active) {
            const sw = easeOutCubic(aProg);
            br.rightArm.rotation.set(lerp(-2.65, 0.78, sw), 0, -0.1);
            br.torso.rotation.x = lerp(-0.35, 0.48, sw);
          } else {
            br.rightArm.rotation.set(lerp(0.78, 0.15, rProg), 0, -0.22);
            br.torso.rotation.x = lerp(0.48, 0, rProg);
          }
        } else if (def.id === 'sweep') {
          if (f < def.startup) {
            const w = easeOutCubic(sProg);
            br.torso.rotation.y = -0.95 * w;
            br.rightArm.rotation.set(-0.9 * w, -0.85 * w, -0.85 * w);
            br.hammerHeadMat.emissiveIntensity = 0.95;
          } else if (f <= def.startup + def.active) {
            const sw = easeOutCubic(aProg);
            br.torso.rotation.y = lerp(-0.95, 1.1, sw);
            br.rightArm.rotation.set(-1.05, lerp(-0.85, 0.95, sw), -0.6);
          } else {
            br.torso.rotation.y = lerp(1.1, 0, rProg);
            br.rightArm.rotation.set(lerp(-1.05, 0.15, rProg), 0, -0.22);
          }
        } else {
          // 盾撞
          if (f < def.startup) {
            br.torso.rotation.y = 0.55 * sProg;
            br.leftArm.rotation.set(-0.9 * sProg, 0.55 * sProg, 0.2);
          } else if (f <= def.startup + def.active) {
            br.torso.rotation.x = 0.38;
            br.leftArm.rotation.set(-1.25, 0.4, 0.1);
          } else {
            br.torso.rotation.x = lerp(0.38, 0, rProg);
          }
        }
      }
    }

    // =========================================================================
    // 16. 通道 3：3D 相机跟随 + 防眩晕 Pitch/Yaw trauma² 旋转震屏（禁平移！）
    // =========================================================================
    _updateCamera(dt) {
      const midX = lerp(this.player.pos.x, this.boss.pos.x, 0.48);
      const midZ = lerp(this.player.pos.z, this.boss.pos.z, 0.48);
      const dist = this.player.pos.distanceTo(this.boss.pos);

      // 侧 3/4 电影对决视角：骑士在左前景、巨像在右中景，双角色轮廓与火盆建筑 100% 清晰分离，且完全避开顶部 Boss 血条！
      const desiredPos = new THREE.Vector3(
        midX - 0.55,
        3.55 + dist * 0.12,
        midZ + 7.25 + dist * 0.34
      );
      const desiredLook = new THREE.Vector3(midX + 0.12, 2.08, midZ - 0.25);

      const alpha = dt <= 0 ? 1 : clamp(dt * 5.2, 0, 1);
      this.camPos.lerp(desiredPos, alpha);
      this.camLook.lerp(desiredLook, alpha);

      // 严禁在震屏时平移 camera.position！只叠加局部 Pitch/Yaw 旋转抖动
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);
      this.camera.rotateX(THREE.MathUtils.degToRad(this.feedback.shakePitchDeg));
      this.camera.rotateY(THREE.MathUtils.degToRad(this.feedback.shakeYawDeg));

      const targetFov = this.cameraBaseFov + this.feedback.fovPulse;
      if (Math.abs(this.camera.fov - targetFov) > 0.02) {
        this.camera.fov = targetFov;
        this.camera.updateProjectionMatrix();
      }
    }

    // =========================================================================
    // 17. 右侧 60fps 帧表与七通道遥测 HUD 同步
    // =========================================================================
    _syncHUD() {
      const b = this.boss;
      const p = this.player;
      const fb = this.feedback;

      // Boss 残影血条与隐性韧性条
      const bHpPct = (b.hp / b.maxHp) * 100;
      const bTrailPct = (b.hpTrail / b.maxHp) * 100;
      this.dom.bossHpFill.style.width = `${bHpPct.toFixed(1)}%`;
      this.dom.bossHpTrail.style.width = `${bTrailPct.toFixed(1)}%`;
      this.dom.bossHpText.textContent = `${Math.round(b.hp)} / ${b.maxHp}`;

      const poisePct = (b.poise / b.maxPoise) * 100;
      this.dom.bossPoiseFill.style.width = `${poisePct.toFixed(1)}%`;
      this.dom.bossPoiseFill.classList.toggle('broken', b.state === 'staggered');
      this.dom.bossPoiseText.textContent = b.state === 'staggered'
        ? `跪地硬直 ${b.staggerTimer.toFixed(1)}s`
        : `${Math.round(b.poise)} / ${b.maxPoise}`;

      if (b.state === 'staggered') {
        this.dom.bossStateTag.textContent = '★ 破韧跪地 · 可致命处决 RIPOSTE';
        this.dom.bossStateTag.className = 'boss-state-tag stagger';
      } else if (b.state === 'attack' && b.moveDef) {
        this.dom.bossStateTag.textContent = `${b.moveDef.label} (${Math.floor(b.moveFrame)}f)`;
        this.dom.bossStateTag.className = b.moveDef.danger ? 'boss-state-tag danger' : 'boss-state-tag';
      } else {
        this.dom.bossStateTag.textContent = '重铠巡弋对峙';
        this.dom.bossStateTag.className = 'boss-state-tag';
      }

      // Boss 元素异常 / 处决提示胶囊
      const pills = [];
      if (b.state === 'staggered') pills.push('<span class="el-pill riposte">⚡ 按 J / R 致命处决 RIPOSTE</span>');
      if (b.burnStack > 0) pills.push(`<span class="el-pill fire">🔥 灼烧 ${Math.round(b.burnStack)}%</span>`);
      if (b.frostStack > 0) pills.push(`<span class="el-pill ice">❄️ 霜冻 ${Math.round(b.frostStack)}%</span>`);
      this.dom.bossStatusPills.innerHTML = pills.join('');

      this.dom.btnRiposte.classList.toggle('riposte-ready', b.state === 'staggered');

      // 玩家左下角状态条
      this.dom.playerHpFill.style.width = `${((p.hp / p.maxHp) * 100).toFixed(1)}%`;
      this.dom.playerHpTrail.style.width = `${((p.hpTrail / p.maxHp) * 100).toFixed(1)}%`;
      this.dom.playerHpText.textContent = `${Math.round(p.hp)} / ${p.maxHp}`;
      this.dom.playerStFill.style.width = `${((p.stamina / p.maxStamina) * 100).toFixed(1)}%`;

      const pFlags = [];
      if (p.state === 'roll' && p.actionFrame >= ROLL_DEF.specialStart && p.actionFrame <= ROLL_DEF.specialEnd) {
        pFlags.push('<span class="pflag iframe">i-frame 无敌帧 13f</span>');
      }
      if (p.state === 'parry' && p.actionDef && p.actionFrame >= p.actionDef.specialStart && p.actionFrame <= p.actionDef.specialEnd) {
        pFlags.push('<span class="pflag parry">PARRY 弹反有效窗</span>');
      }
      if (p.state === 'attack' && p.actionDef && p.actionDef.specialKind === 'armor' && p.actionFrame >= p.actionDef.specialStart && p.actionFrame <= p.actionDef.specialEnd) {
        pFlags.push('<span class="pflag armor">金光高韧霸体 10–26f</span>');
      }
      if (fb.hitstopRemaining > 0) {
        pFlags.push(`<span class="pflag hitstop">顿帧 ${Math.ceil(fb.hitstopRemaining / FRAME_DT)}f</span>`);
      }
      this.dom.playerFlags.innerHTML = pFlags.join('');

      // 播报条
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

        let phase = 'Recovery 收招';
        if (f < def.startup) phase = 'Startup 前摇';
        else if (f < def.startup + def.active) phase = 'Active 有效判定';
        this.dom.framePhaseLabel.textContent = `阶段: ${phase}`;

        if (def.specialKind) {
          this.dom.fbSpecial.style.display = 'block';
          this.dom.fbSpecial.className = `fb-special ${def.specialKind}`;
          this.dom.fbSpecial.style.left = `${((def.specialStart / total) * 100).toFixed(1)}%`;
          this.dom.fbSpecial.style.width = `${(((def.specialEnd - def.specialStart) / total) * 100).toFixed(1)}%`;
        } else {
          this.dom.fbSpecial.style.display = 'none';
        }
      } else {
        this.dom.frameActionName.textContent = '待机 Idle';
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

      // 七通道遥测数字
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
      this.dom.mPoise.textContent = b.state === 'staggered'
        ? '0 · 可处决!'
        : `${Math.round(b.poise)} · 未破韧`;
    }
  }

  // 启动实验室
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => new ActionFantasyLab());
  } else {
    new ActionFantasyLab();
  }
})();
