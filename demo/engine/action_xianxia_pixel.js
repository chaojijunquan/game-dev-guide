/**
 * action_xianxia_pixel.js - 修仙御剑 36 飞剑大阵与法天象地 · 纯软件 2D 像素打击感实验室
 * 依赖：./pixel_action_core.js (window.PixelActionCore)
 * 特性：
 *   - 100% 离线 file:// 双击即开，零外部 CDN / 字体 / WebGL
 *   - 默认双屏真对比：左屏反面教材（36剑逐剑顿帧变PPT + 高频全屏白闪）vs 右屏正确限流（首剑2f/余35剑0f + 压暗紫金侧光）
 *   - 支持单屏大画面 (320x180 x3) 与横版 Side / 斜 45° Iso 视角切换
 *   - 九霄云海八卦白玉祭坛、白金道袍剑仙 + 顿帧不冻 Verlet 仙袂、36 独立像素飞剑三阵、四角上古饕餮妖王 Boss、
 *     缩地成寸 3 道金色 Bayer 残影、金篆翻天印破盾 + 6 剑追击、太极八卦阵、2.6x 法天象地一剑劈开紫金天劫雷柱！
 */
(function (root) {
  'use strict';

  var Core = root.PixelActionCore;
  if (!Core) throw new Error('PixelActionCore 未加载，请先引入 ./engine/pixel_action_core.js');

  var PAL = Core.PAL;
  var EASE = Core.EASE;
  var FB = Core.FB;
  var Mask = Core.Mask;
  var VerletPixelCape = Core.VerletPixelCape;
  var SquashSpring = Core.SquashSpring;
  var GhostBar = Core.GhostBar;
  var PixelAudio = Core.PixelAudio;
  var FeedbackDirector = Core.FeedbackDirector;
  var bayerPass = Core.bayerPass;
  var hexToABGR = Core.hexToABGR;
  var darkenABGR = Core.darkenABGR;
  var lerpABGR = Core.lerpABGR;

  // 扩展修仙专属高对比调色板
  var XCOL = {
    SKY_TOP: hexToABGR('#0a0d1c'),
    SKY_MID: hexToABGR('#151c38'),
    SKY_LOW: hexToABGR('#242c52'),
    SKY_HORIZON: hexToABGR('#3c3a63'),
    MTN_FAR: hexToABGR('#192140'),
    MTN_NEAR: hexToABGR('#232d52'),
    CLOUD_SH: hexToABGR('#485880'),
    CLOUD_MID: hexToABGR('#829ec4'),
    CLOUD_HI: hexToABGR('#d2e4f7'),
    JADE_STONE_SH: hexToABGR('#23324d'),
    JADE_STONE_MID: hexToABGR('#374d73'),
    JADE_STONE_HI: hexToABGR('#5c78a3'),
    JADE_TRIM: hexToABGR('#9ec2e6'),
    ROBE_SH: hexToABGR('#8ea6c7'),
    ROBE_MID: hexToABGR('#d8e6f8'),
    ROBE_HI: hexToABGR('#ffffff'),
    TAOTIE_DARK: hexToABGR('#1b102b'),
    TAOTIE_MID: hexToABGR('#381f59'),
    TAOTIE_HI: hexToABGR('#643794'),
    TAOTIE_BELLY: hexToABGR('#4e2b6b'),
    SHIELD_EDGE: hexToABGR('#7ae8ff'),
    SHIELD_FILL: hexToABGR('#257ab8'),
    SEAL_BODY: hexToABGR('#c98518'),
    SEAL_HI: hexToABGR('#ffe27a'),
    SEAL_SH: hexToABGR('#6e3f09'),
    BOLT_CORE: hexToABGR('#ffffff'),
    BOLT_MID: hexToABGR('#d99eff'),
    BOLT_OUT: hexToABGR('#7b32d9'),
  };

  var SWORD_COUNT = 36;
  var FORMATIONS = [
    { id: 0, key: 'lotus', name: '莲花护体', tag: 'LOTUS GUARD' },
    { id: 1, key: 'rain', name: '剑雨齐射', tag: 'SWORD RAIN' },
    { id: 2, key: 'myriad', name: '万剑归宗', tag: 'MYRIAD SWORDS' },
  ];

  // 五声音阶频率表（宫商角徵羽）
  var PENTATONIC = [
    { name: '宫 C5', freq: 523.25 },
    { name: '商 D5', freq: 587.33 },
    { name: '角 E5', freq: 659.25 },
    { name: '徵 G5', freq: 783.99 },
    { name: '羽 A5', freq: 880.00 },
  ];

  var DEMO_TOTAL_FRAMES = 360; // 6.0s @ 60fps 完整高燃循环

  // ---------------------------------------------------------------------------
  // 1. 确定性伪随机（双屏完全同步零漂移）
  // ---------------------------------------------------------------------------
  function makeRng(seed) {
    var s = (seed || 20260736) >>> 0;
    return function () {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  // ---------------------------------------------------------------------------
  // 2. 五声音阶扩展音频（挂载在 PixelAudio 上）
  // ---------------------------------------------------------------------------
  function playPentatonicChime(audio, stepIdx, enabled) {
    var idx = ((stepIdx % PENTATONIC.length) + PENTATONIC.length) % PENTATONIC.length;
    var note = PENTATONIC[idx];
    if (!enabled || !audio || audio.muted) return { idx: idx, note: note };
    if (audio.unlock() && audio.ctx) {
      var now = audio.ctx.currentTime;
      var osc = audio.ctx.createOscillator();
      var harm = audio.ctx.createOscillator();
      var g = audio.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(note.freq, now);
      osc.frequency.exponentialRampToValueAtTime(note.freq * 1.025, now + 0.08);
      harm.type = 'sine';
      harm.frequency.setValueAtTime(note.freq * 2.0, now);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.11, now + 0.008);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
      osc.connect(g);
      harm.connect(g);
      g.connect(audio.sfxBus);
      osc.start(now);
      harm.start(now);
      osc.stop(now + 0.21);
      harm.stop(now + 0.21);
    }
    return { idx: idx, note: note };
  }

  // ---------------------------------------------------------------------------
  // 3. 像素精灵与场景绘制工具
  // ---------------------------------------------------------------------------

  /**
   * 预渲染并叠加动态九霄云海八卦白玉祭坛背景（支持 Side / Iso 45°）
   */
  function drawBackground(fb, view, tick, baguaActive, baguaPulse, thunderCloudAmt, isDimmed) {
    var w = fb.w, h = fb.h;
    var horizonY = Math.round(h * (view === 'iso' ? 0.34 : 0.62));
    var groundY = Math.round(h * (view === 'iso' ? 0.68 : 0.78));

    // 1. 天穹 3 阶 Bayer 垂直渐变
    var y;
    for (y = 0; y < h; y++) {
      var u = y / h;
      var col = XCOL.SKY_TOP;
      if (u < 0.28) {
        var t1 = u / 0.28;
        col = t1 > 0.5 ? XCOL.SKY_MID : XCOL.SKY_TOP;
        var row1 = y * w;
        for (var x1 = 0; x1 < w; x1++) {
          fb.u32[row1 + x1] = bayerPass(x1, y, t1) ? XCOL.SKY_MID : XCOL.SKY_TOP;
        }
      } else if (u < 0.56) {
        var t2 = (u - 0.28) / 0.28;
        var row2 = y * w;
        for (var x2 = 0; x2 < w; x2++) {
          fb.u32[row2 + x2] = bayerPass(x2, y, t2) ? XCOL.SKY_LOW : XCOL.SKY_MID;
        }
      } else {
        var t3 = Math.min(1, (u - 0.56) / 0.35);
        var row3 = y * w;
        for (var x3 = 0; x3 < w; x3++) {
          fb.u32[row3 + x3] = bayerPass(x3, y, t3) ? XCOL.SKY_HORIZON : XCOL.SKY_LOW;
        }
      }
    }

    // 2. 闪烁九霄星辰
    for (var s = 0; s < 26; s++) {
      var sx = ((s * 47 + 19) % (w - 8)) + 4;
      var sy = ((s * 23 + 7) % Math.max(20, horizonY - 12)) + 4;
      var tw = ((tick >> 3) + s) % 5;
      fb.px(sx, sy, tw === 0 ? PAL.GOLD_WHITE : tw === 1 ? PAL.CYAN_GLINT : PAL.SLATE_HI);
    }

    // 3. 远景浮空古山剪影（3 座悬空蓬莱仙峰 + 副峰峭壁 + 悬瀑灵光 + 浮石碎屑）
    var peaks = [
      { cx: Math.round(w * 0.16), topY: Math.round(horizonY - 34), rw: 24, rh: 26 },
      { cx: Math.round(w * 0.50), topY: Math.round(horizonY - 40), rw: 30, rh: 30 },
      { cx: Math.round(w * 0.84), topY: Math.round(horizonY - 32), rw: 25, rh: 24 },
    ];
    for (var p = 0; p < peaks.length; p++) {
      var pk = peaks[p];
      var bob = Math.round(Math.sin(tick * 0.025 + p * 2.1) * 1.4);
      var ty = pk.topY + bob;
      var baseY = ty + Math.round(pk.rh * 0.68);
      // 主峰与峭壁副峰
      fb.tri(pk.cx, ty, pk.cx - pk.rw, baseY, pk.cx + pk.rw * 0.85, baseY, XCOL.MTN_FAR);
      fb.tri(pk.cx + Math.round(pk.rw * 0.42), ty + 7, pk.cx, baseY, pk.cx + pk.rw + 4, baseY, XCOL.MTN_FAR);
      // 倒锥悬空石底（锯齿阶梯）
      fb.tri(pk.cx - Math.round(pk.rw * 0.72), baseY, pk.cx + Math.round(pk.rw * 0.65), baseY, pk.cx - 2, ty + Math.round(pk.rh * 1.18), PAL.INK_DEEP);
      fb.tri(pk.cx + Math.round(pk.rw * 0.15), baseY, pk.cx + Math.round(pk.rw * 0.82), baseY, pk.cx + Math.round(pk.rw * 0.42), ty + Math.round(pk.rh * 1.02), PAL.INK_DEEP);
      // 山脊月白侧光与云台小阁剪影
      fb.line(pk.cx, ty, pk.cx - Math.round(pk.rw * 0.55), baseY - 2, XCOL.MTN_NEAR, 1);
      fb.rect(pk.cx - 2, ty - 2, 5, 2, XCOL.MTN_NEAR);
      fb.px(pk.cx, ty - 3, PAL.GOLD_SH);
      // 悬空灵泉瀑布（短促清透，绝不穿底）
      fb.vline(pk.cx + 4, ty + Math.round(pk.rh * 0.42), Math.round(pk.rh * 0.44), PAL.CYAN_SH);
      fb.px(pk.cx + 4, ty + Math.round(pk.rh * 0.42) + ((tick >> 2) % 6), PAL.CYAN_HI);
      // 伴生浮石小块
      fb.rect(pk.cx - pk.rw + 2, baseY + 5 + (bob & 1), 4, 2, PAL.INK_DEEP);
      fb.rect(pk.cx + pk.rw - 5, baseY + 4 - (bob & 1), 3, 2, PAL.INK_DEEP);
    }

    // 4. 天劫雷云漩涡（常驻淡云，法天象地或威压时紫电翻涌）
    var cloudAlpha = 0.25 + thunderCloudAmt * 0.65;
    var cloudCx = Math.round(w * 0.62);
    var cloudCy = 16;
    fb.ditherEllipse(cloudCx, cloudCy, Math.round(52 + thunderCloudAmt * 34), Math.round(10 + thunderCloudAmt * 7), PAL.VIOLET_SH, cloudAlpha);
    if (thunderCloudAmt > 0.2) {
      fb.ditherEllipse(cloudCx, cloudCy + 1, Math.round(32 + thunderCloudAmt * 22), Math.round(6 + thunderCloudAmt * 4), PAL.VIOLET_MID, thunderCloudAmt * 0.75);
      if ((tick & 3) === 0) {
        var lx = cloudCx - 24 + ((tick * 17) % 48);
        fb.line(lx, cloudCy - 2, lx + 8, cloudCy + 4, PAL.VIOLET_GLINT, 1);
      }
    }

    // 5. Bayer 抖动九霄翻涌云海（双层视差飘移）
    var cloudBaseY = view === 'iso' ? Math.round(h * 0.44) : Math.round(h * 0.63);
    for (var ci = 0; ci < 9; ci++) {
      var cx1 = ((ci * 42 + Math.floor(tick * 0.18)) % (w + 60)) - 30;
      var cy1 = cloudBaseY + ((ci & 1) ? 4 : -2);
      fb.ditherEllipse(cx1, cy1, 28 + (ci % 3) * 8, 8 + (ci % 2) * 3, XCOL.CLOUD_SH, 0.75);
      fb.ditherEllipse(cx1 - 2, cy1 - 2, 22 + (ci % 3) * 6, 5, XCOL.CLOUD_MID, 0.65);
      fb.ditherEllipse(cx1 - 4, cy1 - 4, 14, 3, XCOL.CLOUD_HI, 0.55);
    }

    // 6. 八卦白玉石台与 8 根燃灵火玉柱
    var altarCx = Math.round(w * 0.5);
    if (view === 'iso') {
      // 斜 45° 俯视大圆玉台
      var altarCy = Math.round(h * 0.69);
      var rx = Math.round(w * 0.44);
      var ry = Math.round(h * 0.24);
      // 石台厚重底缘
      fb.ellipse(altarCx, altarCy + 7, rx, ry, PAL.INK_DEEP);
      fb.ellipse(altarCx, altarCy + 4, rx, ry, XCOL.JADE_STONE_SH);
      // 玉台顶面
      fb.ellipse(altarCx, altarCy, rx, ry, XCOL.JADE_STONE_MID);
      fb.ring(altarCx, altarCy, rx, 1, XCOL.JADE_TRIM, ry / rx);
      fb.ring(altarCx, altarCy, rx - 5, 1, PAL.GOLD_SH, ry / rx);

      // 发光太极八卦阵纹（Iso 透视）
      var bCol = baguaActive ? PAL.GOLD_HI : PAL.CYAN_SH;
      var bGlow = baguaActive ? PAL.CYAN_HI : XCOL.JADE_STONE_HI;
      var rot = tick * (baguaActive ? 0.045 : 0.008);
      fb.ring(altarCx, altarCy, Math.round(rx * 0.72), 1, bCol, ry / rx);
      fb.ring(altarCx, altarCy, Math.round(rx * 0.36), 1, bGlow, ry / rx);
      // 八卦 8 卦象光点与放射符线
      for (var bi = 0; bi < 8; bi++) {
        var ang = rot + bi * (Math.PI / 4);
        var ox = Math.round(altarCx + Math.cos(ang) * rx * 0.72);
        var oy = Math.round(altarCy + Math.sin(ang) * ry * 0.72);
        var ix = Math.round(altarCx + Math.cos(ang) * rx * 0.38);
        var iy = Math.round(altarCy + Math.sin(ang) * ry * 0.38);
        fb.line(ix, iy, ox, oy, baguaActive ? PAL.GOLD_MID : XCOL.JADE_STONE_SH, 1);
        fb.disc(ox, oy, baguaActive ? 2 : 1, baguaActive ? PAL.GOLD_WHITE : PAL.CYAN_MID);
      }
      // 中心阴阳双鱼点
      var y1x = Math.round(altarCx + Math.cos(rot) * 10);
      var y1y = Math.round(altarCy + Math.sin(rot) * 5);
      var y2x = Math.round(altarCx - Math.cos(rot) * 10);
      var y2y = Math.round(altarCy - Math.sin(rot) * 5);
      fb.disc(y1x, y1y, 2, baguaActive ? PAL.GOLD_HI : PAL.CYAN_HI);
      fb.disc(y2x, y2y, 2, PAL.INK_DEEP);
      if (baguaActive) {
        fb.ditherEllipse(altarCx, altarCy, Math.round(rx * 0.68), Math.round(ry * 0.68), PAL.CYAN_MID, 0.16 + baguaPulse * 0.12);
      }

      // 8 根环台燃灵火玉柱（只画远端 6 根免遮角色，近端 2 根画低矮石墩）
      for (var pi = 0; pi < 8; pi++) {
        var pa = pi * (Math.PI / 4) + Math.PI / 8;
        var px = Math.round(altarCx + Math.cos(pa) * (rx + 2));
        var py = Math.round(altarCy + Math.sin(pa) * (ry + 1));
        var isBack = Math.sin(pa) < 0.15;
        var pH = isBack ? 26 : 10;
        fb.rect(px - 3, py - pH, 6, pH, XCOL.JADE_STONE_SH);
        fb.rect(px - 2, py - pH, 3, pH, XCOL.JADE_STONE_HI);
        fb.rect(px - 4, py - pH - 2, 8, 2, PAL.GOLD_MID);
        fb.box(px - 3, py - pH, 6, pH, PAL.K);
        if (isBack) {
          var flH = 3 + ((tick >> 2) + pi) % 2;
          fb.disc(px, py - pH - 5, 2, (pi & 1) ? PAL.GOLD_HI : PAL.CYAN_HI);
          fb.px(px, py - pH - 5 - flH, PAL.W);
        }
      }
    } else {
      // 横版 Side 视角：8 根透视玉柱排布远景 + 厚实汉白玉八卦祭坛地面
      var pillarXs = [0.06, 0.17, 0.29, 0.42, 0.58, 0.71, 0.83, 0.94];
      for (var j = 0; j < 8; j++) {
        var ppx = Math.round(w * pillarXs[j]);
        var pph = (j === 0 || j === 7) ? 38 : (j === 1 || j === 6) ? 32 : 26;
        var pTop = groundY - pph;
        fb.rect(ppx - 3, pTop, 6, pph, XCOL.JADE_STONE_SH);
        fb.rect(ppx - 2, pTop, 3, pph, XCOL.JADE_STONE_HI);
        fb.vline(ppx - 2, pTop, pph, XCOL.JADE_TRIM);
        fb.rect(ppx - 4, pTop - 2, 8, 3, PAL.GOLD_MID);
        fb.hline(ppx - 4, pTop - 2, 8, PAL.GOLD_WHITE);
        fb.box(ppx - 3, pTop, 6, pph, PAL.K);
        // 玉柱灵火
        var fBob = ((tick >> 2) + j) & 1;
        var fCol = (j & 1) ? PAL.GOLD_HI : PAL.CYAN_HI;
        fb.disc(ppx, pTop - 6 - fBob, 2, fCol);
        fb.px(ppx, pTop - 8 - fBob, PAL.W);
        fb.ditherDisc(ppx, pTop - 6, 6, fCol, 0.22);
      }

      // 主白玉祭坛台面
      fb.rect(0, groundY, w, h - groundY, XCOL.JADE_STONE_MID);
      fb.hline(0, groundY, w, PAL.GOLD_HI);
      fb.hline(0, groundY + 1, w, XCOL.JADE_TRIM);
      fb.rect(0, groundY + 10, w, h - groundY - 10, XCOL.JADE_STONE_SH);
      fb.hline(0, groundY + 10, w, PAL.INK_DEEP);

      // 石板接缝与发光青金八卦石台纹路
      for (var gx = 16; gx < w; gx += 28) {
        fb.line(gx, groundY + 2, gx - 6, groundY + 10, XCOL.JADE_STONE_SH, 1);
      }
      var ringCol = baguaActive ? PAL.GOLD_HI : PAL.CYAN_MID;
      fb.ring(altarCx, groundY + 6, Math.round(w * 0.34), 1, ringCol, 0.18);
      fb.ring(altarCx, groundY + 6, Math.round(w * 0.18), 1, baguaActive ? PAL.CYAN_HI : PAL.GOLD_SH, 0.18);
      if (baguaActive) {
        fb.ditherEllipse(altarCx, groundY + 6, Math.round(w * 0.32), 7, PAL.CYAN_HI, 0.26 + baguaPulse * 0.14);
        // 五行光柱从祭坛升起
        for (var k = 0; k < 5; k++) {
          var ex = altarCx + Math.round((k - 2) * (w * 0.13));
          var ph = 12 + Math.round(Math.sin(tick * 0.15 + k) * 4);
          fb.ditherRect(ex - 1, groundY - ph, 3, ph + 5, (k & 1) ? PAL.GOLD_HI : PAL.CYAN_HI, 0.45);
        }
      }
    }

    // 7. 背景压暗（法天象地 / 重击聚焦通道，替代全屏白闪）
    if (isDimmed && isDimmed < 0.99) {
      fb.dimBg(isDimmed);
    }
  }

  /**
   * 绘制白金道袍剑仙到 Mask（常态 42px 高，或 2.6x 法天象地鎏金像素法相！）
   */
  function renderImmortalToMask(mask, p, tick, capeMain, capeRibbon, screenX, screenY) {
    mask.clear();
    var isGiant = p.giantScale > 1.35;
    var cx = Math.floor(mask.w * 0.5);
    var footY = mask.h - 4;
    var dir = p.facing;

    // 呼吸与动作姿态偏移
    var bob = Math.round(Math.sin(tick * 0.12) * 1.1);
    var leanX = p.pose === 'dash' ? 4 : p.pose === 'cast' ? -1 : p.pose === 'slash' ? 3 : 0;

    if (isGiant) {
      // -------- 2.6x 巨型鎏金像素法相（Mask 160x144，完整入镜、肌肉/道袍/巨剑无缝连贯！）--------
      var footG = mask.h - 6;
      var hipY = footG - 32;
      var waistY = footG - 48;
      var torsoY = footG - 66 + bob;
      var headY = footG - 94 + bob;
      var gCx = cx - 10; // 略偏左为右侧百丈巨剑留足挥展空间

      // 1. 脑后旋转 12 芒鎏金日轮光环（避开左上角 HUD 框，完整入镜）
      var haloR = 29;
      var haloCy = torsoY - 5;
      for (var i = 0; i < 12; i++) {
        var ha = tick * 0.045 + i * (Math.PI / 6);
        var rx0 = gCx + Math.cos(ha) * (haloR - 2);
        var ry0 = haloCy + Math.sin(ha) * (haloR - 2);
        var rx1 = gCx + Math.cos(ha) * (haloR + 6);
        var ry1 = haloCy + Math.sin(ha) * (haloR + 6);
        mask.capsule(rx0, ry0, rx1, ry1, 1.7, PAL.GOLD_HI, PAL.GOLD_WHITE, PAL.GOLD_MID, dir);
      }
      for (var a = 0; a < 52; a++) {
        var aa = (a / 52) * Math.PI * 2;
        mask.ellipse(gCx + Math.cos(aa) * haloR, haloCy + Math.sin(aa) * haloR, 2.0, 2.0, PAL.GOLD_MID, PAL.GOLD_WHITE, PAL.GOLD_SH, dir);
      }

      // 2. 巨神双腿与鎏金仙靴（稳踏祭坛）
      mask.capsule(gCx - 8, hipY + 4, gCx - 11, footG - 2, 5.2, PAL.GOLD_SH, PAL.GOLD_MID, PAL.LEATHER_SH, dir);
      mask.capsule(gCx + 8, hipY + 4, gCx + 12, footG - 2, 5.2, PAL.GOLD_MID, PAL.GOLD_HI, PAL.GOLD_SH, dir);

      // 3. 威严宽大鎏金法袍下摆 + 青紫流云前襟（与腰腹严丝合缝！）
      mask.poly([
        [gCx - 14, waistY - 2],
        [gCx + 15, waistY - 2],
        [gCx + 24, footG - 5],
        [gCx - 22, footG - 5],
      ], PAL.GOLD_MID);
      mask.poly([
        [gCx - 7, waistY],
        [gCx + 9, waistY],
        [gCx + 13, footG - 6],
        [gCx - 9, footG - 6],
      ], PAL.GOLD_HI);
      mask.rect(gCx - 20, footG - 8, 42, 3, PAL.VIOLET_MID);
      mask.rect(gCx - 20, footG - 6, 42, 1, PAL.GOLD_WHITE);

      // 4. 无缝连接腰腹与魁梧胸甲 + 紫金玉带 + 阔肩金铠
      mask.ellipse(gCx + leanX, waistY - 2, 13, 12, PAL.GOLD_SH, PAL.GOLD_MID, PAL.LEATHER_SH, dir);
      mask.rect(gCx - 13 + leanX, waistY - 4, 27, 5, PAL.VIOLET_MID);
      mask.rect(gCx - 13 + leanX, waistY - 3, 27, 2, PAL.GOLD_WHITE);
      mask.ellipse(gCx + leanX, torsoY, 17, 18, PAL.GOLD_MID, PAL.GOLD_WHITE, PAL.GOLD_SH, dir);
      // 胸甲紫金太极道纹
      mask.ellipse(gCx + leanX + 2, torsoY - 1, 5.5, 5.5, PAL.VIOLET_HI, PAL.W, PAL.VIOLET_SH, dir);
      // 威武阔肩金铠与护肩翼
      mask.ellipse(gCx - 15 + leanX, torsoY - 10, 9, 6.5, PAL.GOLD_HI, PAL.GOLD_WHITE, PAL.GOLD_SH, dir);
      mask.ellipse(gCx + 15 + leanX, torsoY - 10, 9, 6.5, PAL.GOLD_HI, PAL.GOLD_WHITE, PAL.GOLD_SH, dir);
      mask.tri(gCx - 24 + leanX, torsoY - 16, gCx - 12 + leanX, torsoY - 14, gCx - 18 + leanX, torsoY - 6, PAL.GOLD_WHITE);
      mask.tri(gCx + 24 + leanX, torsoY - 16, gCx + 12 + leanX, torsoY - 14, gCx + 18 + leanX, torsoY - 6, PAL.GOLD_WHITE);

      // 5. 粗壮脖颈 + 威严巨神头颅 + 三叉鎏金莲花巨冠 + 青玉发簪 + 电光双目
      mask.capsule(gCx + leanX, torsoY - 14, gCx + leanX, headY + 6, 5.5, PAL.GOLD_MID, PAL.GOLD_HI, PAL.GOLD_SH, dir);
      mask.ellipse(gCx + leanX, headY, 9.5, 10.5, PAL.GOLD_HI, PAL.GOLD_WHITE, PAL.GOLD_MID, dir);
      // 鎏金冠带与三叉莲花冠
      mask.rect(gCx + leanX - 8, headY - 10, 17, 3, PAL.VIOLET_MID);
      mask.tri(gCx + leanX, headY - 21, gCx + leanX - 5, headY - 9, gCx + leanX + 5, headY - 9, PAL.GOLD_WHITE);
      mask.tri(gCx + leanX - 8, headY - 16, gCx + leanX - 9, headY - 9, gCx + leanX - 3, headY - 9, PAL.GOLD_HI);
      mask.tri(gCx + leanX + 8, headY - 16, gCx + leanX + 9, headY - 9, gCx + leanX + 3, headY - 9, PAL.GOLD_HI);
      mask.capsule(gCx + leanX - 13, headY - 10, gCx + leanX + 13, headY - 10, 1.4, PAL.CYAN_HI, PAL.W, PAL.CYAN_SH, dir);
      // 眉心紫金道印 + 威严剑眉 + 炽白青电双目
      mask.rect(gCx + leanX + 2, headY - 6, 2, 3, PAL.VIOLET_HI);
      mask.rect(gCx + leanX - 4, headY - 3, 12, 1, PAL.GOLD_SH);
      mask.rect(gCx + leanX - 2, headY - 1, 3, 2, PAL.CYAN_HI);
      mask.px(gCx + leanX - 1, headY - 1, PAL.W);
      mask.rect(gCx + leanX + 4, headY - 1, 3, 2, PAL.CYAN_HI);
      mask.px(gCx + leanX + 5, headY - 1, PAL.W);
      // 下颌金须道相轮廓
      mask.rect(gCx + leanX, headY + 5, 5, 2, PAL.GOLD_SH);

      // 6. 左臂护法结印 + 右臂高举百丈炽金诛仙巨剑（完整落在 Mask 160px 宽内！）
      mask.capsule(gCx + leanX - 13, torsoY - 7, gCx + leanX - 1, torsoY + 5, 4.5, PAL.GOLD_MID, PAL.GOLD_HI, PAL.GOLD_SH, dir);
      var armAng = p.swordAngle;
      var shX = gCx + leanX + 12;
      var shY = torsoY - 7;
      var handX = shX + Math.cos(armAng) * 15;
      var handY = shY + Math.sin(armAng) * 15;
      mask.capsule(shX, shY, handX, handY, 4.8, PAL.GOLD_MID, PAL.GOLD_WHITE, PAL.GOLD_SH, dir);

      mask.drawPixelBlade(handX, handY, armAng, 52, 7.5, {
        type: 'greatsword',
        grip: PAL.VIOLET_MID,
        guard: PAL.GOLD_WHITE,
        bladeSh: PAL.GOLD_SH,
        bladeMid: PAL.GOLD_MID,
        bladeHi: PAL.GOLD_HI,
        edge: PAL.W,
      }, 2);

      mask.outline(PAL.K);
      mask.rimOutline(PAL.VIOLET_HI, 'all', dir);
      return;
    }

    // -------- 常态：白金道袍剑仙（约 42px 精致仙修剪影）--------
    var cHipY = footY - 13;
    var cTorsoY = footY - 22 + bob;
    var cHeadY = footY - 34 + bob;
    var stride = p.pose === 'dash' ? 5 : Math.round(Math.sin(tick * 0.14) * 1.5);

    // 1. 顿帧不冻 5 节点 Verlet 流光仙袂披风（画在身躯后方）
    var ox = screenX - cx;
    var oy = screenY - footY;
    if (capeMain) {
      capeMain.drawToMask(mask, ox, oy, 4, 8, XCOL.ROBE_MID, XCOL.ROBE_HI, XCOL.ROBE_SH, dir);
    }
    if (capeRibbon) {
      capeRibbon.drawToMask(mask, ox, oy, 2.2, 3.6, PAL.CYAN_MID, PAL.CYAN_GLINT, PAL.CYAN_SH, dir);
    }

    // 2. 双腿靴履
    mask.capsule(cx - 3 - stride, cHipY, cx - 4 - stride, footY - 1, 2.1, PAL.INK_DEEP, PAL.SLATE, PAL.K, dir);
    mask.capsule(cx + 3 + stride, cHipY, cx + 4 + stride, footY - 1, 2.1, PAL.SLATE_DARK, PAL.SLATE_HI, PAL.K, dir);

    // 3. 飘逸双层白金道袍下摆（青蓝云边 + 鎏金腰带）
    mask.poly([
      [cx - 6, cHipY - 3],
      [cx + 6, cHipY - 3],
      [cx + 9 + stride, footY - 2],
      [cx - 9 - stride, footY - 2],
    ], XCOL.ROBE_MID);
    // 前摆青金道纹
    mask.poly([
      [cx - 2, cHipY - 2],
      [cx + 3, cHipY - 2],
      [cx + 4, footY - 3],
      [cx - 2, footY - 3],
    ], PAL.CYAN_MID);
    mask.rect(cx - 8, footY - 3, 17, 1, PAL.GOLD_HI);

    // 4. 仙袍躯干 + 鎏金束腰 + 青蓝交领
    mask.ellipse(cx + leanX, cTorsoY, 6, 7.5, XCOL.ROBE_MID, XCOL.ROBE_HI, XCOL.ROBE_SH, dir);
    mask.rect(cx - 5 + leanX, cHipY - 4, 11, 2, PAL.GOLD_HI);
    mask.px(cx + 1 + leanX, cHipY - 4, PAL.CYAN_GLINT); // 玉佩腰扣
    mask.capsule(cx - 3 + leanX, cTorsoY - 5, cx + 2 + leanX, cTorsoY + 1, 0.9, PAL.CYAN_HI, PAL.CYAN_GLINT, PAL.CYAN_SH, dir);

    // 5. 墨发头部 + 鎏金莲花仙冠 + 青玉发簪
    mask.ellipse(cx + leanX, cHeadY, 4.5, 4.8, PAL.SKIN_MID, PAL.SKIN_HI, PAL.SKIN_SH, dir);
    // 墨发与鬓发
    mask.ellipse(cx + leanX - 1, cHeadY - 2.5, 4.6, 3.2, PAL.INK_DEEP, PAL.SLATE_DARK, PAL.K, dir);
    mask.capsule(cx + leanX - 4, cHeadY - 1, cx + leanX - 5, cHeadY + 5, 1.4, PAL.INK_DEEP, PAL.SLATE, PAL.K, dir);
    // 鎏金仙冠 + 水平青玉发簪
    mask.rect(cx + leanX - 2, cHeadY - 9, 5, 3, PAL.GOLD_HI);
    mask.px(cx + leanX, cHeadY - 10, PAL.GOLD_WHITE);
    mask.rect(cx + leanX - 6, cHeadY - 7, 13, 1, PAL.CYAN_HI);
    // 眉眼亮点
    mask.px(cx + leanX + 2, cHeadY, PAL.K);

    // 6. 左广袖掐诀手（剑指）
    var castLift = p.pose === 'cast' ? -6 : 0;
    var lhx = cx + leanX + 7;
    var lhy = cTorsoY - 2 + castLift;
    mask.capsule(cx + leanX - 2, cTorsoY - 3, lhx, lhy, 2.3, XCOL.ROBE_MID, XCOL.ROBE_HI, XCOL.ROBE_SH, dir);
    mask.ellipse(lhx + 1, lhy, 1.5, 1.5, PAL.SKIN_HI, PAL.W, PAL.SKIN_SH, dir);
    if (p.pose === 'cast') {
      mask.ellipse(lhx + 2, lhy - 1, 2.4, 2.4, PAL.GOLD_HI, PAL.W, PAL.CYAN_HI, dir);
    }

    // 7. 右广袖 + 本命青金灵剑
    var sAng = p.swordAngle;
    var rshX = cx + leanX + 2;
    var rshY = cTorsoY - 2;
    var rhx = rshX + Math.cos(sAng) * 7.5;
    var rhy = rshY + Math.sin(sAng) * 7.5;
    mask.capsule(rshX, rshY, rhx, rhy, 2.3, XCOL.ROBE_MID, XCOL.ROBE_HI, XCOL.ROBE_SH, dir);

    mask.drawPixelBlade(rhx, rhy, sAng, 22, 3, {
      type: 'flying_sword',
      grip: PAL.GOLD_SH,
      guard: PAL.GOLD_HI,
      bladeSh: PAL.CYAN_SH,
      bladeMid: PAL.CYAN_MID,
      bladeHi: PAL.CYAN_HI,
      edge: PAL.W,
    }, p.swordGlow || 0);

    mask.outline(PAL.K);
    if (p.rimCol) {
      mask.rimOutline(p.rimCol, 'front', dir);
    }
  }

  /**
   * 绘制四角上古饕餮妖王 Boss 到 Mask（~74x62px 极具威压感的上古巨兽剪影！）
   */
  function renderTaotieToMask(mask, b, tick) {
    mask.clear();
    var cx = Math.floor(mask.w * 0.52);
    var footY = mask.h - 4;
    var dir = -1; // 面向左侧剑仙
    var breath = Math.round(Math.sin(tick * 0.08) * 1.5);
    var roar = b.roaring > 0 ? 3 : 0;

    // 1. 粗壮骨刺妖尾（右侧挥摆）
    var tailWave = Math.round(Math.sin(tick * 0.12) * 5);
    mask.capsule(cx + 18, footY - 20, cx + 31, footY - 26 + tailWave, 4.2, XCOL.TAOTIE_DARK, XCOL.TAOTIE_MID, PAL.K, dir);
    mask.capsule(cx + 31, footY - 26 + tailWave, cx + 38, footY - 34 + tailWave, 2.8, XCOL.TAOTIE_MID, PAL.VIOLET_HI, PAL.K, dir);
    mask.tri(cx + 38, footY - 34 + tailWave, cx + 43, footY - 38 + tailWave, cx + 35, footY - 39 + tailWave, PAL.GOLD_HI);

    // 2. 粗壮后肢与前爪（压地稳如泰山）
    mask.capsule(cx + 12, footY - 18, cx + 16, footY - 3, 6.2, XCOL.TAOTIE_DARK, XCOL.TAOTIE_MID, PAL.K, dir);
    mask.capsule(cx - 10, footY - 20, cx - 16, footY - 3, 5.8, XCOL.TAOTIE_MID, XCOL.TAOTIE_HI, PAL.K, dir);
    // 利爪
    mask.tri(cx - 19, footY - 2, cx - 24, footY - 1, cx - 17, footY - 6, PAL.GOLD_HI);
    mask.tri(cx + 13, footY - 2, cx + 9, footY - 1, cx + 15, footY - 6, PAL.GOLD_MID);

    // 3. 巨兽厚重鳞甲躯干 + 胸口紫金妖核
    var bodyY = footY - 29 + breath;
    mask.ellipse(cx + 4, bodyY, 21, 16, XCOL.TAOTIE_MID, XCOL.TAOTIE_HI, XCOL.TAOTIE_DARK, dir);
    mask.ellipse(cx - 2, bodyY + 5, 14, 10, XCOL.TAOTIE_BELLY, PAL.VIOLET_MID, XCOL.TAOTIE_DARK, dir);
    // 胸口发光紫金饕餮妖核
    var coreR = (tick & 8) ? 4.5 : 3.6;
    mask.ellipse(cx - 8, bodyY + 2, coreR, coreR, PAL.VIOLET_HI, PAL.GOLD_WHITE, PAL.VIOLET_SH, dir);

    // 4. 5 根尖锐紫电背棘
    for (var sp = 0; sp < 5; sp++) {
      var sx = cx - 4 + sp * 6;
      var sy = bodyY - 14 + sp * 2;
      mask.tri(sx, sy - 7, sx - 3, sy + 2, sx + 4, sy + 2, (sp & 1) ? PAL.VIOLET_HI : PAL.GOLD_MID);
    }

    // 5. 狰狞饕餮巨首（面向左）+ 血盆獠牙 + 猩红鬼火双目
    var hx = cx - 17;
    var hy = bodyY - 10 - roar;
    mask.ellipse(hx, hy, 12, 11, XCOL.TAOTIE_MID, XCOL.TAOTIE_HI, XCOL.TAOTIE_DARK, dir);
    // 下颚与利齿獠牙
    mask.ellipse(hx - 4, hy + 7 + (roar > 0 ? 2 : 0), 9, 5, XCOL.TAOTIE_DARK, XCOL.TAOTIE_MID, PAL.K, dir);
    mask.rect(hx - 12, hy + 4, 8, 3 + (roar > 0 ? 2 : 0), PAL.RED_SH);
    mask.px(hx - 11, hy + 4, PAL.W);
    mask.px(hx - 8, hy + 4, PAL.W);
    mask.px(hx - 10, hy + 6 + (roar > 0 ? 1 : 0), PAL.GOLD_WHITE);
    // 燃烧猩红鬼火眼
    mask.rect(hx - 7, hy - 3, 4, 2, PAL.RED_HI);
    mask.px(hx - 6, hy - 3, PAL.GOLD_WHITE);

    // 6. 标志性【四角】—— 两根主弯曲紫金巨角 + 两根锋利侧角！
    // 主角 1（上弯巨角）
    mask.capsule(hx + 2, hy - 8, hx - 5, hy - 20, 3.0, PAL.VIOLET_MID, PAL.GOLD_HI, XCOL.TAOTIE_DARK, dir);
    mask.capsule(hx - 5, hy - 20, hx - 14, hy - 25, 2.0, PAL.GOLD_MID, PAL.GOLD_WHITE, PAL.VIOLET_SH, dir);
    // 主角 2（后弯巨角）
    mask.capsule(hx + 7, hy - 7, hx + 14, hy - 21, 2.8, PAL.VIOLET_MID, PAL.GOLD_MID, XCOL.TAOTIE_DARK, dir);
    mask.capsule(hx + 14, hy - 21, hx + 8, hy - 27, 1.8, PAL.GOLD_HI, PAL.GOLD_WHITE, PAL.GOLD_SH, dir);
    // 侧角 3 & 4（左右横刺锋角）
    mask.tri(hx - 10, hy - 6, hx - 20, hy - 12, hx - 8, hy - 2, PAL.GOLD_HI);
    mask.tri(hx + 8, hy - 3, hx + 18, hy - 8, hx + 10, hy + 1, PAL.VIOLET_HI);

    // 7. 挥击前巨爪
    var clawShift = b.attackSwing > 0 ? -10 : 0;
    mask.capsule(cx - 12, bodyY + 1, cx - 24 + clawShift, bodyY + 8 - Math.abs(clawShift) * 0.4, 4.2, XCOL.TAOTIE_MID, XCOL.TAOTIE_HI, PAL.K, dir);
    mask.tri(cx - 26 + clawShift, bodyY + 7, cx - 32 + clawShift, bodyY + 11, cx - 24 + clawShift, bodyY + 12, PAL.VIOLET_GLINT);

    mask.outline(PAL.K);
    if (b.rimCol) {
      mask.rimOutline(b.rimCol, 'front', dir);
    }
  }

  /**
   * 绘制单柄像素飞剑（独立朝向、金护手、剑光与尾迹）
   */
  function drawFlyingSwordOnFB(fb, sw, isGiantMode) {
    var colBody = sw.goldMode ? PAL.GOLD_HI : PAL.CYAN_HI;
    var colTail = sw.goldMode ? PAL.GOLD_MID : PAL.CYAN_MID;
    var colTip = PAL.W;

    // 尾迹流光
    if (sw.trail.length >= 2) {
      for (var t = 0; t < sw.trail.length - 1; t++) {
        var pt0 = sw.trail[t];
        var pt1 = sw.trail[t + 1];
        if (t === 0) {
          fb.line(pt0.x, pt0.y, pt1.x, pt1.y, colBody, 1);
        } else {
          fb.line(pt0.x, pt0.y, pt1.x, pt1.y, colTail, 1);
        }
      }
    }

    var c = Math.cos(sw.angle), s = Math.sin(sw.angle);
    var nx = -s, ny = c;
    var len = isGiantMode ? 9 : 7;
    var x0 = sw.x - c * 3;
    var y0 = sw.y - s * 3;
    var x1 = sw.x + c * len;
    var y1 = sw.y + s * len;

    // 1px 暗描边 + 剑身 + 剑尖 + 金护手
    fb.line(x0, y0, x1, y1, PAL.K, 3);
    fb.line(x0, y0, x1, y1, colBody, 1);
    fb.px(Math.round(x1), Math.round(y1), colTip);
    fb.px(Math.round(x1 - c), Math.round(y1 - s), colTip);
    fb.line(sw.x - c * 1 + nx * 2, sw.y - s * 1 + ny * 2, sw.x - c * 1 - nx * 2, sw.y - s * 1 - ny * 2, PAL.GOLD_HI, 1);
  }

  /**
   * 绘制苍穹金篆像素方印（翻天印）
   */
  function drawPantianSeal(fb, seal, camX, camY) {
    if (!seal.active) return;
    var cx = Math.round(seal.x + camX);
    var cy = Math.round(seal.y + camY);
    var halfW = Math.round(18 * seal.scale);
    var halfH = Math.round(13 * seal.scale);

    // 镇压金色光柱
    fb.ditherRect(cx - halfW + 2, cy - 36, (halfW - 2) * 2, 36 + halfH + 14, PAL.GOLD_HI, 0.24 * seal.alpha);

    // 盘龙印钮
    fb.ellipse(cx, cy - halfH - 3, Math.round(halfW * 0.45), 5, XCOL.SEAL_BODY, XCOL.SEAL_HI, XCOL.SEAL_SH);
    fb.ring(cx, cy - halfH - 3, Math.round(halfW * 0.35), 1, PAL.K, 0.55);

    // 方印主体（立体双面）
    fb.rect(cx - halfW, cy - halfH, halfW * 2, halfH * 2, XCOL.SEAL_BODY);
    fb.rect(cx - halfW, cy - halfH, halfW * 2, 4, XCOL.SEAL_HI);
    fb.rect(cx - halfW, cy + halfH - 4, halfW * 2, 4, XCOL.SEAL_SH);
    fb.box(cx - halfW, cy - halfH, halfW * 2, halfH * 2, PAL.K);
    fb.box(cx - halfW + 2, cy - halfH + 2, halfW * 2 - 4, halfH * 2 - 4, PAL.GOLD_WHITE);

    // 表面手绘金色像素古篆纹（「镇印」几何篆文）
    if (halfW >= 12) {
      fb.rect(cx - 7, cy - 5, 14, 2, PAL.GOLD_WHITE);
      fb.vline(cx, cy - 5, 11, PAL.GOLD_WHITE);
      fb.box(cx - 6, cy - 2, 12, 7, PAL.GOLD_WHITE);
      fb.hline(cx - 4, cy + 1, 9, PAL.GOLD_HI);
    }
  }

  /**
   * 绘制自天而降的粗壮紫金锯齿天劫雷柱（被百丈巨剑劈开时上下分裂爆裂！）
   */
  function drawThunderPillar(fb, bolt, camX, camY, tick) {
    if (!bolt.active) return;
    var bx = Math.round(bolt.x + camX);
    var topY = 4;
    var botY = Math.round(bolt.groundY + camY);

    if (bolt.phase === 'warn') {
      // 地面紫金雷纹预警圈
      var pulse = (tick & 4) ? PAL.VIOLET_GLINT : PAL.VIOLET_HI;
      fb.ring(bx, botY, 16, 2, pulse, 0.38);
      fb.ditherEllipse(bx, botY, 14, 5, PAL.VIOLET_MID, 0.35);
      return;
    }

    var splitY = bolt.cleaved ? Math.round((topY + botY) * 0.52) : -1;
    // 外层紫电光晕柱 + 纯白核心锯齿雷柱
    var segs = 10;
    var prevX = bx;
    var prevY = topY;
    for (var i = 1; i <= segs; i++) {
      var u = i / segs;
      var ny = Math.round(topY + (botY - topY) * u);
      var jitter = (i === segs) ? 0 : Math.round(Math.sin(tick * 1.9 + i * 2.7 + bolt.seed) * 6);
      var nx = bx + jitter;

      if (bolt.cleaved) {
        // 一剑劈开：雷柱在剑痕处向两侧炸裂偏折！
        var spread = Math.round(bolt.cleaveAge * 3.2);
        var shiftX = (ny < splitY) ? -spread : spread;
        fb.line(prevX + shiftX, prevY, nx + shiftX, ny, XCOL.BOLT_OUT, Math.max(1, 9 - bolt.cleaveAge));
        fb.line(prevX + shiftX, prevY, nx + shiftX, ny, XCOL.BOLT_MID, Math.max(1, 5 - (bolt.cleaveAge >> 1)));
        fb.line(prevX + shiftX, prevY, nx + shiftX, ny, XCOL.BOLT_CORE, 2);
      } else {
        fb.ditherRect(bx - 10, prevY, 20, ny - prevY + 1, XCOL.BOLT_OUT, 0.45);
        fb.line(prevX, prevY, nx, ny, XCOL.BOLT_OUT, 9);
        fb.line(prevX, prevY, nx, ny, XCOL.BOLT_MID, 5);
        fb.line(prevX, prevY, nx, ny, XCOL.BOLT_CORE, 2);
      }
      prevX = nx;
      prevY = ny;
    }

    if (bolt.cleaved) {
      // 横贯雷柱的炽金劈裂剑痕
      fb.line(bx - 36, splitY + 12, bx + 36, splitY - 14, PAL.GOLD_HI, 4);
      fb.line(bx - 34, splitY + 12, bx + 34, splitY - 14, PAL.W, 2);
    } else {
      fb.ring(bx, botY, 12 + (tick % 8) * 2, 2, PAL.VIOLET_GLINT, 0.38);
      fb.starburst(bx, botY - 2, 15, 8, PAL.W, PAL.VIOLET_HI, tick * 0.2);
    }
  }

  // ---------------------------------------------------------------------------
  // 4. 单屏独立仿真世界 XianxiaWorld(mode: 'good' | 'bad')
  // ---------------------------------------------------------------------------
  function XianxiaWorld(mode, sharedAudio, channelsRef) {
    this.mode = mode; // 'good' = 正确限流七通道 | 'bad' = 错误示范逐剑顿帧变PPT + 高频白闪
    this.channels = channelsRef;
    this.rng = makeRng(20260736);
    this.fb = new FB(256, 152);
    this.maskHero = new Mask(64, 68);
    this.maskGiant = new Mask(164, 148);
    this.maskBoss = new Mask(96, 86);

    this.director = new FeedbackDirector({
      enabled: true,
      maxBudgetFrames: mode === 'bad' ? 60 : 18,
      maxFlashPerSec: mode === 'bad' ? 60 : 3,
      maxParticles: 240,
      maxTexts: 32,
      audio: sharedAudio,
    });

    this.capeMain = new VerletPixelCape(5, 4.2, 0.22, 0.90);
    this.capeRibbon = new VerletPixelCape(5, 4.6, 0.14, 0.92);
    this.heroSpring = new SquashSpring(0.30, 0.17);
    this.bossSpring = new SquashSpring(0.28, 0.16);
    this.bossHpBar = new GhostBar(3600, 14, 0.09);
    this.bossShieldBar = new GhostBar(1000, 10, 0.12);

    // 五声音阶跟踪与左屏反例统计
    this.pentaStep = 0;
    this.lastPentaIdx = 0;
    this.lastPentaTimer = 0;
    this.burstStopUsed = {};
    this.burstSerial = 0;

    // 当前动作 5 阶段帧状态（供底部时间轴）
    this.moveState = {
      name: 'LOTUS_GUARD',
      phase: 'recovery',
      frame: 0,
      total: 30,
      anticipation: 6,
      active: 8,
      hitstop: 0,
      follow: 8,
      recovery: 8,
    };

    this.reset(256, 152);
  }

  XianxiaWorld.prototype.resize = function (w, h) {
    if (this.fb.w === w && this.fb.h === h) return;
    var oldW = this.fb.w || 256;
    var oldH = this.fb.h || 152;
    this.fb = new FB(w, h);
    this._layoutPositions();
    if (this.hero && this.boss) {
      this.hero.x = Math.round((this.hero.x / oldW) * w);
      this.hero.y = this.groundY;
      this.boss.x = Math.min(w - 56, Math.round((this.boss.x / oldW) * w));
      this.boss.y = this.groundY;
      this.seal.x = this.boss.x;
      this.thunder.x = Math.round((this.hero.x + this.boss.x) * 0.52);
      this.thunder.groundY = this.groundY;
      this.capeMain.reset(this.hero.x - 4, this.hero.y - 26, -1);
      this.capeRibbon.reset(this.hero.x - 2, this.hero.y - 28, -1);
      for (var i = 0; i < this.swords.length; i++) {
        this.swords[i].x = (this.swords[i].x / oldW) * w;
        this.swords[i].y = (this.swords[i].y / oldH) * h;
        this.swords[i].trail.length = 0;
      }
      for (var g = 0; g < this.hero.ghosts.length; g++) {
        this.hero.ghosts[g].x = Math.round((this.hero.ghosts[g].x / oldW) * w);
        this.hero.ghosts[g].y = this.groundY;
      }
    }
  };

  XianxiaWorld.prototype._layoutPositions = function () {
    var w = this.fb.w, h = this.fb.h;
    this.groundY = Math.round(h * 0.78);
    this.heroHomeX = Math.round(w * 0.24);
    this.bossHomeX = Math.round(w * 0.69);
  };

  XianxiaWorld.prototype.reset = function (w, h) {
    if (w && h && (this.fb.w !== w || this.fb.h !== h)) {
      this.fb = new FB(w, h);
    }
    this._layoutPositions();
    this.rng = makeRng(20260736);
    this.director.reset();
    this.heroSpring.reset();
    this.bossSpring.reset();
    this.bossHpBar.reset(3600);
    this.bossShieldBar.reset(1000);
    this.burstStopUsed = {};
    this.burstSerial = 0;
    this.pentaStep = 0;
    this.lastPentaIdx = 0;
    this.lastPentaTimer = 0;

    this.tick = 0;
    this.formation = 0; // 0 莲花护体 | 1 剑雨齐射 | 2 万剑归宗
    this.baguaTimer = 0;
    this.letterboxTimer = 0;
    this.speedlineTimer = 0;
    this.speedlineCx = Math.round(this.fb.w * 0.62);
    this.speedlineCy = Math.round(this.fb.h * 0.45);
    this.thunderCloudAmt = 0;

    // 剑仙实体
    this.hero = {
      x: this.heroHomeX,
      y: this.groundY,
      vx: 0,
      vy: 0,
      facing: 1,
      pose: 'idle',
      swordAngle: -0.35,
      swordGlow: 0,
      rimCol: 0,
      giantTimer: 0,
      giantScale: 1.0,
      shearX: 0,
      actionLock: 0,
      flashTimer: 0,
      smears: [],
      ghosts: [], // 缩地成寸金色 Bayer 残影
    };

    // 饕餮妖王 Boss 实体
    this.boss = {
      x: this.bossHomeX,
      y: this.groundY,
      vx: 0,
      vy: 0,
      hp: 3600,
      maxHp: 3600,
      shield: 1000,
      maxShield: 1000,
      shieldRegenTimer: 0,
      shieldFlash: 0,
      hitFlash: 0,
      rimCol: 0,
      roaring: 0,
      attackSwing: 0,
      pressureWave: { active: false, r: 0, maxR: 135, broken: false },
      projectiles: [],
    };

    // 翻天印
    this.seal = {
      active: false,
      phase: 'rise',
      timer: 0,
      x: this.bossHomeX,
      y: 26,
      scale: 0.7,
      alpha: 1.0,
    };

    // 九霄紫金天劫雷柱
    this.thunder = {
      active: false,
      phase: 'warn',
      timer: 0,
      x: Math.round(this.fb.w * 0.56),
      groundY: this.groundY,
      cleaved: false,
      cleaveAge: 0,
      seed: 1,
    };

    // 36 柄独立像素飞剑
    this.swords = [];
    for (var i = 0; i < SWORD_COUNT; i++) {
      this.swords.push({
        idx: i,
        x: this.hero.x - 10,
        y: this.hero.y - 24,
        vx: 0,
        vy: 0,
        angle: 0,
        state: 'orbit', // orbit | rain_rise | rain_dive | myriad_rise | myriad_dive | chase | intercept
        timer: 0,
        delay: (i % 12) * 2 + Math.floor(i / 12) * 5,
        hitDone: false,
        burstId: '',
        goldMode: false,
        targetX: this.boss.x,
        targetY: this.boss.y - 28,
        trail: [],
      });
    }

    // 招式调度队列（用于复杂多阶段招式如法天象地、缩地成寸）
    this.moveQueue = [];
    this.capeMain.reset(this.hero.x - 4, this.hero.y - 26, -1);
    this.capeRibbon.reset(this.hero.x - 2, this.hero.y - 28, -1);
  };

  XianxiaWorld.prototype._setMoveTimeline = function (name, ant, act, hs, fol, rec) {
    this.moveState = {
      name: name,
      phase: 'anticipation',
      frame: 0,
      total: ant + act + hs + fol + rec,
      anticipation: ant,
      active: act,
      hitstop: hs,
      follow: fol,
      recovery: rec,
    };
  };

  XianxiaWorld.prototype._chOn = function (key) {
    if (this.mode === 'bad') return true;
    return !this.channels || this.channels[key] !== false;
  };

  /**
   * 统一造成妖王伤害：左屏反面教材故意逐剑顿帧+死白闪屏，右屏严格七通道限流护栏！
   */
  XianxiaWorld.prototype.hitBoss = function (spec) {
    var s = spec || {};
    var dmg = Math.round(s.dmg || 45);
    var shieldMult = s.shieldMult === undefined ? 1.0 : s.shieldMult;
    var hitX = s.x !== undefined ? s.x : (this.boss.x - 14 + (this.rng() - 0.5) * 18);
    var hitY = s.y !== undefined ? s.y : (this.boss.y - 28 + (this.rng() - 0.5) * 20);
    // 确保飘字与星芒永不切出左右屏幕边缘
    hitX = Math.max(40, Math.min(this.fb.w - 64, hitX));
    var shieldBroken = false;

    if (this.boss.shield > 0) {
      var shDmg = Math.round(dmg * shieldMult);
      this.boss.shield = Math.max(0, this.boss.shield - shDmg);
      this.bossShieldBar.damage(shDmg);
      this.boss.shieldFlash = 6;
      this.boss.shieldRegenTimer = 240;
      if (this.boss.shield <= 0) shieldBroken = true;
      var hpChip = Math.round(dmg * 0.42);
      this.boss.hp = Math.max(120, this.boss.hp - hpChip);
      this.bossHpBar.damage(hpChip);
    } else {
      this.boss.hp = Math.max(120, this.boss.hp - dmg);
      this.bossHpBar.damage(dmg);
    }

    if (this.boss.hp <= 150) {
      this.boss.hp = this.boss.maxHp;
      this.boss.shield = this.boss.maxShield;
      this.bossHpBar.set(this.boss.maxHp);
      this.bossShieldBar.set(this.boss.maxShield);
    }

    // 五声音阶递增剑鸣（仅右屏发声，避免双屏重叠双倍音量）
    if (s.chime) {
      var res = playPentatonicChime(
        this.director.audio,
        s.chimeStep !== undefined ? s.chimeStep : this.pentaStep++,
        this.mode === 'good' && this._chOn('audio')
      );
      this.lastPentaIdx = res.idx;
      this.lastPentaTimer = 18;
    }

    var wantFrames = s.frames !== undefined ? s.frames : 2;
    var doScreenFlash = !!s.screenFlash;

    if (this.mode === 'bad') {
      // ✗ 左屏反面教材：36 剑逐剑触发 4f 无上限顿帧变 PPT + 每次必触发全屏死白闪光！
      if (s.isMultiSword) {
        wantFrames = 4; // 故意每剑都卡 4f，让 1 秒预算迅速突破 36f+！
        doScreenFlash = true; // 故意高频死白全屏闪！
      }
      this.boss.hitFlash = 4;
      this.director.triggerHit({
        tier: s.tier || 'light',
        frames: wantFrames,
        x: hitX,
        y: hitY,
        dirX: 1,
        target: this.boss,
        knockbackVx: s.knockbackVx || 0.35,
        victimSpring: this.bossSpring,
        trauma: s.trauma || 0.22,
        screenFlash: doScreenFlash,
        screenFlashFrames: 2,
        screenFlashCol: PAL.W,
        sparkCount: s.sparkCount || 5,
        sparkCol: PAL.W,
        dmg: s.silentDmg ? undefined : dmg,
        label: shieldBroken ? 'SHIELD BREAK' : s.label,
        silent: true, // 左屏静音，由右屏主发声
      });
      return shieldBroken;
    }

    // ✓ 右屏正确限流：万剑归宗/剑雨按 burstId 仅首剑停 2f，其余 35 剑强制 0f！
    if (s.burstId) {
      if (this.burstStopUsed[s.burstId]) {
        wantFrames = 0;
      } else {
        this.burstStopUsed[s.burstId] = true;
      }
    }
    if (!this._chOn('hitstop')) wantFrames = 0;

    // 通道 2：右屏以饕餮紫金/鎏金侧光 + 背景压暗替代死白闪屏
    if (this._chOn('flashDim')) {
      this.boss.hitFlash = s.heavyFlash ? 4 : 2;
      this.boss.rimCol = s.rimCol || (shieldBroken ? PAL.GOLD_HI : PAL.VIOLET_HI);
    }

    var hitRes = this.director.triggerHit({
      tier: s.tier || 'light',
      frames: wantFrames,
      meatDrag: this._chOn('hitstop') && !!s.meatDrag,
      x: hitX,
      y: hitY,
      dirX: 1,
      target: this.boss,
      knockbackVx: s.knockbackVx || 0.45,
      victimSpring: this._chOn('squash') ? this.bossSpring : null,
      attackerSpring: this._chOn('squash') && s.attackerSquash ? this.heroSpring : null,
      trauma: this._chOn('shake') ? (s.trauma !== undefined ? s.trauma : 0.16) : 0,
      screenFlash: this._chOn('flashDim') && doScreenFlash,
      screenFlashCol: s.flashCol || PAL.VIOLET_GLINT,
      bgDim: this._chOn('flashDim') && !!s.bgDim,
      bgDimFrames: s.bgDimFrames || 10,
      bgDimFactor: s.bgDimFactor || 0.45,
      sparkCount: this._chOn('particles') ? (s.sparkCount !== undefined ? s.sparkCount : 6) : 0,
      sparkCol: s.sparkCol || PAL.CYAN_HI,
      shards: this._chOn('particles') ? (shieldBroken ? 16 : (s.shards || 0)) : 0,
      shardCol: shieldBroken ? PAL.CYAN_HI : (s.shardCol || PAL.VIOLET_HI),
      groundY: this.groundY,
      dmg: s.silentDmg ? undefined : dmg,
      dmgCol: s.dmgCol || (s.crit ? PAL.GOLD_HI : PAL.CYAN_GLINT),
      label: shieldBroken ? 'SHIELD BREAK!' : s.label,
      labelCol: shieldBroken ? PAL.GOLD_HI : (s.labelCol || PAL.GOLD_HI),
      sound: s.sound,
      silent: !this._chOn('audio') || !!s.silent,
    });

    if (hitRes.appliedHitstop > 0) {
      this.moveState.hitstop = Math.max(this.moveState.hitstop, hitRes.appliedHitstop);
    }
    if (shieldBroken && this._chOn('particles')) {
      this.director.particles.spawnRing(this.boss.x, this.boss.y - 28, 36, PAL.CYAN_HI, 0.55);
    }
    return shieldBroken;
  };

  // ---------------- 6 大核心修仙招式 + Space 疾闪斩 ----------------

  XianxiaWorld.prototype.triggerMove = function (moveName, fromBuffer) {
    // 顿帧或动作锁中按键进 8f 输入缓冲，绝不吞键！
    if (!fromBuffer && (this.director.hitstop > 0 || this.hero.actionLock > 0)) {
      this.director.inputBuffer.push(moveName, this.director.realFrame);
      var q = this.director.inputBuffer.queue;
      if (q.length > 0) {
        q[q.length - 1].x = this.hero.x;
        q[q.length - 1].y = this.hero.y - 34;
      }
      return;
    }

    if (moveName === 'array_cycle') {
      this.formation = (this.formation + 1) % 3;
      this.launchFormation(this.formation);
    } else if (moveName === 'lotus' || moveName === 'rain' || moveName === 'myriad') {
      this.formation = moveName === 'lotus' ? 0 : moveName === 'rain' ? 1 : 2;
      this.launchFormation(this.formation);
    } else if (moveName === 'shrink_earth') {
      this.doShrinkEarth();
    } else if (moveName === 'pantian_seal') {
      this.doPantianSeal();
    } else if (moveName === 'bagua_array') {
      this.doBaguaArray();
    } else if (moveName === 'giant_avatar') {
      this.doGiantAvatar();
    } else if (moveName === 'pressure_counter') {
      this.doPressureCounter();
    } else if (moveName === 'dash_slash') {
      this.doDashSlash();
    }
  };

  XianxiaWorld.prototype.launchFormation = function (formIdx) {
    this.formation = formIdx;
    this.burstSerial++;
    var burstId = 'form-' + this.burstSerial;
    var fInfo = FORMATIONS[formIdx];
    this.hero.pose = 'cast';
    this.hero.swordGlow = formIdx === 0 ? 1 : 2;
    this.hero.actionLock = 10;
    this.hero.rimCol = formIdx === 0 ? PAL.CYAN_HI : PAL.GOLD_HI;
    this._setMoveTimeline(fInfo.tag, 6, 16, formIdx === 0 ? 0 : 2, 10, 8);

    if (this.mode === 'good' && this._chOn('audio')) {
      playPentatonicChime(this.director.audio, formIdx, true);
    }

    for (var i = 0; i < SWORD_COUNT; i++) {
      var sw = this.swords[i];
      sw.hitDone = false;
      sw.burstId = burstId;
      sw.timer = 0;
      if (formIdx === 0) {
        sw.state = 'orbit';
        sw.goldMode = (i & 1) === 0;
      } else if (formIdx === 1) {
        // 剑雨齐射：排布成宏伟扇阵后密集如瀑布贯刺！
        sw.state = 'rain_rise';
        sw.delay = 6 + Math.floor(i * 1.15);
        sw.goldMode = true;
      } else {
        // 万剑归宗：36 剑冲上苍穹悬停成巨轮后齐齐合击！
        sw.state = 'myriad_rise';
        sw.delay = 16 + (i % 6) * 2;
        sw.goldMode = true;
      }
    }
    if (this._chOn('particles')) {
      this.director.particles.spawnRing(this.hero.x, this.hero.y - 22, 26, formIdx === 0 ? PAL.CYAN_HI : PAL.GOLD_HI, 0.5);
    }
  };

  XianxiaWorld.prototype.doShrinkEarth = function () {
    this.hero.pose = 'dash';
    this.hero.actionLock = 16;
    this.hero.shearX = 0.32;
    this.hero.rimCol = PAL.GOLD_HI;
    this._setMoveTimeline('SHRINK_EARTH', 4, 10, 4, 8, 8);

    // 沿轨迹留下 3 道金色 Bayer 4x4 半透剑仙残影，瞬间冲破威压绕背（且留足右侧边距）！
    var startX = this.hero.x;
    var targetX = this.hero.x < this.boss.x ? Math.min(this.fb.w - 26, this.boss.x + 28) : this.heroHomeX;
    for (var g = 0; g < 3; g++) {
      var gx = Math.round(startX + (targetX - startX) * (g / 3));
      this.hero.ghosts.push({
        x: gx,
        y: this.groundY,
        facing: this.hero.facing,
        life: 26 - g * 3,
        maxLife: 26,
      });
    }
    this.hero.x = targetX;
    this.hero.y = this.groundY;
    this.hero.facing = this.hero.x < this.boss.x ? 1 : -1;

    var brokePressure = this.boss.pressureWave.active && !this.boss.pressureWave.broken;
    if (brokePressure) {
      this.boss.pressureWave.broken = true;
      this.boss.pressureWave.active = false;
    }

    if (this._chOn('smear')) {
      this.hero.smears.push({
        cx: this.boss.x,
        cy: this.boss.y - 26,
        rOut: 28,
        rIn: 16,
        a0: -1.3,
        a1: 1.4,
        life: 10,
        maxLife: 10,
        pal: [PAL.GOLD_SH, PAL.GOLD_HI, PAL.W],
      });
    }
    this.hitBoss({
      dmg: brokePressure ? 320 : 185,
      shieldMult: 1.25,
      tier: 'medium',
      frames: 4,
      crit: true,
      knockbackVx: brokePressure ? 2.4 : 1.2,
      trauma: 0.35,
      sparkCount: 12,
      sparkCol: PAL.GOLD_HI,
      label: brokePressure ? 'BREAK PRESSURE!' : 'SHRINK EARTH',
      labelCol: PAL.GOLD_HI,
      chime: true,
      chimeStep: 4,
    });
  };

  XianxiaWorld.prototype.doPantianSeal = function () {
    this.hero.pose = 'cast';
    this.hero.actionLock = 20;
    this.hero.rimCol = PAL.GOLD_HI;
    this._setMoveTimeline('PANTIAN_SEAL', 10, 8, 6, 12, 10);

    this.seal.active = true;
    this.seal.phase = 'rise';
    this.seal.timer = 0;
    this.seal.x = this.boss.x;
    this.seal.y = 24;
    this.seal.scale = 0.65;
    this.seal.alpha = 1.0;

    if (this.mode === 'good' && this._chOn('audio')) {
      this.director.audio.playCharge(2);
    }
  };

  XianxiaWorld.prototype.doBaguaArray = function () {
    this.hero.pose = 'cast';
    this.hero.actionLock = 10;
    this.hero.rimCol = PAL.CYAN_HI;
    this.baguaTimer = 260;
    this._setMoveTimeline('BAGUA_ARRAY', 6, 12, 0, 8, 6);

    if (this.mode === 'good' && this._chOn('audio')) {
      playPentatonicChime(this.director.audio, 2, true);
    }
    if (this._chOn('particles')) {
      this.director.particles.spawnRing(Math.round(this.fb.w * 0.5), this.groundY + 2, 68, PAL.CYAN_HI, 0.28);
      this.director.particles.spawnText('BAGUA ARRAY', Math.round(this.fb.w * 0.5), this.groundY - 22, PAL.CYAN_HI, { life: 34 });
    }
  };

  XianxiaWorld.prototype.doGiantAvatar = function () {
    // 剑仙回归左侧黄金对决位，开启 2.6x 法天象地 + 召唤九霄紫金天劫雷柱！
    this.hero.x = Math.round(this.fb.w * 0.31);
    this.hero.facing = 1;
    this.hero.pose = 'cast';
    this.hero.giantTimer = 115;
    this.hero.actionLock = 30;
    this.hero.swordAngle = -2.25;
    this.hero.rimCol = PAL.GOLD_HI;
    this.thunderCloudAmt = 1.0;
    this.letterboxTimer = 95;
    this._setMoveTimeline('GIANT_AVATAR', 18, 12, 11, 16, 14);

    if (this.mode === 'good' && this._chOn('audio')) {
      this.director.audio.playCharge(3);
    }
    if (this._chOn('flashDim')) {
      this.director.requestBgDim(70, 0.45);
    }

    // 召唤自天而降的紫金天劫雷柱
    this.thunder.active = true;
    this.thunder.phase = 'warn';
    this.thunder.timer = 0;
    this.thunder.x = Math.round((this.hero.x + this.boss.x) * 0.52);
    this.thunder.groundY = this.groundY;
    this.thunder.cleaved = false;
    this.thunder.cleaveAge = 0;
    this.thunder.seed = (this.tick % 97) + 1;

    // 排程：第 18 帧雷柱劈落，第 28 帧百丈巨剑横劈一剑斩开天劫雷柱！
    this.moveQueue.push({ delay: 28, fn: 'cleaveThunder' });
  };

  XianxiaWorld.prototype.doCleaveThunder = function () {
    this.hero.pose = 'slash';
    this.hero.swordAngle = 0.28;
    this.speedlineTimer = 18;
    this.speedlineCx = this.thunder.x;
    this.speedlineCy = Math.round(this.groundY - 34);

    if (this.thunder.active) {
      this.thunder.phase = 'strike';
      this.thunder.cleaved = true;
      this.thunder.cleaveAge = 0;
    }

    // 巨幅百丈鎏金新月刀光横贯画布
    if (this._chOn('smear')) {
      this.hero.smears.push({
        cx: this.hero.x + 28,
        cy: this.groundY - 40,
        rOut: 78,
        rIn: 52,
        a0: -1.45,
        a1: 0.65,
        life: 16,
        maxLife: 16,
        pal: [PAL.VIOLET_HI, PAL.GOLD_HI, PAL.W],
      });
    }

    this.hitBoss({
      dmg: 960,
      shieldMult: 2.0,
      tier: 'finisher',
      frames: 11,
      meatDrag: true,
      crit: true,
      knockbackVx: 4.4,
      trauma: 0.85,
      bgDim: true,
      bgDimFrames: 26,
      bgDimFactor: 0.42,
      screenFlash: this.mode === 'bad', // 右屏用压暗+紫金侧光零白闪！左屏故意白闪！
      sparkCount: 22,
      sparkCol: PAL.GOLD_HI,
      shards: 12,
      shardCol: PAL.VIOLET_HI,
      attackerSquash: 0.30,
      heavyFlash: true,
      rimCol: PAL.GOLD_HI,
      label: 'CLEAVE HEAVEN!',
      labelCol: PAL.GOLD_HI,
      sound: 'thunder',
    });
  };

  XianxiaWorld.prototype.doPressureCounter = function () {
    // 饕餮妖王爆发紫金境界威压波纹
    this.boss.roaring = 24;
    this.boss.pressureWave = { active: true, r: 16, maxR: Math.round(this.fb.w * 0.68), broken: false };
    this._setMoveTimeline('PRESSURE_COUNTER', 12, 10, 4, 8, 8);
    if (this._chOn('particles')) {
      this.director.particles.spawnText('REALM PRESSURE!', this.boss.x, this.boss.y - 62, PAL.VIOLET_GLINT, { life: 28 });
    }
    // 14 帧后自动触发缩地成寸冲破威压反击！
    this.moveQueue.push({ delay: 14, fn: 'shrinkEarth' });
  };

  XianxiaWorld.prototype.doDashSlash = function () {
    this.hero.pose = 'slash';
    this.hero.actionLock = 11;
    this.hero.swordAngle = 0.25;
    this.hero.swordGlow = 1;
    this.hero.vx = this.hero.facing * 2.8;
    this.hero.shearX = 0.22 * this.hero.facing;
    this._setMoveTimeline('SPIRIT_SLASH', 4, 6, 2, 6, 6);

    if (this._chOn('smear')) {
      this.hero.smears.push({
        cx: this.hero.x + this.hero.facing * 14,
        cy: this.hero.y - 22,
        rOut: 26,
        rIn: 15,
        a0: -1.1,
        a1: 0.9,
        life: 9,
        maxLife: 9,
        pal: [PAL.CYAN_SH, PAL.CYAN_HI, PAL.W],
      });
    }
    this.hitBoss({
      dmg: 145,
      shieldMult: 1.0,
      tier: 'light',
      frames: 2,
      knockbackVx: 0.9,
      trauma: 0.18,
      sparkCount: 7,
      sparkCol: PAL.CYAN_HI,
      chime: true,
    });
  };

  /**
   * 推进 1 个确定性 60Hz Tick（无论是否顿帧，Verlet 仙袂、震颤与粒子持续运转）
   */
  XianxiaWorld.prototype.step = function () {
    var stepRes = this.director.step();
    var frozen = stepRes.frozen;
    var realDt = 1 / 60;

    // 顿帧不冻 Verlet 5 节点流光仙袂！
    var capeAnchorX = this.hero.x - this.hero.facing * 4;
    var capeAnchorY = this.hero.y - 26;
    var windX = -this.hero.facing * (this.hero.pose === 'dash' ? 5.2 : 2.1) - this.hero.vx * 0.8;
    this.capeMain.step(capeAnchorX, capeAnchorY, windX, -0.2, realDt, frozen);
    this.capeRibbon.step(capeAnchorX + this.hero.facing * 2, capeAnchorY - 2, windX * 1.15, -0.45, realDt, frozen);

    if (this.lastPentaTimer > 0) this.lastPentaTimer--;

    // 更新 5 阶段时间轴实时帧计数
    if (frozen) {
      this.moveState.phase = 'hitstop';
    } else {
      this.tick++;
      this._stepSim();
    }
  };

  XianxiaWorld.prototype._stepSim = function () {
    var ms = this.moveState;
    if (ms.frame < ms.total) {
      ms.frame++;
      if (ms.frame <= ms.anticipation) ms.phase = 'anticipation';
      else if (ms.frame <= ms.anticipation + ms.active) ms.phase = 'active';
      else if (ms.frame <= ms.anticipation + ms.active + ms.hitstop) ms.phase = 'hitstop';
      else if (ms.frame <= ms.anticipation + ms.active + ms.hitstop + ms.follow) ms.phase = 'follow';
      else ms.phase = 'recovery';
    }

    // 消费 8f 输入缓冲（出青字 BUFFER）
    if (this.hero.actionLock <= 0) {
      var buffered = this.director.consumeBufferedInput(this.hero.x, this.hero.y - 30);
      if (buffered && buffered.action) {
        this.triggerMove(buffered.action, true);
      }
    }

    // 执行延迟排程事件
    for (var qi = this.moveQueue.length - 1; qi >= 0; qi--) {
      var item = this.moveQueue[qi];
      item.delay--;
      if (item.delay <= 0) {
        this.moveQueue.splice(qi, 1);
        if (item.fn === 'cleaveThunder') this.doCleaveThunder();
        else if (item.fn === 'shrinkEarth') this.doShrinkEarth();
      }
    }

    // 弹簧与衰减
    this.heroSpring.update();
    this.bossSpring.update();
    this.bossHpBar.update();
    this.bossShieldBar.update();

    if (this.baguaTimer > 0) this.baguaTimer--;
    if (this.letterboxTimer > 0) this.letterboxTimer--;
    if (this.speedlineTimer > 0) this.speedlineTimer--;
    this.thunderCloudAmt = Math.max(0, this.thunderCloudAmt - (this.hero.giantTimer > 0 ? 0.004 : 0.015));

    // 剑仙状态更新
    var h = this.hero;
    if (h.actionLock > 0) h.actionLock--;
    h.x += h.vx;
    h.vx *= 0.80;
    h.shearX *= 0.82;
    if (h.actionLock <= 0 && h.giantTimer <= 0) {
      // 平滑回到舒适立回站位
      h.x += (this.heroHomeX - h.x) * 0.06;
      h.facing = h.x < this.boss.x ? 1 : -1;
      h.pose = 'idle';
      h.swordAngle += (-0.35 - h.swordAngle) * 0.16;
      h.rimCol = this.baguaTimer > 0 ? PAL.CYAN_HI : 0;
    }
    if (h.giantTimer > 0) {
      h.giantTimer--;
      h.giantScale += (2.6 - h.giantScale) * 0.18;
      h.swordAngle += (h.pose === 'slash' ? (0.32 - h.swordAngle) : (-2.15 - h.swordAngle)) * 0.16;
    } else {
      h.giantScale += (1.0 - h.giantScale) * 0.18;
    }

    // 刀光与缩地成寸残影衰减
    for (var smi = h.smears.length - 1; smi >= 0; smi--) {
      h.smears[smi].life--;
      if (h.smears[smi].life <= 0) h.smears.splice(smi, 1);
    }
    for (var gi = h.ghosts.length - 1; gi >= 0; gi--) {
      h.ghosts[gi].life--;
      if (h.ghosts[gi].life <= 0) h.ghosts.splice(gi, 1);
    }

    // 饕餮妖王位移、撞墙反弹与威压波（留足 56px 右边距让四角巨兽尾尖与翻天印完整入镜）
    var b = this.boss;
    b.x += b.vx;
    b.vx *= 0.82;
    this.director.checkWallSlam(b, 36, this.fb.w - 56);
    if (b.x > this.fb.w - 56) b.x = this.fb.w - 56;
    b.y = this.groundY;
    h.y = this.groundY;
    // 缓慢稳回右侧主位
    if (Math.abs(b.vx) < 0.25) {
      b.x += (this.bossHomeX - b.x) * 0.05;
    }
    if (b.hitFlash > 0) b.hitFlash--;
    if (b.hitFlash === 0) b.rimCol = 0;
    if (b.shieldFlash > 0) b.shieldFlash--;
    if (b.roaring > 0) b.roaring--;
    if (b.attackSwing > 0) b.attackSwing--;
    if (b.shield <= 0 && b.shieldRegenTimer > 0) {
      b.shieldRegenTimer--;
      if (b.shieldRegenTimer === 0) {
        b.shield = b.maxShield;
        this.bossShieldBar.set(b.maxShield);
      }
    }

    // 境界威压波扩散
    if (b.pressureWave.active) {
      b.pressureWave.r += 3.8;
      if (b.pressureWave.r >= b.pressureWave.maxR) {
        b.pressureWave.active = false;
      }
    }

    // 莲花护体期间周期发射紫黑妖弹，由 36 飞剑自动拦截反刺！
    if (this.formation === 0 && (this.tick % 48) === 24 && b.projectiles.length < 2) {
      b.attackSwing = 10;
      b.projectiles.push({
        x: b.x - 24,
        y: b.y - 30,
        vx: -2.9,
        vy: (this.rng() - 0.5) * 0.5,
        life: 60,
      });
    }
    for (var pi = b.projectiles.length - 1; pi >= 0; pi--) {
      var pr = b.projectiles[pi];
      pr.x += pr.vx;
      pr.y += pr.vy;
      pr.life--;
      if (pr.life <= 0 || pr.x < 10) {
        b.projectiles.splice(pi, 1);
      }
    }

    // 翻天印下落与破盾 + 6 剑联动追击
    if (this.seal.active) {
      this.seal.timer++;
      if (this.seal.phase === 'rise') {
        var u1 = Math.min(1, this.seal.timer / 14);
        this.seal.x = b.x;
        this.seal.y = 24 + u1 * 10;
        this.seal.scale = 0.65 + u1 * 0.45;
        if (u1 >= 1) {
          this.seal.phase = 'slam';
          this.seal.timer = 0;
        }
      } else if (this.seal.phase === 'slam') {
        var u2 = Math.min(1, this.seal.timer / 7);
        this.seal.y = 34 + EASE.inQuad(u2) * (this.groundY - 56);
        this.seal.scale = 1.15;
        if (u2 >= 1) {
          this.seal.phase = 'fade';
          this.seal.timer = 0;
          this.hitBoss({
            dmg: 560,
            shieldMult: 2.2,
            tier: 'heavy',
            frames: 6,
            crit: true,
            knockbackVx: 2.8,
            trauma: 0.65,
            bgDim: true,
            bgDimFrames: 12,
            bgDimFactor: 0.52,
            screenFlash: this.mode === 'bad',
            sparkCount: 16,
            sparkCol: PAL.GOLD_HI,
            shards: 10,
            shardCol: PAL.CYAN_HI,
            heavyFlash: true,
            rimCol: PAL.GOLD_HI,
            label: 'PANTIAN SEAL!',
            labelCol: PAL.GOLD_HI,
            sound: 'slash',
          });
          // 词条联动：自动触发 6 柄飞剑追击连穿！
          this.burstSerial++;
          var chaseBid = 'seal-chase-' + this.burstSerial;
          for (var ci = 0; ci < 6; ci++) {
            var csw = this.swords[ci * 6];
            csw.state = 'chase';
            csw.timer = 0;
            csw.delay = ci * 3;
            csw.hitDone = false;
            csw.burstId = chaseBid;
            csw.goldMode = true;
            csw.x = this.hero.x + 12 + ci * 5;
            csw.y = 26 + (ci % 3) * 14;
          }
        }
      } else {
        this.seal.timer++;
        this.seal.y -= 0.45;
        this.seal.alpha = Math.max(0, 1 - this.seal.timer / 24);
        if (this.seal.timer >= 24) this.seal.active = false;
      }
    }

    // 九霄天劫雷柱推进
    if (this.thunder.active) {
      this.thunder.timer++;
      if (this.thunder.phase === 'warn' && this.thunder.timer >= 18) {
        this.thunder.phase = 'strike';
        this.thunder.timer = 0;
        if (this.mode === 'bad') {
          this.director.requestScreenFlash(2, PAL.W);
        }
        if (this.mode === 'good' && this._chOn('audio')) {
          this.director.audio.playThunder();
        }
      } else if (this.thunder.phase === 'strike') {
        if (this.thunder.cleaved) {
          this.thunder.cleaveAge++;
          if (this.thunder.cleaveAge >= 18) this.thunder.active = false;
        } else if (this.thunder.timer >= 36) {
          this.thunder.active = false;
        }
      }
    }

    // 更新 36 柄独立像素飞剑
    this._stepSwords();
  };

  XianxiaWorld.prototype._stepSwords = function () {
    var b = this.boss;
    var h = this.hero;
    var spdBoost = this.baguaTimer > 0 ? 1.32 : 1.0;
    var bTx = b.x - 6;
    var bTy = b.y - 30;

    // 莲花护体：自动截击妖王魔弹并反刺！
    if (this.formation === 0 && b.projectiles.length > 0) {
      for (var pi = b.projectiles.length - 1; pi >= 0; pi--) {
        var pr = b.projectiles[pi];
        if (Math.abs(pr.x - h.x) < 52) {
          var guardSw = this.swords[(this.tick + pi * 7) % SWORD_COUNT];
          guardSw.state = 'intercept';
          guardSw.timer = 0;
          guardSw.x = pr.x;
          guardSw.y = pr.y;
          if (this._chOn('particles')) {
            this.director.particles.spawnSparks(pr.x, pr.y, 0, 7, PAL.CYAN_HI, 0.9, 2.8);
            this.director.particles.spawnText('DEFLECT', pr.x, pr.y - 10, PAL.CYAN_HI, { life: 20 });
          }
          b.projectiles.splice(pi, 1);
          this.hitBoss({
            dmg: 65,
            shieldMult: 0.9,
            tier: 'light',
            frames: 0,
            silentDmg: true,
            sparkCount: 4,
            chime: true,
          });
        }
      }
    }

    for (var i = 0; i < SWORD_COUNT; i++) {
      var sw = this.swords[i];
      sw.trail.unshift({ x: sw.x, y: sw.y });
      if (sw.trail.length > 4) sw.trail.length = 4;

      if (sw.state === 'chase') {
        sw.timer++;
        if (sw.timer >= sw.delay) {
          var dxC = bTx - sw.x;
          var dyC = bTy + ((i % 3) - 1) * 9 - sw.y;
          var distC = Math.hypot(dxC, dyC) || 1;
          sw.angle = Math.atan2(dyC, dxC);
          sw.x += (dxC / distC) * 7.8 * spdBoost;
          sw.y += (dyC / distC) * 7.8 * spdBoost;
          if (!sw.hitDone && distC < 14) {
            sw.hitDone = true;
            this.hitBoss({
              dmg: 75,
              shieldMult: 1.2,
              tier: 'light',
              frames: 2,
              burstId: sw.burstId,
              isMultiSword: true,
              x: sw.x,
              y: sw.y,
              sparkCount: 5,
              sparkCol: PAL.GOLD_HI,
              silentDmg: (i % 12) !== 0,
              chime: true,
            });
            sw.state = 'orbit';
          }
        }
      } else if (sw.state === 'intercept') {
        sw.timer++;
        sw.x += (bTx - sw.x) * 0.25;
        sw.y += (bTy - sw.y) * 0.25;
        sw.angle = Math.atan2(bTy - sw.y, bTx - sw.x);
        if (sw.timer > 12) sw.state = 'orbit';
      } else if (this.formation === 0) {
        // ① 莲花护体：内外双环绕剑仙飞旋
        var isOuter = i >= 16;
        var ringN = isOuter ? 20 : 16;
        var idxR = isOuter ? (i - 16) : i;
        var spin = (isOuter ? 0.045 : -0.068) * spdBoost;
        var ang = (idxR / ringN) * Math.PI * 2 + this.tick * spin;
        var radX = (isOuter ? 26 : 16) * (h.giantScale > 1.3 ? 1.55 : 1.0);
        var radY = (isOuter ? 19 : 12) * (h.giantScale > 1.3 ? 1.55 : 1.0);
        var gx = h.x + Math.cos(ang) * radX;
        var gy = (h.y - 24 * Math.min(1.6, h.giantScale)) + Math.sin(ang) * radY;
        sw.x += (gx - sw.x) * 0.24;
        sw.y += (gy - sw.y) * 0.24;
        sw.angle = Math.atan2(bTy - sw.y, bTx - sw.x);
      } else if (this.formation === 1) {
        // ② 剑雨齐射：剑仙上方展开宏伟剑扇，暴雨贯刺！
        sw.timer++;
        var fanU = i / (SWORD_COUNT - 1);
        var fanX = 24 + fanU * (this.fb.w * 0.44);
        var fanY = 18 + Math.sin(fanU * Math.PI) * 18 + (i % 3) * 5;
        if (sw.state === 'rain_rise') {
          sw.x += (fanX - sw.x) * 0.26;
          sw.y += (fanY - sw.y) * 0.26;
          sw.angle = Math.atan2(bTy - sw.y, bTx - sw.x);
          if (sw.timer >= sw.delay) {
            sw.state = 'rain_dive';
            sw.targetX = bTx + ((i % 7) - 3) * 5;
            sw.targetY = bTy + ((i % 5) - 2) * 7;
          }
        } else {
          var rdx = sw.targetX - sw.x;
          var rdy = sw.targetY - sw.y;
          var rdist = Math.hypot(rdx, rdy) || 1;
          sw.angle = Math.atan2(rdy, rdx);
          sw.x += (rdx / rdist) * 8.6 * spdBoost;
          sw.y += (rdy / rdist) * 8.6 * spdBoost;
          if (!sw.hitDone && rdist < 14) {
            sw.hitDone = true;
            this.hitBoss({
              dmg: 38,
              shieldMult: 1.1,
              tier: 'light',
              frames: 2,
              burstId: sw.burstId,
              isMultiSword: true,
              x: sw.x,
              y: sw.y,
              sparkCount: (i % 3) === 0 ? 4 : 2,
              sparkCol: PAL.GOLD_HI,
              silentDmg: (i % 6) !== 0,
              chime: (i % 3) === 0,
              chimeStep: Math.floor(i / 3) % PENTATONIC.length,
            });
          }
          if (sw.timer > sw.delay + 28) {
            sw.state = 'rain_rise';
            sw.timer = 0;
            sw.hitDone = false;
            if (i === 0) this.burstSerial++;
            sw.burstId = 'rain-' + this.burstSerial;
          }
        }
      } else {
        // ③ 万剑归宗：36 剑苍穹悬停巨环后千剑合击！
        sw.timer++;
        var mAng = (i / SWORD_COUNT) * Math.PI * 2 + this.tick * 0.05;
        var skyX = bTx + Math.cos(mAng) * 44;
        var skyY = 26 + Math.sin(mAng) * 14;
        if (sw.state === 'myriad_rise') {
          sw.x += (skyX - sw.x) * 0.24;
          sw.y += (skyY - sw.y) * 0.24;
          sw.angle = Math.atan2(bTy - sw.y, bTx - sw.x);
          if (sw.timer >= sw.delay) {
            sw.state = 'myriad_dive';
          }
        } else {
          var mdx = bTx - sw.x;
          var mdy = bTy - sw.y;
          var mdist = Math.hypot(mdx, mdy) || 1;
          sw.angle = Math.atan2(mdy, mdx);
          sw.x += (mdx / mdist) * 9.2 * spdBoost;
          sw.y += (mdy / mdist) * 9.2 * spdBoost;
          if (!sw.hitDone && mdist < 15) {
            sw.hitDone = true;
            this.hitBoss({
              dmg: 46,
              shieldMult: 1.25,
              tier: 'light',
              frames: 2,
              burstId: sw.burstId,
              isMultiSword: true,
              x: sw.x,
              y: sw.y,
              sparkCount: (i % 3) === 0 ? 5 : 2,
              sparkCol: PAL.GOLD_HI,
              silentDmg: (i % 6) !== 0,
              chime: (i % 4) === 0,
              chimeStep: Math.floor(i / 4) % PENTATONIC.length,
            });
          }
          if (sw.timer > sw.delay + 26) {
            sw.state = 'myriad_rise';
            sw.timer = 0;
            sw.hitDone = false;
            if (i === 0) this.burstSerial++;
            sw.burstId = 'myriad-' + this.burstSerial;
          }
        }
      }
    }
  };

  /**
   * 渲染完整纯软件像素画面到 FB，并整数倍输出到 Canvas
   */
  XianxiaWorld.prototype.render = function (ctx, scale, view) {
    var fb = this.fb;
    var camX = this._chOn('shake') ? this.director.camX : 0;
    var camY = this._chOn('shake') ? this.director.camY : 0;
    var dimFactor = (this.mode === 'good' && this._chOn('flashDim') && this.director.bgDimTimer > 0)
      ? this.director.bgDimFactor : 1.0;

    // 1. 背景九霄云海八卦祭坛
    drawBackground(
      fb,
      view,
      this.tick,
      this.baguaTimer > 0,
      Math.sin(this.tick * 0.16) * 0.5 + 0.5,
      this.thunderCloudAmt,
      dimFactor
    );

    // 2. 16 射线紫金集中线（法天象地 / 劈雷瞬间，仅右屏 ON）
    if (this.mode === 'good' && this._chOn('flashDim') && this.speedlineTimer > 0) {
      fb.speedlines(this.speedlineCx + camX, this.speedlineCy + camY, 16, PAL.GOLD_HI, this.tick * 0.2, 34);
    }

    // 3. 脚底接触椭圆阴影
    var shadowRY = view === 'iso' ? 6 : 3;
    fb.ditherEllipse(Math.round(this.hero.x + camX), Math.round(this.groundY + 2 + camY), Math.round(12 * Math.min(1.8, this.hero.giantScale)), shadowRY, PAL.K, 0.55);
    fb.ditherEllipse(Math.round(this.boss.x + camX), Math.round(this.groundY + 3 + camY), 28, shadowRY + 2, PAL.K, 0.62);

    // 4. 境界威压波纹环
    var pw = this.boss.pressureWave;
    if (pw.active) {
      fb.ring(Math.round(this.boss.x + camX), Math.round(this.groundY - 4 + camY), Math.round(pw.r), 2, PAL.VIOLET_HI, view === 'iso' ? 0.44 : 0.28);
      fb.ring(Math.round(this.boss.x + camX), Math.round(this.groundY - 4 + camY), Math.max(4, Math.round(pw.r - 5)), 1, PAL.GOLD_HI, view === 'iso' ? 0.44 : 0.28);
    }

    // 5. 缩地成寸 3 道金色 Bayer 4x4 半透残影
    if (this.hero.ghosts.length > 0) {
      renderImmortalToMask(this.maskHero, this.hero, this.tick, null, null, this.hero.x, this.hero.y);
      for (var gi = 0; gi < this.hero.ghosts.length; gi++) {
        var gh = this.hero.ghosts[gi];
        var alpha = (gh.life / gh.maxLife) * 0.68;
        this.maskHero.blit(fb, gh.x + camX, gh.y + camY, {
          flipX: gh.facing < 0,
          tintCol: PAL.GOLD_HI,
          ditherAlpha: alpha,
          anchorX: Math.floor(this.maskHero.w * 0.5),
          anchorY: this.maskHero.h - 4,
        });
      }
    }

    // 6. 后景半数飞剑（营造立体穿插）
    for (var s0 = 0; s0 < SWORD_COUNT; s0 += 2) {
      drawFlyingSwordOnFB(fb, this.swords[s0], this.hero.giantScale > 1.35);
    }

    // 7. 四角上古饕餮妖王 Boss（活体震颤 ±2px + SquashSpring + 侧光/闪白）
    var bossTremor = this.director.getTremorOffset(true);
    var bScale = this._chOn('squash') ? this.bossSpring.getScale() : { scaleX: 1, scaleY: 1 };
    renderTaotieToMask(this.maskBoss, this.boss, this.tick);
    this.maskBoss.blit(fb, this.boss.x + camX + bossTremor.x, this.boss.y + camY + bossTremor.y, {
      scaleX: bScale.scaleX,
      scaleY: bScale.scaleY,
      flashCol: this.boss.hitFlash > 0 ? (this.mode === 'bad' ? PAL.W : PAL.VIOLET_GLINT) : 0,
      anchorX: Math.floor(this.maskBoss.w * 0.52),
      anchorY: this.maskBoss.h - 4,
      pivotX: Math.floor(this.maskBoss.w * 0.52),
      pivotY: this.maskBoss.h - 4,
    });

    // 青蓝护体灵盾（通透晶格光膜，让紫黑四角饕餮剪影清晰可见！）
    if (this.boss.shield > 0) {
      var sx = Math.round(this.boss.x - 4 + camX + bossTremor.x);
      var sy = Math.round(this.boss.y - 30 + camY + bossTremor.y);
      var shCol = this.boss.shieldFlash > 0 ? PAL.W : XCOL.SHIELD_EDGE;
      fb.ditherEllipse(sx, sy, 33, 29, XCOL.SHIELD_FILL, this.boss.shieldFlash > 0 ? 0.28 : 0.11);
      fb.ring(sx, sy, 33, 1, shCol, 0.88);
      fb.ring(sx, sy, 30, 1, PAL.CYAN_SH, 0.88);
    }

    // 妖王紫黑魔弹
    for (var pri = 0; pri < this.boss.projectiles.length; pri++) {
      var proj = this.boss.projectiles[pri];
      fb.disc(Math.round(proj.x + camX), Math.round(proj.y + camY), 4, PAL.VIOLET_MID);
      fb.disc(Math.round(proj.x + camX), Math.round(proj.y + camY), 2, PAL.VIOLET_GLINT);
      fb.circle(Math.round(proj.x + camX), Math.round(proj.y + camY), 4, PAL.K);
    }

    // 8. 白金道袍剑仙 / 2.6x 巨型鎏金像素法相
    var heroTremor = this.director.getTremorOffset(false);
    var hScale = this._chOn('squash') ? this.heroSpring.getScale() : { scaleX: 1, scaleY: 1 };
    var useGiant = this.hero.giantScale > 1.35;
    var activeMask = useGiant ? this.maskGiant : this.maskHero;
    renderImmortalToMask(activeMask, this.hero, this.tick, this.capeMain, this.capeRibbon, this.hero.x, this.hero.y);
    var heroAnchorX = useGiant ? (Math.floor(activeMask.w * 0.5) - 10) : Math.floor(activeMask.w * 0.5);
    var heroAnchorY = useGiant ? (activeMask.h - 6) : (activeMask.h - 4);
    activeMask.blit(fb, this.hero.x + camX + heroTremor.x, this.hero.y + camY + heroTremor.y, {
      flipX: this.hero.facing < 0,
      scaleX: hScale.scaleX,
      scaleY: hScale.scaleY,
      shearX: this.hero.shearX,
      anchorX: heroAnchorX,
      anchorY: heroAnchorY,
      pivotX: heroAnchorX,
      pivotY: heroAnchorY,
    });

    // 9. 前景半数飞剑 + 新月刀光 + 翻天印 + 天劫雷柱
    for (var s1 = 1; s1 < SWORD_COUNT; s1 += 2) {
      drawFlyingSwordOnFB(fb, this.swords[s1], useGiant);
    }

    if (this._chOn('smear')) {
      for (var sm = 0; sm < this.hero.smears.length; sm++) {
        var arc = this.hero.smears[sm];
        if (view === 'iso') {
          fb.isoCrescent(arc.cx + camX, arc.cy + camY, arc.rOut, arc.rIn, arc.a0, arc.a1, arc.pal, 1, 0.56);
        } else {
          fb.crescent(arc.cx + camX, arc.cy + camY, arc.rOut, arc.rIn, arc.a0, arc.a1, arc.pal, 1);
        }
      }
    }

    drawPantianSeal(fb, this.seal, camX, camY);
    drawThunderPillar(fb, this.thunder, camX, camY, this.tick);

    // 10. 粒子池与飘字
    this.director.particles.draw(fb);

    // 11. 电影黑边（法天象地）与后处理闪光/边缘警示
    if (this.mode === 'good' && this._chOn('flashDim') && this.letterboxTimer > 0) {
      fb.letterbox(9, PAL.K);
    }
    this.director.applyPostFX(fb);

    // 12. 画面内嵌像素 HUD（Boss 血条 GhostBar + 青蓝灵盾条 + 对比红绿标牌）
    var barW = Math.min(132, Math.round(fb.w * 0.46));
    var barX = fb.w - barW - 8;
    var barY = 7;
    fb.text('TAOTIE BOSS', barX, barY, PAL.VIOLET_GLINT, PAL.K);
    this.bossHpBar.draw(fb, barX, barY + 9, barW, 5, {
      fill: PAL.HP_RED,
      ghost: PAL.HP_GHOST,
      bg: PAL.INK_DEEP,
      border: PAL.K,
    });
    this.bossShieldBar.draw(fb, barX, barY + 15, barW, 3, {
      fill: PAL.CYAN_HI,
      ghost: PAL.W,
      bg: PAL.INK_DEEP,
      border: PAL.K,
    });

    // 左上角教学状态徽章（左屏反面红警 vs 右屏限流绿标）
    var tel = this.director.getTelemetry();
    if (this.mode === 'bad') {
      var isLagging = tel.budgetUsedFrames > 18;
      var isFlashBad = tel.flashCount1s > 3;
      fb.rect(5, 5, 96, 20, PAL.INK_DEEP);
      fb.box(5, 5, 96, 20, isLagging || isFlashBad ? PAL.RED_HI : PAL.SLATE);
      fb.text(isLagging ? ('PPT LAG ' + tel.budgetUsedFrames + 'F') : ('STOP ' + tel.budgetUsedFrames + 'F/60'), 9, 8, isLagging ? PAL.RED_HI : PAL.ORANGE_HI, PAL.K);
      fb.text(isFlashBad ? ('WCAG FAIL ' + tel.flashCount1s + '/S') : ('FLASH ' + tel.flashCount1s + '/S'), 9, 16, isFlashBad ? PAL.RED_HI : PAL.GRAY_LIGHT, PAL.K);
    } else {
      fb.rect(5, 5, 94, 20, PAL.INK_DEEP);
      fb.box(5, 5, 94, 20, PAL.JADE_HI);
      fb.text('STOP ' + tel.budgetUsedFrames + 'F/18F', 9, 8, PAL.JADE_HI, PAL.K);
      fb.text('WCAG ' + tel.flashCount1s + '/3 OK', 9, 16, PAL.CYAN_HI, PAL.K);
    }

    fb.present(ctx, scale, 0, 0);
  };

  // ---------------------------------------------------------------------------
  // 5. 自动高燃演示剧本（360 帧 = 6.0s 完整展示 6 大修仙招式与左右屏强烈对比！）
  // ---------------------------------------------------------------------------
  var AUTO_SCRIPT = [
    { f: 4, move: 'bagua_array' },        // 0.07s 太极八卦阵点亮
    { f: 22, move: 'rain' },              // 0.37s 36 飞剑【剑雨齐射】——左屏瞬间卡成PPT+白闪红警，右屏60fps丝滑！
    { f: 92, move: 'pantian_seal' },      // 1.53s 苍穹【翻天印】砸碎青蓝灵盾 + 6剑追击
    { f: 148, move: 'pressure_counter' }, // 2.47s 境界威压波纹 -> 缩地成寸 3 道金色残影破压绕背！
    { f: 204, move: 'myriad' },           // 3.40s 【万剑归宗】苍穹剑轮合击
    { f: 256, move: 'giant_avatar' },     // 4.27s 【法天象地 2.6x】+ 紫金天劫雷柱 -> 一剑劈开天劫！
    { f: 342, move: 'lotus' },            // 5.70s 回归莲花护体，无缝衔接下轮循环
  ];

  // ---------------------------------------------------------------------------
  // 6. 页面控制器、双屏同步与 window.ACTION_DEMO 导出
  // ---------------------------------------------------------------------------
  var params = new URLSearchParams(root.location ? root.location.search : '');
  var isAutoscene = params.get('autoscene') === '1';

  var canvasBad = document.getElementById('canvasBad');
  var canvasGood = document.getElementById('canvasGood');
  var ctxBad = canvasBad.getContext('2d');
  var ctxGood = canvasGood.getContext('2d');
  var screensGrid = document.getElementById('screensGrid');

  var btnSlowMo = document.getElementById('btnSlowMo');
  var btnMute = document.getElementById('btnMute');
  var btnAutoPlay = document.getElementById('btnAutoPlay');
  var btnReset = document.getElementById('btnReset');
  var modeCompareBtn = document.getElementById('modeCompare');
  var modeSingleBtn = document.getElementById('modeSingle');
  var viewSideBtn = document.getElementById('viewSide');
  var viewIsoBtn = document.getElementById('viewIso');
  var controlModePill = document.getElementById('controlModePill');
  var curArrayLabel = document.getElementById('curArrayLabel');
  var badBarStat = document.getElementById('badBarStat');
  var goodBarStat = document.getElementById('goodBarStat');

  var tlMoveName = document.getElementById('tlMoveName');
  var tlFrameCnt = document.getElementById('tlFrameCnt');
  var tlBudgetGood = document.getElementById('tlBudgetGood');
  var tlBudgetBad = document.getElementById('tlBudgetBad');
  var tlBufferRate = document.getElementById('tlBufferRate');
  var phaseSegs = Array.from(document.querySelectorAll('#phaseBar .phase-seg'));
  var moveBtns = Array.from(document.querySelectorAll('#movesStrip .move-btn'));
  var chInputs = Array.from(document.querySelectorAll('#channelList input[data-ch]'));
  var pentaPills = Array.from(document.querySelectorAll('#pentaStrip .penta-pill'));

  var tmGoodBudget = document.getElementById('tmGoodBudget');
  var tmBadBudget = document.getElementById('tmBadBudget');
  var meterGood = document.getElementById('meterGood');
  var meterBad = document.getElementById('meterBad');
  var tmGoodFlash = document.getElementById('tmGoodFlash');
  var tmBadFlash = document.getElementById('tmBadFlash');
  var tmPentaHz = document.getElementById('tmPentaHz');
  var tmSwPool = document.getElementById('tmSwPool');
  var tmBufStat = document.getElementById('tmBufStat');
  var wcagBadge = document.getElementById('wcagBadge');

  var channels = {
    hitstop: true,
    flashDim: true,
    smear: true,
    squash: true,
    shake: true,
    particles: true,
    audio: true,
  };

  var sharedAudio = new PixelAudio();
  sharedAudio.setMuted(true); // 默认静音，点击开启

  var worldBad = new XianxiaWorld('bad', sharedAudio, channels);
  var worldGood = new XianxiaWorld('good', sharedAudio, channels);

  var app = {
    compare: params.get('compare') !== '0',
    view: params.get('view') === 'iso' ? 'iso' : 'side',
    slowMo: false,
    autoPlay: true,
    autoFrame: 0,
    slowAcc: 0,
  };

  function applyLayout() {
    screensGrid.classList.toggle('single', !app.compare);
    modeCompareBtn.classList.toggle('active', app.compare);
    modeSingleBtn.classList.toggle('active', !app.compare);
    viewSideBtn.classList.toggle('active', app.view === 'side');
    viewIsoBtn.classList.toggle('active', app.view === 'iso');

    if (app.compare) {
      // 双屏各 256x152 ×2 = 512x304
      canvasBad.width = 512;
      canvasBad.height = 304;
      canvasGood.width = 512;
      canvasGood.height = 304;
      worldBad.resize(256, 152);
      worldGood.resize(256, 152);
    } else {
      // 单屏大画面 320x180 ×3 = 960x540
      canvasGood.width = 960;
      canvasGood.height = 540;
      worldGood.resize(320, 180);
    }
  }

  function triggerBoth(moveName) {
    worldBad.triggerMove(moveName, false);
    worldGood.triggerMove(moveName, false);
  }

  function setAutoPlay(flag) {
    app.autoPlay = !!flag;
    btnAutoPlay.classList.toggle('active', app.autoPlay);
    btnAutoPlay.textContent = app.autoPlay ? '🎬 自动演武: 开' : '▶ 恢复自动演武';
    controlModePill.textContent = app.autoPlay
      ? '自动高燃演武中 · 按任意技能键无缝接管'
      : '手动操控中 · 支持 8f 输入缓冲（BUFFER）';
    controlModePill.classList.toggle('manual', !app.autoPlay);
  }

  function setSlowMo(flag) {
    app.slowMo = !!flag;
    btnSlowMo.classList.toggle('cyan-on', app.slowMo);
    btnSlowMo.textContent = app.slowMo ? '🐢 慢放中: 0.35×' : '🐢 0.35× 慢放';
  }

  function resetAll() {
    app.autoFrame = 0;
    app.slowAcc = 0;
    if (app.compare) {
      worldBad.reset(256, 152);
      worldGood.reset(256, 152);
    } else {
      worldBad.reset(256, 152);
      worldGood.reset(320, 180);
    }
  }

  function stepOneLogicFrame() {
    if (app.autoPlay) {
      for (var i = 0; i < AUTO_SCRIPT.length; i++) {
        if (AUTO_SCRIPT[i].f === app.autoFrame) {
          triggerBoth(AUTO_SCRIPT[i].move);
        }
      }
      app.autoFrame++;
      if (app.autoFrame >= DEMO_TOTAL_FRAMES) {
        app.autoFrame = 0;
      }
    }
    if (app.compare) worldBad.step();
    worldGood.step();
  }

  function renderAll() {
    if (app.compare) {
      worldBad.render(ctxBad, 2, app.view);
      worldGood.render(ctxGood, 2, app.view);
    } else {
      worldGood.render(ctxGood, 3, app.view);
    }
    syncDOMTelemetry();
  }

  function syncDOMTelemetry() {
    var tg = worldGood.director.getTelemetry();
    var tb = worldBad.director.getTelemetry();
    var ms = worldGood.moveState;

    curArrayLabel.textContent = FORMATIONS[worldGood.formation].name + '（36 飞剑）';
    badBarStat.textContent = '顿帧 ' + tb.budgetUsedFrames + 'f/60f · 闪光 ' + tb.flashCount1s + '/s';
    goodBarStat.textContent = '顿帧 ' + tg.budgetUsedFrames + 'f/18f · ' + (tg.wcagPass ? 'WCAG PASS' : 'LIMIT');

    tlMoveName.textContent = ms.name;
    tlFrameCnt.textContent = ms.frame + '/' + ms.total + 'f';
    tlBudgetGood.textContent = tg.budgetUsedFrames + 'f/18f';
    tlBudgetBad.textContent = tb.budgetUsedFrames + 'f/60f';
    var totalBuf = tg.bufferedCount + tg.droppedCount;
    tlBufferRate.textContent = tg.bufferedCount + '/' + totalBuf;

    var phaseMap = {
      anticipation: ms.anticipation,
      active: ms.active,
      hitstop: ms.hitstop,
      follow: ms.follow,
      recovery: ms.recovery,
    };
    for (var i = 0; i < phaseSegs.length; i++) {
      var seg = phaseSegs[i];
      var pKey = seg.getAttribute('data-phase');
      var isLit = ms.phase === pKey;
      seg.classList.toggle('lit', isLit);
      var pf = seg.querySelector('.pf');
      if (pf) pf.textContent = (phaseMap[pKey] || 0) + 'f';
      var fill = seg.querySelector('.fill');
      if (fill) fill.style.width = isLit ? '100%' : '0%';
    }

    tmGoodBudget.textContent = tg.budgetUsedFrames + ' / 18f';
    meterGood.style.width = Math.min(100, (tg.budgetUsedFrames / 18) * 100).toFixed(0) + '%';
    tmBadBudget.textContent = tb.budgetUsedFrames + ' / 60f';
    meterBad.style.width = Math.min(100, (tb.budgetUsedFrames / 60) * 100).toFixed(0) + '%';
    tmGoodFlash.textContent = tg.flashCount1s + ' / 3 次/s';
    tmBadFlash.textContent = tb.flashCount1s + ' 次/s';
    wcagBadge.textContent = tg.wcagPass ? 'WCAG 护栏全绿' : 'WCAG 限流中';

    var pn = PENTATONIC[worldGood.lastPentaIdx] || PENTATONIC[0];
    tmPentaHz.textContent = pn.name + ' · ' + Math.round(pn.freq) + 'Hz';
    for (var pi = 0; pi < pentaPills.length; pi++) {
      pentaPills[pi].classList.toggle('lit', pi === worldGood.lastPentaIdx && worldGood.lastPentaTimer > 0);
    }

    tmSwPool.textContent = SWORD_COUNT + '剑 · ' + tg.particlesActive + '粒';
    tmBufStat.textContent = (tg.bufferedCount > 0 ? '命中 ' : '就绪 ') + '(' + tg.bufferedCount + '/' + totalBuf + ')';
  }

  // -------------------- 事件绑定 --------------------
  modeCompareBtn.addEventListener('click', function () {
    app.compare = true;
    applyLayout();
    renderAll();
  });
  modeSingleBtn.addEventListener('click', function () {
    app.compare = false;
    applyLayout();
    renderAll();
  });
  viewSideBtn.addEventListener('click', function () {
    app.view = 'side';
    applyLayout();
    renderAll();
  });
  viewIsoBtn.addEventListener('click', function () {
    app.view = 'iso';
    applyLayout();
    renderAll();
  });
  btnSlowMo.addEventListener('click', function () {
    setSlowMo(!app.slowMo);
  });
  btnMute.addEventListener('click', function () {
    var nextMuted = !sharedAudio.muted;
    sharedAudio.setMuted(nextMuted);
    if (!nextMuted) {
      sharedAudio.unlock();
      playPentatonicChime(sharedAudio, 0, true);
    }
    btnMute.textContent = nextMuted ? '🔇 音效: 静音' : '🔊 音效: 开启';
    btnMute.classList.toggle('on', !nextMuted);
  });
  btnAutoPlay.addEventListener('click', function () {
    setAutoPlay(!app.autoPlay);
  });
  btnReset.addEventListener('click', function () {
    resetAll();
    renderAll();
  });

  for (var mi = 0; mi < moveBtns.length; mi++) {
    moveBtns[mi].addEventListener('click', function () {
      var mv = this.getAttribute('data-move');
      setAutoPlay(false);
      triggerBoth(mv);
    });
  }

  for (var ci = 0; ci < chInputs.length; ci++) {
    chInputs[ci].addEventListener('change', function () {
      channels[this.getAttribute('data-ch')] = this.checked;
    });
  }

  root.addEventListener('keydown', function (e) {
    if (e.code === 'Space') e.preventDefault();
    if (e.repeat) return;
    var map = {
      Digit1: 'array_cycle', KeyJ: 'array_cycle',
      Digit2: 'shrink_earth', KeyK: 'shrink_earth',
      Digit3: 'pantian_seal', KeyL: 'pantian_seal',
      Digit4: 'bagua_array', KeyU: 'bagua_array',
      Digit5: 'giant_avatar', KeyI: 'giant_avatar',
      Digit6: 'pressure_counter', KeyO: 'pressure_counter',
      Space: 'dash_slash',
    };
    var mv = map[e.code];
    if (mv) {
      setAutoPlay(false);
      triggerBoth(mv);
    }
  });

  // -------------------- 确定性接口 window.ACTION_DEMO --------------------
  applyLayout();
  resetAll();
  // 首帧推进并渲染，确保打开即见饱满画面
  stepOneLogicFrame();
  renderAll();

  root.ACTION_DEMO = {
    ready: true,
    fps: 60,
    frames: DEMO_TOTAL_FRAMES,
    step: function (n) {
      var count = n === undefined ? 1 : Math.max(1, n | 0);
      for (var i = 0; i < count; i++) stepOneLogicFrame();
      renderAll();
    },
    setCompare: function (flag) {
      app.compare = !!flag;
      applyLayout();
      renderAll();
    },
    setView: function (v) {
      app.view = v === 'iso' ? 'iso' : 'side';
      applyLayout();
      renderAll();
    },
    setSlowMo: function (flag) {
      setSlowMo(flag);
    },
    triggerMove: function (name) {
      setAutoPlay(false);
      triggerBoth(name);
      renderAll();
    },
    getState: function () {
      var tg = worldGood.director.getTelemetry();
      var tb = worldBad.director.getTelemetry();
      return {
        ready: true,
        compare: app.compare,
        view: app.view,
        slowMo: app.slowMo,
        autoPlay: app.autoPlay,
        autoFrame: app.autoFrame,
        formation: FORMATIONS[worldGood.formation].name,
        swordCount: SWORD_COUNT,
        giantScale: +worldGood.hero.giantScale.toFixed(2),
        bossHp: worldGood.boss.hp,
        bossShield: worldGood.boss.shield,
        goodBudgetFrames: tg.budgetUsedFrames,
        badBudgetFrames: tb.budgetUsedFrames,
        goodFlash1s: tg.flashCount1s,
        badFlash1s: tb.flashCount1s,
        wcagPass: tg.wcagPass,
        moveState: Object.assign({}, worldGood.moveState),
      };
    },
  };

  if (!isAutoscene) {
    var acc = 0;
    var lastTs = performance.now();
    function rafLoop(now) {
      var dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      var rate = app.slowMo ? 0.35 : 1.0;
      acc += dt * 60 * rate;
      var stepped = false;
      while (acc >= 1) {
        stepOneLogicFrame();
        acc -= 1;
        stepped = true;
      }
      if (stepped) renderAll();
      root.requestAnimationFrame(rafLoop);
    }
    root.requestAnimationFrame(rafLoop);
  }
})(typeof window !== 'undefined' ? window : globalThis);
