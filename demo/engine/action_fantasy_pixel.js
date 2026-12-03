/**
 * action_fantasy_pixel.js - Monster Hunter Wilds Greatsword 2D Pixel Hit-Feel Lab
 * Pure software 2D pixel rendering via window.PixelActionCore (zero external deps, file:// ready).
 *
 * Features:
 *   - Synchronized Dual-Screen Compare Mode (OFF vs ON) + Single-Screen Big Canvas (320x180 x3)
 *   - Side View & Iso 45° 2.5D Oblique View
 *   - Crimson-Cape Greatsword Hunter (38x44px articulated pixel warrior + 34px jawbone greatsword + unfrozen 5-node Verlet cape)
 *   - Armored Dual-Horned Wyvern/Diablos Boss (70x58px silhouette + twin curved horns + wings + destructible scales + pulsing WOUND + TOPPLE)
 *   - 7 MH Wilds Moves: 3-Hit Heavy Combo, 3-Tier True Charged Slash (360° flip + 11f meat-drag 2/5/8f sparks + wall slam),
 *     Shoulder Tackle (4f super-armor skip), Power Clash (heel-grind slide sparks), Offset Rising Slash (clash starburst + TOPPLE),
 *     Focus Strike (wound lock + 2f+2f+10f triple shred), Tucked Roll (i-frame Bayer ghost)
 *   - 7 Independent Channel Toggles + 5-Phase Live Frame Timeline + 8f Input Buffer (BUFFER/DROP)
 *   - Deterministic window.ACTION_DEMO API for testing & recording
 */
(function (root) {
  'use strict';

  const Core = root.PixelActionCore;
  if (!Core) {
    throw new Error('PixelActionCore must be loaded before action_fantasy_pixel.js');
  }

  const {
    PAL,
    EASE,
    FB,
    Mask,
    VerletPixelCape,
    SquashSpring,
    GhostBar,
    PixelAudio,
    FeedbackDirector,
    bayerPass,
    hexToABGR,
  } = Core;

  // Custom high-contrast MH Volcanic / Bone / Magma accents
  const COL = {
    SKY_TOP: hexToABGR('#0b0c16'),
    SKY_MID: hexToABGR('#181326'),
    SKY_LOW: hexToABGR('#2e1824'),
    HORIZON: hexToABGR('#542420'),
    MTN_FAR: hexToABGR('#1b1628'),
    MTN_NEAR: hexToABGR('#282034'),
    LAVA_DARK: hexToABGR('#9e2b1c'),
    LAVA_MID: hexToABGR('#e85a20'),
    LAVA_HI: hexToABGR('#ffc44d'),
    FLOOR_DARK: hexToABGR('#1e202c'),
    FLOOR_MID: hexToABGR('#303346'),
    FLOOR_HI: hexToABGR('#4b4f68'),
    FLOOR_TRIM: hexToABGR('#686e8c'),
    SHADOW: hexToABGR('#0a0b12'),
    BONE_SH: hexToABGR('#8f7a56'),
    BONE_MID: hexToABGR('#ccb589'),
    BONE_HI: hexToABGR('#f5e7c4'),
    WING_SH: hexToABGR('#381818'),
    WING_MID: hexToABGR('#662924'),
    WING_HI: hexToABGR('#944032'),
    BELLY_MID: hexToABGR('#a8744c'),
    BELLY_HI: hexToABGR('#d9a373'),
  };

  // ---------------------------------------------------------------------------
  // 1. Move Definitions (60fps Frame Data — 5 Phases: Ant / Act / Hit / Fol / Rec)
  // ---------------------------------------------------------------------------
  const MOVES = {
    combo1: {
      id: 'combo1',
      label: '纵斩 · Overhead Slash (1/3)',
      short: 'COMBO 1',
      ant: 15, act: 7, hit: 4, fol: 9, rec: 10,
      dmg: 260, poise: 24, tier: 'medium',
      kbVx: 2.2,
      smear: { rOut: 40, rIn: 24, a0: -2.45, a1: 0.45, pal: [PAL.W, PAL.GOLD_HI, PAL.ORANGE_MID] },
    },
    combo2: {
      id: 'combo2',
      label: '横扫 · Wide Sweep (2/3)',
      short: 'COMBO 2',
      ant: 13, act: 8, hit: 5, fol: 10, rec: 10,
      dmg: 340, poise: 30, tier: 'heavy',
      kbVx: 3.1,
      smear: { rOut: 44, rIn: 25, a0: 0.72, a1: -1.85, pal: [PAL.W, PAL.ORANGE_HI, PAL.RED_HI] },
    },
    combo3: {
      id: 'combo3',
      label: '强蓄力斩 · Strong Charged (3/3)',
      short: 'STRONG CHG',
      ant: 22, act: 8, hit: 7, fol: 13, rec: 12,
      dmg: 540, poise: 46, tier: 'heavy',
      kbVx: 4.5,
      smear: { rOut: 46, rIn: 24, a0: -2.6, a1: 0.55, pal: [PAL.GOLD_WHITE, PAL.GOLD_HI, PAL.RED_HI] },
    },
    tcs: {
      id: 'tcs',
      label: '三段真蓄力斩 · True Charged Slash',
      short: 'TRUE CHARGED',
      ant: 38, act: 9, hit: 11, fol: 16, rec: 14,
      dmg: 1480, poise: 88, tier: 'tcs',
      kbVx: 8.6,
      meatDrag: true,
      smear: { rOut: 52, rIn: 25, a0: -2.95, a1: 0.62, pal: [PAL.W, PAL.RED_HI, PAL.GOLD_HI] },
    },
    tackle: {
      id: 'tackle',
      label: '肩撞铁山靠 · Shoulder Tackle',
      short: 'TACKLE ARMOR',
      ant: 4, act: 10, hit: 5, fol: 8, rec: 9,
      dmg: 220, poise: 42, tier: 'medium',
      kbVx: 3.6,
      superArmor: true,
    },
    clash: {
      id: 'clash',
      label: '角力拼刀 · Power Clash',
      short: 'POWER CLASH',
      ant: 14, act: 34, hit: 8, fol: 14, rec: 12,
      dmg: 680, poise: 65, tier: 'heavy',
      kbVx: 6.8,
      smear: { rOut: 46, rIn: 24, a0: -2.4, a1: 0.55, pal: [PAL.W, PAL.GOLD_HI, PAL.ORANGE_MID] },
    },
    offset: {
      id: 'offset',
      label: '相杀上撩 · Offset Rising Slash',
      short: 'OFFSET SLASH',
      ant: 14, act: 12, hit: 8, fol: 14, rec: 12,
      dmg: 760, poise: 100, tier: 'heavy',
      kbVx: 5.4,
      smear: { rOut: 48, rIn: 24, a0: 1.15, a1: -1.75, pal: [PAL.W, PAL.GOLD_WHITE, PAL.GOLD_MID] },
    },
    focus: {
      id: 'focus',
      label: '集中伤口处决 · Focus Strike',
      short: 'FOCUS STRIKE',
      ant: 12, act: 28, hit: 10, fol: 14, rec: 12,
      dmg: 1240, poise: 74, tier: 'finisher',
      kbVx: 6.4,
      smear: { rOut: 46, rIn: 22, a0: -1.8, a1: 0.85, pal: [PAL.CYAN_GLINT, PAL.RED_HI, PAL.GOLD_HI] },
    },
    roll: {
      id: 'roll',
      label: '收刀翻滚闪避 · Tucked Roll',
      short: 'TUCKED ROLL',
      ant: 3, act: 13, hit: 0, fol: 6, rec: 7,
      dmg: 0, poise: 0, tier: 'light',
      kbVx: 0,
    },
  };

  function moveTotalFrames(m) {
    return m.ant + m.act + m.fol + m.rec;
  }

  // Deterministic 11.8s Auto-Showcase Choreography (708 frames @ 60fps)
  const AUTO_LOOP_FRAMES = 708;
  const AUTO_SCRIPT = [
    { at: 14, move: 'combo1' },
    { at: 58, move: 'combo2' },
    { at: 104, move: 'combo3' },
    { at: 172, move: 'tackle' },
    { at: 218, move: 'tcs' },
    { at: 342, move: 'clash' },
    { at: 448, move: 'offset' },
    { at: 544, move: 'focus' },
    { at: 652, move: 'roll' },
  ];

  // ---------------------------------------------------------------------------
  // 2. Arena Coordinate Projection (Side vs Iso 45°)
  // ---------------------------------------------------------------------------
  function projectPos(wx, wz, view, fbW, fbH) {
    // World logical X in [-110, 110], Z in [-26, 26]
    const cx = fbW * 0.5;
    if (view === 'iso') {
      const groundBase = fbH - 42;
      const sx = cx + wx * 0.94 - wz * 0.42;
      const sy = groundBase + wz * 0.54 + wx * 0.12;
      return { x: sx, y: sy };
    }
    const groundY = fbH - 27;
    return { x: cx + wx, y: groundY + wz * 0.25 };
  }

  // ---------------------------------------------------------------------------
  // 3. Procedural Pixel Art: Volcanic Reef / Ancient Altar Background
  // ---------------------------------------------------------------------------
  function renderArenaBackground(fb, view, realFrame, bgDimFactor, showParticles) {
    const w = fb.w, h = fb.h;
    const horY = view === 'iso' ? Math.floor(h * 0.44) : Math.floor(h * 0.54);

    // 1. Dithered Volcanic Twilight Sky + Magma Chasm Backdrop (Zero flat mid-band!)
    const floorTopY = view === 'iso' ? h - 72 : h - 27;
    for (let y = 0; y < h; y++) {
      const row = y * w;
      let colA = COL.SKY_TOP, colB = COL.SKY_MID, blend = 0;
      if (y < horY * 0.44) {
        colA = COL.SKY_TOP; colB = COL.SKY_MID;
        blend = y / Math.max(1, horY * 0.44);
      } else if (y < horY * 0.80) {
        colA = COL.SKY_MID; colB = COL.SKY_LOW;
        blend = (y - horY * 0.44) / Math.max(1, horY * 0.36);
      } else if (y < horY + 10) {
        colA = COL.SKY_LOW; colB = COL.HORIZON;
        blend = (y - horY * 0.80) / Math.max(1, horY * 0.20 + 10);
      } else if (y < floorTopY) {
        // Volcanic chasm haze glowing softly downward toward magma bed
        const chU = (y - (horY + 10)) / Math.max(1, floorTopY - (horY + 10));
        colA = COL.MTN_NEAR; colB = chU > 0.55 ? COL.HORIZON : COL.SKY_LOW;
        blend = chU > 0.55 ? (chU - 0.55) / 0.45 * 0.65 : chU * 0.45;
      } else {
        colA = COL.FLOOR_DARK; colB = COL.FLOOR_DARK; blend = 0;
      }
      for (let x = 0; x < w; x++) {
        fb.u32[row + x] = (blend > 0 && bayerPass(x, y, blend)) ? colB : colA;
      }
    }

    // 2. Glowing Volcanic Caldera Moon/Glow & Parallax Jagged Peaks
    const glowX = Math.floor(w * 0.52);
    const glowY = horY - 12;
    fb.ditherDisc(glowX, glowY, 36, COL.LAVA_DARK, 0.34);
    fb.ditherDisc(glowX, glowY, 20, COL.LAVA_MID, 0.26);

    // Far jagged mountain ridge
    const farPts = [[0, horY + 8]];
    const peaks = [
      [0.0, 14], [0.10, 32], [0.19, 20], [0.31, 40], [0.43, 18],
      [0.54, 46], [0.64, 24], [0.76, 38], [0.87, 22], [1.0, 30],
    ];
    for (let i = 0; i < peaks.length; i++) {
      farPts.push([Math.round(peaks[i][0] * w), horY - peaks[i][1]]);
    }
    farPts.push([w, horY + 8]);
    fb.poly(farPts, COL.MTN_FAR);

    // Magma caldera vein running down the center volcano
    const volcX = Math.round(w * 0.54);
    const volcTopY = horY - 46;
    fb.line(volcX - 1, volcTopY + 2, volcX - 5, horY - 6, COL.LAVA_MID, 1);
    fb.line(volcX + 1, volcTopY + 3, volcX + 4, horY - 10, COL.LAVA_DARK, 1);
    if ((realFrame % 16) < 9) {
      fb.px(volcX, volcTopY + 1, COL.LAVA_HI);
      fb.px(volcX - 2, volcTopY + 7, COL.LAVA_HI);
    }

    // Near basalt crags silhouette + Distant Ruined Altar Parapet Wall & Glowing Lava Moat
    const nearPts = [[0, horY + 14]];
    const nearPeaks = [
      [0.0, 10], [0.14, 22], [0.25, 11], [0.39, 19],
      [0.62, 16], [0.78, 25], [0.91, 14], [1.0, 20],
    ];
    for (let i = 0; i < nearPeaks.length; i++) {
      nearPts.push([Math.round(nearPeaks[i][0] * w), horY - nearPeaks[i][1] + 5]);
    }
    nearPts.push([w, horY + 14]);
    fb.poly(nearPts, COL.MTN_NEAR);

    // Mid-ground ruined stone colonnade / battlement ridge bridging mountains & altar floor
    if (view === 'side') {
      const wallY = floorTopY - 14;
      // Glowing lava river strip shimmering behind the low parapet
      fb.ditherRect(0, wallY - 5, w, 7, COL.LAVA_DARK, 0.55);
      for (let lx = 24; lx < w - 24; lx += 38) {
        const shift = ((realFrame >> 2) + lx) % 14;
        fb.hline(lx + shift, wallY - 2, 10, COL.LAVA_MID);
      }
      // Low carved stone parapet wall with battlements & ancient broken columns
      fb.rect(0, wallY, w, 14, PAL.STONE_SH);
      fb.hline(0, wallY, w, PAL.STONE_MID);
      for (let bx = 28; bx < w - 34; bx += 22) {
        fb.rect(bx, wallY - 4, 10, 5, PAL.STONE_SH);
        fb.hline(bx, wallY - 4, 10, PAL.STONE_MID);
        fb.vline(bx, wallY, 14, PAL.K);
      }
      // Two distant background obelisk silhouettes framing the duel
      const obX1 = Math.floor(w * 0.28), obX2 = Math.floor(w * 0.72);
      fb.rect(obX1, wallY - 22, 9, 22, COL.MTN_NEAR);
      fb.rect(obX2, wallY - 26, 9, 26, COL.MTN_NEAR);
      fb.hline(obX1, wallY - 22, 9, PAL.STONE_SH);
      fb.hline(obX2, wallY - 26, 9, PAL.STONE_SH);
    }

    // 3. Ruined Altar Monolith Pillars + Flickering Braziers (Wall Slam Anchors!)
    const leftPilX = 12;
    const rightPilX = w - 28;
    const pilTop = horY - 28;
    const pilH = (view === 'iso' ? h - 42 : h - 27) - pilTop;

    function drawPillar(px, flip) {
      fb.rect(px, pilTop, 16, pilH, PAL.STONE_MID);
      fb.rect(px + (flip ? 11 : 0), pilTop, 5, pilH, PAL.STONE_SH);
      fb.rect(px + (flip ? 2 : 11), pilTop + 2, 3, pilH - 4, PAL.STONE_HI);
      fb.box(px, pilTop, 16, pilH, PAL.K, 1);
      // Carved capital & horizontal block seams
      fb.rect(px - 2, pilTop - 3, 20, 5, PAL.STONE_HI);
      fb.box(px - 2, pilTop - 3, 20, 5, PAL.K, 1);
      for (let sy = pilTop + 12; sy < pilTop + pilH - 4; sy += 13) {
        fb.hline(px + 1, sy, 14, PAL.K);
        fb.hline(px + 1, sy + 1, 14, PAL.STONE_HI);
      }
      // Glowing rune sigil
      const ry = pilTop + 18;
      fb.rect(px + 6, ry, 4, 6, COL.LAVA_DARK);
      fb.rect(px + 7, ry + 1, 2, 4, (realFrame & 8) ? COL.LAVA_HI : COL.LAVA_MID);
      // Brazier fire bowl on top
      const bx = px + 8;
      const by = pilTop - 5;
      const flick = Math.sin(realFrame * 0.25 + px) * 1.5;
      fb.ditherDisc(bx, by - 4, 10 + flick * 0.5, COL.LAVA_MID, 0.22);
      fb.tri(bx - 5, by + 1, bx + 5, by + 1, bx + flick * 0.6, by - 9 - flick * 0.5, COL.LAVA_MID);
      fb.tri(bx - 3, by + 1, bx + 3, by + 1, bx - flick * 0.4, by - 6, COL.LAVA_HI);
      fb.px(bx, by - 2, PAL.W);
    }
    drawPillar(leftPilX, false);
    drawPillar(rightPilX, true);

    // 4. Floor Geometry: Side Basalt Altar vs Iso 45° Oblique Stone Slab
    if (view === 'iso') {
      const cx = Math.floor(w * 0.5);
      const cy = h - 42;
      const rx = Math.floor(w * 0.46);
      const ry = 32;
      // Glowing magma chasm rim beneath altar
      fb.ditherEllipse(cx, cy + 7, rx + 10, ry + 8, COL.LAVA_DARK, 0.55);
      fb.ditherEllipse(cx, cy + 6, rx + 5, ry + 4, COL.LAVA_MID, 0.42);
      // 3D extruded altar slab cliff side
      fb.ellipse(cx, cy + 7, rx, ry, PAL.STONE_SH, true);
      fb.ellipse(cx, cy, rx, ry, COL.FLOOR_MID, true);
      fb.ellipse(cx, cy, rx, ry, PAL.K, false);
      fb.ellipse(cx, cy, rx - 1, ry - 1, COL.FLOOR_TRIM, false);
      // Isometric carved stone tile lines
      for (let i = -3; i <= 3; i++) {
        const off = i * 26;
        fb.line(cx + off - 42, cy - 16, cx + off + 42, cy + 16, COL.FLOOR_DARK, 1);
        fb.line(cx + off - 42, cy + 16, cx + off + 42, cy - 16, COL.FLOOR_DARK, 1);
      }
      // Re-trim outer ellipse edge cleanly
      fb.ellipse(cx, cy, rx - 2, ry - 2, COL.FLOOR_HI, false);
      // Central altar ring
      fb.ring(cx, cy, 46, 1, COL.FLOOR_TRIM, 0.46);
      fb.ring(cx, cy, 24, 1, COL.LAVA_DARK, 0.46);
    } else {
      const floorY = h - 27;
      // Top bevel highlight strip + lava crack glow underneath
      fb.rect(0, floorY, w, h - floorY, COL.FLOOR_MID);
      fb.hline(0, floorY - 1, w, PAL.K);
      fb.hline(0, floorY, w, COL.FLOOR_TRIM);
      fb.hline(0, floorY + 1, w, COL.FLOOR_HI);
      // Stone slab blocks with perspective joints
      const slabW = 32;
      for (let sx = 0; sx < w; sx += slabW) {
        fb.vline(sx, floorY, 13, COL.FLOOR_DARK);
        fb.vline(sx + 1, floorY + 1, 11, COL.FLOOR_HI);
        // Subtle glowing volcanic crack
        if ((sx / slabW) % 3 === 1) {
          fb.line(sx + 8, floorY + 6, sx + 20, floorY + 11, COL.LAVA_DARK, 1);
          fb.px(sx + 14, floorY + 8, COL.LAVA_MID);
        }
      }
      fb.hline(0, floorY + 13, w, COL.FLOOR_DARK);
      fb.hline(0, floorY + 14, w, COL.FLOOR_HI);
      for (let sx = 16; sx < w; sx += slabW) {
        fb.vline(sx, floorY + 14, h - (floorY + 14), COL.FLOOR_DARK);
      }
      // Subtle floor dither depth at bottom
      fb.ditherRect(0, h - 8, w, 8, COL.SHADOW, 0.55);
    }

    // 5. Drifting Volcanic Embers (Ambient Life)
    if (showParticles) {
      for (let i = 0; i < 14; i++) {
        const seed = i * 97.3;
        const ex = ((seed * 3.1 + realFrame * (0.28 + (i % 3) * 0.12)) % w + w) % w;
        const ey = ((h - 24 - ((realFrame * (0.35 + (i % 4) * 0.1) + seed * 2.1) % (h - 28))) + h) % h;
        const col = (i % 3 === 0) ? COL.LAVA_HI : COL.LAVA_MID;
        fb.px(ex, ey, col);
        if ((i & 3) === 0 && ((realFrame + i) & 4)) fb.px(ex + 1, ey, PAL.W);
      }
    }

    // 6. Channel 2: Background Dimming (45%) during heavy / TCS / Focus impact!
    if (bgDimFactor < 0.99) {
      fb.dimBg(bgDimFactor);
    }
  }

  // ---------------------------------------------------------------------------
  // 4. Procedural Pixel Art: Crimson-Cape Greatsword Hunter (38x44px + 34px Blade)
  // ---------------------------------------------------------------------------
  const GREATSWORD_PAL = {
    type: 'greatsword',
    grip: PAL.LEATHER_MID,
    gripHi: PAL.LEATHER_HI,
    guard: PAL.GOLD_MID,
    bladeSh: PAL.STEEL_SH,
    bladeMid: PAL.STEEL_MID,
    bladeHi: COL.BONE_MID,
    edge: PAL.W,
  };

  function drawHunterToMask(mask, hState, cape, view, realFrame, enableParticles) {
    mask.clear();
    const cx = 52;
    const footY = 74;
    const dir = 1; // Mask is always drawn facing right; flipX handles left-facing if ever needed
    const p = hState.pose;

    // 1. Unfrozen 5-node Verlet Crimson Mantle Cape (sleek heroic drape with ragged twin tail tips!)
    if (cape && enableParticles) {
      cape.drawToMask(mask, 0, 0, 3.0, 6.2, PAL.RED_MID, PAL.RED_HI, PAL.RED_SH, dir);
      // Tattered twin swallowtail hem at last cape node for crisp anime/MH cloth readability
      const lx = cape.x[cape.count - 1];
      const ly = cape.y[cape.count - 1];
      const px = cape.x[cape.count - 2];
      const py = cape.y[cape.count - 2];
      const dx = lx - px, dy = ly - py;
      mask.tri(lx, ly - 2, lx + dx * 0.75 - 2, ly + dy * 0.75 - 3, lx - 1, ly + 1, PAL.RED_HI);
      mask.tri(lx, ly + 1, lx + dx * 0.7 - 1, ly + dy * 0.7 + 4, lx + 1, ly + 3, PAL.RED_SH);
    } else if (cape) {
      // Static stiff cape when particles/cape channel is OFF
      mask.poly([
        [cx - 4, footY - 28],
        [cx - 12, footY - 8],
        [cx - 5, footY - 6],
        [cx - 1, footY - 24],
      ], PAL.RED_MID);
    }

    // Special Pose: Tucked Roll Somersault
    if (hState.moveId === 'roll' && hState.phase === 'act') {
      const spin = hState.phaseFrac * Math.PI * 2;
      const rollY = footY - 12 - Math.sin(hState.phaseFrac * Math.PI) * 5;
      // Compact tucked armored ball with spinning steel plates & red scarf wrap
      mask.ellipse(cx, rollY, 10, 9, PAL.STEEL_MID, PAL.STEEL_HI, PAL.STEEL_SH, dir);
      mask.ellipse(cx + Math.cos(spin) * 4, rollY + Math.sin(spin) * 3, 5, 4, PAL.RED_MID, PAL.RED_HI, PAL.RED_SH, dir);
      mask.ellipse(cx - Math.cos(spin) * 4, rollY - Math.sin(spin) * 3, 4.5, 4, PAL.GOLD_MID, PAL.GOLD_HI, PAL.GOLD_SH, dir);
      // Sheathed greatsword strapped diagonally across rolling back
      mask.drawPixelBlade(cx - Math.cos(spin) * 3, rollY - Math.sin(spin) * 3, spin + 0.6, 24, 5.2, GREATSWORD_PAL, 0);
      mask.outline(PAL.K);
      if (hState.showRim) mask.rimOutline(PAL.CYAN_HI, 'all', dir);
      return;
    }

    // Special Pose: TCS 360° Aerial Somersault right before slam!
    const flipAngle = p.bodyFlip || 0;
    const pivotX = cx + p.bodyOffX;
    const pivotY = footY - 20 + p.bodyOffY;
    const cosF = Math.cos(flipAngle);
    const sinF = Math.sin(flipAngle);
    function rot(lx, ly) {
      if (Math.abs(flipAngle) < 0.01) return [pivotX + lx, pivotY + ly];
      return [
        pivotX + lx * cosF - ly * sinF,
        pivotY + lx * sinF + ly * cosF,
      ];
    }

    // Joint coordinates in body-local space relative to pelvis/torso center
    const hip = rot(p.leanX * 0.3, 4 + p.crouch);
    const chest = rot(p.leanX, -7 + p.crouch);
    const shoulderF = rot(p.leanX + 3, -10 + p.crouch);
    const shoulderB = rot(p.leanX - 3, -10 + p.crouch);
    const head = rot(p.leanX + 1.5, -17.5 + p.crouch);

    const footB = rot(-7 + p.strideB, 19);
    const kneeB = rot(-4 + p.strideB * 0.5, 11 + p.crouch * 0.4);
    const footF = rot(7 + p.strideF, 19);
    const kneeF = rot(5 + p.strideF * 0.5, 11 + p.crouch * 0.4);

    // 2. Back Leg (Thigh + Greave + Boot)
    mask.capsule(hip[0] - 2, hip[1], kneeB[0], kneeB[1], 3.1, PAL.SLATE_DARK, PAL.SLATE, PAL.INK_DEEP, dir);
    mask.capsule(kneeB[0], kneeB[1], footB[0], footB[1], 2.9, PAL.STEEL_SH, PAL.STEEL_MID, PAL.INK_DEEP, dir);
    mask.ellipse(footB[0] + 1.5, footB[1], 4.0, 2.2, PAL.LEATHER_SH, PAL.LEATHER_MID, PAL.K, dir);

    // 3. Back Arm & Back Pauldron
    const hand = rot(p.handX, p.handY + p.crouch * 0.6);
    const elbowB = [(shoulderB[0] + hand[0]) * 0.5 - 2, (shoulderB[1] + hand[1]) * 0.5 + 2];
    mask.capsule(shoulderB[0], shoulderB[1], elbowB[0], elbowB[1], 2.6, PAL.STEEL_SH, PAL.STEEL_MID, PAL.INK_DEEP, dir);
    mask.capsule(elbowB[0], elbowB[1], hand[0], hand[1], 2.4, PAL.STEEL_SH, PAL.STEEL_MID, PAL.INK_DEEP, dir);

    // 4. Front Leg (Thigh + Armored Greave + Spiked Knee + Boot)
    mask.capsule(hip[0] + 2, hip[1], kneeF[0], kneeF[1], 3.3, PAL.SLATE, PAL.SLATE_HI, PAL.SLATE_DARK, dir);
    mask.capsule(kneeF[0], kneeF[1], footF[0], footF[1], 3.1, PAL.STEEL_MID, PAL.STEEL_HI, PAL.STEEL_SH, dir);
    mask.ellipse(kneeF[0] + 1, kneeF[1], 2.6, 2.2, PAL.GOLD_MID, PAL.GOLD_HI, PAL.GOLD_SH, dir);
    mask.ellipse(footF[0] + 2, footF[1], 4.4, 2.4, PAL.STEEL_SH, PAL.STEEL_MID, PAL.K, dir);

    // 5. Torso Breastplate + Crimson Waist Tasset + Belt
    mask.ellipse(hip[0], hip[1] + 2, 5.8, 3.6, PAL.RED_MID, PAL.RED_HI, PAL.RED_SH, dir);
    mask.capsule(hip[0], hip[1], chest[0], chest[1], 6.0, PAL.STEEL_MID, PAL.STEEL_HI, PAL.STEEL_SH, dir);
    // Gold breast crest trim & belt buckle
    mask.capsule(chest[0] - 2, chest[1] - 2, chest[0] + 4, chest[1] + 2, 1.5, PAL.GOLD_MID, PAL.GOLD_HI, PAL.GOLD_SH, dir);
    mask.rect(hip[0] - 5, hip[1] - 1, 10, 2, PAL.LEATHER_MID);
    mask.rect(hip[0], hip[1] - 1, 3, 2, PAL.GOLD_HI);

    // 6. Horned Knight Greathelm + Crimson Crest Plume + Visor Glint
    mask.ellipse(head[0], head[1], 5.6, 5.5, PAL.STEEL_MID, PAL.STEEL_HI, PAL.STEEL_SH, dir);
    // Dark T-visor slit with bright eye glint
    mask.rect(head[0] + 1, head[1] - 1, 4, 2, PAL.K);
    mask.px(head[0] + 3, head[1] - 1, hState.chargeLevel >= 2 ? PAL.GOLD_HI : PAL.CYAN_HI);
    // Twin swept ivory-gold helmet horns
    mask.capsule(head[0] - 1, head[1] - 4, head[0] - 6, head[1] - 10, 1.4, COL.BONE_MID, COL.BONE_HI, COL.BONE_SH, dir);
    mask.capsule(head[0] + 2, head[1] - 4, head[0] + 6, head[1] - 10, 1.5, COL.BONE_MID, COL.BONE_HI, COL.BONE_SH, dir);
    // Crimson helm crest plume
    mask.capsule(head[0] - 2, head[1] - 5, head[0] - 8, head[1] - 3, 2.0, PAL.RED_MID, PAL.RED_HI, PAL.RED_SH, dir);

    // 7. Massive 34px Jagged Jawbone Greatsword (drawn before front gauntlet so hand grips hilt cleanly!)
    const bladeAng = p.bladeAngle + flipAngle;
    const bladeTip = mask.drawPixelBlade(hand[0], hand[1], bladeAng, 34, 6.4, GREATSWORD_PAL, hState.chargeGlow);

    // 8. Front Heavy Layered Pauldron + Front Gauntleted Arm
    const elbowF = [(shoulderF[0] + hand[0]) * 0.5 + 1.5, (shoulderF[1] + hand[1]) * 0.5 + 2.5];
    mask.capsule(shoulderF[0], shoulderF[1], elbowF[0], elbowF[1], 2.9, PAL.STEEL_MID, PAL.STEEL_HI, PAL.STEEL_SH, dir);
    mask.capsule(elbowF[0], elbowF[1], hand[0], hand[1], 2.6, PAL.STEEL_MID, PAL.STEEL_HI, PAL.STEEL_SH, dir);
    // Oversized MH Hunter shoulder pauldron (shines bright gold during Shoulder Tackle!)
    const isTackle = hState.moveId === 'tackle' && (hState.phase === 'act' || hState.phase === 'ant');
    mask.ellipse(
      shoulderF[0] + (isTackle ? 2 : 0),
      shoulderF[1] - 1,
      isTackle ? 6.2 : 5.0,
      isTackle ? 5.2 : 4.2,
      isTackle ? PAL.GOLD_MID : PAL.STEEL_HI,
      isTackle ? PAL.GOLD_WHITE : PAL.STEEL_GLINT,
      isTackle ? PAL.GOLD_SH : PAL.STEEL_SH,
      dir
    );
    // Gauntlet grip fist
    mask.ellipse(hand[0], hand[1], 2.5, 2.5, PAL.LEATHER_HI, PAL.GOLD_HI, PAL.LEATHER_SH, dir);

    // 9. Crisp 1px Pure Black Pixel Outline
    mask.outline(PAL.K);

    // 10. Optional Rim Outline (Super-Armor Gold / Charge Tier 2 Gold / Charge Tier 3 Crimson / Focus Cyan)
    if (hState.showRim) {
      if (isTackle) {
        mask.rimOutline(PAL.GOLD_HI, 'front', dir);
      } else if (hState.chargeLevel >= 3) {
        mask.rimOutline((realFrame & 2) ? PAL.RED_HI : PAL.GOLD_HI, 'all', dir);
      } else if (hState.chargeLevel === 2) {
        mask.rimOutline(PAL.GOLD_HI, 'top', dir);
      } else if (hState.moveId === 'focus' && hState.phase !== 'rec') {
        mask.rimOutline(PAL.CYAN_HI, 'front', dir);
      }
    }

    return bladeTip;
  }

  // ---------------------------------------------------------------------------
  // 5. Procedural Pixel Art: Armored Dual-Horned Wyvern / Diablos Boss (70x58px)
  // ---------------------------------------------------------------------------
  function drawBossToMask(mask, bState, realFrame, showRim) {
    mask.clear();
    const cx = 66;
    const footY = 88;
    const dir = -1; // Boss faces left toward hunter!
    const breath = Math.sin(realFrame * 0.08) * 1.4;
    const isTopple = bState.state === 'topple';
    const isTelegraph = bState.state === 'telegraph';
    const isSlam = bState.state === 'slam' || bState.state === 'clash';
    const isCharge = bState.state === 'charge';

    // Toppled sideways thrashing pose (knocked over by Offset Rising Slash!)
    if (isTopple) {
      const thrash = Math.sin(realFrame * 0.35) * 2.5;
      // Fallen massive torso on ground
      mask.ellipse(cx + 2, footY - 12, 27, 13, PAL.HIDE_MID, PAL.HIDE_HI, PAL.HIDE_SH, dir);
      mask.ellipse(cx + 2, footY - 8, 22, 7, COL.BELLY_MID, COL.BELLY_HI, PAL.HIDE_SH, dir);
      // Flopped back wing
      mask.tri(cx + 4, footY - 18, cx + 26, footY - 30 + thrash, cx + 20, footY - 10, COL.WING_MID);
      mask.capsule(cx + 4, footY - 18, cx + 26, footY - 30 + thrash, 2.0, PAL.HIDE_HI, COL.BONE_MID, PAL.HIDE_SH, dir);
      // Thrashing kicked-up hind legs
      mask.capsule(cx + 8, footY - 15, cx + 14 + thrash, footY - 28, 4.2, PAL.HIDE_MID, PAL.HIDE_HI, PAL.HIDE_SH, dir);
      mask.capsule(cx - 4, footY - 15, cx - 2 - thrash, footY - 26, 3.8, PAL.HIDE_SH, PAL.HIDE_MID, PAL.K, dir);
      // Heavy spiked tail splayed right
      mask.capsule(cx + 22, footY - 10, cx + 44, footY - 12 - thrash * 0.5, 4.0, PAL.HIDE_MID, PAL.HIDE_HI, PAL.HIDE_SH, dir);
      mask.ellipse(cx + 46, footY - 13 - thrash * 0.5, 6.2, 4.8, COL.BONE_MID, COL.BONE_HI, COL.BONE_SH, dir);
      // Fallen horned skull facing left-upward
      const hx = cx - 24;
      const hy = footY - 15 + thrash * 0.4;
      mask.ellipse(hx, hy, 11, 8.5, PAL.HIDE_MID, PAL.HIDE_HI, PAL.HIDE_SH, dir);
      mask.capsule(hx - 4, hy - 3, hx - 18, hy - 14, 2.6, COL.BONE_MID, COL.BONE_HI, COL.BONE_SH, dir);
      mask.capsule(hx - 2, hy + 2, hx - 16, hy - 6, 2.4, COL.BONE_MID, COL.BONE_HI, COL.BONE_SH, dir);
      // Dizzy X eye
      mask.px(hx - 5, hy - 2, PAL.GOLD_HI);
      mask.px(hx - 3, hy, PAL.GOLD_HI);
      mask.px(hx - 5, hy, PAL.GOLD_HI);
      mask.px(hx - 3, hy - 2, PAL.GOLD_HI);
      // Pulsing Crimson WOUND clearly exposed on top flank!
      const wPulse = (realFrame % 18) < 9;
      mask.ellipse(cx - 4, footY - 18, 5.5, 4.0, PAL.RED_MID, PAL.RED_HI, PAL.RED_SH, dir);
      mask.ellipse(cx - 4, footY - 18, wPulse ? 3.2 : 2.2, 2.2, PAL.RED_HI, PAL.GOLD_WHITE, PAL.RED_MID, dir);
      mask.outline(PAL.K);
      return { woundX: -4, woundY: -18, headX: -24, headY: -15 };
    }

    // Upright / Rearing / Charging Wyvern Joint Offsets
    const rearLift = isTelegraph ? -11 : isSlam ? 5 : isCharge ? 4 : 0;
    const headShiftX = isTelegraph ? 5 : isSlam ? -10 : isCharge ? -10 : 0;
    const tailWag = Math.sin(realFrame * 0.14) * 4.5;

    const pelvisX = cx + 10;
    const pelvisY = footY - 24 + breath * 0.5;
    const chestX = cx - 8 + headShiftX * 0.35;
    const chestY = footY - 30 + rearLift * 0.6 + breath;
    const neckX = cx - 20 + headShiftX * 0.7;
    const neckY = footY - 36 + rearLift + breath;
    const headX = cx - 30 + headShiftX;
    const headY = footY - 34 + rearLift * 1.15 + breath;

    // 1. Far Wing (darkened behind torso for depth!)
    const wingFlap = isTelegraph ? -14 : isSlam ? 4 : Math.sin(realFrame * 0.1) * 3;
    mask.tri(chestX + 2, chestY - 5, chestX + 26, chestY - 30 + wingFlap, chestX + 34, chestY - 6 + wingFlap * 0.4, COL.WING_SH);
    mask.capsule(chestX + 2, chestY - 5, chestX + 26, chestY - 30 + wingFlap, 2.2, PAL.HIDE_SH, PAL.HIDE_MID, PAL.K, dir);

    // 2. Sweeping Heavy Armored Tail + Bone Mace Club
    const tMidX = pelvisX + 20;
    const tMidY = pelvisY - 3 + tailWag * 0.5;
    const tTipX = pelvisX + 38;
    const tTipY = pelvisY - 11 + tailWag;
    mask.capsule(pelvisX + 4, pelvisY, tMidX, tMidY, 6.2, PAL.HIDE_MID, PAL.HIDE_HI, PAL.HIDE_SH, dir);
    mask.capsule(tMidX, tMidY, tTipX, tTipY, 4.2, PAL.HIDE_MID, PAL.HIDE_HI, PAL.HIDE_SH, dir);
    // Iconic Diablos horned tail mace!
    mask.ellipse(tTipX + 2, tTipY, 6.4, 5.2, COL.BONE_MID, COL.BONE_HI, COL.BONE_SH, dir);
    mask.tri(tTipX + 4, tTipY - 4, tTipX + 11, tTipY - 8, tTipX + 6, tTipY, COL.BONE_HI);
    mask.tri(tTipX + 4, tTipY + 4, tTipX + 11, tTipY + 7, tTipX + 6, tTipY, COL.BONE_MID);

    // 3. Far Hind Leg (depth-darkened)
    mask.capsule(pelvisX - 3, pelvisY + 2, pelvisX - 9, footY - 10, 5.0, PAL.HIDE_SH, PAL.HIDE_MID, PAL.K, dir);
    mask.capsule(pelvisX - 9, footY - 10, pelvisX - 6, footY - 2, 4.0, PAL.HIDE_SH, PAL.HIDE_MID, PAL.K, dir);
    mask.ellipse(pelvisX - 10, footY - 1, 5.2, 2.4, COL.BONE_SH, COL.BONE_MID, PAL.K, dir);

    // 4. Massive Muscular Body, Striped Belly Scales & Tucked Forelimb Claws
    mask.capsule(pelvisX, pelvisY, chestX, chestY, 13.5, PAL.HIDE_MID, PAL.HIDE_HI, PAL.HIDE_SH, dir);
    mask.ellipse(cx - 1, (pelvisY + chestY) * 0.5 + 7, 15, 6.2, COL.BELLY_MID, COL.BELLY_HI, PAL.HIDE_SH, dir);
    // Crisp dark rib-scale segmentation across belly
    for (let sx = -10; sx <= 8; sx += 5) {
      mask.capsule(cx + sx, (pelvisY + chestY) * 0.5 + 4, cx + sx + 2, (pelvisY + chestY) * 0.5 + 10, 0.7, PAL.HIDE_SH, PAL.HIDE_SH, PAL.K, dir);
    }
    // Muscular armored forelimb claw braced below chest
    mask.capsule(chestX - 2, chestY + 8, chestX - 11, chestY + 16, 2.7, PAL.HIDE_MID, PAL.HIDE_HI, PAL.HIDE_SH, dir);
    mask.tri(chestX - 11, chestY + 16, chestX - 16, chestY + 18, chestX - 10, chestY + 13, COL.BONE_HI);

    // 5. Destructible Dorsal Armor Plates along Back Spine
    const plateCount = bState.armorBroken ? 2 : 4;
    for (let i = 0; i < plateCount; i++) {
      const u = i / 3;
      const px = chestX + 3 + u * (pelvisX - chestX);
      const py = chestY - 12 + u * (pelvisY - chestY) - 2;
      mask.tri(px - 4, py + 4, px + 4, py + 4, px + 2, py - 5, PAL.STONE_HI);
      mask.tri(px - 2, py + 4, px + 3, py + 4, px + 2, py - 3, COL.BONE_MID);
    }

    // 6. Near Wing (Foreground dramatic silhouette!)
    const nwTipX = chestX + 24;
    const nwTipY = chestY - 26 + wingFlap;
    const nwEdgeX = chestX + 36;
    const nwEdgeY = chestY - 4 + wingFlap * 0.5;
    mask.poly([
      [chestX + 2, chestY - 3],
      [nwTipX, nwTipY],
      [nwEdgeX, nwEdgeY],
      [chestX + 18, chestY + 2],
    ], COL.WING_MID);
    // Wing webbing ribs + bone spar
    mask.capsule(chestX + 2, chestY - 3, nwTipX, nwTipY, 2.6, PAL.HIDE_MID, PAL.HIDE_HI, PAL.HIDE_SH, dir);
    mask.capsule(nwTipX, nwTipY, nwEdgeX, nwEdgeY, 1.8, COL.BONE_MID, COL.BONE_HI, COL.BONE_SH, dir);
    mask.capsule(chestX + 12, chestY - 12, chestX + 26, chestY - 3, 0.9, COL.WING_HI, COL.WING_HI, COL.WING_SH, dir);
    mask.capsule(chestX + 16, chestY - 18, nwEdgeX - 4, nwEdgeY - 2, 0.9, COL.WING_HI, COL.WING_HI, COL.WING_SH, dir);

    // 7. Near Muscular Hind Leg + Taloned Foot
    const kneeX = pelvisX + 5;
    const kneeY = footY - 12;
    const ankleX = pelvisX + 10;
    const ankleY = footY - 3;
    mask.capsule(pelvisX + 2, pelvisY + 2, kneeX, kneeY, 6.2, PAL.HIDE_MID, PAL.HIDE_HI, PAL.HIDE_SH, dir);
    mask.capsule(kneeX, kneeY, ankleX, ankleY, 4.6, PAL.HIDE_MID, PAL.HIDE_HI, PAL.HIDE_SH, dir);
    mask.ellipse(ankleX - 2, footY - 1, 6.5, 3.0, PAL.HIDE_MID, PAL.HIDE_HI, PAL.HIDE_SH, dir);
    // Ivory talons
    mask.tri(ankleX - 7, footY, ankleX - 11, footY, ankleX - 7, footY - 4, COL.BONE_HI);
    mask.tri(ankleX - 3, footY, ankleX - 6, footY + 1, ankleX - 3, footY - 3, COL.BONE_MID);

    // 8. Armored Frill Collar, Roaring Skull & Iconic Twin Sweeping Horns!
    mask.capsule(chestX - 3, chestY - 2, neckX, neckY, 9.5, PAL.HIDE_MID, PAL.HIDE_HI, PAL.HIDE_SH, dir);
    // Broad Diablos head crest frill with bone studs
    mask.ellipse(neckX + 2, neckY - 7, 8.5, 11.5, PAL.HIDE_SH, PAL.HIDE_MID, PAL.K, dir);
    mask.ellipse(neckX + 4, neckY - 14, 2.2, 2.2, COL.BONE_HI, PAL.W, COL.BONE_SH, dir);
    mask.ellipse(neckX + 7, neckY - 8, 2.2, 2.2, COL.BONE_HI, PAL.W, COL.BONE_SH, dir);

    // Heavy armored snout & jaw
    const jawOpen = (isTelegraph || isSlam) ? 5 : 1.5;
    mask.ellipse(headX, headY - 2, 11.5, 7.5, PAL.HIDE_MID, PAL.HIDE_HI, PAL.HIDE_SH, dir);
    mask.capsule(headX + 2, headY + 3, headX - 11, headY + 4 + jawOpen, 3.6, PAL.HIDE_SH, PAL.HIDE_MID, PAL.K, dir);
    // Roaring crimson mouth interior + ivory fangs
    if (jawOpen > 2.5) {
      mask.tri(headX - 2, headY + 2, headX - 11, headY + 1, headX - 10, headY + 4 + jawOpen, PAL.RED_SH);
      mask.px(headX - 8, headY + 2, PAL.W);
      mask.px(headX - 5, headY + 2, PAL.W);
      mask.px(headX - 9, headY + 4 + jawOpen - 1, PAL.W);
    }

    // Fierce Glowing Eye with Angry Armored Brow Ridge
    const eyeCol = isTelegraph ? PAL.RED_HI : PAL.GOLD_HI;
    mask.capsule(headX - 2, headY - 6, headX - 8, headY - 4, 1.3, PAL.HIDE_SH, PAL.HIDE_MID, PAL.K, dir);
    mask.rect(headX - 7, headY - 4, 4, 2, PAL.K);
    mask.px(headX - 6, headY - 4, eyeCol);
    mask.px(headX - 5, headY - 4, PAL.W);
    if (isTelegraph) {
      // Glowing red telegraph glint at horn tips & eye!
      mask.px(headX - 7, headY - 4, PAL.RED_HI);
      mask.px(headX - 26, headY - 16, PAL.RED_HI);
    }

    // TWIN MASSIVE CURVED HORNS (Sweeping forward & upward!)
    // Back horn
    mask.capsule(headX - 2, headY - 8, headX - 15, headY - 14, 3.0, COL.BONE_SH, COL.BONE_MID, PAL.K, dir);
    mask.capsule(headX - 15, headY - 14, headX - 24, headY - 22, 2.0, COL.BONE_MID, COL.BONE_HI, COL.BONE_SH, dir);
    // Front horn (bright hero silhouette!)
    mask.capsule(headX - 1, headY - 5, headX - 16, headY - 9, 3.6, COL.BONE_MID, COL.BONE_HI, COL.BONE_SH, dir);
    mask.capsule(headX - 16, headY - 9, headX - 27, headY - 16, 2.3, COL.BONE_HI, PAL.W, COL.BONE_MID, dir);
    // Nose horn spike
    mask.tri(headX - 10, headY - 5, headX - 15, headY - 10, headX - 6, headY - 6, COL.BONE_HI);

    // 9. Pulsing Crimson WOUND Weakspot on Flank / Shoulder
    const woundRelX = chestX - cx - 2;
    const woundRelY = chestY - footY + 2;
    if (bState.woundActive) {
      const wPulse = Math.sin(realFrame * 0.28) > 0;
      mask.ellipse(chestX - 2, chestY + 2, 5.4, 4.2, PAL.RED_SH, PAL.RED_MID, PAL.K, dir);
      mask.ellipse(chestX - 2, chestY + 2, wPulse ? 3.8 : 2.6, wPulse ? 2.9 : 2.0, PAL.RED_HI, PAL.GOLD_WHITE, PAL.RED_MID, dir);
      mask.px(chestX - 3, chestY + 1, PAL.W);
    }

    // 10. Crisp 1px Pure Black Pixel Outline
    mask.outline(PAL.K);

    // 11. Red Telegraph Rim Glow on Boss Heavy Slam (signals Offset Rising Slash / Power Clash!)
    if (showRim && isTelegraph) {
      mask.rimOutline((realFrame & 2) ? PAL.RED_HI : PAL.ORANGE_HI, 'front', dir);
    }

    return { woundX: woundRelX, woundY: woundRelY, headX: headX - cx, headY: headY - footY };
  }

  // ---------------------------------------------------------------------------
  // 6. Pose Computation for Each MH Wilds Move (Asymmetric Weight Curve!)
  // ---------------------------------------------------------------------------
  function computeHunterPose(moveId, phase, u, realFrame, chargeLevel) {
    // Default battle-ready greatsword shoulder-rest stance
    const idleBob = Math.sin(realFrame * 0.09) * 0.9;
    const pose = {
      bodyOffX: 0, bodyOffY: idleBob,
      crouch: 0, leanX: 1,
      strideB: 0, strideF: 0,
      handX: 1, handY: -9,
      bladeAngle: -2.35, // Resting diagonally back over right shoulder
      bodyFlip: 0,
      smearActive: false,
      smearStart: 0, smearEnd: 0,
    };

    if (!moveId) return pose;

    if (moveId === 'combo1' || moveId === 'combo3') {
      const isStrong = moveId === 'combo3';
      if (phase === 'ant') {
        const k = EASE.inQuad(u);
        pose.crouch = k * (isStrong ? 4.5 : 2.5);
        pose.leanX = -3.5 * k;
        pose.strideB = -3 * k;
        pose.strideF = 3 * k;
        pose.handX = -4 * k;
        pose.handY = -12 - k * (isStrong ? 5 : 3);
        pose.bladeAngle = -2.35 - k * (isStrong ? 0.65 : 0.4);
      } else if (phase === 'act') {
        const k = EASE.heavySwing(u);
        pose.crouch = 4.0 * (1 - k * 0.35);
        pose.leanX = -3.5 + k * 9.5;
        pose.strideF = 6 * k;
        pose.handX = -4 + k * 14;
        pose.handY = -16 + k * 21;
        pose.bladeAngle = -2.85 + k * 3.25;
        pose.smearActive = u > 0.12;
        pose.smearStart = -2.6;
        pose.smearEnd = pose.bladeAngle;
      } else if (phase === 'fol') {
        // Heavy blade slams ground & drags dust back
        pose.crouch = 3.5 * (1 - u * 0.4);
        pose.leanX = 6 - u * 3;
        pose.strideF = 6 - u * 2;
        pose.handX = 10 - u * 3;
        pose.handY = 5 - u * 3;
        pose.bladeAngle = 0.40 - u * 0.25;
      } else {
        // Heavy recovery hoist back onto shoulder
        const k = EASE.smoothstep(u);
        pose.crouch = 2.0 * (1 - k);
        pose.leanX = 3 * (1 - k) + 1 * k;
        pose.handX = 7 * (1 - k) + 1 * k;
        pose.handY = 2 * (1 - k) - 9 * k;
        pose.bladeAngle = 0.15 * (1 - k) - 2.35 * k;
      }
      return pose;
    }

    if (moveId === 'combo2') {
      if (phase === 'ant') {
        const k = EASE.inQuad(u);
        pose.crouch = 2.5 * k;
        pose.leanX = -4 * k;
        pose.handX = -5 * k;
        pose.handY = 1 * k;
        pose.bladeAngle = 2.45;
      } else if (phase === 'act') {
        const k = EASE.heavySwing(u);
        pose.crouch = 2.0;
        pose.leanX = -4 + k * 10;
        pose.strideF = 5 * k;
        pose.handX = -5 + k * 16;
        pose.handY = 1 - k * 9;
        pose.bladeAngle = 0.85 - k * 2.55;
        pose.smearActive = u > 0.1;
        pose.smearStart = 0.85;
        pose.smearEnd = pose.bladeAngle;
      } else if (phase === 'fol') {
        pose.leanX = 6 - u * 3;
        pose.handX = 11 - u * 4;
        pose.handY = -8;
        pose.bladeAngle = -1.70 - u * 0.35;
      } else {
        const k = EASE.smoothstep(u);
        pose.leanX = 3 * (1 - k) + 1 * k;
        pose.handX = 7 * (1 - k) + 1 * k;
        pose.handY = -8 * (1 - k) - 9 * k;
        pose.bladeAngle = -2.05 * (1 - k) - 2.35 * k;
      }
      return pose;
    }

    if (moveId === 'tcs') {
      if (phase === 'ant') {
        // 0..0.68: 3-tier deep coiled charge pulsing White -> Gold -> Crimson!
        // 0.68..1.0: Explosive leap & 360° front somersault!
        if (u < 0.68) {
          const cu = u / 0.68;
          const jitter = chargeLevel >= 2 ? Math.sin(realFrame * 1.8) * (chargeLevel * 0.45) : 0;
          pose.crouch = 2.5 + cu * 4.5;
          pose.leanX = -4.5 * cu + jitter;
          pose.strideB = -4.5 * cu;
          pose.strideF = 4.5 * cu;
          pose.handX = -6 * cu + jitter;
          pose.handY = -12 - cu * 4;
          pose.bladeAngle = -2.55 - cu * 0.45;
        } else {
          const fu = (u - 0.68) / 0.32;
          pose.bodyOffY = -Math.sin(fu * Math.PI) * 18;
          pose.bodyOffX = fu * 8;
          pose.bodyFlip = fu * Math.PI * 2;
          pose.handX = 6;
          pose.handY = -14;
          pose.bladeAngle = -2.65;
        }
      } else if (phase === 'act') {
        const k = EASE.heavySwing(u);
        pose.bodyOffY = -(1 - k) * 9;
        pose.crouch = k * 5.5;
        pose.leanX = -2 + k * 10;
        pose.strideF = 7 * k;
        pose.handX = -3 + k * 16;
        pose.handY = -18 + k * 25;
        pose.bladeAngle = -2.95 + k * 3.55;
        pose.smearActive = u > 0.08;
        pose.smearStart = -2.95;
        pose.smearEnd = pose.bladeAngle;
      } else if (phase === 'fol') {
        // Heavy blade embedded in volcanic floor, hunter braced low
        pose.crouch = 5.5 - u * 2.0;
        pose.leanX = 8 - u * 4;
        pose.strideF = 7 - u * 2;
        pose.handX = 13 - u * 4;
        pose.handY = 7 - u * 3;
        pose.bladeAngle = 0.60 - u * 0.3;
      } else {
        const k = EASE.smoothstep(u);
        pose.crouch = 3.5 * (1 - k);
        pose.leanX = 4 * (1 - k) + 1 * k;
        pose.handX = 9 * (1 - k) + 1 * k;
        pose.handY = 4 * (1 - k) - 9 * k;
        pose.bladeAngle = 0.30 * (1 - k) - 2.35 * k;
      }
      return pose;
    }

    if (moveId === 'tackle') {
      if (phase === 'ant') {
        pose.crouch = 4;
        pose.leanX = -2;
        pose.handX = -6;
        pose.handY = -6;
        pose.bladeAngle = -2.85;
      } else if (phase === 'act') {
        pose.crouch = 5;
        pose.leanX = 8.5;
        pose.strideF = 8;
        pose.strideB = -5;
        pose.handX = -4;
        pose.handY = -5;
        pose.bladeAngle = -2.95;
      } else {
        const k = EASE.smoothstep(u);
        pose.crouch = 4 * (1 - k);
        pose.leanX = 7 * (1 - k) + 1 * k;
        pose.handX = -3 * (1 - k) + 1 * k;
        pose.handY = -5 * (1 - k) - 9 * k;
        pose.bladeAngle = -2.95 * (1 - k) - 2.35 * k;
      }
      return pose;
    }

    if (moveId === 'clash') {
      if (phase === 'ant') {
        // Plant greatsword vertically upright in front of chest!
        const k = EASE.outCubic(u);
        pose.crouch = 4.5 * k;
        pose.leanX = 3 * k;
        pose.strideF = 6 * k;
        pose.strideB = -5 * k;
        pose.handX = 8 * k;
        pose.handY = -2 * k;
        pose.bladeAngle = -1.52;
      } else if (phase === 'act') {
        if (u < 0.65) {
          // Struggling Power Clash push-back with trembling upright greatsword!
          const trem = Math.sin(realFrame * 2.1) * 1.1;
          pose.crouch = 5.5;
          pose.leanX = 2 + trem * 0.5;
          pose.strideF = 7;
          pose.strideB = -6;
          pose.handX = 9 + trem;
          pose.handY = -2;
          pose.bladeAngle = -1.50 + trem * 0.05;
        } else {
          // Shove Wyvern back -> Follow-up charged cleave!
          const cu = (u - 0.65) / 0.35;
          const k = EASE.heavySwing(cu);
          pose.crouch = 4.0;
          pose.leanX = -2 + k * 10;
          pose.strideF = 7;
          pose.handX = -2 + k * 14;
          pose.handY = -15 + k * 20;
          pose.bladeAngle = -2.45 + k * 3.0;
          pose.smearActive = cu > 0.15;
          pose.smearStart = -2.45;
          pose.smearEnd = pose.bladeAngle;
        }
      } else {
        const k = EASE.smoothstep(u);
        pose.crouch = 3 * (1 - k);
        pose.leanX = 6 * (1 - k) + 1 * k;
        pose.handX = 11 * (1 - k) + 1 * k;
        pose.handY = 3 * (1 - k) - 9 * k;
        pose.bladeAngle = 0.55 * (1 - k) - 2.35 * k;
      }
      return pose;
    }

    if (moveId === 'offset') {
      if (phase === 'ant') {
        // Low dragging stance ready for rising upswing
        const k = EASE.inQuad(u);
        pose.crouch = 5.5 * k;
        pose.leanX = -4 * k;
        pose.strideB = -5 * k;
        pose.handX = -4 * k;
        pose.handY = 6 * k;
        pose.bladeAngle = 1.25;
      } else if (phase === 'act') {
        // Explosive rising upswing meeting Boss overhead slam!
        const k = EASE.heavySwing(u);
        pose.crouch = 5.5 * (1 - k);
        pose.leanX = -4 + k * 9.5;
        pose.strideF = 6 * k;
        pose.handX = -4 + k * 15;
        pose.handY = 6 - k * 21;
        pose.bladeAngle = 1.25 - k * 3.0;
        pose.smearActive = u > 0.08;
        pose.smearStart = 1.25;
        pose.smearEnd = pose.bladeAngle;
      } else if (phase === 'fol') {
        // Leaping follow-up cross cleave onto toppled Boss!
        const k = EASE.outCubic(u);
        pose.bodyOffY = -Math.sin(u * Math.PI) * 7;
        pose.leanX = 6;
        pose.handX = 11;
        pose.handY = -14 + k * 17;
        pose.bladeAngle = -1.75 + k * 2.25;
        pose.smearActive = u > 0.15 && u < 0.82;
        pose.smearStart = -1.75;
        pose.smearEnd = pose.bladeAngle;
      } else {
        const k = EASE.smoothstep(u);
        pose.leanX = 5 * (1 - k) + 1 * k;
        pose.handX = 10 * (1 - k) + 1 * k;
        pose.handY = 3 * (1 - k) - 9 * k;
        pose.bladeAngle = 0.50 * (1 - k) - 2.35 * k;
      }
      return pose;
    }

    if (moveId === 'focus') {
      if (phase === 'ant') {
        const k = EASE.inQuad(u);
        pose.crouch = 4 * k;
        pose.leanX = 4 * k;
        pose.handX = 4 * k;
        pose.handY = -6;
        pose.bladeAngle = -0.15; // Aimed horizontally like a piercing lance at the WOUND!
      } else if (phase === 'act') {
        // 3-stage impale -> twist -> explosive upward rip out!
        if (u < 0.35) {
          pose.crouch = 4;
          pose.leanX = 8;
          pose.strideF = 8;
          pose.handX = 14;
          pose.handY = -6;
          pose.bladeAngle = -0.08;
        } else if (u < 0.68) {
          const trem = Math.sin(realFrame * 2.4) * 1.4;
          pose.crouch = 4.5;
          pose.leanX = 7 + trem;
          pose.strideF = 8;
          pose.handX = 13 + trem;
          pose.handY = -7 + trem * 0.5;
          pose.bladeAngle = -0.18 + trem * 0.08;
        } else {
          const ru = (u - 0.68) / 0.32;
          const k = EASE.outCubic(ru);
          pose.crouch = 4 * (1 - k);
          pose.leanX = 7 - k * 6;
          pose.handX = 13 - k * 7;
          pose.handY = -7 - k * 10;
          pose.bladeAngle = -0.2 - k * 1.95;
          pose.smearActive = true;
          pose.smearStart = 0.35;
          pose.smearEnd = pose.bladeAngle;
        }
      } else {
        const k = EASE.smoothstep(u);
        pose.leanX = 1;
        pose.handX = 6 * (1 - k) + 1 * k;
        pose.handY = -17 * (1 - k) - 9 * k;
        pose.bladeAngle = -2.15 * (1 - k) - 2.35 * k;
      }
      return pose;
    }

    return pose;
  }

  // ---------------------------------------------------------------------------
  // 7. Single Simulation World (Instantiated Twice: OFF Left vs ON Right!)
  // ---------------------------------------------------------------------------
  class FantasySimWorld {
    constructor(isOnWorld, sharedAudio, channelsRef) {
      this.isOn = !!isOnWorld;
      this.channels = channelsRef;
      this.director = new FeedbackDirector({
        enabled: this.isOn,
        maxBudgetFrames: 18,
        maxFlashPerSec: 3,
        maxParticles: 240,
        maxTexts: 32,
        bufferWindow: 8,
        audio: sharedAudio,
      });

      this.hunterMask = new Mask(104, 92);
      this.bossMask = new Mask(132, 108);
      this.cape = new VerletPixelCape(5, 4.7, 0.30, 0.87);

      this.hunterSpring = new SquashSpring(0.30, 0.17);
      this.bossSpring = new SquashSpring(0.28, 0.16);
      this.bossHp = new GhostBar(4800, 16, 0.085);
      this.bossPoise = new GhostBar(100, 12, 0.11);

      this.reset();
    }

    reset() {
      this.director.reset();
      this.director.setEnabled(this.isOn);
      this.hunterSpring.reset();
      this.bossSpring.reset();
      this.bossHp.reset(4800);
      this.bossPoise.reset(100);

      this.hunter = {
        x: -44, z: 0, vx: 0,
        moveId: null,
        moveFrame: 0,
        phase: 'idle',
        phaseFrac: 0,
        comboStep: 0,
        comboTimer: 0,
        chargeLevel: 0,
        chargeSkip: false,
        hitDealt: false,
        focusStage: 0,
        clashPushed: false,
        offsetClashed: false,
        offsetFollowHit: false,
        hitFlash: 0,
        shearX: 0,
        ghosts: [], // Bayer 4x4 afterimages for Roll / Offset
      };

      this.boss = {
        x: 42, z: 0, vx: 0,
        state: 'idle', // idle | charge | telegraph | slam | clash | topple
        stateTimer: 0,
        hitFlash: 0,
        woundActive: true,
        armorBroken: false,
        hurtEdgeAlpha: 0,
      };

      this.letterboxFrames = 0;
      this.speedlineFrames = 0;
      this.speedlineCx = 0;
      this.speedlineCy = 0;
      this.focusReticleFrames = 0;
      this.lastMoveLabel = '待机警戒 (READY)';
      this.cape.reset(48, 46, -1);
    }

    _ch(name) {
      return this.isOn && !!this.channels[name];
    }

    queueMove(moveKey) {
      // Map 'combo' button/key to cycling combo1 -> combo2 -> combo3
      let target = moveKey;
      if (moveKey === 'combo') {
        const seq = ['combo1', 'combo2', 'combo3'];
        target = seq[this.hunter.comboStep % 3];
      }
      if (!MOVES[target]) return;

      // Always push through 8f InputBuffer so buffered presses during hitstop/recovery work cleanly!
      if (this.hunter.moveId && this.hunter.phase !== 'rec') {
        this.director.inputBuffer.push(target, this.director.realFrame);
        // Attach coordinates for DROP badge if expired
        const last = this.director.inputBuffer.queue[this.director.inputBuffer.queue.length - 1];
        if (last) { last.x = 130 + this.hunter.x; last.y = 110; }
        return;
      }
      this._startMove(target);
    }

    forceStartMove(moveKey) {
      let target = moveKey;
      if (moveKey === 'combo') {
        const seq = ['combo1', 'combo2', 'combo3'];
        target = seq[this.hunter.comboStep % 3];
      }
      if (!MOVES[target]) return;
      this.director.inputBuffer.clear();
      this._startMove(target);
    }

    _startMove(moveId) {
      const m = MOVES[moveId];
      if (!m) return;
      const h = this.hunter;
      const b = this.boss;

      h.moveId = moveId;
      h.moveFrame = 0;
      h.phase = 'ant';
      h.phaseFrac = 0;
      h.hitDealt = false;
      h.focusStage = 0;
      h.clashPushed = false;
      h.offsetClashed = false;
      h.offsetFollowHit = false;
      h.chargeLevel = (moveId === 'tcs' || moveId === 'combo3') ? (h.chargeSkip ? 2 : 1) : 0;
      this.lastMoveLabel = m.label;

      if (moveId === 'combo1') { h.comboStep = 1; h.comboTimer = 95; }
      else if (moveId === 'combo2') { h.comboStep = 2; h.comboTimer = 95; }
      else if (moveId === 'combo3') { h.comboStep = 0; h.comboTimer = 0; }

      // Keep engaging distance cleanly without jarring teleports
      if (Math.abs(b.x - h.x) > 84 && moveId !== 'roll') {
        h.vx = Math.sign(b.x - h.x) * 3.8;
      }

      // Choreograph Boss counter-interaction for showcase clarity on Tackle / Clash / Offset / Focus!
      if (moveId === 'tackle') {
        b.state = 'charge';
        b.stateTimer = 24;
      } else if (moveId === 'clash') {
        b.state = 'telegraph';
        b.stateTimer = 14;
      } else if (moveId === 'offset') {
        b.state = 'telegraph';
        b.stateTimer = 16;
      } else if (moveId === 'focus') {
        b.woundActive = true;
        this.focusReticleFrames = 42;
      } else if (moveId === 'tcs' && h.chargeSkip) {
        // Tackle skipped Tier-1 straight into Tier-2 charge!
        h.moveFrame = 12;
        h.chargeSkip = false;
      }

      if (this._ch('squash')) {
        this.hunterSpring.impulse(moveId === 'roll' ? -0.25 : 0.18);
      }
      if (this._ch('audio') && (moveId === 'tcs' || moveId === 'combo3')) {
        this.director.audio.playCharge(h.chargeLevel);
      }
    }

    _fireHit(spec) {
      const chHitstop = this._ch('hitstop');
      const chFlashDim = this._ch('flashDim');
      const chSquash = this._ch('squash');
      const chShake = this._ch('shake');
      const chParticles = this._ch('particles');
      const chAudio = this._ch('audio');

      // Apply damage & GhostBar immediately on BOTH OFF and ON worlds so numbers stay 100% synced
      this.bossHp.damage(spec.dmg || 0);
      if (this.bossHp.value <= 0) {
        this.bossHp.reset(4800);
        this.boss.armorBroken = false;
        this.boss.woundActive = true;
      }
      if (spec.poise) {
        this.bossPoise.damage(spec.poise);
        if (this.bossPoise.value <= 0) this.bossPoise.reset(100);
      }

      if (!this.isOn) {
        // Honest OFF mode: immediate flat knockback + plain gray number, zero hitstop/flash/sparks/shake
        this.boss.vx += (spec.kbVx || 0) * 0.45;
        this.director.particles.spawnText(String(spec.dmg || 0), spec.x, spec.y - 12, PAL.GRAY_LIGHT, { life: 22 });
        return;
      }

      if (chFlashDim) {
        // 2f razor-crisp pure white flash + 2f warm rim flash (so Boss silhouette stays readable during 11f hitstop!)
        this.boss.hitFlash = spec.tier === 'tcs' || spec.tier === 'finisher' ? 4 : 2;
      }

      const effFrames = chHitstop ? spec.frames : 0;
      const effTrauma = chShake ? spec.trauma : 0;

      this.director.triggerHit({
        tier: spec.tier || 'heavy',
        frames: effFrames,
        x: spec.x,
        y: spec.y,
        dirX: spec.dirX === undefined ? 1 : spec.dirX,
        dirY: spec.dirY || 0,
        dmg: spec.dmg,
        dmgCol: spec.dmgCol,
        label: spec.label,
        labelCol: spec.labelCol,
        target: this.boss,
        knockbackVx: spec.kbVx || 0,
        victimSpring: chSquash ? this.bossSpring : null,
        attackerSpring: chSquash ? this.hunterSpring : null,
        trauma: effTrauma,
        zoom: chShake ? (spec.zoom || 0) : 0,
        screenFlash: chFlashDim && !!spec.screenFlash,
        screenFlashCol: spec.screenFlashCol || PAL.W,
        bgDim: chFlashDim && !!spec.bgDim,
        bgDimFrames: spec.bgDimFrames || 12,
        bgDimFactor: 0.45,
        meatDrag: chHitstop && chParticles && !!spec.meatDrag,
        meatDragTicks: [2, 5, 8],
        sparkCount: chParticles ? spec.sparkCount : 0,
        sparkCol: spec.sparkCol || PAL.GOLD_HI,
        shards: chParticles ? (spec.shards || 0) : 0,
        shardCol: spec.shardCol || COL.BONE_MID,
        groundY: spec.groundY,
        starRadius: chParticles ? (spec.starRadius || 14) : 0,
        sound: spec.sound,
        silent: !chAudio,
      });

      if (chFlashDim && spec.cinematic) {
        this.letterboxFrames = Math.max(this.letterboxFrames, spec.cinematicFrames || 20);
        this.speedlineFrames = Math.max(this.speedlineFrames, spec.speedlineFrames || 12);
        this.speedlineCx = spec.x;
        this.speedlineCy = spec.y;
      }
    }

    step(view, fbW, fbH) {
      // Sync channel flags to director without wiping state
      this.director.enabled = this.isOn;
      const tick = this.director.step();
      const frozen = tick.frozen;

      const h = this.hunter;
      const b = this.boss;

      if (this.letterboxFrames > 0) this.letterboxFrames--;
      if (this.speedlineFrames > 0) this.speedlineFrames--;
      if (this.focusReticleFrames > 0) this.focusReticleFrames--;
      if (b.hurtEdgeAlpha > 0) b.hurtEdgeAlpha = Math.max(0, b.hurtEdgeAlpha - 0.035);

      // Update GhostBars & Springs every real frame (smooth visual responsiveness)
      this.bossHp.update();
      this.bossPoise.update();
      this.hunterSpring.update();
      this.bossSpring.update();

      // Update Bayer afterimage lifetimes
      for (let i = h.ghosts.length - 1; i >= 0; i--) {
        h.ghosts[i].life--;
        if (h.ghosts[i].life <= 0) h.ghosts.splice(i, 1);
      }

      // Compute current hunter pose & step UNFROZEN 5-node Verlet Cape with real dt (1/60)!
      const pose = computeHunterPose(h.moveId, h.phase, h.phaseFrac, this.director.realFrame, h.chargeLevel);
      const capeAnchorX = 52 + pose.bodyOffX + pose.leanX - 4;
      const capeAnchorY = 74 - 28 + pose.bodyOffY + pose.crouch;
      const capeWindX = -2.6 - h.vx * 0.7 - (frozen ? 2.8 : 0);
      const capeWindY = (h.moveId === 'tcs' && h.phase === 'act') ? -1.4 : 0.12;
      this.cape.step(capeAnchorX, capeAnchorY, capeWindX, capeWindY, 1 / 60, frozen);

      if (b.hitFlash > 0) b.hitFlash--;
      if (h.hitFlash > 0) h.hitFlash--;

      if (frozen) {
        // Simulation stays frozen during Hitstop, while hitFlash decays (2f white -> golden rim), living tremor, meat-drag sparks & Verlet cape stay alive!
        return;
      }

      if (h.comboTimer > 0) {
        h.comboTimer--;
        if (h.comboTimer === 0) h.comboStep = 0;
      }

      // Boss state machine
      if (b.stateTimer > 0) {
        b.stateTimer--;
        if (b.state === 'charge') {
          b.vx = -2.2;
        } else if (b.state === 'telegraph' && b.stateTimer === 0) {
          b.state = 'slam';
          b.stateTimer = 18;
        } else if (b.stateTimer === 0) {
          b.state = 'idle';
        }
      } else if (b.state === 'idle') {
        // Gently maintain dramatic combat spacing around x = 40
        const idealDist = 66;
        const dist = b.x - h.x;
        if (dist > idealDist + 14) b.vx -= 0.18;
        else if (dist < 42) b.vx += 0.16;
      }

      // Hunter move state machine
      if (h.moveId) {
        const m = MOVES[h.moveId];
        h.moveFrame++;
        const f = h.moveFrame;
        const antEnd = m.ant;
        const actEnd = antEnd + m.act;
        const folEnd = actEnd + m.fol;
        const total = folEnd + m.rec;

        if (f <= antEnd) {
          h.phase = 'ant';
          h.phaseFrac = f / Math.max(1, m.ant);
        } else if (f <= actEnd) {
          h.phase = 'act';
          h.phaseFrac = (f - antEnd) / Math.max(1, m.act);
        } else if (f <= folEnd) {
          h.phase = 'fol';
          h.phaseFrac = (f - actEnd) / Math.max(1, m.fol);
        } else {
          h.phase = 'rec';
          h.phaseFrac = (f - folEnd) / Math.max(1, m.rec);
        }

        const pBoss = projectPos(b.x, b.z, view, fbW, fbH);
        const pHunter = projectPos(h.x, h.z, view, fbW, fbH);
        const impactX = pBoss.x - 16;
        const impactY = pBoss.y - 26;

        // --- Move-specific physics, charges & multi-stage hit hooks ---
        if (h.moveId === 'tcs') {
          if (f === 12) {
            h.chargeLevel = 2;
            if (this._ch('audio')) this.director.audio.playCharge(2);
            if (this._ch('particles')) {
              this.director.particles.spawnRing(pHunter.x, pHunter.y - 18, 22, PAL.GOLD_HI, 0.9, 10);
              this.director.particles.spawnText('LV2 CHARGE', pHunter.x, pHunter.y - 44, PAL.GOLD_HI, { life: 16 });
            }
          } else if (f === 23) {
            h.chargeLevel = 3;
            if (this._ch('audio')) this.director.audio.playCharge(3);
            if (this._ch('particles')) {
              this.director.particles.spawnRing(pHunter.x, pHunter.y - 18, 30, PAL.RED_HI, 0.9, 12);
              this.director.particles.spawnStarburst(pHunter.x, pHunter.y - 20, 14, PAL.W, PAL.RED_HI, 8);
              this.director.particles.spawnText('LV3 MAX!', pHunter.x, pHunter.y - 46, PAL.RED_HI, { life: 18 });
            }
            if (this._ch('squash')) this.hunterSpring.impulse(-0.28);
          } else if (f >= 26 && f <= 38) {
            // Somersault leap forward into sweet-spot range
            if (b.x - h.x > 46) h.vx = 2.6;
          }
          if (!h.hitDealt && f >= antEnd + 4) {
            h.hitDealt = true;
            b.armorBroken = true;
            this._fireHit({
              tier: 'tcs',
              frames: 11,
              x: impactX,
              y: impactY,
              dmg: m.dmg,
              poise: m.poise,
              kbVx: m.kbVx,
              meatDrag: true,
              bgDim: true,
              bgDimFrames: 18,
              screenFlash: true,
              screenFlashCol: PAL.GOLD_WHITE,
              cinematic: true,
              cinematicFrames: 26,
              speedlineFrames: 16,
              sparkCount: 24,
              sparkCol: PAL.GOLD_HI,
              shards: 12,
              shardCol: COL.BONE_HI,
              groundY: pBoss.y,
              starRadius: 22,
              dmgCol: PAL.GOLD_HI,
              label: 'TRUE CHARGED!',
              labelCol: PAL.RED_HI,
              zoom: 0.9,
            });
          }
          if (h.phase === 'fol' && f === actEnd + 2 && this._ch('particles')) {
            this.director.particles.spawnDust(pHunter.x + 22, pHunter.y, 1, 7, PAL.STONE_HI);
          }
        } else if (h.moveId === 'combo1' || h.moveId === 'combo2' || h.moveId === 'combo3') {
          if (h.moveId === 'combo3' && f === 12) {
            h.chargeLevel = 2;
            if (this._ch('audio')) this.director.audio.playCharge(2);
            if (this._ch('particles')) this.director.particles.spawnRing(pHunter.x, pHunter.y - 18, 20, PAL.GOLD_HI, 0.9, 9);
          }
          if (h.phase === 'ant' && b.x - h.x > 52) h.vx = 1.6;
          if (!h.hitDealt && f >= antEnd + 3) {
            h.hitDealt = true;
            this._fireHit({
              tier: m.tier,
              frames: m.hit,
              x: impactX,
              y: impactY,
              dmg: m.dmg,
              poise: m.poise,
              kbVx: m.kbVx,
              bgDim: h.moveId === 'combo3',
              bgDimFrames: 9,
              sparkCount: h.moveId === 'combo3' ? 16 : 11,
              sparkCol: h.moveId === 'combo3' ? PAL.GOLD_HI : PAL.ORANGE_HI,
              shards: h.moveId === 'combo3' ? 6 : 3,
              groundY: pBoss.y,
              starRadius: h.moveId === 'combo3' ? 16 : 11,
            });
          }
          if (h.phase === 'fol' && f === actEnd + 2 && this._ch('particles')) {
            this.director.particles.spawnDust(pHunter.x + 18, pHunter.y, 1, 5, PAL.STONE_HI);
          }
        } else if (h.moveId === 'tackle') {
          if (h.phase === 'act') {
            h.vx = 3.8;
            h.shearX = this._ch('squash') ? 0.24 : 0;
            if (!h.hitDealt && f >= antEnd + 3) {
              h.hitDealt = true;
              h.chargeSkip = true; // Skips straight to LV2 charge on next TCS!
              b.state = 'idle';
              b.vx = 0;
              if (this._ch('flashDim')) b.hurtEdgeAlpha = 0.25;
              this._fireHit({
                tier: 'medium',
                frames: 5,
                x: impactX - 4,
                y: impactY + 4,
                dmg: m.dmg,
                poise: m.poise,
                kbVx: m.kbVx,
                sparkCount: 14,
                sparkCol: PAL.GOLD_HI,
                shards: 4,
                groundY: pBoss.y,
                starRadius: 13,
                label: 'SUPER ARMOR!',
                labelCol: PAL.GOLD_HI,
                sound: 'clash',
              });
              if (this._ch('particles')) {
                this.director.particles.spawnDust(pHunter.x + 6, pHunter.y, -1, 8, PAL.STONE_HI);
              }
            }
          } else {
            h.shearX *= 0.7;
          }
        } else if (h.moveId === 'clash') {
          if (h.phase === 'act') {
            if (h.phaseFrac < 0.62) {
              // Boss slams down onto upright Greatsword -> heel-grinding backward slide + sparks!
              b.state = 'clash';
              b.stateTimer = 8;
              h.vx = -1.15;
              if (f === antEnd + 2) {
                if (this._ch('audio')) this.director.audio.playClash();
                if (this._ch('shake')) this.director.addTrauma(0.55, -1, 0);
                if (this._ch('particles')) {
                  this.director.particles.spawnStarburst(pHunter.x + 12, pHunter.y - 22, 16, PAL.W, PAL.GOLD_HI, 8);
                  this.director.particles.spawnText('POWER CLASH!', pHunter.x + 12, pHunter.y - 44, PAL.GOLD_HI, { life: 26 });
                }
              }
              if ((f & 1) === 0 && this._ch('particles')) {
                this.director.particles.spawnSparks(pHunter.x - 4, pHunter.y - 1, Math.PI, 4, PAL.ORANGE_HI, 0.45, 2.6);
                this.director.particles.spawnDust(pHunter.x - 4, pHunter.y, -1, 2, PAL.STONE_HI);
                this.director.particles.spawnSparks(pHunter.x + 12, pHunter.y - 22, -0.7, 3, PAL.GOLD_HI, 0.9, 2.8);
              }
            } else if (!h.clashPushed) {
              // Shove Wyvern back -> Follow-up charged cleave!
              h.clashPushed = true;
              b.state = 'idle';
              h.vx = 3.2;
              this._fireHit({
                tier: 'heavy',
                frames: 8,
                x: impactX,
                y: impactY,
                dmg: m.dmg,
                poise: m.poise,
                kbVx: m.kbVx,
                bgDim: true,
                bgDimFrames: 12,
                cinematic: true,
                cinematicFrames: 16,
                speedlineFrames: 9,
                sparkCount: 20,
                sparkCol: PAL.GOLD_HI,
                shards: 7,
                groundY: pBoss.y,
                starRadius: 18,
                label: 'CLASH BREAK!',
                labelCol: PAL.GOLD_WHITE,
                sound: 'clash',
              });
            }
          }
        } else if (h.moveId === 'offset') {
          if (h.phase === 'ant' && b.x - h.x > 52) h.vx = 1.8;
          // Clash right at mid-upswing (f = antEnd + 5) so the huge upward golden crescent smear freezes on impact!
          if (!h.offsetClashed && h.phase === 'act' && f >= antEnd + 5) {
            // Precision Offset Clash shatters Boss red slam -> TOPPLE!
            h.offsetClashed = true;
            b.state = 'topple';
            b.stateTimer = 78;
            this._fireHit({
              tier: 'heavy',
              frames: 8,
              x: impactX - 4,
              y: impactY - 4,
              dmg: 420,
              poise: 100,
              kbVx: 4.8,
              bgDim: true,
              bgDimFrames: 14,
              screenFlash: true,
              screenFlashCol: PAL.GOLD_WHITE,
              cinematic: true,
              cinematicFrames: 20,
              speedlineFrames: 12,
              sparkCount: 22,
              sparkCol: PAL.GOLD_HI,
              shards: 8,
              groundY: pBoss.y,
              starRadius: 22,
              label: 'OFFSET TOPPLE!',
              labelCol: PAL.GOLD_WHITE,
              sound: 'parry',
            });
          }
          // Leaping Cross Follow-up onto toppled Boss
          if (!h.offsetFollowHit && h.phase === 'fol' && f >= actEnd + 5) {
            h.offsetFollowHit = true;
            h.vx = 2.6;
            this._fireHit({
              tier: 'medium',
              frames: 5,
              x: impactX + 4,
              y: impactY + 8,
              dmg: 340,
              poise: 0,
              kbVx: 1.8,
              sparkCount: 14,
              sparkCol: PAL.ORANGE_HI,
              shards: 5,
              groundY: pBoss.y,
              starRadius: 14,
              label: 'CROSS SLASH!',
              labelCol: PAL.ORANGE_HI,
            });
          }
        } else if (h.moveId === 'focus') {
          if (h.phase === 'ant' && b.x - h.x > 48) h.vx = 3.2;
          // 2f + 2f + 10f Three-Stage Wound Shred & Armor Explosion!
          if (h.phase === 'act') {
            if (h.focusStage === 0 && f >= antEnd + 3) {
              h.focusStage = 1;
              this._fireHit({
                tier: 'light', frames: 2, x: impactX + 4, y: impactY,
                dmg: 220, poise: 18, kbVx: 0.4,
                sparkCount: 10, sparkCol: PAL.RED_HI, shards: 4, shardCol: PAL.RED_HI,
                groundY: pBoss.y, starRadius: 11, dmgCol: PAL.RED_HI,
              });
            } else if (h.focusStage === 1 && f >= antEnd + 11) {
              h.focusStage = 2;
              this._fireHit({
                tier: 'light', frames: 2, x: impactX + 6, y: impactY - 2,
                dmg: 260, poise: 20, kbVx: 0.6,
                sparkCount: 12, sparkCol: PAL.RED_HI, shards: 5, shardCol: COL.BONE_HI,
                groundY: pBoss.y, starRadius: 13, dmgCol: PAL.RED_HI,
              });
            } else if (h.focusStage === 2 && f >= antEnd + 20) {
              h.focusStage = 3;
              b.armorBroken = true;
              b.woundActive = false;
              this._fireHit({
                tier: 'finisher', frames: 10, x: impactX + 4, y: impactY - 4,
                dmg: 760, poise: 46, kbVx: m.kbVx,
                bgDim: true, bgDimFrames: 16,
                screenFlash: true, screenFlashCol: PAL.RED_HI,
                cinematic: true, cinematicFrames: 22, speedlineFrames: 14,
                sparkCount: 26, sparkCol: PAL.RED_HI, shards: 14, shardCol: COL.BONE_HI,
                groundY: pBoss.y, starRadius: 22,
                dmgCol: PAL.GOLD_HI, label: 'WOUND BREAK!', labelCol: PAL.RED_HI, zoom: 0.85,
              });
            }
          }
        } else if (h.moveId === 'roll') {
          if (h.phase === 'act') {
            h.vx = -3.4;
            if (f === antEnd + 1 && this._ch('particles')) {
              this.director.particles.spawnText('I-FRAME 13F', pHunter.x, pHunter.y - 34, PAL.CYAN_HI, { life: 20 });
              this.director.particles.spawnDust(pHunter.x, pHunter.y, 1, 6, PAL.STONE_HI);
            }
            if ((f % 4) === 0 && this._ch('particles')) {
              h.ghosts.push({ x: h.x, z: h.z, life: 12, maxLife: 12, col: PAL.CYAN_HI });
            }
          } else if (h.phase === 'fol' && f === actEnd + 1 && this._ch('particles')) {
            this.director.particles.spawnDust(pHunter.x, pHunter.y, -1, 7, PAL.STONE_HI);
          }
        }

        // End of move or cancelable recovery -> consume 8f InputBuffer!
        if (h.phase === 'rec' && f >= folEnd + 3) {
          const buffered = this.director.consumeBufferedInput(pHunter.x, pHunter.y);
          if (buffered && buffered.action) {
            this._startMove(buffered.action);
            return;
          }
        }
        if (f >= total) {
          h.moveId = null;
          h.moveFrame = 0;
          h.phase = 'idle';
          h.phaseFrac = 0;
          h.chargeLevel = 0;
          h.shearX = 0;
          if (!b.woundActive) b.woundActive = true;
          const buffered = this.director.consumeBufferedInput(pHunter.x, pHunter.y);
          if (buffered && buffered.action) this._startMove(buffered.action);
        }
      } else {
        // Gentle idle reposition back to prime combat zone
        h.shearX *= 0.8;
        if (h.x < -58) h.vx += 0.25;
        else if (h.x > -24) h.vx -= 0.2;
      }

      // Integrate horizontal velocities with crisp friction & Wall Slam bounce!
      h.x += h.vx;
      h.vx *= 0.78;
      if (Math.abs(h.vx) < 0.05) h.vx = 0;
      if (h.x < -88) h.x = -88;
      if (h.x > 64) h.x = 64;

      b.x += b.vx;
      b.vx *= 0.84;
      if (Math.abs(b.vx) < 0.05) b.vx = 0;

      // Channel 2: Wall Slam bounce when massive knockback slams Wyvern into volcanic pillar!
      const pBossWall = projectPos(b.x, b.z, view, fbW, fbH);
      const wallEnt = { x: b.x, y: pBossWall.y, vx: b.vx };
      const slammed = this.director.checkWallSlam(wallEnt, -82, 82, () => {
        if (this._ch('audio')) this.director.audio.playSlash('heavy');
        if (this._ch('squash')) this.bossSpring.impulse(-0.36);
        this.bossHp.damage(180);
      });
      if (slammed) {
        b.x = wallEnt.x;
        b.vx = wallEnt.vx;
      } else {
        if (b.x < -82) b.x = -82;
        if (b.x > 82) b.x = 82;
      }

      // Prevent hunter & boss overlapping through each other
      if (b.x - h.x < 36) {
        const push = (36 - (b.x - h.x)) * 0.5;
        h.x -= push;
        b.x += push;
      }
    }

    render(fb, view) {
      const w = fb.w, h = fb.h;
      const d = this.director;
      const camX = this._ch('shake') ? d.camX : 0;
      const camY = this._ch('shake') ? d.camY : 0;
      const bgDim = (this._ch('flashDim') && d.bgDimTimer > 0) ? d.bgDimFactor : 1.0;

      // 1. Background Arena
      renderArenaBackground(fb, view, d.realFrame, bgDim, this._ch('particles'));

      // 2. Speedlines behind characters during dramatic TCS / Offset / Focus Finishers
      if (this._ch('flashDim') && this.speedlineFrames > 0) {
        fb.speedlines(this.speedlineCx + camX, this.speedlineCy + camY, 16, PAL.GOLD_WHITE, d.realFrame * 0.25, 36);
      }

      const pH = projectPos(this.hunter.x, this.hunter.z, view, w, h);
      const pB = projectPos(this.boss.x, this.boss.z, view, w, h);

      // 3. Ground Contact Shadows
      fb.ditherEllipse(pH.x + camX, pH.y + camY + 1, 16, view === 'iso' ? 6 : 4, COL.SHADOW, 0.72);
      fb.ditherEllipse(pB.x + camX + 2, pB.y + camY + 1, this.boss.state === 'topple' ? 32 : 28, view === 'iso' ? 10 : 6, COL.SHADOW, 0.78);

      // 4. Prepare Hunter Mask first so Roll Bayer 4x4 Afterimages match the exact tucked somersault silhouette!
      const pose = computeHunterPose(
        this.hunter.moveId, this.hunter.phase, this.hunter.phaseFrac, d.realFrame, this.hunter.chargeLevel
      );
      const hState = {
        moveId: this.hunter.moveId,
        phase: this.hunter.phase,
        phaseFrac: this.hunter.phaseFrac,
        chargeLevel: this.hunter.chargeLevel,
        chargeGlow: this._ch('flashDim') ? this.hunter.chargeLevel : 0,
        showRim: this._ch('flashDim'),
        pose,
      };
      drawHunterToMask(this.hunterMask, hState, this.cape, view, d.realFrame, this._ch('particles'));

      if (this._ch('particles')) {
        for (let i = 0; i < this.hunter.ghosts.length; i++) {
          const g = this.hunter.ghosts[i];
          const pg = projectPos(g.x, g.z, view, w, h);
          const alpha = (g.life / g.maxLife) * 0.65;
          this.hunterMask.blit(fb, pg.x + camX, pg.y + camY, {
            anchorX: 52, anchorY: 74,
            tintCol: g.col, ditherAlpha: alpha,
          });
        }
      }

      // 5. Render Dual-Horned Wyvern Boss (2f crisp pure white flash -> golden impact rim so twin horns & anatomy shine during 11f hitstop!)
      const bossInfo = drawBossToMask(this.bossMask, this.boss, d.realFrame, this._ch('flashDim'));
      const bossInHitRim = this._ch('flashDim') && ((this.boss.hitFlash > 0 && this.boss.hitFlash <= 2) || (d.hitstop > 0 && d.hitstopElapsed > 2));
      if (bossInHitRim) {
        this.bossMask.rimOutline(PAL.GOLD_WHITE, 'all', -1);
      }
      const bTrem = this._ch('hitstop') ? d.getTremorOffset(true) : { x: 0, y: 0 };
      const bScale = this._ch('squash') ? this.bossSpring.getScale() : { scaleX: 1, scaleY: 1 };
      const useFullWhite = this._ch('flashDim') && this.boss.hitFlash >= 3;
      this.bossMask.blit(fb, pB.x + camX + bTrem.x, pB.y + camY + bTrem.y, {
        anchorX: 66, anchorY: 88,
        pivotX: 66, pivotY: 88,
        scaleX: bScale.scaleX,
        scaleY: bScale.scaleY,
        flashCol: useFullWhite ? PAL.W : 0,
        flashKeepOutline: true,
      });

      // Focus Mode Cyan Lock-On Reticle over Boss Crimson WOUND!
      if (this.focusReticleFrames > 0 && this.boss.woundActive) {
        const wx = pB.x + bossInfo.woundX + camX;
        const wy = pB.y + bossInfo.woundY + camY;
        const r = 8 + Math.round(Math.sin(d.realFrame * 0.35) * 1.5);
        fb.ring(wx, wy, r, 1, PAL.CYAN_HI, 1.0);
        fb.hline(wx - r - 3, wy, 4, PAL.CYAN_GLINT);
        fb.hline(wx + r, wy, 4, PAL.CYAN_GLINT);
        fb.vline(wx, wy - r - 3, 4, PAL.CYAN_GLINT);
        fb.vline(wx, wy + r, 4, PAL.CYAN_GLINT);
        fb.text('WOUND', wx, wy - r - 9, PAL.RED_HI, PAL.K, { align: 'center' });
      }

      // 6. Blit Crimson-Cape Greatsword Hunter
      const hTrem = this._ch('hitstop') ? d.getTremorOffset(false) : { x: 0, y: 0 };
      const hScale = this._ch('squash') ? this.hunterSpring.getScale() : { scaleX: 1, scaleY: 1 };
      this.hunterMask.blit(fb, pH.x + camX + hTrem.x, pH.y + camY + hTrem.y, {
        anchorX: 52, anchorY: 74,
        pivotX: 52, pivotY: 74,
        scaleX: hScale.scaleX,
        scaleY: hScale.scaleY,
        shearX: this._ch('squash') ? this.hunter.shearX : 0,
      });

      // 7. Channel 3: Thickened Crescent / 2.5D IsoCrescent Pixel Blade Smear!
      if (this._ch('smear') && pose.smearActive && this.hunter.moveId && MOVES[this.hunter.moveId].smear) {
        const sm = MOVES[this.hunter.moveId].smear;
        const scx = pH.x + pose.handX + camX;
        const scy = pH.y - 20 + pose.handY + camY;
        if (view === 'iso') {
          fb.isoCrescent(scx, scy, sm.rOut, sm.rIn, pose.smearStart, pose.smearEnd, sm.pal, 1.12, 0.56);
        } else {
          fb.crescent(scx, scy, sm.rOut, sm.rIn, pose.smearStart, pose.smearEnd, sm.pal, 1.12);
        }
      }

      // 8. Channel 5: Sparks, Bouncing Scale Shards, Starbursts, Dust & Pixel Damage Text
      if (this._ch('particles') || !this.isOn) {
        d.particles.draw(fb);
      }

      // 9. Post FX: WCAG-Guarded Screen Flash + Hurt Edge + Cinematic Letterbox Bars
      if (this._ch('flashDim')) {
        d.applyPostFX(fb);
        if (this.boss.hurtEdgeAlpha > 0.02) {
          fb.hurtEdge(PAL.GOLD_HI, this.boss.hurtEdgeAlpha, 8);
        }
        if (this.letterboxFrames > 0) {
          const barH = Math.min(8, Math.ceil((this.letterboxFrames / 6) * 8));
          fb.letterbox(barH, PAL.K);
        }
      }

      // 10. Crisp In-Canvas Pixel HUD (with subtle dark dithered backing so speedlines never obscure labels!)
      const hudTop = this.letterboxFrames > 0 && this._ch('flashDim') ? 10 : 5;
      const barW = Math.min(132, Math.floor(w * 0.46));
      const barX = w - barW - 7;
      fb.ditherRect(barX - 4, hudTop - 2, barW + 8, 26, PAL.K, 0.65);
      fb.ditherRect(3, hudTop - 2, 80, 20, PAL.K, 0.65);
      fb.text('DIABLOS WYVERN', barX, hudTop, PAL.GOLD_WHITE, PAL.K);
      this.bossHp.draw(fb, barX, hudTop + 9, barW, 5, {
        fill: PAL.HP_RED, hi: PAL.RED_HI, ghost: PAL.HP_GHOST, bg: PAL.INK_DEEP,
      });
      this.bossPoise.draw(fb, barX, hudTop + 16, Math.floor(barW * 0.72), 3, {
        fill: PAL.POISE_AMBER, hi: PAL.GOLD_HI, ghost: PAL.GOLD_WHITE, bg: PAL.INK_DEEP,
      });

      if (this.boss.state === 'topple') {
        fb.text('TOPPLE!', barX + barW, hudTop + 16, PAL.GOLD_HI, PAL.K, { align: 'right' });
      } else if (this.boss.state === 'telegraph') {
        fb.text('RED SLAM!', barX + barW, hudTop + 16, PAL.RED_HI, PAL.K, { align: 'right' });
      } else if (this.boss.woundActive) {
        fb.text('WOUND', barX + barW, hudTop + 16, PAL.RED_HI, PAL.K, { align: 'right' });
      }

      // Left Corner Mode & Hitstop Pill
      const tagCol = this.isOn ? PAL.JADE_HI : PAL.RED_HI;
      fb.text(this.isOn ? 'ON:7CH' : 'OFF:RAW', 6, hudTop, tagCol, PAL.K);
      if (this.isOn && d.hitstop > 0) {
        fb.text('FREEZE ' + d.hitstop + 'F', 6, hudTop + 9, PAL.GOLD_HI, PAL.K);
      } else if (this.hunter.moveId) {
        fb.text(MOVES[this.hunter.moveId].short, 6, hudTop + 9, PAL.CYAN_HI, PAL.K);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 8. Lab Controller, UI Wiring & Deterministic window.ACTION_DEMO Surface
  // ---------------------------------------------------------------------------
  const state = {
    compare: true,
    view: 'side', // 'side' | 'iso'
    slowMo: false,
    muted: false,
    autoMode: true,
    autoFrame: 0,
    totalSimFrames: 0,
    channels: {
      hitstop: true,
      flashDim: true,
      smear: true,
      squash: true,
      shake: true,
      particles: true,
      audio: true,
    },
  };

  const sharedAudio = new PixelAudio();
  const worldOff = new FantasySimWorld(false, sharedAudio, state.channels);
  const worldOn = new FantasySimWorld(true, sharedAudio, state.channels);

  // Framebuffers dynamically match compare (260x156 x2) vs single (320x180 x3)
  let fbOff = new FB(260, 156);
  let fbOn = new FB(260, 156);
  let presentScale = 2;

  const cvOff = document.getElementById('cvOff');
  const cvOn = document.getElementById('cvOn');
  const ctxOff = cvOff ? cvOff.getContext('2d') : null;
  const ctxOn = cvOn ? cvOn.getContext('2d') : null;

  function applyLayoutSize() {
    const vpWrap = document.getElementById('viewports');
    if (vpWrap) vpWrap.classList.toggle('single', !state.compare);

    if (state.compare) {
      fbOff = new FB(260, 156);
      fbOn = new FB(260, 156);
      presentScale = 2;
      if (cvOff) { cvOff.width = 520; cvOff.height = 312; }
      if (cvOn) { cvOn.width = 520; cvOn.height = 312; }
    } else {
      fbOff = new FB(320, 180);
      fbOn = new FB(320, 180);
      presentScale = 3;
      if (cvOn) { cvOn.width = 960; cvOn.height = 540; }
    }

    const btnCOn = document.getElementById('btnCompareOn');
    const btnCOff = document.getElementById('btnCompareOff');
    if (btnCOn) btnCOn.classList.toggle('active', state.compare);
    if (btnCOff) btnCOff.classList.toggle('active', !state.compare);
  }

  function applyViewButtons() {
    const bS = document.getElementById('btnViewSide');
    const bI = document.getElementById('btnViewIso');
    if (bS) bS.classList.toggle('active', state.view === 'side');
    if (bI) bI.classList.toggle('active', state.view === 'iso');
  }

  function syncModeBadge() {
    const badge = document.getElementById('modeBadge');
    const btnAuto = document.getElementById('btnAuto');
    if (badge) {
      badge.textContent = state.autoMode ? '自动演武中 · 按键立即接管' : '手动操控中 · 含 8f 输入缓冲';
      badge.classList.toggle('manual', !state.autoMode);
    }
    if (btnAuto) {
      btnAuto.classList.toggle('on', state.autoMode);
      btnAuto.textContent = state.autoMode ? '▶ 自动高燃演武: 开' : '▶ 恢复自动演武';
    }
  }

  function stepOneFrame() {
    // Auto-showcase choreography drives both worlds synchronously
    if (state.autoMode) {
      for (let i = 0; i < AUTO_SCRIPT.length; i++) {
        if (AUTO_SCRIPT[i].at === state.autoFrame) {
          worldOff.forceStartMove(AUTO_SCRIPT[i].move);
          worldOn.forceStartMove(AUTO_SCRIPT[i].move);
        }
      }
      state.autoFrame = (state.autoFrame + 1) % AUTO_LOOP_FRAMES;
    }

    worldOff.step(state.view, fbOff.w, fbOff.h);
    worldOn.step(state.view, fbOn.w, fbOn.h);
    state.totalSimFrames++;
  }

  function renderAll() {
    if (state.compare && ctxOff) {
      worldOff.render(fbOff, state.view);
      fbOff.present(ctxOff, presentScale, 0, 0);
    }
    if (ctxOn) {
      worldOn.render(fbOn, state.view);
      fbOn.present(ctxOn, presentScale, 0, 0);
    }
    syncTelemetryUI();
  }

  function syncTelemetryUI() {
    const h = worldOn.hunter;
    const d = worldOn.director;
    const tel = d.getTelemetry();

    const elMove = document.getElementById('tlMove');
    const elPhase = document.getElementById('tlPhase');
    const elCursor = document.getElementById('tlCursor');
    const segAnt = document.getElementById('segAnt');
    const segAct = document.getElementById('segAct');
    const segHit = document.getElementById('segHit');
    const segFol = document.getElementById('segFol');
    const segRec = document.getElementById('segRec');

    if (h.moveId && MOVES[h.moveId]) {
      const m = MOVES[h.moveId];
      const sum = Math.max(1, m.ant + m.act + m.hit + m.fol + m.rec);
      if (segAnt) segAnt.style.width = ((m.ant / sum) * 100).toFixed(1) + '%';
      if (segAct) segAct.style.width = ((m.act / sum) * 100).toFixed(1) + '%';
      if (segHit) segHit.style.width = ((m.hit / sum) * 100).toFixed(1) + '%';
      if (segFol) segFol.style.width = ((m.fol / sum) * 100).toFixed(1) + '%';
      if (segRec) segRec.style.width = ((m.rec / sum) * 100).toFixed(1) + '%';

      const phaseNames = {
        ant: '起手 Anticipation',
        act: '判定 Active',
        fol: '收刀惯性 Follow-Through',
        rec: '硬直 Recovery',
      };
      const dispPhase = d.hitstop > 0 ? ('顿帧卡肉 Hitstop (' + d.hitstop + 'f)') : (phaseNames[h.phase] || 'IDLE');
      if (elMove) elMove.textContent = '当前招式：' + m.label;
      if (elPhase) elPhase.textContent = '阶段：' + dispPhase + ' · 帧 ' + h.moveFrame + ' / ' + moveTotalFrames(m);

      // Compute timeline cursor percentage across the 5 visual bars
      let pct = 0;
      if (d.hitstop > 0) {
        const hp = d.hitstopTotal > 0 ? (d.hitstopElapsed / d.hitstopTotal) : 0.5;
        pct = (m.ant + m.act + hp * m.hit) / sum;
      } else if (h.phase === 'ant') {
        pct = (h.phaseFrac * m.ant) / sum;
      } else if (h.phase === 'act') {
        pct = (m.ant + h.phaseFrac * m.act) / sum;
      } else if (h.phase === 'fol') {
        pct = (m.ant + m.act + m.hit + h.phaseFrac * m.fol) / sum;
      } else {
        pct = (m.ant + m.act + m.hit + m.fol + h.phaseFrac * m.rec) / sum;
      }
      if (elCursor) elCursor.style.left = Math.min(99, Math.max(0, pct * 100)).toFixed(1) + '%';
    } else {
      if (elMove) elMove.textContent = '当前招式：' + worldOn.lastMoveLabel;
      if (elPhase) elPhase.textContent = '阶段：IDLE · 待命可瞬发';
      if (elCursor) elCursor.style.left = '0%';
    }

    const setText = (id, txt, cls) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.textContent = txt;
      if (cls !== undefined) el.className = cls;
    };

    const budgetCls = tel.budgetUsedFrames <= 18 ? 'ok' : 'bad';
    const flashCls = tel.wcagPass ? 'ok' : 'bad';
    setText('tlBudget', tel.budgetUsedFrames + 'f / 18f', budgetCls);
    setText('tlFlash', tel.flashCount1s + ' / 3 s⁻¹', flashCls);
    setText('tlBuffer', '命中 ' + tel.bufferedCount + ' · 丢弃 ' + tel.droppedCount);
    const bossTag = worldOn.boss.state === 'topple'
      ? 'TOPPLE 倒地硬直'
      : worldOn.boss.state === 'telegraph'
        ? '红光危技前兆'
        : worldOn.boss.woundActive
          ? '巡猎警戒 · 猩红伤口就绪'
          : '破甲重创';
    setText('tlBossState', bossTag);

    setText('mHitstop', tel.hitstop + 'f');
    setText('mBudget', tel.budgetUsedFrames + ' / 18f', 'v ' + (tel.budgetUsedFrames <= 18 ? 'ok' : 'warn'));
    setText('mTrauma', tel.trauma.toFixed(2) + ' (' + tel.camX + ',' + tel.camY + ')');
    setText('mFlash', tel.flashCount1s + ' / 3', 'v ' + (tel.wcagPass ? 'ok' : 'warn'));
    setText('mParticles', String(tel.particlesActive));
    setText('mBossHp', Math.round(worldOn.bossHp.value) + ' / ' + Math.round(worldOn.bossPoise.value));

    // Highlight active move button
    const moveBtns = document.querySelectorAll('#movesGrid .move-btn');
    const activeKey = (h.moveId === 'combo1' || h.moveId === 'combo2' || h.moveId === 'combo3') ? 'combo' : h.moveId;
    for (let i = 0; i < moveBtns.length; i++) {
      moveBtns[i].classList.toggle('active', moveBtns[i].getAttribute('data-move') === activeKey);
    }
  }

  function triggerManualMove(moveKey) {
    sharedAudio.unlock();
    state.autoMode = false;
    syncModeBadge();
    worldOff.queueMove(moveKey);
    worldOn.queueMove(moveKey);
  }

  function resetAll() {
    state.autoFrame = 0;
    worldOff.reset();
    worldOn.reset();
    renderAll();
  }

  // Bind UI controls
  function bindUI() {
    const on = (id, fn) => {
      const el = document.getElementById(id);
      if (el) el.addEventListener('click', fn);
    };

    on('btnCompareOn', () => { state.compare = true; applyLayoutSize(); renderAll(); });
    on('btnCompareOff', () => { state.compare = false; applyLayoutSize(); renderAll(); });
    on('btnViewSide', () => { state.view = 'side'; applyViewButtons(); renderAll(); });
    on('btnViewIso', () => { state.view = 'iso'; applyViewButtons(); renderAll(); });

    on('btnAuto', () => {
      sharedAudio.unlock();
      state.autoMode = !state.autoMode;
      syncModeBadge();
    });

    on('btnSlowMo', () => {
      state.slowMo = !state.slowMo;
      const btn = document.getElementById('btnSlowMo');
      if (btn) {
        btn.classList.toggle('warn', state.slowMo);
        btn.textContent = state.slowMo ? '🐢 慢放中: 0.35×' : '🐢 0.35× 逐帧慢放';
      }
    });

    on('btnMute', () => {
      state.muted = !state.muted;
      sharedAudio.setMuted(state.muted);
      const btn = document.getElementById('btnMute');
      if (btn) btn.textContent = state.muted ? '🔇 音效: 关' : '🔊 音效: 开';
    });

    on('btnReset', () => {
      resetAll();
    });

    on('btnTheme', () => {
      document.body.classList.toggle('light');
      const isLight = document.body.classList.contains('light');
      const btn = document.getElementById('btnTheme');
      if (btn) btn.textContent = isLight ? '🌙 深色' : '☀ 浅色';
    });

    const moveBtns = document.querySelectorAll('#movesGrid .move-btn');
    for (let i = 0; i < moveBtns.length; i++) {
      moveBtns[i].addEventListener('click', () => {
        triggerManualMove(moveBtns[i].getAttribute('data-move'));
      });
    }

    const chBoxes = document.querySelectorAll('#channelList input[data-ch]');
    for (let i = 0; i < chBoxes.length; i++) {
      chBoxes[i].addEventListener('change', () => {
        const key = chBoxes[i].getAttribute('data-ch');
        state.channels[key] = chBoxes[i].checked;
        if (key === 'audio') sharedAudio.setMuted(state.muted || !state.channels.audio);
      });
    }

    // Keyboard shortcuts (1-6, J/K/L/U/I/O, Space)
    window.addEventListener('keydown', (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      const k = e.key.toLowerCase();
      if (k === '1' || k === 'j') { e.preventDefault(); triggerManualMove('combo'); }
      else if (k === '2' || k === 'k') { e.preventDefault(); triggerManualMove('tcs'); }
      else if (k === '3' || k === 'l') { e.preventDefault(); triggerManualMove('tackle'); }
      else if (k === '4' || k === 'u') { e.preventDefault(); triggerManualMove('clash'); }
      else if (k === '5' || k === 'i') { e.preventDefault(); triggerManualMove('offset'); }
      else if (k === '6' || k === 'o') { e.preventDefault(); triggerManualMove('focus'); }
      else if (e.code === 'Space') { e.preventDefault(); triggerManualMove('roll'); }
    });
  }

  // Deterministic Test & Recording Surface
  const isAutoSceneParam = typeof window !== 'undefined' && /autoscene=1/i.test(window.location.search || '');
  let rafId = null;
  let accum = 0;
  let lastTs = 0;

  function rafLoop(ts) {
    if (!lastTs) lastTs = ts;
    const rawDt = Math.min(0.05, Math.max(0, (ts - lastTs) / 1000));
    lastTs = ts;
    accum += rawDt * (state.slowMo ? 0.35 : 1.0);
    const stepDt = 1 / 60;
    let stepped = false;
    while (accum >= stepDt) {
      stepOneFrame();
      accum -= stepDt;
      stepped = true;
    }
    if (stepped) renderAll();
    rafId = requestAnimationFrame(rafLoop);
  }

  root.ACTION_DEMO = {
    ready: true,
    fps: 60,
    get frames() {
      return AUTO_LOOP_FRAMES;
    },
    step(n) {
      const count = Math.max(1, (n === undefined ? 1 : n) | 0);
      for (let i = 0; i < count; i++) stepOneFrame();
      renderAll();
      return this.getState();
    },
    setCompare(bool) {
      state.compare = !!bool;
      applyLayoutSize();
      renderAll();
    },
    setView(v) {
      state.view = v === 'iso' ? 'iso' : 'side';
      applyViewButtons();
      renderAll();
    },
    setSlowMo(bool) {
      state.slowMo = !!bool;
      const btn = document.getElementById('btnSlowMo');
      if (btn) {
        btn.classList.toggle('warn', state.slowMo);
        btn.textContent = state.slowMo ? '🐢 慢放中: 0.35×' : '🐢 0.35× 逐帧慢放';
      }
    },
    triggerMove(name) {
      state.autoMode = false;
      syncModeBadge();
      worldOff.forceStartMove(name);
      worldOn.forceStartMove(name);
      renderAll();
    },
    reset() {
      resetAll();
    },
    getState() {
      return {
        ready: true,
        compare: state.compare,
        view: state.view,
        slowMo: state.slowMo,
        autoMode: state.autoMode,
        autoFrame: state.autoFrame,
        totalSimFrames: state.totalSimFrames,
        moveId: worldOn.hunter.moveId,
        phase: worldOn.hunter.phase,
        bossState: worldOn.boss.state,
        bossHp: Math.round(worldOn.bossHp.value),
        bossPoise: Math.round(worldOn.bossPoise.value),
        woundActive: worldOn.boss.woundActive,
        offTelemetry: worldOff.director.getTelemetry(),
        onTelemetry: worldOn.director.getTelemetry(),
      };
    },
  };

  // Boot cleanly
  bindUI();
  applyLayoutSize();
  applyViewButtons();
  syncModeBadge();
  renderAll();
  if (!isAutoSceneParam && typeof requestAnimationFrame !== 'undefined') {
    rafId = requestAnimationFrame(rafLoop);
  }
})(typeof window !== 'undefined' ? window : globalThis);
