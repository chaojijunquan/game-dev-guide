(function (global) {
  'use strict';

  const C = global.PixelActionCore;
  if (!C) {
    console.error('[WuxiaPixel] PixelActionCore not loaded.');
    return;
  }

  const {
    PAL,
    hexToABGR,
    darkenABGR,
    bayerPass,
    EASE,
    FB,
    Mask,
    VerletPixelCape,
    SquashSpring,
    GhostBar,
    PixelAudio,
    FeedbackDirector,
  } = C;

  // Custom Wuxia ink-moonlight bamboo courtyard palette extensions
  const WP = {
    SKY_TOP: hexToABGR('#0a1219'),
    SKY_MID: hexToABGR('#112028'),
    SKY_LOW: hexToABGR('#182f36'),
    MTN_FAR: hexToABGR('#13252c'),
    MTN_NEAR: hexToABGR('#0e1c22'),
    MOON_CORE: hexToABGR('#edf9f2'),
    MOON_HALO: hexToABGR('#6ad9b8'),
    BAMBOO_SH: hexToABGR('#12362d'),
    BAMBOO_MID: hexToABGR('#1f5948'),
    BAMBOO_HI: hexToABGR('#489c7c'),
    LEAF_MID: hexToABGR('#2e7d60'),
    LEAF_HI: hexToABGR('#5fd4a8'),
    TILE_DARK: hexToABGR('#162126'),
    TILE_MID: hexToABGR('#213239'),
    TILE_HI: hexToABGR('#324b54'),
    TILE_LINE: hexToABGR('#0d1519'),
    LANTERN_STONE: hexToABGR('#3c4d52'),
    LANTERN_HI: hexToABGR('#657d84'),
    HAT_SH: hexToABGR('#785728'),
    HAT_MID: hexToABGR('#ba8f49'),
    HAT_HI: hexToABGR('#e8c87a'),
    ROBE_SH: hexToABGR('#1d4447'),
    ROBE_MID: hexToABGR('#377274'),
    ROBE_HI: hexToABGR('#c8ece6'),
    BOSS_ARMOR_SH: hexToABGR('#191a24'),
    BOSS_ARMOR_MID: hexToABGR('#2e3142'),
    BOSS_ARMOR_HI: hexToABGR('#575e78'),
    SEAL_RED: hexToABGR('#c91f2e'),
    SEAL_HI: hexToABGR('#ff5462'),
  };

  // 13x13 crisp pixel seal bitmap for 朱红篆印「斩」(左车右斤，笔画分明)
  const ZHAN_SEAL_13 = [
    '0010000001110',
    '1111100111000',
    '0010000100000',
    '0111100100000',
    '0101000111110',
    '0111100100100',
    '0010000100100',
    '1111110100100',
    '0010000100100',
    '0010001000100',
    '0010001000100',
    '0010010000100',
    '0010000000100',
  ];

  // 9x9 pixel danger icon 「危」
  const WEI_ICON_9 = [
    '000111000',
    '001000100',
    '011111110',
    '010000000',
    '010111100',
    '010100100',
    '010101100',
    '010100001',
    '100011111',
  ];

  const WEAPONS = {
    tangdao: {
      id: 'tangdao',
      name: '唐横刀',
      bladeType: 'tangdao',
      bladeLen: 27,
      bladeW: 3,
      trailPal: [PAL.W, PAL.JADE_HI, PAL.JADE_MID],
      bladePal: {
        type: 'tangdao',
        grip: PAL.INK_DEEP,
        guard: PAL.GOLD_MID,
        bladeSh: PAL.STEEL_SH,
        bladeMid: PAL.STEEL_HI,
        bladeHi: PAL.STEEL_GLINT,
        edge: PAL.W,
      },
      comboSpecs: [
        { name: '流云·斜劈', ant: 5, act: 4, fol: 6, rec: 8, a0: -2.2, a1: 0.75, rOut: 34, rIn: 14, dmg: 12, posture: 14, hs: 2, thrust: false },
        { name: '流云·逆撩', ant: 4, act: 4, fol: 6, rec: 8, a0: 1.15, a1: -1.75, rOut: 35, rIn: 14, dmg: 14, posture: 16, hs: 2, thrust: false },
        { name: '流云·横斩', ant: 6, act: 5, fol: 7, rec: 9, a0: -1.55, a1: 1.55, rOut: 38, rIn: 13, dmg: 18, posture: 20, hs: 3, thrust: false },
        { name: '流云·回身一闪', ant: 7, act: 5, fol: 9, rec: 11, a0: -2.45, a1: 1.1, rOut: 42, rIn: 12, dmg: 26, posture: 28, hs: 5, thrust: false },
      ],
    },
    spear: {
      id: 'spear',
      name: '红缨长枪',
      bladeType: 'spear',
      bladeLen: 36,
      bladeW: 3,
      trailPal: [PAL.W, PAL.GOLD_HI, PAL.RED_HI],
      bladePal: {
        type: 'spear',
        grip: PAL.LEATHER_SH,
        gripHi: PAL.LEATHER_MID,
        guard: PAL.RED_HI,
        tassel: PAL.RED_HI,
        bladeSh: PAL.STEEL_SH,
        bladeMid: PAL.STEEL_HI,
        bladeHi: PAL.STEEL_GLINT,
        edge: PAL.W,
      },
      comboSpecs: [
        { name: '骤雨·中平刺', ant: 5, act: 4, fol: 5, rec: 8, a0: -0.35, a1: 0.35, rOut: 44, rIn: 24, dmg: 13, posture: 15, hs: 2, thrust: true },
        { name: '骤雨·连环花', ant: 4, act: 4, fol: 5, rec: 7, a0: 0.45, a1: -0.45, rOut: 46, rIn: 24, dmg: 15, posture: 17, hs: 2, thrust: true },
        { name: '骤雨·扫千军', ant: 6, act: 5, fol: 7, rec: 9, a0: -1.8, a1: 1.2, rOut: 44, rIn: 18, dmg: 20, posture: 22, hs: 3, thrust: false },
        { name: '骤雨·贯虹破阵', ant: 8, act: 6, fol: 9, rec: 11, a0: -0.25, a1: 0.25, rOut: 52, rIn: 22, dmg: 30, posture: 32, hs: 6, thrust: true },
      ],
    },
    taiji: {
      id: 'taiji',
      name: '太极剑',
      bladeType: 'taiji',
      bladeLen: 26,
      bladeW: 2.5,
      trailPal: [PAL.W, PAL.CYAN_HI, PAL.INK_DEEP],
      bladePal: {
        type: 'taiji',
        grip: PAL.INK_DEEP,
        guard: PAL.GOLD_HI,
        bladeSh: PAL.CYAN_SH,
        bladeMid: PAL.STEEL_HI,
        bladeHi: PAL.CYAN_GLINT,
        edge: PAL.W,
      },
      comboSpecs: [
        { name: '太极·云手点剑', ant: 5, act: 4, fol: 6, rec: 8, a0: -1.8, a1: 1.0, rOut: 34, rIn: 15, dmg: 11, posture: 16, hs: 2, thrust: false },
        { name: '太极·阴阳画圆', ant: 5, act: 5, fol: 6, rec: 8, a0: 1.4, a1: -2.0, rOut: 36, rIn: 14, dmg: 14, posture: 19, hs: 2, thrust: false },
        { name: '太极·拨云见日', ant: 6, act: 5, fol: 7, rec: 9, a0: -2.2, a1: 1.4, rOut: 38, rIn: 13, dmg: 17, posture: 23, hs: 3, thrust: false },
        { name: '太极·两仪归元', ant: 7, act: 6, fol: 9, rec: 10, a0: -2.6, a1: 2.1, rOut: 40, rIn: 13, dmg: 24, posture: 34, hs: 5, thrust: false },
      ],
    },
  };

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function drawBitmapPattern(fb, pattern, cx, cy, scale, col, shadowCol) {
    const rows = pattern.length;
    const cols = pattern[0].length;
    const s = Math.max(1, scale | 0);
    const x0 = Math.round(cx - (cols * s) * 0.5);
    const y0 = Math.round(cy - (rows * s) * 0.5);
    for (let r = 0; r < rows; r++) {
      const line = pattern[r];
      for (let c = 0; c < cols; c++) {
        if (line[c] === '1') {
          if (shadowCol) fb.rect(x0 + c * s + 1, y0 + r * s + 1, s, s, shadowCol);
          fb.rect(x0 + c * s, y0 + r * s, s, s, col);
        }
      }
    }
  }

  // Draw crisp pixel Taiji Yin-Yang disc directly onto FB (supports Side and Iso vertical tilt)
  function drawPixelTaiji(fb, cx, cy, radius, rot, tiltY, alpha) {
    if (radius < 4 || alpha <= 0.02) return;
    const ty = tiltY === undefined ? 0.42 : tiltY;
    const cos = Math.cos(rot), sin = Math.sin(rot);
    const rOut = radius;
    const rInner = radius * 0.86;
    const rHalf = rInner * 0.5;
    const rDot = Math.max(1.5, rInner * 0.16);
    const minX = Math.max(0, Math.floor(cx - rOut - 2));
    const maxX = Math.min(fb.w - 1, Math.ceil(cx + rOut + 2));
    const minY = Math.max(0, Math.floor(cy - rOut * ty - 2));
    const maxY = Math.min(fb.h - 1, Math.ceil(cy + rOut * ty + 2));
    const invTy = 1 / Math.max(0.2, ty);

    for (let y = minY; y <= maxY; y++) {
      const dy = (y - cy) * invTy;
      const row = y * fb.w;
      for (let x = minX; x <= maxX; x++) {
        const dx = x - cx;
        const dist = Math.hypot(dx, dy);
        if (dist > rOut) continue;
        if (alpha < 0.99 && !bayerPass(x, y, alpha)) continue;

        if (dist > rInner) {
          fb.u32[row + x] = dist > rOut - 1.4 ? PAL.JADE_HI : PAL.CYAN_GLINT;
          continue;
        }
        // Rotate into local Taiji coordinates
        const lx = dx * cos + dy * sin;
        const ly = -dx * sin + dy * cos;

        const dTop = Math.hypot(lx, ly + rHalf);
        const dBot = Math.hypot(lx, ly - rHalf);
        let isYang = lx >= 0;
        if (dTop <= rHalf) isYang = true;
        if (dBot <= rHalf) isYang = false;
        if (dTop <= rDot) isYang = false;
        if (dBot <= rDot) isYang = true;

        fb.u32[row + x] = isYang ? PAL.W : PAL.INK_DEEP;
      }
    }
  }

  // =========================================================================
  // Single Wuxia Pixel Arena Simulation Instance (instantiated twice: OFF & ON)
  // =========================================================================
  class WuxiaArena {
    constructor(opts) {
      this.isOn = !!opts.enabled;
      this.w = opts.w || 260;
      this.h = opts.h || 156;
      this.view = opts.view || 'side'; // 'side' | 'iso'
      this.channels = opts.channels || {
        hitstop: true,
        flashDim: true,
        crescent: true,
        squash: true,
        shake: true,
        particles: true,
        audio: true,
      };
      this.audio = opts.audio || new PixelAudio();
      this.onLog = opts.onLog || null;

      this.fb = new FB(this.w, this.h);
      this.playerMask = new Mask(96, 86);
      this.bossMask = new Mask(104, 92);

      this.director = new FeedbackDirector({
        enabled: this.isOn,
        maxBudgetFrames: 18,
        maxFlashPerSec: 3,
        maxParticles: 240,
        maxTexts: 32,
        bufferWindow: 8,
        audio: this.audio,
      });

      this.weaponId = 'tangdao';
      this.playerCape = new VerletPixelCape(5, 4.4, 0.16, 0.86);
      this.bossCape = new VerletPixelCape(5, 5.2, 0.24, 0.87);
      this.playerSpring = new SquashSpring(0.30, 0.17);
      this.bossSpring = new SquashSpring(0.28, 0.18);

      this.bossHpBar = new GhostBar(100, 14, 0.085);
      this.bossPostureBar = new GhostBar(100, 10, 0.12);
      this.playerHpBar = new GhostBar(100, 12, 0.10);

      // Ambient courtyard bamboo + falling leaves (deterministic, organic spacing)
      this.bamboos = [];
      for (let i = 0; i < 12; i++) {
        const u = i / 11;
        this.bamboos.push({
          xFrac: 0.04 + u * 0.92 + Math.sin(i * 3.7) * 0.028,
          thickness: (i % 3 === 0) ? 3 : 2,
          phase: i * 1.13,
          depth: (i % 2 === 0) ? 1 : 0,
          seed: (i * 37 + 13) % 100,
        });
      }
      this.leaves = [];
      for (let i = 0; i < 18; i++) {
        this.leaves.push({
          x: (i * 47) % 320,
          y: (i * 29) % 140,
          vx: 0.25 + (i % 4) * 0.12,
          vy: 0.22 + (i % 3) * 0.1,
          phase: i * 1.1,
        });
      }

      this.pendingAutoEvents = [];
      this.banner = { text: '', col: PAL.GOLD_HI, life: 0, maxLife: 34 };
      this.reset();
    }

    resize(w, h) {
      if (this.w === w && this.h === h) return;
      this.w = w;
      this.h = h;
      this.fb = new FB(w, h);
      this.groundY = this.view === 'iso' ? Math.round(h * 0.75) : Math.round(h * 0.78);
      this.player.x = clamp(this.player.x, 28, w - 28);
      this.boss.x = clamp(this.boss.x, 34, w - 34);
    }

    setView(v) {
      this.view = v === 'iso' ? 'iso' : 'side';
      this.groundY = this.view === 'iso' ? Math.round(this.h * 0.75) : Math.round(this.h * 0.78);
    }

    setWeapon(id) {
      if (!WEAPONS[id]) return;
      this.weaponId = id;
    }

    reset() {
      this.director.reset();
      this.director.setEnabled(this.isOn);
      this.groundY = this.view === 'iso' ? Math.round(this.h * 0.75) : Math.round(this.h * 0.78);
      this.clock = 0;
      this.windGust = 0;

      this.player = {
        x: Math.round(this.w * 0.34),
        y: 0, // height above ground (negative = up)
        z: 0, // iso depth offset (-14..+14)
        vx: 0,
        vy: 0,
        facing: 1,
        hp: 100,
        state: 'idle',
        moveLabel: '待机立回',
        phase: 'recovery', // anticipation | active | hitstop | follow | recovery
        stateFrame: 0,
        antF: 0,
        actF: 0,
        folF: 0,
        recF: 0,
        hitDealt: false,
        comboStep: 0,
        flashTimer: 0,
        flashCol: PAL.W,
        rimCol: 0,
        parryActiveF: 0,
        perfectParryF: 0,
        parryStreak: 0,
        parryPressFrames: [],
        parryWindowF: 12,
        parrySlowF: 0,
        driveRushF: 0,
        taijiActiveF: 0,
        seeThroughF: 0,
        disarmActiveF: 0,
        invulnF: 0,
        downedF: 0,
        kipUpF: 0,
        bladeAngle: -0.75,
        bodyTilt: 0,
      };

      this.boss = {
        x: Math.round(this.w * 0.68),
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        facing: -1,
        hp: 100,
        posture: 0,
        postureDecayDelay: 0,
        state: 'idle',
        stateFrame: 0,
        windupF: 0,
        activeF: 0,
        recF: 0,
        intent: 'none', // 'white' | 'blue' | 'red'
        strikeResolved: false,
        flurryLeft: 0,
        aiCooldown: 40,
        aiPattern: 0,
        flashTimer: 0,
        flashCol: PAL.W,
        staggerF: 0,
        turnedBackF: 0,
        disarmedF: 0,
        bladeAngle: -2.35,
      };

      // Disarmed flying enemy katana physics
      this.flyingKatana = {
        active: false,
        stuck: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        angle: 0,
        spin: 0,
        timer: 0,
        wobble: 0,
        trail: [],
      };

      // Active visual overlays (crescents, ghosts, taiji disc, isshan slash + crimson seal)
      this.slashes = [];
      this.ghosts = [];
      this.taijiVfx = { timer: 0, max: 38, x: 0, y: 0, rot: 0 };
      this.isshan = { timer: 0, max: 46, slashY: 0, sealDelay: 12, sealTimer: 0, cx: 0, cy: 0 };
      this.letterboxTimer = 0;
      this.speedlineTimer = 0;
      this.hurtEdgeTimer = 0;
      this.hurtEdgeCol = PAL.RED_HI;
      this.pendingAutoEvents = [];
      this.banner = { text: '', col: PAL.GOLD_HI, life: 0, maxLife: 34 };

      this.playerHpBar.reset(100);
      this.bossHpBar.reset(100);
      this.bossPostureBar.reset(0);
      this.playerSpring.reset();
      this.bossSpring.reset();

      const py = this.groundY - 26;
      const by = this.groundY - 32;
      this.playerCape.reset(this.player.x - 4, py, -1);
      this.bossCape.reset(this.boss.x + 5, by, 1);
    }

    _ch(name) {
      return this.isOn && !!this.channels[name];
    }

    _log(msg, tone) {
      if (this.isOn && this.onLog) this.onLog(msg, tone || '');
    }

    _setBanner(text, col, life) {
      if (!this.isOn || !text) return;
      this.banner.text = text;
      this.banner.col = col || PAL.GOLD_HI;
      this.banner.life = life || 30;
      this.banner.maxLife = life || 30;
    }

    getParryWindowFrames() {
      const cutoff = this.director.realFrame - 24; // 0.4s @ 60fps
      let misses = 0;
      for (let i = 0; i < this.player.parryPressFrames.length; i++) {
        if (this.player.parryPressFrames[i] >= cutoff) misses++;
      }
      if (misses === 0) return 12;
      if (misses === 1) return 6;
      return 3;
    }

    getPostureRegenMult() {
      if (this.boss.hp > 66) return 1.0;
      if (this.boss.hp > 33) return 0.5;
      return 0.2;
    }

    // Queue or execute player input (supports 8f input buffer during hitstop / recovery!)
    requestMove(moveName, fromAuto) {
      const p = this.player;
      const canInstant =
        moveName === 'parry' ||
        moveName === 'evade' ||
        p.state === 'idle' ||
        (p.state === 'combo' && p.phase === 'recovery') ||
        (p.state === 'combo' && p.phase === 'follow' && moveName === 'combo');

      if ((this.director.hitstop > 0 || !canInstant) && !fromAuto) {
        this.director.inputBuffer.queue.push({
          action: moveName,
          frame: this.director.realFrame,
          x: p.x,
          y: this.groundY + p.y - 24,
        });
        return;
      }
      this._executeMove(moveName, fromAuto);
    }

    _executeMove(moveName, fromAuto) {
      const p = this.player;
      const b = this.boss;
      const w = WEAPONS[this.weaponId];
      p.facing = b.x >= p.x ? 1 : -1;

      // 1 / J: 四段流云连斩
      if (moveName === 'combo') {
        const spec = w.comboSpecs[p.comboStep % 4];
        p.comboStep = (p.comboStep + 1) % 4;
        p.state = 'combo';
        p.moveLabel = `${w.name} · ${spec.name}`;
        p.stateFrame = 0;
        p.antF = spec.ant;
        p.actF = spec.act;
        p.folF = spec.fol;
        p.recF = spec.rec;
        p.activeSpec = spec;
        p.hitDealt = false;
        p.vx = p.facing * (Math.abs(b.x - p.x) > 48 ? 3.2 : 1.4);
        if (this._ch('squash')) this.playerSpring.impulse(0.22);
        if (this._ch('audio')) this.audio.playSlash('light');
        return;
      }

      // 2 / K: 1f 瞬发弹反 & 连续拼刀（含 12f→6f→3f 衰减 + 完美格挡绿冲）
      if (moveName === 'parry') {
        const winF = this.getParryWindowFrames();
        p.parryWindowF = winF;
        p.parryActiveF = winF;
        p.perfectParryF = 3; // 首 2f+1 帧极窄完美格挡窗
        p.parryPressFrames.push(this.director.realFrame);
        p.parryPressFrames = p.parryPressFrames.filter((f) => f >= this.director.realFrame - 28);

        p.state = 'parry';
        p.moveLabel = `1f 弹反 (窗 ${winF}f)`;
        p.stateFrame = 0;
        p.antF = 1; // 1f 瞬发！
        p.actF = winF;
        p.folF = 4;
        p.recF = 8;
        p.hitDealt = false;
        if (this._ch('squash')) this.playerSpring.impulse(-0.18);

        // 手动按弹反时若 Boss 恰好闲置，立刻喂一记白光快斩方便玩家爽快练习拼刀
        if (!fromAuto && b.state === 'idle') {
          this._startBossAttack('white', 2);
          b.stateFrame = Math.max(0, b.windupF - 2);
        }
        return;
      }

      // 3 / L: 太极卸势
      if (moveName === 'taiji') {
        p.state = 'taiji';
        p.moveLabel = '太极卸势 · 阴阳化劲';
        p.stateFrame = 0;
        p.antF = 3;
        p.actF = 14;
        p.folF = 8;
        p.recF = 8;
        p.taijiActiveF = 18;
        p.hitDealt = false;
        this.taijiVfx.timer = 38;
        this.taijiVfx.max = 38;
        this.taijiVfx.x = p.x;
        this.taijiVfx.y = this.groundY + (this.view === 'iso' ? p.z * 0.5 : 0);
        if (this._ch('audio')) this.audio.playCharge(2);

        if (!fromAuto && b.state === 'idle') {
          this._startBossAttack('blue', 1);
          b.stateFrame = Math.max(0, b.windupF - 4);
        }
        return;
      }

      // 4 / U: 看破 (See-Through)
      if (moveName === 'seethrough') {
        p.state = 'seethrough';
        p.moveLabel = '看破 (See-Through)';
        p.stateFrame = 0;
        p.antF = 2;
        p.actF = 8; // 前 8f 判定
        p.folF = 8;
        p.recF = 9;
        p.seeThroughF = 10;
        p.invulnF = 12;
        p.hitDealt = false;
        if (this._ch('particles')) this._spawnGhost(PAL.JADE_HI, 0.72, 18);
        if (!fromAuto && b.state === 'idle') {
          this._startBossAttack('blue', 1);
          b.stateFrame = Math.max(0, b.windupF - 3);
        }
        return;
      }

      // 5 / I: 红光振刀 (Disarm)
      if (moveName === 'disarm') {
        p.state = 'disarm';
        p.moveLabel = '红光振刀 · 夺刃';
        p.stateFrame = 0;
        p.antF = 3;
        p.actF = 12;
        p.folF = 9;
        p.recF = 10;
        p.disarmActiveF = 14;
        p.hitDealt = false;
        if (this._ch('squash')) this.playerSpring.impulse(0.26);
        if (!fromAuto && b.state === 'idle') {
          this._startBossAttack('red', 1);
          b.stateFrame = Math.max(0, b.windupF - 5);
        }
        return;
      }

      // 6 / O: 踏步跃斩 & 一闪朱印处决
      if (moveName === 'finisher') {
        p.state = 'finisher';
        p.moveLabel = '踏步跃斩 · 一闪朱印「斩」';
        p.stateFrame = 0;
        p.antF = 10;
        p.actF = 8;
        p.folF = 14;
        p.recF = 12;
        p.vy = -5.6;
        p.vx = p.facing * 2.8;
        p.invulnF = 30;
        p.hitDealt = false;
        if (this._ch('squash')) this.playerSpring.impulse(0.32);
        if (this._ch('particles')) {
          this.director.particles.spawnDust(p.x, this.groundY, -p.facing, 7, PAL.STONE_HI);
        }
        return;
      }

      // Space: 凌波微步 / 鲤鱼打挺受身 (KipUp)
      if (moveName === 'evade') {
        if (p.downedF > 0 || p.state === 'hurt') {
          p.downedF = 0;
          p.kipUpF = 18;
          p.state = 'kipup';
          p.moveLabel = '鲤鱼打挺受身 (KipUp)';
          p.stateFrame = 0;
          p.antF = 2;
          p.actF = 8;
          p.folF = 5;
          p.recF = 5;
          p.vy = -4.2;
          p.vx = -p.facing * 2.2;
          p.invulnF = 18;
          if (this._ch('particles')) {
            this._spawnGhost(PAL.CYAN_HI, 0.72, 16);
            this.director.particles.spawnText('KIP-UP!', p.x, this.groundY - 34, PAL.CYAN_HI, { life: 28 });
          }
          this._log('Space 鲤鱼打挺受身（KipUp · 无敌翻跃起身）', 'cyan');
        } else {
          p.state = 'evade';
          p.moveLabel = '凌波微步 · 轻功闪避';
          p.stateFrame = 0;
          p.antF = 2;
          p.actF = 10;
          p.folF = 4;
          p.recF = 5;
          p.invulnF = 13;
          p.vx = (Math.abs(b.x - p.x) < 52 ? -p.facing : p.facing) * 4.4;
          if (this.view === 'iso') p.z = clamp(p.z + (p.comboStep % 2 === 0 ? -6 : 6), -12, 12);
          if (this._ch('particles')) {
            this._spawnGhost(PAL.JADE_MID, 0.65, 16);
            this.director.particles.spawnDust(p.x, this.groundY, -Math.sign(p.vx), 6, PAL.STONE_HI);
          }
          if (this._ch('audio')) this.audio.playSlash('light');
          this._log('Space 凌波微步（13f 无敌轻功残影闪避）', '');
        }
      }
    }

    _startBossAttack(intent, flurryCount) {
      const b = this.boss;
      b.facing = this.player.x >= b.x ? 1 : -1;
      b.intent = intent;
      b.flurryLeft = Math.max(0, (flurryCount || 1) - 1);
      b.state = 'windup';
      b.stateFrame = 0;
      b.windupF = intent === 'red' ? 18 : intent === 'blue' ? 16 : 12;
      b.activeF = 6;
      b.recF = 16;
      b.strikeResolved = false;
      if (this._ch('audio') && intent === 'red') this.audio.playCharge(3);
    }

    _spawnGhost(col, alpha, life) {
      if (!this._ch('particles')) return;
      this._buildPlayerMask();
      const snap = new Mask(this.playerMask.w, this.playerMask.h);
      snap.u32.set(this.playerMask.u32);
      this.ghosts.push({
        mask: snap,
        x: this.player.x,
        y: this.groundY + this.player.y + (this.view === 'iso' ? this.player.z * 0.5 : 0),
        flipX: this.player.facing < 0,
        col: col || PAL.JADE_HI,
        alpha: alpha || 0.7,
        life: life || 18,
        maxLife: life || 18,
      });
      if (this.ghosts.length > 10) this.ghosts.shift();
    }

    _spawnSlash(spec) {
      if (!this._ch('crescent')) return;
      this.slashes.push(Object.assign({ life: 11, maxLife: 11 }, spec));
    }

    _fireHit(spec) {
      const ch = this.channels;
      const effectiveSpec = Object.assign({}, spec);
      // Route callout labels to the dedicated non-overlapping top banner lane!
      if (effectiveSpec.label) {
        this._setBanner(effectiveSpec.label, effectiveSpec.labelCol || PAL.GOLD_HI, 32);
        effectiveSpec.label = null;
      }
      if (this.isOn) {
        if (!ch.hitstop) {
          effectiveSpec.frames = 0;
          effectiveSpec.meatDrag = false;
        }
        if (!ch.flashDim) {
          effectiveSpec.screenFlash = false;
          effectiveSpec.bgDim = false;
        }
        if (!ch.squash) {
          effectiveSpec.victimSpring = null;
          effectiveSpec.attackerSpring = null;
        }
        if (!ch.shake) {
          effectiveSpec.trauma = 0;
        }
        if (!ch.particles) {
          effectiveSpec.sparkCount = 0;
          effectiveSpec.shards = 0;
          effectiveSpec.starRadius = 0;
        }
        if (!ch.audio) {
          effectiveSpec.silent = true;
        }
      }
      return this.director.triggerHit(effectiveSpec);
    }

    // 1 fixed 60Hz frame step
    step(autoEventMove) {
      this.clock++;
      this.windGust = Math.max(0, this.windGust - 0.035);
      if (this.banner.life > 0) this.banner.life--;

      // Buffer test fires even during hitstop freeze so we demonstrate live 8f input buffering!
      if (autoEventMove === 'buffer_test') {
        this._handleAutoScriptEvent('buffer_test');
        autoEventMove = null;
      }

      const { frozen } = this.director.step();

      // Never drop deterministic auto-choreography events during hitstop or perfect-parry slowmo!
      if (autoEventMove) {
        this.pendingAutoEvents.push(autoEventMove);
      }

      // Update live unfrozen Verlet pixel capes on REAL time even during hitstop!
      const pyBase = this.groundY + this.player.y + (this.view === 'iso' ? this.player.z * 0.5 : 0);
      const byBase = this.groundY + this.boss.y + (this.view === 'iso' ? this.boss.z * 0.5 : 0);
      const pWindX = -this.player.facing * (1.45 + Math.abs(this.player.vx) * 0.65 + this.windGust * 2.2);
      const bWindX = -this.boss.facing * (1.1 + Math.abs(this.boss.vx) * 0.55 + this.windGust * 1.8);
      this.playerCape.step(this.player.x - this.player.facing * 4, pyBase - 25, pWindX, -0.04, 1 / 60, frozen);
      this.bossCape.step(this.boss.x - this.boss.facing * 5, byBase - 31, bWindX, -0.05, 1 / 60, frozen);

      // Ambient drifting bamboo leaves
      for (let i = 0; i < this.leaves.length; i++) {
        const lf = this.leaves[i];
        lf.x += (lf.vx + this.windGust * 1.4 + Math.sin(this.clock * 0.06 + lf.phase) * 0.25) * (frozen ? 0.25 : 1);
        lf.y += lf.vy * (frozen ? 0.25 : 1);
        if (lf.x > this.w + 6) lf.x = -4;
        if (lf.y > this.groundY + 4) {
          lf.y = -4;
          lf.x = (lf.x + 83) % this.w;
        }
      }

      // Visual effect timers decay gently during hitstop
      const vfxStep = frozen ? 0.35 : 1;
      for (let i = this.slashes.length - 1; i >= 0; i--) {
        this.slashes[i].life -= vfxStep;
        if (this.slashes[i].life <= 0) this.slashes.splice(i, 1);
      }
      for (let i = this.ghosts.length - 1; i >= 0; i--) {
        this.ghosts[i].life -= vfxStep;
        if (this.ghosts[i].life <= 0) this.ghosts.splice(i, 1);
      }
      if (this.taijiVfx.timer > 0) {
        this.taijiVfx.timer = Math.max(0, this.taijiVfx.timer - vfxStep);
        this.taijiVfx.rot += 0.14 * vfxStep;
      }
      if (this.isshan.timer > 0) {
        this.isshan.timer = Math.max(0, this.isshan.timer - 1);
        if (this.isshan.sealDelay > 0) {
          this.isshan.sealDelay--;
          if (this.isshan.sealDelay === 0) {
            this.isshan.sealTimer = 36;
            if (this._ch('particles')) {
              this.director.particles.spawnSparks(this.isshan.cx, this.isshan.cy, 0, 18, PAL.RED_HI, Math.PI, 4.0);
              this.director.particles.spawnRing(this.isshan.cx, this.isshan.cy, 36, PAL.RED_HI, 1.0, 14);
            }
          }
        }
      }
      if (this.isshan.sealTimer > 0) this.isshan.sealTimer--;
      if (this.letterboxTimer > 0) this.letterboxTimer--;
      if (this.speedlineTimer > 0) this.speedlineTimer--;
      if (this.hurtEdgeTimer > 0) this.hurtEdgeTimer--;

      if (this.player.flashTimer > 0) this.player.flashTimer--;
      if (this.boss.flashTimer > 0) this.boss.flashTimer--;

      this.bossHpBar.update();
      this.bossPostureBar.update();
      this.playerHpBar.update();

      if (frozen) {
        this.player.phase = 'hitstop';
        return;
      }

      // Brief Perfect Parry slow-mo feel (skip every other sim tick for 6f on ON screen only)
      if (this.isOn && this.player.parrySlowF > 0) {
        this.player.parrySlowF--;
        if ((this.player.parrySlowF & 1) === 1) return;
      }

      if (this._ch('squash')) {
        this.playerSpring.update();
        this.bossSpring.update();
      } else {
        this.playerSpring.reset();
        this.bossSpring.reset();
      }

      // Consume 8f buffered input as soon as follow-through / recovery opens after hitstop!
      if (
        this.player.state === 'idle' ||
        (this.player.state === 'combo' && (this.player.phase === 'follow' || this.player.phase === 'recovery')) ||
        (this.player.state === 'parry' && this.player.phase === 'recovery')
      ) {
        const buf = this.director.consumeBufferedInput(this.player.x, this.groundY - 42);
        if (buf) this._executeMove(buf.action, false);
      }

      while (this.pendingAutoEvents.length > 0) {
        const ev = this.pendingAutoEvents.shift();
        this._handleAutoScriptEvent(ev);
      }

      this._updatePlayer();
      this._updateBoss();
      this._updateFlyingKatana();
      this._resolveSeparation();
    }

    _handleAutoScriptEvent(ev) {
      const b = this.boss;
      if (ev === 'reset_stage') {
        this.player.x = Math.round(this.w * 0.34);
        this.boss.x = Math.round(this.w * 0.68);
        this.boss.hp = 100;
        this.boss.posture = 0;
        this.bossHpBar.reset(100);
        this.bossPostureBar.reset(0);
        this.boss.disarmedF = 0;
        this.flyingKatana.active = false;
        this.player.parryStreak = 0;
        this.player.parryPressFrames.length = 0;
        return;
      }
      if (ev === 'boss_white_flurry') {
        this.boss.x = clamp(this.player.x + 56, 90, this.w - 42);
        this._startBossAttack('white', 1);
        this.boss.windupF = 7;
        return;
      }
      if (ev === 'boss_blue') {
        this.boss.x = clamp(this.player.x + 58, 90, this.w - 42);
        this._startBossAttack('blue', 1);
        this.boss.windupF = 9;
        return;
      }
      if (ev === 'boss_red') {
        // Re-center both fighters symmetrically so OFF & ON disarm + stuck katana mirror cleanly!
        this.player.x = Math.round(this.w * 0.36);
        this.boss.x = Math.round(this.w * 0.62);
        this.player.facing = 1;
        this.boss.facing = -1;
        this._startBossAttack('red', 1);
        this.boss.windupF = 11;
        return;
      }
      if (ev === 'buffer_test') {
        // Demonstrates 8f input buffer during active hitstop (pops cyan BUFFER on unfreeze!)
        this.director.inputBuffer.queue.push({
          action: 'combo',
          frame: this.director.realFrame,
          x: this.player.x,
          y: this.groundY - 40,
        });
        return;
      }
      if (ev === 'boss_hit_player_down') {
        this.player.downedF = 16;
        this.player.state = 'hurt';
        return;
      }
      this._executeMove(ev, true);
    }

    _updatePlayer() {
      const p = this.player;
      const b = this.boss;
      const w = WEAPONS[this.weaponId];

      if (p.parryActiveF > 0) p.parryActiveF--;
      if (p.perfectParryF > 0) p.perfectParryF--;
      if (p.taijiActiveF > 0) p.taijiActiveF--;
      if (p.seeThroughF > 0) p.seeThroughF--;
      if (p.disarmActiveF > 0) p.disarmActiveF--;
      if (p.invulnF > 0) p.invulnF--;
      if (p.downedF > 0) p.downedF--;
      if (p.kipUpF > 0) p.kipUpF--;

      // Drive Rush green chase burst after Perfect Parry
      if (p.driveRushF > 0) {
        p.driveRushF--;
        p.vx = p.facing * 4.6;
        if ((p.driveRushF % 3) === 0) this._spawnGhost(PAL.JADE_HI, 0.72, 16);
        if (p.driveRushF === 0) {
          this._executeMove('combo', true);
        }
      }

      p.x += p.vx;
      p.vx *= 0.84;
      if (p.y < 0 || p.vy < 0) {
        p.vy += 0.42;
        p.y += p.vy;
        if (p.y >= 0) {
          p.y = 0;
          p.vy = 0;
          if (this._ch('particles')) {
            this.director.particles.spawnDust(p.x, this.groundY, 0, 5, PAL.STONE_HI);
          }
        }
      }
      p.x = clamp(p.x, 24, this.w - 24);

      if (p.state === 'idle') {
        p.facing = b.x >= p.x ? 1 : -1;
        p.phase = 'recovery';
        p.bodyTilt = 0;
        p.bladeAngle = p.facing > 0 ? -0.78 + Math.sin(this.clock * 0.08) * 0.05 : Math.PI + 0.78 - Math.sin(this.clock * 0.08) * 0.05;
        return;
      }

      p.stateFrame++;
      const f = p.stateFrame;
      const tAnt = p.antF;
      const tAct = tAnt + p.actF;
      const tFol = tAct + p.folF;
      const tTot = tFol + p.recF;

      if (f <= tAnt) p.phase = 'anticipation';
      else if (f <= tAct) p.phase = 'active';
      else if (f <= tFol) p.phase = 'follow';
      else p.phase = 'recovery';

      // Pose & Hitbox per move
      if (p.state === 'combo' && p.activeSpec) {
        const sp = p.activeSpec;
        const swingU = clamp((f - tAnt * 0.5) / Math.max(1, p.actF + p.folF), 0, 1);
        const eased = EASE.whipSnap(swingU);
        const localAng = lerp(sp.a0, sp.a1, eased);
        p.bladeAngle = p.facing > 0 ? localAng : Math.PI - localAng;
        p.bodyTilt = p.phase === 'anticipation' ? -p.facing * 0.14 : p.facing * 0.18;

        if (f === tAnt + 1 && !p.hitDealt) {
          p.hitDealt = true;
          this._resolvePlayerComboHit(sp, w);
        }
      } else if (p.state === 'parry') {
        p.bladeAngle = p.facing > 0 ? -1.42 : Math.PI + 1.42;
        p.bodyTilt = p.facing * 0.08;
      } else if (p.state === 'taiji') {
        const ang = -1.6 + (f / Math.max(1, tTot)) * 4.2;
        p.bladeAngle = p.facing > 0 ? ang : Math.PI - ang;
        p.bodyTilt = Math.sin(f * 0.35) * 0.14;
      } else if (p.state === 'seethrough') {
        p.bladeAngle = p.facing > 0 ? -2.2 + (f / Math.max(1, tTot)) * 3.1 : Math.PI + 2.2 - (f / Math.max(1, tTot)) * 3.1;
        p.bodyTilt = p.facing * 0.22;
      } else if (p.state === 'disarm') {
        const u = clamp(f / Math.max(1, tAct), 0, 1);
        p.bladeAngle = p.facing > 0 ? lerp(1.1, -1.7, EASE.whipSnap(u)) : Math.PI - lerp(1.1, -1.7, EASE.whipSnap(u));
        p.bodyTilt = p.facing * 0.16;
      } else if (p.state === 'finisher') {
        if (f <= tAnt) {
          p.bladeAngle = p.facing > 0 ? -2.3 : Math.PI + 2.3;
          p.bodyTilt = -p.facing * 0.18;
        } else {
          p.bladeAngle = p.facing > 0 ? 0.55 : Math.PI - 0.55;
          p.bodyTilt = p.facing * 0.28;
        }
        if (f === tAnt + 2 && !p.hitDealt) {
          p.hitDealt = true;
          this._resolveFinisherIsshan();
        }
      } else if (p.state === 'evade' || p.state === 'kipup') {
        p.bladeAngle = p.facing > 0 ? -0.35 : Math.PI + 0.35;
        p.bodyTilt = p.state === 'kipup' ? -p.facing * 0.35 : p.facing * 0.28;
      }

      if (f >= tTot) {
        p.state = 'idle';
        p.phase = 'recovery';
        p.moveLabel = '待机立回';
      }
    }

    _resolvePlayerComboHit(sp, w) {
      const p = this.player;
      const b = this.boss;
      const dir = p.facing;
      const hitX = (p.x + b.x) * 0.5 + dir * 4;
      const hitY = this.groundY - 22 + (this.view === 'iso' ? p.z * 0.5 : 0);

      // Weapon-specific crescent or spear thrust beam!
      if (sp.thrust) {
        this._spawnSlash({
          kind: 'thrust',
          x: p.x + dir * 10,
          y: this.groundY - 20 + (this.view === 'iso' ? p.z * 0.5 : 0),
          dir,
          len: sp.rOut,
          pal: w.trailPal,
          life: 9,
          maxLife: 9,
        });
      } else {
        const a0 = dir > 0 ? sp.a0 : Math.PI - sp.a0;
        const a1 = dir > 0 ? sp.a1 : Math.PI - sp.a1;
        this._spawnSlash({
          kind: 'crescent',
          cx: p.x + dir * 10,
          cy: this.groundY - 20 + (this.view === 'iso' ? p.z * 0.5 : 0),
          rOut: sp.rOut,
          rIn: sp.rIn,
          a0,
          a1,
          pal: w.trailPal,
          sw: 1.05,
          life: 11,
          maxLife: 11,
        });
      }

      if (Math.abs(b.x - p.x) > sp.rOut + 26) return;

      b.hp = Math.max(6, b.hp - sp.dmg * 0.45);
      this.bossHpBar.set(b.hp);
      this._addBossPosture(sp.posture);
      if (this._ch('flashDim')) {
        b.flashTimer = 4;
        b.flashCol = PAL.W;
      }
      this.windGust = Math.min(1.6, this.windGust + 0.5);

      const isFinal = sp.hs >= 5;
      this._fireHit({
        tier: isFinal ? 'heavy' : sp.hs >= 3 ? 'medium' : 'light',
        frames: sp.hs,
        meatDrag: isFinal,
        x: hitX,
        y: hitY,
        dirX: dir,
        dirY: -0.2,
        target: b,
        knockbackVx: dir * (isFinal ? 3.8 : 1.6),
        victimSpring: this.bossSpring,
        attackerSpring: this.playerSpring,
        sparkCol: w.trailPal[1],
        shardCol: PAL.RED_HI,
        groundY: this.groundY,
        dmg: sp.dmg,
        dmgCol: isFinal ? PAL.GOLD_HI : PAL.W,
        label: isFinal ? 'FINISHER!' : null,
        sound: 'slash',
      });
    }

    _resolveFinisherIsshan() {
      const p = this.player;
      const b = this.boss;
      const dir = p.facing;
      const cx = (p.x + b.x) * 0.5;
      const cy = this.groundY - 24;

      // Cross-through dash with Bayer ghosts
      for (let k = 0; k < 3; k++) {
        this._spawnGhost(PAL.JADE_GLINT, 0.75 - k * 0.18, 22 - k * 3);
        p.x = clamp(p.x + dir * 24, 24, this.w - 24);
      }
      p.facing = b.x >= p.x ? 1 : -1;

      b.hp = Math.max(4, b.hp - 36);
      this.bossHpBar.set(b.hp);
      b.posture = 0;
      this.bossPostureBar.set(0);
      b.staggerF = 44;
      b.state = 'stagger';
      b.intent = 'none';

      if (this._ch('flashDim')) {
        b.flashTimer = 8;
        b.flashCol = PAL.W;
        this.letterboxTimer = 46;
        this.speedlineTimer = 26;
        this.hurtEdgeTimer = 18;
        this.hurtEdgeCol = PAL.RED_HI;
      }

      if (this.isOn) {
        this.isshan.timer = 46;
        this.isshan.max = 46;
        this.isshan.slashY = cy;
        this.isshan.sealDelay = 8; // 延迟绽放朱红篆印「斩」
        this.isshan.sealTimer = 0;
        this.isshan.cx = clamp(b.x, 42, this.w - 42);
        this.isshan.cy = Math.max(46, cy - 22);
      }

      this.windGust = 2.0;
      this._fireHit({
        tier: 'finisher',
        frames: 11,
        meatDrag: true,
        meatDragTicks: [2, 5, 8],
        x: b.x,
        y: cy + 10, // Keep 999 damage pop cleanly below the crimson seal!
        dirX: dir,
        dirY: -0.1,
        target: b,
        knockbackVx: dir * 5.2,
        victimSpring: this.bossSpring,
        victimSquash: -0.45,
        attackerSpring: this.playerSpring,
        sparkCol: PAL.RED_HI,
        shardCol: PAL.GOLD_HI,
        groundY: this.groundY,
        screenFlash: true,
        screenFlashCol: PAL.W,
        bgDim: true,
        bgDimFrames: 24,
        bgDimFactor: 0.42,
        zoom: 0.85,
        dmg: 999,
        dmgCol: PAL.GOLD_WHITE,
        label: 'ISSHAN - CRIMSON SEAL!',
        labelCol: PAL.RED_HI,
        sound: 'slash',
      });
      this._log('✦ 一闪朱印处决「斩」！11f 巅峰卡肉 + 黑边压暗 + 16 射线集中线', 'red');
    }

    _addBossPosture(amount) {
      const b = this.boss;
      b.posture = clamp(b.posture + amount, 0, 100);
      b.postureDecayDelay = 120;
      this.bossPostureBar.set(b.posture);
      if (b.posture >= 100 && b.state !== 'stagger') {
        b.state = 'stagger';
        b.staggerF = 75;
        b.intent = 'none';
        this._setBanner('POSTURE BREAK!', PAL.GOLD_HI, 38);
        this._log('头目架势 100% 崩解！按 6 / O 施展「一闪朱印处决」', 'gold');
      }
    }

    _updateBoss() {
      const b = this.boss;
      const p = this.player;

      b.x += b.vx;
      b.vx *= 0.84;
      b.x = clamp(b.x, 28, this.w - 28);
      this.director.checkWallSlam(b, 30, this.w - 30);

      if (b.disarmedF > 0) b.disarmedF--;
      if (b.turnedBackF > 0) b.turnedBackF--;

      if (b.state !== 'stagger') {
        if (b.postureDecayDelay > 0) b.postureDecayDelay--;
        else if (b.posture > 0) {
          b.posture = Math.max(0, b.posture - 0.14 * this.getPostureRegenMult());
          this.bossPostureBar.set(b.posture);
        }
      }

      if (b.state === 'stagger') {
        b.staggerF--;
        b.bladeAngle = b.facing > 0 ? 0.9 : Math.PI - 0.9;
        if (b.staggerF <= 0) {
          b.state = 'idle';
          b.posture = 35;
          this.bossPostureBar.set(35);
          b.aiCooldown = 48;
        }
        return;
      }

      if (b.state === 'idle') {
        b.facing = p.x >= b.x ? 1 : -1;
        const dist = Math.abs(p.x - b.x);
        if (dist > 66) {
          b.vx += b.facing * 0.25;
        }
        b.bladeAngle = b.facing > 0 ? -0.6 : Math.PI + 0.6;
        if (b.aiCooldown > 0) b.aiCooldown--;
        return;
      }

      b.stateFrame++;
      if (b.state === 'windup') {
        const u = clamp(b.stateFrame / Math.max(1, b.windupF), 0, 1);
        const pull = lerp(-0.8, -2.55, EASE.inQuad(u));
        b.bladeAngle = b.facing > 0 ? pull : Math.PI - pull;

        // 红光振刀提前窗口检测
        if (b.intent === 'red' && p.disarmActiveF > 0 && Math.abs(b.x - p.x) < 76 && b.stateFrame >= b.windupF * 0.5) {
          this._resolveRedDisarm();
          return;
        }

        if (b.stateFrame >= b.windupF) {
          b.state = 'strike';
          b.stateFrame = 0;
          b.strikeResolved = false;
        }
      } else if (b.state === 'strike') {
        const u = clamp(b.stateFrame / Math.max(1, b.activeF), 0, 1);
        const ang = lerp(-2.4, 0.95, EASE.heavySwing(u));
        b.bladeAngle = b.facing > 0 ? ang : Math.PI - ang;

        if (!b.strikeResolved && b.stateFrame === 2) {
          b.strikeResolved = true;
          this._resolveBossStrike();
        }
        if (b.stateFrame >= b.activeF && b.state === 'strike') {
          if (b.flurryLeft > 0) {
            b.flurryLeft--;
            b.state = 'windup';
            b.stateFrame = 0;
            b.windupF = 11;
          } else {
            b.state = 'recovery';
            b.stateFrame = 0;
            b.intent = 'none';
          }
        }
      } else if (b.state === 'recovery') {
        b.bladeAngle = b.facing > 0 ? 0.65 : Math.PI - 0.65;
        if (b.stateFrame >= b.recF) {
          b.state = 'idle';
          b.aiCooldown = 45;
        }
      }
    }

    _resolveBossStrike() {
      const b = this.boss;
      const p = this.player;
      const clashX = (p.x + b.x) * 0.5;
      const clashY = this.groundY - 24;

      if (b.disarmedF <= 0) {
        const colTrip =
          b.intent === 'red'
            ? [PAL.W, PAL.RED_HI, PAL.RED_SH]
            : b.intent === 'blue'
              ? [PAL.W, PAL.CYAN_HI, PAL.CYAN_SH]
              : [PAL.W, PAL.STEEL_HI, PAL.STEEL_SH];
        const a0 = b.facing > 0 ? -2.2 : Math.PI + 2.2;
        const a1 = b.facing > 0 ? 0.8 : Math.PI - 0.8;
        this._spawnSlash({
          kind: 'crescent',
          cx: b.x + b.facing * 8,
          cy: clashY + 2,
          rOut: 38,
          rIn: 14,
          a0,
          a1,
          pal: colTrip,
          sw: 1.0,
          life: 10,
          maxLife: 10,
        });
      }

      if (Math.abs(b.x - p.x) > 78) return;

      // ① 红光振刀克制 Boss 红光必杀！
      if (b.intent === 'red' && p.disarmActiveF > 0) {
        this._resolveRedDisarm();
        return;
      }

      // ② 看破 (See-Through)：前 8f 判定，留 Bayer 青玉残影穿身反撩！
      if (p.seeThroughF > 0) {
        for (let k = 0; k < 3; k++) {
          this._spawnGhost(PAL.JADE_HI, 0.78 - k * 0.2, 22 - k * 4);
          p.x = clamp(p.x + p.facing * 18, 24, this.w - 24);
        }
        p.facing = b.x >= p.x ? 1 : -1;
        this._spawnSlash({
          kind: 'crescent',
          cx: b.x,
          cy: clashY,
          rOut: 40,
          rIn: 13,
          a0: p.facing > 0 ? 1.4 : Math.PI - 1.4,
          a1: p.facing > 0 ? -1.8 : Math.PI + 1.8,
          pal: [PAL.W, PAL.JADE_HI, PAL.GOLD_HI],
          sw: 1.15,
          life: 13,
          maxLife: 13,
        });
        b.hp = Math.max(6, b.hp - 18);
        this.bossHpBar.set(b.hp);
        this._addBossPosture(28);
        if (this._ch('flashDim')) {
          b.flashTimer = 5;
          b.flashCol = PAL.JADE_GLINT;
        }
        b.state = 'recovery';
        b.stateFrame = 0;
        b.intent = 'none';
        this._fireHit({
          tier: 'heavy',
          frames: 6,
          x: b.x,
          y: clashY,
          dirX: p.facing,
          dirY: -0.35,
          target: b,
          knockbackVx: p.facing * 3.4,
          victimSpring: this.bossSpring,
          attackerSpring: this.playerSpring,
          sparkCol: PAL.JADE_HI,
          bgDim: true,
          bgDimFrames: 10,
          bgDimFactor: 0.55,
          dmg: 180,
          dmgCol: PAL.JADE_GLINT,
          label: 'SEE-THROUGH!',
          labelCol: PAL.JADE_HI,
          sound: 'parry',
          parryCombo: 4,
        });
        this._log('✦ 看破（See-Through）成功！青玉 Bayer 残影穿身反撩（6f 顿帧）', '');
        return;
      }

      // ③ 太极卸势：阴阳鱼阵化劲牵引 Boss 踉跄转身！
      if (p.taijiActiveF > 0) {
        this.taijiVfx.timer = 40;
        this.taijiVfx.max = 40;
        this.taijiVfx.x = p.x;
        this.taijiVfx.y = this.groundY + (this.view === 'iso' ? p.z * 0.5 : 0);
        b.turnedBackF = 36;
        b.facing = -b.facing;
        b.state = 'recovery';
        b.stateFrame = 0;
        b.recF = 34;
        b.intent = 'none';
        this._addBossPosture(26);
        if (this._ch('particles')) {
          this.director.particles.spawnRing(p.x, this.groundY - 4, 34, PAL.CYAN_HI, 0.45, 14);
        }
        this._fireHit({
          tier: 'medium',
          frames: 4,
          x: clashX,
          y: clashY,
          dirX: p.facing,
          dirY: 0,
          target: b,
          knockbackVx: p.facing * 4.0,
          victimSpring: this.bossSpring,
          sparkCol: PAL.CYAN_HI,
          label: 'TAIJI DEFLECT!',
          labelCol: PAL.CYAN_HI,
          sound: 'clash',
        });
        this._log('✦ 太极卸势化劲！阴阳鱼阵牵引头目踉跄转身（4f 顿帧 / +26 架势）', 'cyan');
        return;
      }

      // ④ 1f 瞬发弹反 & 连续拼刀（+40 cents 阶梯叮音 + 首 2f 完美格挡绿冲！）
      if (p.parryActiveF > 0 && b.intent !== 'red') {
        if (p.parryPressFrames.length > 0) p.parryPressFrames.pop();
        p.parryStreak++;
        const isPerfect = p.perfectParryF > 0;
        const cents = Math.min(p.parryStreak - 1, 8) * 40;
        this._addBossPosture(isPerfect ? 24 : 18);
        if (this._ch('flashDim')) {
          b.flashTimer = 3;
          b.flashCol = PAL.GOLD_WHITE;
          this.hurtEdgeTimer = 7;
          this.hurtEdgeCol = isPerfect ? PAL.JADE_HI : PAL.GOLD_HI;
        }
        if (isPerfect && this.isOn) {
          p.parrySlowF = 8;
          if (p.parryStreak >= 3) {
            p.driveRushF = 11; // 连续拼刀完美格挡后触发绿冲 Drive Rush 追击！
          }
        }
        this.windGust = Math.min(1.8, this.windGust + 0.7);
        this._fireHit({
          tier: 'light',
          frames: isPerfect ? 3 : 2, // 高频拼刀严控 2-3f 保证叮当丝滑
          x: clashX,
          y: clashY,
          dirX: p.facing,
          dirY: -0.25,
          target: b,
          knockbackVx: p.facing * 1.4,
          victimSpring: this.bossSpring,
          attackerSpring: this.playerSpring,
          sparkCol: isPerfect ? PAL.JADE_HI : PAL.GOLD_HI,
          starRadius: isPerfect ? 16 : 12,
          label: isPerfect ? `PARRY x${p.parryStreak} +${cents}C` : `DEFLECT x${p.parryStreak}`,
          labelCol: isPerfect ? PAL.JADE_GLINT : PAL.GOLD_HI,
          sound: 'parry',
          parryCombo: p.parryStreak - 1,
        });
        this._log(
          isPerfect
            ? `✦ 完美 1f 弹反 ×${p.parryStreak}（+${cents}¢ · 3f 轻顿${p.driveRushF > 0 ? ' + 绿冲追击!' : ''}）`
            : `叮! 1f 弹反 ×${p.parryStreak}（+${cents}¢ · 2f 轻顿）`,
          'gold'
        );
        return;
      }

      // ⑤ 凌波微步无敌闪避
      if (p.invulnF > 0) {
        if (this._ch('particles')) {
          this.director.particles.spawnText('EVADE!', p.x, this.groundY - 36, PAL.JADE_HI, { life: 22 });
        }
        return;
      }

      // ⑥ 玩家受击
      p.parryStreak = 0;
      p.hp = Math.max(15, p.hp - 12);
      this.playerHpBar.set(p.hp);
      if (this._ch('flashDim')) {
        p.flashTimer = 5;
        p.flashCol = PAL.RED_HI;
        this.hurtEdgeTimer = 10;
        this.hurtEdgeCol = PAL.RED_HI;
      }
      this._fireHit({
        tier: 'medium',
        frames: 3,
        x: p.x,
        y: clashY,
        dirX: b.facing,
        dirY: 0,
        target: p,
        knockbackVx: b.facing * 2.8,
        victimSpring: this.playerSpring,
        sparkCol: PAL.RED_HI,
        dmg: 12,
        dmgCol: PAL.RED_HI,
        sound: 'slash',
      });
    }

    _resolveRedDisarm() {
      const b = this.boss;
      const p = this.player;
      const clashX = (p.x + b.x) * 0.5;
      const clashY = this.groundY - 26;

      b.intent = 'none';
      b.strikeResolved = true;
      b.disarmedF = 165;
      b.state = 'stagger';
      b.staggerF = 65;

      // Launch spinning pixel katana into the air to stick deep into stone floor!
      this.flyingKatana.active = true;
      this.flyingKatana.stuck = false;
      this.flyingKatana.x = b.x + b.facing * 6;
      this.flyingKatana.y = this.groundY - 30;
      this.flyingKatana.vx = p.facing * 2.15;
      this.flyingKatana.vy = -5.6;
      this.flyingKatana.angle = -1.1;
      this.flyingKatana.spin = p.facing * 0.46;
      this.flyingKatana.timer = 175;
      this.flyingKatana.wobble = 0;
      this.flyingKatana.trail = [];

      this._addBossPosture(44);
      if (this._ch('flashDim')) {
        b.flashTimer = 6;
        b.flashCol = PAL.RED_HI;
        this.speedlineTimer = 14;
        this.hurtEdgeTimer = 12;
        this.hurtEdgeCol = PAL.RED_HI;
      }
      this.windGust = 1.9;
      this._fireHit({
        tier: 'heavy',
        frames: 8,
        meatDrag: true,
        meatDragTicks: [2, 5],
        x: clashX,
        y: clashY,
        dirX: p.facing,
        dirY: -0.45,
        target: b,
        knockbackVx: p.facing * 4.4,
        victimSpring: this.bossSpring,
        victimSquash: -0.4,
        attackerSpring: this.playerSpring,
        sparkCol: PAL.GOLD_HI,
        shardCol: PAL.RED_HI,
        groundY: this.groundY,
        screenFlash: true,
        screenFlashCol: PAL.GOLD_WHITE,
        bgDim: true,
        bgDimFrames: 14,
        bgDimFactor: 0.48,
        starRadius: 20,
        label: 'DISARM!',
        labelCol: PAL.RED_HI,
        sound: 'disarm',
      });
      this._log('✦ 红光振刀夺刃！敌方太刀脱手旋转抛飞并插进青石板（8f 顿帧）', 'red');
    }

    _updateFlyingKatana() {
      const fk = this.flyingKatana;
      if (!fk.active) return;
      fk.timer--;
      if (fk.timer <= 0) {
        fk.active = false;
        return;
      }
      if (fk.stuck) {
        if (fk.wobble > 0) fk.wobble--;
        return;
      }

      fk.trail.push({ x: fk.x, y: fk.y, angle: fk.angle });
      if (fk.trail.length > 4) fk.trail.shift();

      fk.vy += 0.38;
      fk.x = clamp(fk.x + fk.vx, 22, this.w - 22);
      fk.y += fk.vy;
      fk.angle += fk.spin;

      if (fk.y >= this.groundY - 3) {
        fk.y = this.groundY - 3;
        fk.stuck = true;
        fk.vx = 0;
        fk.vy = 0;
        fk.angle = 1.98; // 深深斜插进青石板！
        fk.wobble = 14;
        fk.trail.length = 0;
        if (this._ch('particles')) {
          this.director.particles.spawnSparks(fk.x, this.groundY - 2, -Math.PI * 0.5, 16, PAL.GOLD_HI, 1.15, 3.4);
          this.director.particles.spawnShards(fk.x, this.groundY - 2, 7, PAL.STONE_HI, this.groundY, 1);
          this.director.particles.spawnDust(fk.x, this.groundY, 0, 7, PAL.STONE_HI);
        }
      }
    }

    _resolveSeparation() {
      const p = this.player;
      const b = this.boss;
      const dx = b.x - p.x;
      const minGap = 32;
      if (Math.abs(dx) < minGap && p.state !== 'finisher' && p.state !== 'seethrough') {
        const sign = dx >= 0 ? 1 : -1;
        const push = (minGap - Math.abs(dx)) * 0.5;
        p.x = clamp(p.x - sign * push, 24, this.w - 24);
        b.x = clamp(b.x + sign * push, 28, this.w - 28);
      }
    }

    // -----------------------------------------------------------------------
    // Layered Pixel Character Builders (Mask v2.0 + 1px Ink Outline + Rim)
    // -----------------------------------------------------------------------
    _buildPlayerMask() {
      const m = this.playerMask;
      m.clear();
      const p = this.player;
      const w = WEAPONS[this.weaponId];
      const cx = 48;
      const feetY = 74;

      // Legs (articulated capsules with kung-fu stance / jump tuck / KipUp)
      const stanceSpread = p.state === 'combo' || p.state === 'disarm' ? 8 : p.state === 'parry' ? 7 : 5;
      const crouch = p.state === 'parry' || p.state === 'taiji' ? 3 : 0;
      const hipY = feetY - 15 + crouch;
      const kneeLift = p.y < -4 ? 5 : 0;

      m.capsule(cx - stanceSpread, feetY - 1 - kneeLift, cx - 2, hipY, 2.2, PAL.INK_DEEP, PAL.SLATE, PAL.K, 1);
      m.capsule(cx + stanceSpread, feetY - 1, cx + 2, hipY, 2.2, PAL.INK_DEEP, PAL.SLATE, PAL.K, 1);

      // Flowing green-white scholar robe skirt & torso
      m.poly([
        [cx - 7, hipY + 9],
        [cx + 7, hipY + 9],
        [cx + 5, hipY - 13],
        [cx - 5, hipY - 13],
      ], WP.ROBE_MID);
      m.ellipse(cx, hipY - 6, 5.5, 8.5, WP.ROBE_MID, WP.ROBE_HI, WP.ROBE_SH, 1);
      // Jade belt sash & pendant
      m.rect(cx - 5, hipY - 2, 10, 3, PAL.JADE_SH);
      m.rect(cx + 1, hipY - 1, 3, 4, PAL.JADE_HI);
      // White collar trim
      m.rect(cx - 3, hipY - 14, 7, 3, PAL.W);

      // Head & iconic Bamboo Conical Hat (竹斗笠 + 竹编高光层)
      const headY = hipY - 18;
      m.ellipse(cx, headY, 3.6, 4.0, PAL.SKIN_MID, PAL.SKIN_HI, PAL.SKIN_SH, 1);
      m.rect(cx + 1, headY - 1, 2, 1, PAL.K); // sharp eye glance under hat brim
      // Conical hat wide brim + dome + woven ribs + gold crown + jade veil
      m.tri(cx - 15, headY - 2, cx + 15, headY - 2, cx, headY - 11, WP.HAT_MID);
      m.tri(cx - 12, headY - 3, cx + 11, headY - 3, cx, headY - 10, WP.HAT_HI);
      m.rect(cx - 15, headY - 2, 30, 2, WP.HAT_SH);
      // Woven bamboo lines across hat
      m.rect(cx - 9, headY - 5, 18, 1, WP.HAT_MID);
      m.rect(cx - 5, headY - 8, 10, 1, WP.HAT_MID);
      m.rect(cx - 1, headY - 12, 3, 2, PAL.GOLD_HI);
      // Veil droplets under brim
      m.px(cx - 12, headY, PAL.JADE_HI);
      m.px(cx - 8, headY + 1, PAL.JADE_HI);
      m.px(cx + 10, headY, PAL.JADE_HI);

      // Leading arm & weapon hand
      const shX = cx + 3;
      const shY = hipY - 11;
      const localAng = p.facing > 0 ? p.bladeAngle : Math.PI - p.bladeAngle;
      const handX = shX + Math.cos(localAng * 0.55) * 8;
      const handY = shY + Math.sin(localAng * 0.55) * 6;
      m.capsule(shX, shY, handX, handY, 2.0, WP.ROBE_HI, PAL.W, WP.ROBE_MID, 1);

      // Draw currently equipped pixel weapon with unmistakable silhouette per weapon!
      const glowLv = p.driveRushF > 0 ? 2 : p.state === 'finisher' ? 3 : p.parryActiveF > 0 ? 1 : 0;
      let tip;
      if (this.weaponId === 'spear') {
        // ② 红缨长枪：超长贯穿玄铁枪杆 + 寒光菱形枪尖 + 3 缕飘摆朱红枪缨！
        const cos = Math.cos(localAng), sin = Math.sin(localAng);
        const backX = handX - cos * 15;
        const backY = handY - sin * 15;
        const collarX = handX + cos * 20;
        const collarY = handY + sin * 20;
        const tipX = handX + cos * 31;
        const tipY = handY + sin * 31;
        // Back iron shaft through both hands
        m.capsule(backX, backY, collarX, collarY, 1.35, PAL.LEATHER_MID, PAL.GOLD_MID, PAL.LEATHER_SH, 1);
        // Back counterweight iron cap
        m.ellipse(backX, backY, 1.8, 1.8, PAL.STEEL_MID, PAL.STEEL_HI, PAL.STEEL_SH, 1);
        // Fluttering 3-strand crimson tassel right beneath spearhead!
        const sway1 = Math.sin(this.clock * 0.34) * 3.0;
        const sway2 = Math.cos(this.clock * 0.28) * 2.4;
        m.capsule(collarX, collarY, collarX - cos * 4 - 2, collarY + 6 + sway1, 1.9, PAL.RED_HI, PAL.ORANGE_HI, PAL.RED_SH, 1);
        m.capsule(collarX, collarY, collarX - cos * 6 + 2, collarY + 5 + sway2, 1.6, PAL.RED_MID, PAL.RED_HI, PAL.RED_SH, 1);
        // Leaf-shaped steel spearhead (菱形枪尖)
        const nx = -sin, ny = cos;
        m.poly([
          [collarX + nx * 2.4, collarY + ny * 2.4],
          [collarX - nx * 2.4, collarY - ny * 2.4],
          [tipX, tipY],
        ], glowLv >= 2 ? PAL.W : PAL.STEEL_HI);
        m.capsule(collarX, collarY, tipX, tipY, 1.0, PAL.W, PAL.W, PAL.STEEL_GLINT, 1);
        tip = { x: tipX, y: tipY };
      } else if (this.weaponId === 'taiji') {
        // ③ 太极剑：纤细清冷青银古剑 + 八卦金护手 + 飘逸青白剑穗！
        const cos = Math.cos(localAng), sin = Math.sin(localAng);
        const nx = -sin, ny = cos;
        const pomX = handX - cos * 6;
        const pomY = handY - sin * 6;
        const tipX = handX + cos * 27;
        const tipY = handY + sin * 27;
        // Grip + golden Bagua crossguard
        m.capsule(pomX, pomY, handX + cos * 2, handY + sin * 2, 1.4, PAL.INK_DEEP, PAL.GOLD_MID, PAL.K, 1);
        m.capsule(handX + cos * 2 - nx * 4, handY + sin * 2 - ny * 4, handX + cos * 2 + nx * 4, handY + sin * 2 + ny * 4, 1.2, PAL.GOLD_HI, PAL.GOLD_WHITE, PAL.GOLD_SH, 1);
        // Slender double-edged jade-silver sword blade
        m.capsule(handX + cos * 3, handY + sin * 3, tipX, tipY, 1.35, PAL.CYAN_GLINT, PAL.W, PAL.CYAN_SH, 1);
        m.capsule(handX + cos * 5, handY + sin * 5, tipX, tipY, 0.7, PAL.W, PAL.W, PAL.CYAN_HI, 1);
        // Flowing cyan-white sword tassel at pommel!
        const sw = Math.sin(this.clock * 0.30) * 3.0;
        m.capsule(pomX, pomY, pomX - 5, pomY + 5 + sw, 1.2, PAL.CYAN_HI, PAL.W, PAL.JADE_MID, 1);
        tip = { x: tipX, y: tipY };
      } else {
        // ① 唐横刀：修长钢银直刀身 + 金镡 + 墨黑刀柄
        tip = m.drawPixelBlade(handX, handY, localAng, w.bladeLen, w.bladeW, w.bladePal, glowLv);
      }

      // Crisp 1px black pixel outline + jade/gold rim on parry / Drive Rush
      m.outline(PAL.K);
      if (this.isOn) {
        if (p.driveRushF > 0 || p.seeThroughF > 0) m.rimOutline(PAL.JADE_HI, 'all', 1);
        else if (p.parryActiveF > 0) m.rimOutline(PAL.GOLD_HI, 'front', 1);
        else if (p.disarmActiveF > 0) m.rimOutline(PAL.RED_HI, 'front', 1);
      }
      return tip;
    }

    _buildBossMask() {
      const m = this.bossMask;
      m.clear();
      const b = this.boss;
      const cx = 52;
      const feetY = 82;
      const kneel = b.state === 'stagger' ? 7 : 0;
      const hipY = feetY - 19 + kneel;

      // Heavy armored legs
      m.capsule(cx - 8, feetY - 1, cx - 3, hipY, 3.0, WP.BOSS_ARMOR_MID, WP.BOSS_ARMOR_HI, WP.BOSS_ARMOR_SH, 1);
      m.capsule(cx + 8, feetY - 1, cx + 3, hipY, 3.0, WP.BOSS_ARMOR_MID, WP.BOSS_ARMOR_HI, WP.BOSS_ARMOR_SH, 1);

      // Broad armored torso + crimson sash + pauldrons
      m.ellipse(cx, hipY - 9, 9.5, 11.5, WP.BOSS_ARMOR_MID, WP.BOSS_ARMOR_HI, WP.BOSS_ARMOR_SH, 1);
      m.rect(cx - 8, hipY - 3, 16, 4, PAL.RED_MID);
      m.rect(cx - 6, hipY - 12, 12, 5, PAL.RED_SH);
      // Heavy layered shoulder pauldrons
      m.ellipse(cx - 8, hipY - 15, 5.2, 4.2, WP.BOSS_ARMOR_HI, PAL.STEEL_HI, WP.BOSS_ARMOR_SH, 1);
      m.ellipse(cx + 7, hipY - 15, 5.2, 4.2, WP.BOSS_ARMOR_HI, PAL.STEEL_HI, WP.BOSS_ARMOR_SH, 1);

      // Crimson Oni Mask Head (猩红鬼面 + 暗金双角 + 森白獠牙纹)
      const headY = hipY - 23;
      m.ellipse(cx, headY, 5.6, 5.6, PAL.RED_MID, PAL.RED_HI, PAL.RED_SH, 1);
      // Golden Oni Horns (curved silhouette)
      m.tri(cx - 4, headY - 4, cx - 1, headY - 4, cx - 7, headY - 12, PAL.GOLD_HI);
      m.tri(cx + 1, headY - 4, cx + 4, headY - 4, cx + 7, headY - 12, PAL.GOLD_HI);
      // Glowing eyes & white fangs (hidden when turned back by Taiji!)
      if (b.turnedBackF <= 0) {
        m.rect(cx + 1, headY - 2, 3, 2, PAL.GOLD_WHITE);
        m.px(cx + 1, headY + 2, PAL.W);
        m.px(cx + 3, headY + 2, PAL.W);
        m.rect(cx - 1, headY + 3, 5, 1, PAL.K);
      }

      // Boss weapon arm + Long Blood Odachi (hidden when disarmed!)
      const shX = cx + 5;
      const shY = hipY - 13;
      const localAng = b.facing > 0 ? b.bladeAngle : Math.PI - b.bladeAngle;
      const handX = shX + Math.cos(localAng * 0.5) * 9;
      const handY = shY + Math.sin(localAng * 0.5) * 7;
      m.capsule(shX, shY, handX, handY, 2.6, WP.BOSS_ARMOR_MID, WP.BOSS_ARMOR_HI, WP.BOSS_ARMOR_SH, 1);

      if (b.disarmedF <= 0) {
        const glowLv = this.isOn && b.intent === 'red' ? 3 : this.isOn && b.intent === 'blue' ? 2 : 0;
        m.drawPixelBlade(handX, handY, localAng, 34, 3.4, {
          type: 'tangdao',
          grip: PAL.RED_SH,
          guard: PAL.GOLD_MID,
          bladeSh: PAL.RED_SH,
          bladeMid: PAL.STEEL_MID,
          bladeHi: PAL.STEEL_HI,
          edge: b.intent === 'red' && this.isOn ? PAL.RED_HI : PAL.W,
        }, glowLv);
      }

      m.outline(PAL.K);

      // White / Blue / Red Telegraph Rim Outline (only in ON mode for stark OFF vs ON contrast!)
      if (this.isOn) {
        if (b.intent === 'red') m.rimOutline(PAL.RED_HI, 'all', 1);
        else if (b.intent === 'blue') m.rimOutline(PAL.CYAN_HI, 'front', 1);
        else if (b.intent === 'white') m.rimOutline(PAL.W, 'front', 1);
        else if (b.state === 'stagger') m.rimOutline(PAL.GOLD_HI, 'top', 1);
      }
    }

    // -----------------------------------------------------------------------
    // Pure-Software Moonlight Bamboo Courtyard Renderer
    // -----------------------------------------------------------------------
    _drawCourtyard(fb, camX, camY) {
      const w = fb.w;
      const h = fb.h;
      const gy = this.groundY;

      // 1. Stratified moonlit ink sky
      const band1 = Math.floor(gy * 0.42);
      const band2 = Math.floor(gy * 0.78);
      fb.rect(0, 0, w, band1, WP.SKY_TOP);
      fb.rect(0, band1, w, band2 - band1, WP.SKY_MID);
      fb.rect(0, band2, w, gy - band2, WP.SKY_LOW);
      // Bayer sky blend bands
      fb.ditherRect(0, band1 - 4, w, 8, WP.SKY_MID, 0.5);
      fb.ditherRect(0, band2 - 4, w, 8, WP.SKY_LOW, 0.5);

      // 2. Full Moon & soft jade Bayer halo
      const moonX = Math.round(w * 0.24 - camX * 0.15);
      const moonY = Math.round(gy * 0.30 - camY * 0.12);
      const moonR = Math.round(Math.min(w, h) * 0.11);
      fb.ditherDisc(moonX, moonY, moonR * 1.9, WP.MOON_HALO, 0.22);
      fb.ditherDisc(moonX, moonY, moonR * 1.35, WP.MOON_HALO, 0.38);
      fb.disc(moonX, moonY, moonR, WP.MOON_CORE);

      // 3. Distant ink mountains
      for (let x = 0; x < w; x += 2) {
        const px = x + camX * 0.2;
        const hFar = 16 + Math.sin(px * 0.032) * 10 + Math.cos(px * 0.075) * 5;
        const hNear = 9 + Math.sin(px * 0.048 + 1.8) * 6 + Math.cos(px * 0.11) * 3;
        fb.rect(x, gy - hFar, 2, hFar, WP.MTN_FAR);
        fb.rect(x, gy - hNear, 2, hNear, WP.MTN_NEAR);
      }

      // 4. Swaying pixel bamboo grove (organic staggered leaf tufts, NOT rigid grid lines!)
      for (let i = 0; i < this.bamboos.length; i++) {
        const bm = this.bamboos[i];
        const bx = Math.round(bm.xFrac * w - camX * (bm.depth ? 0.48 : 0.28));
        const sway = Math.sin(this.clock * 0.042 + bm.phase) * (1.8 + this.windGust * 3.4);
        const col = bm.depth ? WP.BAMBOO_MID : WP.BAMBOO_SH;
        const hiCol = bm.depth ? WP.BAMBOO_HI : WP.BAMBOO_MID;
        fb.line(bx, gy + 2, bx + sway, 2, col, bm.thickness);
        // Staggered bamboo nodes (different vertical offsets per stalk)
        const baseOff = (bm.seed % 15);
        for (let seg = 1; seg <= 4; seg++) {
          const sy = gy - baseOff - seg * Math.floor(gy * 0.22);
          if (sy < 6) continue;
          const sx = bx + sway * ((gy - sy) / gy);
          fb.hline(sx - 1, sy, bm.thickness + 1, hiCol);
          // Natural asymmetrical drooping leaf clusters on select upper nodes
          if (seg >= 2 && ((bm.seed + seg) % 3 !== 0)) {
            const dir = ((bm.seed + seg) & 1) ? 1 : -1;
            const lfCol = bm.depth ? WP.LEAF_HI : WP.LEAF_MID;
            const lfSh = bm.depth ? WP.LEAF_MID : WP.BAMBOO_SH;
            const windBend = sway * 0.45;
            // 3 slender drooping bamboo blades fanning organically
            fb.line(sx, sy, sx + dir * 8 + windBend, sy - 3, lfCol, 1);
            fb.line(sx + dir * 1, sy, sx + dir * 11 + windBend, sy + 2, lfCol, 1);
            fb.line(sx, sy + 1, sx + dir * 6 + windBend, sy + 5, lfSh, 1);
          }
        }
      }
      // Upper foreground bamboo canopy silhouettes framing top-left & top-right corners
      const topSway = Math.sin(this.clock * 0.05) * (1.6 + this.windGust * 2.5);
      for (let k = 0; k < 4; k++) {
        const lx = 4 + k * 9;
        fb.line(lx, 0, lx + 10 + topSway, 9 + (k % 2) * 4, WP.BAMBOO_MID, 1);
        const rx = w - 6 - k * 9;
        fb.line(rx, 0, rx - 10 + topSway, 10 + (k % 2) * 3, WP.BAMBOO_MID, 1);
      }

      // 5. Courtyard floor (Side stone flagstones vs Iso 45° octagonal Taiji courtyard)
      if (this.view === 'iso') {
        fb.rect(0, gy - 14, w, h - (gy - 14), WP.TILE_DARK);
        const cx = Math.round(w * 0.5 - camX);
        const cy = gy + 4 - camY;
        const rx = Math.round(w * 0.46);
        const ry = Math.round((h - gy) * 0.92 + 12);
        fb.ellipse(cx, cy, rx, ry, WP.TILE_MID, true);
        fb.ellipse(cx, cy, rx, ry, WP.TILE_HI, false);
        fb.ellipse(cx, cy, Math.round(rx * 0.62), Math.round(ry * 0.62), WP.TILE_HI, false);
        // Subtle carved courtyard Taiji emblem on stone floor
        drawPixelTaiji(fb, cx, cy, Math.round(rx * 0.28), 0.35, 0.42, 0.25);
        // Isometric stone radial lines
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2;
          fb.line(
            cx + Math.cos(a) * rx * 0.3,
            cy + Math.sin(a) * ry * 0.3,
            cx + Math.cos(a) * rx,
            cy + Math.sin(a) * ry,
            WP.TILE_LINE,
            1
          );
        }
      } else {
        fb.rect(0, gy, w, h - gy, WP.TILE_DARK);
        fb.hline(0, gy, w, WP.TILE_HI);
        fb.hline(0, gy + 1, w, WP.TILE_MID);
        fb.rect(0, gy + 2, w, 10, WP.TILE_MID);
        fb.ditherRect(0, gy + 12, w, h - gy - 12, WP.TILE_DARK, 0.75);
        // Stone brick vertical seams
        for (let bx = ((-camX) % 24) - 24; bx < w; bx += 24) {
          fb.vline(bx, gy + 1, 12, WP.TILE_LINE);
          fb.vline(bx + 12, gy + 13, h - gy - 13, WP.TILE_LINE);
        }
        fb.hline(0, gy + 12, w, WP.TILE_LINE);
      }

      // 6. Warm stone lanterns (restrained warm halo so fighters own visual focus!)
      const lxList = [Math.round(w * 0.09 - camX * 0.72), Math.round(w * 0.91 - camX * 0.72)];
      const flicker = ((this.clock >> 2) & 1) ? 0.20 : 0.16;
      for (let i = 0; i < lxList.length; i++) {
        const lx = lxList[i];
        const ly = gy - 2;
        fb.ditherDisc(lx, ly - 24, 13, PAL.ORANGE_HI, flicker);
        fb.ditherDisc(lx, ly - 24, 7, PAL.GOLD_HI, 0.35);
        fb.ditherEllipse(lx, ly + 3, 12, 4, PAL.GOLD_MID, 0.16);
        fb.rect(lx - 4, ly - 3, 9, 4, WP.LANTERN_STONE);
        fb.rect(lx - 2, ly - 21, 5, 18, WP.LANTERN_STONE);
        fb.vline(lx - 1, ly - 20, 16, WP.LANTERN_HI);
        fb.rect(lx - 4, ly - 28, 9, 7, WP.LANTERN_STONE);
        fb.rect(lx - 2, ly - 27, 5, 5, PAL.GOLD_HI);
        fb.rect(lx - 1, ly - 26, 3, 3, PAL.GOLD_WHITE);
        fb.tri(lx - 7, ly - 28, lx + 7, ly - 28, lx, ly - 34, WP.LANTERN_HI);
      }

      // 7. Drifting bamboo leaves
      for (let i = 0; i < this.leaves.length; i++) {
        const lf = this.leaves[i];
        fb.line(lf.x, lf.y, lf.x + 2, lf.y + 1, (i & 1) ? WP.LEAF_HI : WP.LEAF_MID, 1);
      }
    }

    render() {
      const fb = this.fb;
      const d = this.director;
      const camX = this._ch('shake') ? d.camX : 0;
      const camY = this._ch('shake') ? d.camY : 0;

      // 1. Background courtyard
      this._drawCourtyard(fb, camX, camY);

      // Background dimming during finishers / heavy clashes (Channel 2)
      if (this._ch('flashDim') && d.bgDimTimer > 0) {
        fb.dimBg(d.bgDimFactor);
      }

      // 16-ray manga impact speedlines behind characters on big finishers / disarms
      if (this._ch('flashDim') && this.speedlineTimer > 0) {
        fb.speedlines(this.boss.x - camX, this.groundY - 24 - camY, 16, PAL.W, this.clock * 0.2, 34);
      }

      // 2. Ground Taiji Yin-Yang array (during 太极卸势)
      if (this.taijiVfx.timer > 0 && (this.isOn || this.taijiVfx.timer > 30)) {
        const alpha = this.isOn ? Math.min(0.95, (this.taijiVfx.timer / this.taijiVfx.max) * 1.4) : 0.35;
        const rad = 26 + (1 - this.taijiVfx.timer / this.taijiVfx.max) * 10;
        drawPixelTaiji(
          fb,
          this.taijiVfx.x - camX,
          this.taijiVfx.y + 2 - camY,
          rad,
          this.taijiVfx.rot,
          this.view === 'iso' ? 0.5 : 0.34,
          alpha
        );
      }

      // 3. Ground contact shadows
      const pDepthY = this.view === 'iso' ? this.player.z * 0.5 : 0;
      const bDepthY = this.view === 'iso' ? this.boss.z * 0.5 : 0;
      fb.ditherEllipse(this.player.x - camX, this.groundY + pDepthY + 1 - camY, 12, 4, PAL.K, 0.55);
      fb.ditherEllipse(this.boss.x - camX, this.groundY + bDepthY + 1 - camY, 16, 5, PAL.K, 0.6);

      // 4. Bayer 4x4 Ghost Afterimages (Drive Rush / See-Through / KipUp)
      if (this._ch('particles')) {
        for (let i = 0; i < this.ghosts.length; i++) {
          const g = this.ghosts[i];
          const a = g.alpha * (g.life / g.maxLife);
          g.mask.blit(fb, g.x - camX, g.y - camY, {
            flipX: g.flipX,
            anchorX: 48,
            anchorY: 74,
            tintCol: g.col,
            ditherAlpha: a,
          });
        }
      }

      // 5. Unfrozen Verlet pixel capes / ribbons behind fighters
      this.bossCape.drawToFB(fb, 5, 8, PAL.RED_MID, PAL.RED_HI, PAL.RED_SH, PAL.K);
      this.playerCape.drawToFB(fb, 3, 5, PAL.JADE_HI, PAL.W, PAL.JADE_MID, PAL.K);

      // 6. Build and blit Boss & Player Masks with living tremor, hit-flash & squash-stretch
      this._buildBossMask();
      this._buildPlayerMask();

      const bossTremor = this._ch('hitstop') ? d.getTremorOffset(true) : { x: 0, y: 0 };
      const playerTremor = this._ch('hitstop') ? d.getTremorOffset(false) : { x: 0, y: 0 };
      const bScale = this._ch('squash') ? this.bossSpring.getScale() : { scaleX: 1, scaleY: 1 };
      const pScale = this._ch('squash') ? this.playerSpring.getScale() : { scaleX: 1, scaleY: 1 };

      this.bossMask.blit(
        fb,
        this.boss.x - camX + bossTremor.x,
        this.groundY + this.boss.y + bDepthY - camY + bossTremor.y,
        {
          flipX: this.boss.facing < 0,
          anchorX: 52,
          anchorY: 82,
          pivotX: 52,
          pivotY: 82,
          scaleX: bScale.scaleX,
          scaleY: bScale.scaleY,
          flashCol: this._ch('flashDim') && this.boss.flashTimer > 0 ? this.boss.flashCol : 0,
        }
      );

      this.playerMask.blit(
        fb,
        this.player.x - camX + playerTremor.x,
        this.groundY + this.player.y + pDepthY - camY + playerTremor.y,
        {
          flipX: this.player.facing < 0,
          anchorX: 48,
          anchorY: 74,
          pivotX: 48,
          pivotY: 74,
          scaleX: pScale.scaleX,
          scaleY: pScale.scaleY,
          shearX: this.player.bodyTilt,
          flashCol: this._ch('flashDim') && this.player.flashTimer > 0 ? this.player.flashCol : 0,
        }
      );

      // Boss Red Danger 「危」 icon overhead (ON mode only, crisp 9x9 glyph)
      if (this.isOn && this.boss.intent === 'red') {
        const wy = this.groundY - 60 - camY + ((this.clock & 2) ? -1 : 0);
        fb.ditherDisc(this.boss.x - camX, wy, 10, PAL.RED_SH, 0.78);
        drawBitmapPattern(fb, WEI_ICON_9, this.boss.x - camX, wy, 1, PAL.RED_HI, PAL.K);
      }

      // 7. High-readability Flying / Stuck Disarmed Enemy Pixel Katana!
      if (this.flyingKatana.active) {
        const fk = this.flyingKatana;
        // Spinning gold-crimson motion trail while airborne
        if (this.isOn && !fk.stuck && fk.trail.length > 0) {
          for (let ti = 0; ti < fk.trail.length; ti++) {
            const tr = fk.trail[ti];
            const tc = Math.cos(tr.angle), ts = Math.sin(tr.angle);
            const col = ti % 2 === 0 ? PAL.RED_HI : PAL.GOLD_HI;
            fb.line(tr.x - tc * 10 - camX, tr.y - ts * 10 - camY, tr.x + tc * 15 - camX, tr.y + ts * 15 - camY, col, 2);
          }
        }
        // Damped high-frequency hilt wobble right after sticking into stone floor!
        const wob = fk.stuck && fk.wobble > 0 ? Math.sin(fk.wobble * 1.9) * (fk.wobble / 14) * 0.16 : 0;
        const ang = fk.angle + wob;
        const cos = Math.cos(ang), sin = Math.sin(ang);
        const nx = -sin, ny = cos;
        const hiltX = fk.x - cos * 14 - camX;
        const hiltY = fk.y - sin * 14 - camY;
        const guardX = fk.x - cos * 5 - camX;
        const guardY = fk.y - sin * 5 - camY;
        const tipX = fk.x + cos * 18 - camX;
        const tipY = fk.y + sin * 18 - camY;
        // Stone crack shadow when stuck in flagstones
        if (fk.stuck) {
          fb.hline(fk.x - 6 - camX, this.groundY - camY, 13, PAL.K);
          fb.line(fk.x - 4 - camX, this.groundY + 1 - camY, fk.x - 8 - camX, this.groundY + 4 - camY, PAL.K, 1);
          fb.line(fk.x + 3 - camX, this.groundY + 1 - camY, fk.x + 7 - camX, this.groundY + 4 - camY, PAL.K, 1);
        }
        // Black pixel outline + dark crimson spine + gleaming white cutting edge + red handle + gold tsuba!
        fb.line(hiltX, hiltY, tipX, tipY, PAL.K, 5);
        fb.line(hiltX, hiltY, guardX, guardY, PAL.RED_SH, 3);
        fb.line(guardX, guardY, tipX, tipY, PAL.RED_MID, 3);
        fb.line(guardX + nx * 0.6, guardY + ny * 0.6, tipX + nx * 0.6, tipY + ny * 0.6, PAL.W, 1);
        fb.line(guardX - nx * 4, guardY - ny * 4, guardX + nx * 4, guardY + ny * 4, PAL.GOLD_HI, 2);
      }

      // 8. Thickened Pixel Crescent / IsoCrescent Blade Smears & Spear Thrusts (Channel 3)
      if (this._ch('crescent')) {
        const tiltY = this.view === 'iso' ? 0.56 : 1.0;
        for (let i = 0; i < this.slashes.length; i++) {
          const sl = this.slashes[i];
          const frac = sl.life / sl.maxLife;
          if (sl.kind === 'thrust') {
            const x0 = sl.x - camX;
            const y0 = sl.y - camY;
            const x1 = x0 + sl.dir * sl.len * (0.65 + (1 - frac) * 0.45);
            fb.tri(x0, y0 - 5 * frac, x0, y0 + 5 * frac, x1, y0, sl.pal[2]);
            fb.tri(x0, y0 - 3 * frac, x0, y0 + 3 * frac, x1, y0, sl.pal[1]);
            fb.line(x0, y0, x1, y0, sl.pal[0], Math.max(1, Math.round(2 * frac)));
            fb.ring(x0 + sl.dir * 14, y0, 8 + (1 - frac) * 9, 1, sl.pal[1], 0.48);
          } else {
            fb.isoCrescent(
              sl.cx - camX,
              sl.cy - camY,
              sl.rOut,
              sl.rIn,
              sl.a0,
              sl.a1,
              sl.pal,
              sl.sw * (0.45 + frac * 0.65),
              tiltY
            );
          }
        }
      }

      // 9. Isshan Full-Screen Cold-White Slash & Delayed Crimson Seal 「斩」!
      if (this.isOn && this.isshan.timer > 0) {
        const frac = this.isshan.timer / this.isshan.max;
        if (frac > 0.35) {
          const thick = Math.max(1, Math.round(5 * ((frac - 0.35) / 0.65)));
          const sy = this.isshan.slashY - camY;
          fb.line(0, sy + 14, fb.w - 1, sy - 14, PAL.RED_HI, thick + 2);
          fb.line(0, sy + 14, fb.w - 1, sy - 14, PAL.W, thick);
        }
      }
      if (this.isOn && this.isshan.sealTimer > 0) {
        // Stamp-in impact scale: 3px briefly for first 3f then crisp 2px crimson seal!
        const age = 36 - this.isshan.sealTimer;
        const sc = age < 3 ? 3 : 2;
        const sx = Math.round(this.isshan.cx - camX);
        const sy = Math.round(this.isshan.cy - camY);
        const half = sc === 3 ? 23 : 16;
        const boxW = half * 2;
        fb.rect(sx - half - 1, sy - half - 1, boxW + 2, boxW + 2, PAL.K);
        fb.rect(sx - half, sy - half, boxW, boxW, WP.SEAL_RED);
        fb.box(sx - half + 1, sy - half + 1, boxW - 2, boxW - 2, PAL.GOLD_WHITE, 1);
        drawBitmapPattern(fb, ZHAN_SEAL_13, sx, sy, sc, PAL.W, PAL.RED_SH);
      }

      // 10. Particles & Floating Pixel Combat Texts (Channel 5)
      if (this._ch('particles') || !this.isOn) {
        d.particles.draw(fb);
      }

      // 11. PostFX: Screen Flash, Hurt Edge Vignette & Cinematic Letterbox
      if (this._ch('flashDim')) {
        d.applyPostFX(fb);
        if (this.hurtEdgeTimer > 0) {
          fb.hurtEdge(this.hurtEdgeCol, 0.42 * (this.hurtEdgeTimer / 18), 9);
        }
        if (this.letterboxTimer > 0) {
          fb.letterbox(9, PAL.K);
        }
      }

      // 12. Crisp Pixel In-Frame HUD (Pure ASCII for 100% crisp FONT coverage)
      const pad = 6;
      const barY = this.letterboxTimer > 0 && this._ch('flashDim') ? 12 : 6;
      const pBarW = Math.round(fb.w * 0.30);
      const bBarW = Math.round(fb.w * 0.38);

      // Player HP (left)
      this.playerHpBar.draw(fb, pad, barY, pBarW, 5, { fill: PAL.JADE_HI, hi: PAL.JADE_GLINT, ghost: PAL.W });
      fb.text(this.isOn ? `ON - ${WEAPONS[this.weaponId].id.toUpperCase()}` : 'OFF - RAW', pad, barY + 8, this.isOn ? PAL.JADE_GLINT : PAL.RED_HI, PAL.K);

      // Boss HP & Posture GhostBars (right)
      const bx = fb.w - bBarW - pad;
      this.bossHpBar.draw(fb, bx, barY, bBarW, 5, { fill: PAL.HP_RED, hi: PAL.RED_HI, ghost: PAL.HP_GHOST });
      this.bossPostureBar.draw(fb, bx, barY + 8, bBarW, 4, { fill: PAL.POISE_AMBER, hi: PAL.GOLD_WHITE, ghost: PAL.W });

      // Dedicated Non-Overlapping Top Center Callout Banner (ON mode only)
      if (this.isOn && this.banner.life > 0 && this.banner.text) {
        const bw = this.banner.text.length * 6 + 10;
        const bxMid = Math.round(fb.w * 0.5 - bw * 0.5);
        const byTop = barY + 18;
        fb.ditherRect(bxMid, byTop - 2, bw, 11, PAL.K, 0.78);
        fb.box(bxMid, byTop - 2, bw, 11, this.banner.col, 1);
        fb.text(this.banner.text, Math.round(fb.w * 0.5), byTop + 1, this.banner.col, PAL.K, { align: 'center' });
      }

      // Parry combo badge bottom-left (ON mode)
      if (this.isOn && this.player.parryStreak > 0) {
        const pyHud = this.letterboxTimer > 0 && this._ch('flashDim') ? fb.h - 20 : fb.h - 12;
        fb.text(`PARRY X${this.player.parryStreak}`, pad, pyHud, PAL.GOLD_HI, PAL.K);
      }
    }
  }

  // =========================================================================
  // Master Dual-Screen Lab Controller + 6.0s Auto Showcase + window.ACTION_DEMO
  // =========================================================================
  const canvasOff = document.getElementById('canvasOff');
  const canvasOn = document.getElementById('canvasOn');
  if (!canvasOff || !canvasOn) return;

  const ctxOff = canvasOff.getContext('2d');
  const ctxOn = canvasOn.getContext('2d');
  const audio = new PixelAudio();
  audio.setMuted(true); // Start muted to prevent browser autoplay errors; user clicks to unmute

  const channels = {
    hitstop: true,
    flashDim: true,
    crescent: true,
    squash: true,
    shake: true,
    particles: true,
    audio: true,
  };

  const el = {
    dualStage: document.getElementById('dualStage'),
    compareBtn: document.getElementById('compareBtn'),
    viewBtn: document.getElementById('viewBtn'),
    slowMoBtn: document.getElementById('slowMoBtn'),
    muteBtn: document.getElementById('muteBtn'),
    autoBtn: document.getElementById('autoBtn'),
    resetBtn: document.getElementById('resetBtn'),
    controlModeBadge: document.getElementById('controlModeBadge'),
    tlMoveName: document.getElementById('tlMoveName'),
    tlFrame: document.getElementById('tlFrame'),
    tlBudget: document.getElementById('tlBudget'),
    tlFlash: document.getElementById('tlFlash'),
    tlBufRate: document.getElementById('tlBufRate'),
    phAnt: document.getElementById('phAnt'),
    phAct: document.getElementById('phAct'),
    phHit: document.getElementById('phHit'),
    phFol: document.getElementById('phFol'),
    phRec: document.getElementById('phRec'),
    parryWinText: document.getElementById('parryWinText'),
    dec0: document.getElementById('dec0'),
    dec1: document.getElementById('dec1'),
    dec2: document.getElementById('dec2'),
    mParry: document.getElementById('mParry'),
    mBoss: document.getElementById('mBoss'),
    mBudget: document.getElementById('mBudget'),
    mFlash: document.getElementById('mFlash'),
    mBuffer: document.getElementById('mBuffer'),
    mTrauma: document.getElementById('mTrauma'),
    combatLog: document.getElementById('combatLog'),
  };

  function pushLog(msg, tone) {
    if (!el.combatLog) return;
    const div = document.createElement('div');
    div.className = 'log-item' + (tone ? ' ' + tone : '');
    div.textContent = msg;
    el.combatLog.insertBefore(div, el.combatLog.firstChild);
    while (el.combatLog.children.length > 8) {
      el.combatLog.removeChild(el.combatLog.lastChild);
    }
  }

  let compareMode = true;
  let viewMode = 'side';
  let slowMo = false;
  let autoDemo = true;
  let muted = true;
  let weaponId = 'tangdao';
  let autoFrame = 0;

  const AUTO_LOOP_FRAMES = 360; // 6.0s @ 60fps high-octane showcase
  // Deterministic high-octane choreography (3-hit combo -> 3x 1f parry + buffer + Drive Rush -> Taiji -> See-Through -> Red Disarm -> Isshan Seal)
  const AUTO_SCRIPT = [
    { f: 1, ev: 'reset_stage' },
    // 1. 四段流云连斩 + 顿帧期 8f 输入缓冲命中演示 (0.0s - 1.15s)
    { f: 5, ev: 'combo' },
    { f: 19, ev: 'combo' },
    { f: 33, ev: 'combo' },
    { f: 49, ev: 'combo' },
    { f: 65, ev: 'buffer_test' },
    // 2. 1f 瞬发三连弹 (+0¢ → +40¢ → +80¢) + 完美格挡绿冲 (1.25s - 2.45s)
    { f: 78, ev: 'boss_white_flurry' },
    { f: 85, ev: 'parry' },
    { f: 102, ev: 'boss_white_flurry' },
    { f: 109, ev: 'parry' },
    { f: 126, ev: 'boss_white_flurry' },
    { f: 133, ev: 'parry' },
    // 3. 太极卸势阴阳鱼阵 (2.65s - 3.30s)
    { f: 162, ev: 'boss_blue' },
    { f: 170, ev: 'taiji' },
    // 4. 看破 Bayer 青玉残影穿身 (3.40s - 4.00s)
    { f: 204, ev: 'boss_blue' },
    { f: 212, ev: 'seethrough' },
    // 5. 红光「危」振刀夺飞太刀旋转插进青石板 (4.10s - 4.90s)
    { f: 244, ev: 'boss_red' },
    { f: 251, ev: 'disarm' },
    // 6. 踏步跃斩 & 一闪朱红篆印「斩」处决 (5.00s - 6.00s)
    { f: 298, ev: 'finisher' },
  ];

  const worldOff = new WuxiaArena({ enabled: false, w: 260, h: 156, view: viewMode, channels, audio });
  const worldOn = new WuxiaArena({ enabled: true, w: 260, h: 156, view: viewMode, channels, audio, onLog: pushLog });

  function applyLayoutSizes() {
    if (compareMode) {
      el.dualStage.classList.remove('single');
      canvasOff.width = 520;
      canvasOff.height = 312;
      canvasOn.width = 520;
      canvasOn.height = 312;
      worldOff.resize(260, 156);
      worldOn.resize(260, 156);
    } else {
      el.dualStage.classList.add('single');
      canvasOn.width = 960;
      canvasOn.height = 540;
      worldOn.resize(320, 180);
    }
    renderAll();
  }

  function renderAll() {
    if (compareMode) {
      worldOff.render();
      worldOff.fb.present(ctxOff, 2, 0, 0);
      worldOn.render();
      worldOn.fb.present(ctxOn, 2, 0, 0);
    } else {
      worldOn.render();
      worldOn.fb.present(ctxOn, 3, 0, 0);
    }
  }

  function updateUi() {
    const p = worldOn.player;
    const b = worldOn.boss;
    const tel = worldOn.director.getTelemetry();

    if (el.tlMoveName) el.tlMoveName.textContent = `当前招式：${p.moveLabel}`;
    const totalF = p.antF + p.actF + p.folF + p.recF;
    if (el.tlFrame) el.tlFrame.textContent = `${Math.min(p.stateFrame, totalF)}/${totalF}f`;
    if (el.tlBudget) el.tlBudget.textContent = `${tel.budgetUsedFrames}f/${tel.budgetMaxFrames}f`;
    if (el.tlFlash) el.tlFlash.textContent = `${tel.flashCount1s}/3s⁻¹`;
    if (el.tlBufRate) el.tlBufRate.textContent = `${tel.bufferedCount}命中/${tel.droppedCount}丢`;

    if (el.phAnt) el.phAnt.textContent = `${p.antF}f`;
    if (el.phAct) el.phAct.textContent = `${p.actF}f`;
    if (el.phHit) el.phHit.textContent = `${tel.hitstop}f`;
    if (el.phFol) el.phFol.textContent = `${p.folF}f`;
    if (el.phRec) el.phRec.textContent = `${p.recF}f`;

    const segs = document.querySelectorAll('#tlPhases .tl-seg');
    for (let i = 0; i < segs.length; i++) {
      segs[i].classList.toggle('active', segs[i].getAttribute('data-phase') === p.phase);
    }

    const curWin = worldOn.getParryWindowFrames();
    if (el.parryWinText) {
      el.parryWinText.textContent = `${curWin}f (${Math.round((curWin / 60) * 1000)}ms)`;
      el.parryWinText.style.color = curWin === 12 ? '#52e0b5' : curWin === 6 ? '#ffd95e' : '#ff8e97';
    }
    if (el.dec0) el.dec0.className = 'decay-step' + (curWin === 12 ? ' good' : '');
    if (el.dec1) el.dec1.className = 'decay-step' + (curWin === 6 ? ' mid' : '');
    if (el.dec2) el.dec2.className = 'decay-step' + (curWin === 3 ? ' low' : '');

    const cents = p.parryStreak > 0 ? Math.min(p.parryStreak - 1, 8) * 40 : 0;
    if (el.mParry) el.mParry.textContent = `×${p.parryStreak} (+${cents}¢)`;
    if (el.mBoss) el.mBoss.textContent = `${Math.round(b.posture)}% · ${Math.round(b.hp)}%`;
    if (el.mBudget) {
      el.mBudget.textContent = `${tel.budgetUsedFrames} / ${tel.budgetMaxFrames}f`;
      el.mBudget.className = 'v ' + (tel.budgetUsedFrames >= 16 ? 'warn' : 'ok');
    }
    if (el.mFlash) {
      el.mFlash.textContent = `${tel.flashCount1s} / 3 s⁻¹`;
      el.mFlash.className = 'v ' + (tel.flashCount1s >= 3 ? 'danger' : 'ok');
    }
    if (el.mBuffer) el.mBuffer.textContent = `${tel.bufferedCount} 命中 · ${tel.droppedCount} 丢`;
    if (el.mTrauma) el.mTrauma.textContent = `${tel.trauma.toFixed(2)} · ${tel.particlesActive}`;
  }

  function stepOneFrame() {
    let ev = null;
    if (autoDemo) {
      autoFrame = (autoFrame + 1) % AUTO_LOOP_FRAMES;
      for (let i = 0; i < AUTO_SCRIPT.length; i++) {
        if (AUTO_SCRIPT[i].f === autoFrame) {
          ev = AUTO_SCRIPT[i].ev;
          break;
        }
      }
    }
    if (compareMode) worldOff.step(ev);
    worldOn.step(ev);
  }

  function triggerPlayerMove(moveName) {
    if (autoDemo) {
      autoDemo = false;
      syncControlButtons();
    }
    if (compareMode) worldOff.requestMove(moveName, false);
    worldOn.requestMove(moveName, false);
    renderAll();
    updateUi();
  }

  function setWeapon(id) {
    if (!WEAPONS[id]) return;
    weaponId = id;
    worldOff.setWeapon(id);
    worldOn.setWeapon(id);
    document.querySelectorAll('#weaponTabs .w-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-weapon') === id);
    });
    pushLog(`切换兵器 → ${WEAPONS[id].name}`, 'gold');
    renderAll();
    updateUi();
  }

  function syncControlButtons() {
    if (el.compareBtn) {
      el.compareBtn.textContent = compareMode ? '⚔ 双屏对比: 开' : '🖥 单屏大画面';
      el.compareBtn.classList.toggle('on', compareMode);
    }
    if (el.viewBtn) {
      el.viewBtn.textContent = viewMode === 'iso' ? '📐 视角: 斜 45° Iso' : '📐 视角: 横版 Side';
      el.viewBtn.classList.toggle('on', viewMode === 'iso');
    }
    if (el.slowMoBtn) {
      el.slowMoBtn.textContent = slowMo ? '⏱ 慢放: 0.35×' : '⏱ 慢放: 1.0×';
      el.slowMoBtn.classList.toggle('warn', slowMo);
    }
    if (el.muteBtn) {
      el.muteBtn.textContent = muted ? '🔇 音效: 静音' : '🔊 音效: 开启';
      el.muteBtn.classList.toggle('on', !muted);
    }
    if (el.autoBtn) {
      el.autoBtn.textContent = autoDemo ? '🎬 自动演武: 开' : '▶ 恢复自动演武';
      el.autoBtn.classList.toggle('on', autoDemo);
    }
    if (el.controlModeBadge) {
      el.controlModeBadge.textContent = autoDemo ? '自动高燃演武中' : '手动接管 · 8f 缓冲';
      el.controlModeBadge.classList.toggle('manual', !autoDemo);
    }
  }

  // Bind UI Controls
  if (el.compareBtn) {
    el.compareBtn.addEventListener('click', () => {
      compareMode = !compareMode;
      syncControlButtons();
      applyLayoutSizes();
    });
  }
  if (el.viewBtn) {
    el.viewBtn.addEventListener('click', () => {
      viewMode = viewMode === 'side' ? 'iso' : 'side';
      worldOff.setView(viewMode);
      worldOn.setView(viewMode);
      syncControlButtons();
      renderAll();
    });
  }
  if (el.slowMoBtn) {
    el.slowMoBtn.addEventListener('click', () => {
      slowMo = !slowMo;
      syncControlButtons();
    });
  }
  if (el.muteBtn) {
    el.muteBtn.addEventListener('click', () => {
      muted = !muted;
      audio.setMuted(muted);
      if (!muted) {
        audio.unlock();
        audio.playParry(1);
      }
      syncControlButtons();
    });
  }
  if (el.autoBtn) {
    el.autoBtn.addEventListener('click', () => {
      autoDemo = !autoDemo;
      if (autoDemo) autoFrame = 0;
      syncControlButtons();
    });
  }
  if (el.resetBtn) {
    el.resetBtn.addEventListener('click', () => {
      autoFrame = 0;
      worldOff.reset();
      worldOn.reset();
      worldOff.setWeapon(weaponId);
      worldOn.setWeapon(weaponId);
      renderAll();
      updateUi();
      pushLog('已重置月夜青竹像素演武场', '');
    });
  }

  document.querySelectorAll('#weaponTabs .w-btn').forEach((btn) => {
    btn.addEventListener('click', () => setWeapon(btn.getAttribute('data-weapon')));
  });

  document.querySelectorAll('.move-btn[data-move]').forEach((btn) => {
    btn.addEventListener('click', () => triggerPlayerMove(btn.getAttribute('data-move')));
  });

  document.querySelectorAll('#channelToggles input[data-ch]').forEach((chk) => {
    chk.addEventListener('change', () => {
      const ch = chk.getAttribute('data-ch');
      channels[ch] = chk.checked;
      chk.parentElement.classList.toggle('on', chk.checked);
      chk.parentElement.classList.toggle('off', !chk.checked);
      if (ch === 'audio' && !chk.checked) audio.setMuted(true);
      else if (ch === 'audio' && chk.checked && !muted) audio.setMuted(false);
    });
  });

  window.addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    if (e.repeat) return;
    if (e.code === 'Digit1' || e.code === 'KeyJ') triggerPlayerMove('combo');
    else if (e.code === 'Digit2' || e.code === 'KeyK') triggerPlayerMove('parry');
    else if (e.code === 'Digit3' || e.code === 'KeyL') triggerPlayerMove('taiji');
    else if (e.code === 'Digit4' || e.code === 'KeyU') triggerPlayerMove('seethrough');
    else if (e.code === 'Digit5' || e.code === 'KeyI') triggerPlayerMove('disarm');
    else if (e.code === 'Digit6' || e.code === 'KeyO') triggerPlayerMove('finisher');
    else if (e.code === 'Space') {
      e.preventDefault();
      triggerPlayerMove('evade');
    }
  });

  // Deterministic recording & automated E2E contract
  const params = new URLSearchParams(window.location.search);
  const isAutoscene = params.get('autoscene') === '1';

  window.ACTION_DEMO = {
    ready: true,
    fps: 60,
    frames: AUTO_LOOP_FRAMES,
    step(n) {
      const steps = Math.max(1, (n === undefined ? 1 : n) | 0);
      for (let i = 0; i < steps; i++) stepOneFrame();
      renderAll();
      updateUi();
    },
    setCompare(flag) {
      compareMode = !!flag;
      syncControlButtons();
      applyLayoutSizes();
    },
    setView(v) {
      viewMode = v === 'iso' ? 'iso' : 'side';
      worldOff.setView(viewMode);
      worldOn.setView(viewMode);
      syncControlButtons();
      renderAll();
    },
    setSlowMo(flag) {
      slowMo = !!flag;
      syncControlButtons();
    },
    setWeapon(w) {
      setWeapon(w);
    },
    triggerMove(name) {
      if (autoDemo) {
        autoDemo = false;
        syncControlButtons();
      }
      if (compareMode) worldOff._executeMove(name, false);
      worldOn._executeMove(name, false);
      renderAll();
      updateUi();
    },
    getState() {
      const tel = worldOn.director.getTelemetry();
      return {
        ready: true,
        compareMode,
        viewMode,
        slowMo,
        autoDemo,
        weapon: weaponId,
        autoFrame,
        playerState: worldOn.player.state,
        playerPhase: worldOn.player.phase,
        moveLabel: worldOn.player.moveLabel,
        parryStreak: worldOn.player.parryStreak,
        parryWindowF: worldOn.getParryWindowFrames(),
        bossState: worldOn.boss.state,
        bossHp: Math.round(worldOn.boss.hp),
        bossPosture: Math.round(worldOn.boss.posture),
        disarmed: worldOn.flyingKatana.active,
        katanaStuck: worldOn.flyingKatana.stuck,
        isshanSealActive: worldOn.isshan.sealTimer > 0,
        telemetry: tel,
      };
    },
  };

  syncControlButtons();
  applyLayoutSizes();
  renderAll();
  updateUi();

  if (!isAutoscene) {
    let lastTs = performance.now();
    let acc = 0;
    function loop(now) {
      const dt = Math.min((now - lastTs) / 1000, 0.05);
      lastTs = now;
      acc += dt * (slowMo ? 0.35 : 1.0);
      let stepped = false;
      while (acc >= 1 / 60) {
        stepOneFrame();
        acc -= 1 / 60;
        stepped = true;
      }
      if (stepped) {
        renderAll();
        updateUi();
      }
      requestAnimationFrame(loop);
    }
    requestAnimationFrame(loop);
  }
})(window);
