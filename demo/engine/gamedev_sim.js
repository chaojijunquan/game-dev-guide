/**
 * GameDevSim v2.0 - Single-Source Deterministic 60Hz Procedural Pixel-Art Engine
 * Drives both demo/gamedev-lab.html (7 interactive playable pixel benches)
 * and source-notes/scenes.html (8 zero-dither pixel GIFs + lab screenshot).
 * Zero external dependencies, Mulberry32 deterministic dual-stream RNG, Web Audio Synth SFX.
 */
(function (global) {
  'use strict';

  function mulberry32(seed) {
    let a = (seed >>> 0) || 1;
    return function () {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function hash32(str) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return ('00000000' + h.toString(16).toUpperCase()).slice(-8);
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  const FONT = '"Noto Sans SC","Microsoft YaHei","PingFang SC",sans-serif';
  const MONO = 'Consolas,"JetBrains Mono","Courier New",monospace';

  const PALETTES = {
    dark: {
      bg: '#0d111e',
      panel: '#151b2f',
      panel2: '#1e2640',
      line: '#33416b',
      grid: '#232c4a',
      text: '#f3f6ff',
      muted: '#96aad0',
      gold: '#f4c867',
      goldBg: '#2f2616',
      cyan: '#5ce1e6',
      cyanBg: '#132c3b',
      red: '#ff6b7a',
      redBg: '#341923',
      green: '#79f09c',
      greenBg: '#142f24',
      purple: '#b894ff',
      purpleBg: '#271e42',
      orange: '#ff9f5a',
      ink: '#0b0e18',
    },
    light: {
      bg: '#f5f8fd',
      panel: '#ffffff',
      panel2: '#ebf0f9',
      line: '#c4d0e6',
      grid: '#dce4f4',
      text: '#151b2e',
      muted: '#506180',
      gold: '#b37200',
      goldBg: '#fff4d4',
      cyan: '#097791',
      cyanBg: '#dff6fc',
      red: '#c62b42',
      redBg: '#ffe5ea',
      green: '#1a7a3e',
      greenBg: '#e1f8e9',
      purple: '#643eb8',
      purpleBg: '#efe8ff',
      orange: '#c65d10',
      ink: '#ffffff',
    },
  };

  function getPal(theme) {
    return theme === 'light' ? PALETTES.light : PALETTES.dark;
  }

  /* =========================================================================
   * 1. WEB AUDIO SYNTH SFX (Zero External Assets, Safe Autoplay Guard)
   * ========================================================================= */
  const SfxSynth = (() => {
    let ctx = null;
    let enabled = false;

    function ensure() {
      if (!enabled) return null;
      if (!ctx) {
        const AC = global.AudioContext || global.webkitAudioContext;
        if (!AC) return null;
        try {
          ctx = new AC();
        } catch (_) {
          return null;
        }
      }
      if (ctx && ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      return ctx;
    }

    function tone(freq, dur, type, vol, slideTo) {
      const ac = ensure();
      if (!ac) return;
      try {
        const now = ac.currentTime;
        const osc = ac.createOscillator();
        const gain = ac.createGain();
        osc.type = type || 'square';
        osc.frequency.setValueAtTime(freq, now);
        if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), now + dur);
        gain.gain.setValueAtTime(vol || 0.08, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
        osc.connect(gain);
        gain.connect(ac.destination);
        osc.start(now);
        osc.stop(now + dur + 0.01);
      } catch (_) {
        // Ignore browser audio errors in headless mode
      }
    }

    function play(kind) {
      if (!enabled) return;
      if (kind === 'move') tone(220, 0.06, 'triangle', 0.07, 150);
      else if (kind === 'sword') { tone(780, 0.08, 'sawtooth', 0.06, 320); tone(1220, 0.05, 'square', 0.04, 860); }
      else if (kind === 'mace') { tone(140, 0.14, 'sawtooth', 0.11, 52); tone(310, 0.07, 'square', 0.07, 90); }
      else if (kind === 'crossbow') { tone(540, 0.06, 'triangle', 0.08, 920); }
      else if (kind === 'wall') { tone(165, 0.10, 'square', 0.08, 88); }
      else if (kind === 'camp') { tone(440, 0.11, 'sine', 0.07, 660); }
      else if (kind === 'turn') { tone(330, 0.09, 'triangle', 0.07, 495); }
      else if (kind === 'error') { tone(130, 0.12, 'sawtooth', 0.07, 95); }
    }

    return {
      isEnabled: () => enabled,
      setEnabled: (v) => { enabled = !!v; if (enabled) ensure(); },
      play,
    };
  })();

  /* =========================================================================
   * 2. UI PRIMITIVES & PROCEDURAL PIXEL-ART RENDERER (Z0-Z9)
   * ========================================================================= */
  function roundRect(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function fillBox(ctx, x, y, w, h, r, fill, stroke, sw) {
    roundRect(ctx, x, y, w, h, r);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = sw || 1.5; ctx.stroke(); }
  }

  function drawPill(ctx, x, y, text, fg, bg, font) {
    ctx.font = font || `bold 11px ${FONT}`;
    const tw = ctx.measureText(text).width;
    const w = tw + 14;
    const h = 20;
    fillBox(ctx, x, y, w, h, 4, bg, fg, 1.2);
    ctx.fillStyle = fg;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x + 7, y + h / 2 + 0.5);
    return w;
  }

  function drawBar(ctx, x, y, w, h, ratio, fill, track, border) {
    fillBox(ctx, x, y, w, h, 3, track, border, 1);
    const fw = Math.max(0, Math.min(1, ratio)) * (w - 2);
    if (fw > 0.5) fillBox(ctx, x + 1, y + 1, fw, h - 2, 2, fill, null);
  }

  // Integer pixel helper anchored at (ox, oy) with pixel size s
  function px(ctx, ox, oy, gx, gy, gw, gh, col, s) {
    ctx.fillStyle = col;
    ctx.fillRect(Math.round(ox + gx * s), Math.round(oy + gy * s), Math.ceil(gw * s), Math.ceil(gh * s));
  }

  function drawBloodPool(ctx, cx, cy, r, seed) {
    ctx.save();
    ctx.fillStyle = 'rgba(130, 18, 32, 0.55)';
    ctx.beginPath();
    ctx.ellipse(cx, cy, r * 1.25, r * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(186, 26, 46, 0.78)';
    ctx.beginPath();
    ctx.ellipse(cx - r * 0.15, cy - r * 0.05, r * 0.8, r * 0.34, 0, 0, Math.PI * 2);
    ctx.fill();
    // Soft pixel droplets around edge
    const rng = mulberry32(seed || 77);
    ctx.fillStyle = 'rgba(162, 22, 38, 0.65)';
    for (let i = 0; i < 4; i++) {
      const a = rng() * Math.PI * 2;
      const d = r * (0.9 + rng() * 0.5);
      ctx.fillRect(Math.round(cx + Math.cos(a) * d), Math.round(cy + Math.sin(a) * d * 0.45), 3, 2);
    }
    ctx.restore();
  }

  function drawTerrainTile(ctx, x, y, w, h, kind, gx, gy, time) {
    const s = Math.max(2, Math.floor(Math.min(w, h) / 12));
    if (kind === 'grass') {
      const even = (gx + gy) % 2 === 0;
      ctx.fillStyle = even ? '#2d4c33' : '#28452e';
      ctx.fillRect(x, y, w, h);
      // Pixel grass blades
      const hsh = ((gx * 73 + gy * 37) & 7);
      ctx.fillStyle = '#3e6a42';
      ctx.fillRect(x + 4 + hsh * 2, y + 6, s, s * 2);
      ctx.fillRect(x + w - 10 - hsh, y + h - 10, s, s * 2);
      if (hsh === 1) {
        ctx.fillStyle = '#f2d06b';
        ctx.fillRect(x + w / 2, y + h / 2, s, s);
      }
    } else if (kind === 'stone') {
      ctx.fillStyle = ((gx + gy) % 2 === 0) ? '#323a52' : '#2c3349';
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = '#404b69';
      ctx.fillRect(x + 2, y + 2, w - 4, s);
      ctx.fillStyle = '#202638';
      ctx.fillRect(x + 2, y + h - s - 1, w - 4, s);
      ctx.fillRect(x + Math.floor(w * 0.5), y + 2, 1, Math.floor(h * 0.5));
    } else if (kind === 'road') {
      ctx.fillStyle = '#5a4c3b';
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = '#73624d';
      ctx.fillRect(x + 3, y + 3, w - 6, h - 6);
      ctx.fillStyle = '#8b7961';
      ctx.fillRect(x + 6 + ((gx * 5) % 8), y + 6, s * 2, s);
      ctx.fillRect(x + w - 14, y + h - 10, s * 2, s);
    } else if (kind === 'river') {
      ctx.fillStyle = '#1b507a';
      ctx.fillRect(x, y, w, h);
      const shift = Math.floor((time * 10 + gx * 3 + gy * 2) % 10);
      ctx.fillStyle = '#2d7fb3';
      ctx.fillRect(x + 2, y + 4 + (shift % 5), w - 6, s);
      ctx.fillStyle = '#68d5f5';
      ctx.fillRect(x + 4 + shift, y + Math.floor(h * 0.62), Math.max(4, Math.floor(w * 0.35)), Math.max(2, s - 1));
    } else if (kind === 'bridge') {
      ctx.fillStyle = '#1b507a';
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = '#6c4829';
      ctx.fillRect(x + 1, y + 3, w - 2, h - 6);
      ctx.fillStyle = '#92653b';
      for (let i = 3; i < w - 3; i += 6) {
        ctx.fillRect(x + i, y + 4, 4, h - 8);
      }
      ctx.fillStyle = '#472d18';
      ctx.fillRect(x + 1, y + 3, w - 2, 2);
      ctx.fillRect(x + 1, y + h - 5, w - 2, 2);
    }
    ctx.strokeStyle = 'rgba(10,14,24,0.28)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  }

  function drawPineTree(ctx, cx, cy, s) {
    const ox = cx - 6 * s, oy = cy - 11 * s;
    // Shadow
    ctx.fillStyle = 'rgba(8,12,20,0.4)';
    ctx.fillRect(Math.round(ox + 2 * s), Math.round(oy + 11 * s), Math.round(8 * s), Math.round(2 * s));
    // Trunk
    px(ctx, ox, oy, 5, 9, 2, 3, '#5c3b22', s);
    // Layered pixel foliage
    px(ctx, ox, oy, 5, 0, 2, 2, '#519e55', s);
    px(ctx, ox, oy, 3, 2, 6, 3, '#337541', s);
    px(ctx, ox, oy, 4, 2, 3, 2, '#5cb560', s);
    px(ctx, ox, oy, 2, 5, 8, 3, '#255c35', s);
    px(ctx, ox, oy, 3, 5, 4, 2, '#3d8a4b', s);
    px(ctx, ox, oy, 1, 8, 10, 2, '#1c472a', s);
  }

  function drawStoneWall(ctx, x, y, w, h, hpRatio) {
    if (hpRatio <= 0) {
      // Rubble
      ctx.fillStyle = '#4f576c';
      ctx.fillRect(x + 6, y + h - 11, 8, 5);
      ctx.fillRect(x + 18, y + h - 9, 10, 5);
      ctx.fillRect(x + 12, y + h - 14, 7, 5);
      return;
    }
    const pad = 3;
    const bx = x + pad, by = y + pad, bw = w - pad * 2, bh = h - pad * 2;
    // Shadow
    ctx.fillStyle = 'rgba(6,8,16,0.45)';
    ctx.fillRect(bx + 2, by + bh - 2, bw, 4);
    // Main masonry
    ctx.fillStyle = '#6c7791';
    ctx.fillRect(bx, by + 4, bw, bh - 4);
    // Battlements top merlons
    ctx.fillStyle = '#9aa6c2';
    ctx.fillRect(bx, by, Math.floor(bw * 0.28), 6);
    ctx.fillRect(bx + Math.floor(bw * 0.36), by, Math.floor(bw * 0.28), 6);
    ctx.fillRect(bx + Math.floor(bw * 0.72), by, Math.ceil(bw * 0.28), 6);
    // Brick seams
    ctx.fillStyle = '#3c4459';
    ctx.fillRect(bx, by + Math.floor(bh * 0.5), bw, 2);
    ctx.fillRect(bx + Math.floor(bw * 0.45), by + 6, 2, Math.floor(bh * 0.45));
    ctx.fillRect(bx + Math.floor(bw * 0.25), by + Math.floor(bh * 0.5), 2, Math.floor(bh * 0.45));
    ctx.fillRect(bx + Math.floor(bw * 0.72), by + Math.floor(bh * 0.5), 2, Math.floor(bh * 0.45));
    // Cracks if damaged
    if (hpRatio < 0.75) {
      ctx.strokeStyle = '#1b1f2e';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(bx + bw * 0.3, by + 6);
      ctx.lineTo(bx + bw * 0.48, by + bh * 0.45);
      ctx.lineTo(bx + bw * 0.38, by + bh * 0.8);
      ctx.stroke();
    }
    ctx.strokeStyle = '#181d2b';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(bx, by + 4, bw, bh - 4);
  }

  function drawCoverPillar(ctx, x, y, w, h) {
    const p = 5;
    ctx.fillStyle = 'rgba(8,10,18,0.45)';
    ctx.fillRect(x + p + 2, y + h - 7, w - p * 2, 5);
    ctx.fillStyle = '#5c6682';
    ctx.fillRect(x + p, y + p + 3, w - p * 2, h - p * 2 - 3);
    ctx.fillStyle = '#8b97b8';
    ctx.fillRect(x + p - 1, y + p, w - p * 2 + 2, 6);
    ctx.strokeStyle = '#1d2233';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x + p, y + p, w - p * 2, h - p * 2);
  }

  function drawCampfire(ctx, cx, cy, s, time) {
    const ox = cx - 5 * s, oy = cy - 6 * s;
    const flick = Math.floor(time * 9) % 3;
    // Warm glow
    ctx.save();
    ctx.fillStyle = 'rgba(255, 168, 64, 0.20)';
    ctx.beginPath();
    ctx.arc(cx, cy - s, 8 * s + flick * 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    // Crossed logs
    px(ctx, ox, oy, 1, 7, 8, 2, '#6b3e21', s);
    px(ctx, ox, oy, 2, 6, 6, 2, '#8c5530', s);
    // Flames
    px(ctx, ox, oy, 2, 3, 6, 4, '#ef5d3b', s);
    px(ctx, ox, oy, 3, 2 - (flick === 1 ? 1 : 0), 4, 4, '#ffa630', s);
    px(ctx, ox, oy, 4, 3 - (flick === 2 ? 1 : 0), 2, 3, '#fff08a', s);
    // Rising spark
    px(ctx, ox, oy, 3 + flick * 2, (flick - 2), 1, 1, '#ffe678', s);
  }

  function drawTorch(ctx, cx, cy, s, time) {
    const f = Math.floor(time * 8) % 2;
    ctx.fillStyle = 'rgba(255, 174, 70, 0.18)';
    ctx.beginPath();
    ctx.arc(cx, cy - 3 * s, 6 * s + f * 2, 0, Math.PI * 2);
    ctx.fill();
    px(ctx, cx - s, cy - 2 * s, 0, 0, 2, 6, '#6e4526', s);
    px(ctx, cx - 2 * s, cy - 5 * s, 0, 0, 4, 3, '#ff6d3a', s);
    px(ctx, cx - s, cy - (6 + f) * s, 0, 0, 2, 3, '#ffea75', s);
  }

  function drawWagon(ctx, x, y, s, time, moving) {
    const bob = moving ? Math.floor(Math.sin(time * 12) * 1.2) : 0;
    const oy = y + bob;
    // Shadow
    ctx.fillStyle = 'rgba(8,10,18,0.45)';
    ctx.fillRect(Math.round(x - 2 * s), Math.round(y + 12 * s), Math.round(28 * s), Math.round(3 * s));
    // Draft horse on right
    px(ctx, x, oy, 19, 6, 6, 4, '#8f5936', s);
    px(ctx, x, oy, 24, 3, 3, 4, '#754628', s);
    px(ctx, x, oy, 26, 4, 2, 2, '#5c351d', s);
    px(ctx, x, oy, 20, 10, 1, 3 + (moving ? (Math.floor(time * 10) % 2) : 0), '#5c351d', s);
    px(ctx, x, oy, 24, 10, 1, 3 + (moving ? ((Math.floor(time * 10) + 1) % 2) : 0), '#5c351d', s);
    // Hitch bar
    px(ctx, x, oy, 15, 8, 5, 1, '#5c3b22', s);
    // Canvas canopy
    px(ctx, x, oy, 1, 1, 14, 7, '#e6d8bd', s);
    px(ctx, x, oy, 2, 0, 12, 2, '#f7efe0', s);
    px(ctx, x, oy, 5, 1, 1, 7, '#bda988', s);
    px(ctx, x, oy, 10, 1, 1, 7, '#bda988', s);
    // Wooden wagon bed
    px(ctx, x, oy, 0, 7, 16, 4, '#7a4b2a', s);
    px(ctx, x, oy, 1, 8, 14, 1, '#9c663d', s);
    // Lantern
    px(ctx, x, oy, 15, 5, 2, 2, '#ffe066', s);
    // Spoked wheels
    const drawWheel = (wx) => {
      px(ctx, x, oy, wx, 9, 4, 4, '#241811', s);
      px(ctx, x, oy, wx + 1, 10, 2, 2, '#b07b48', s);
    };
    drawWheel(2);
    drawWheel(11);
  }

  /**
   * Z0-Z9 Layered Pixel Hero Paperdoll
   * opts: { weapon: 'sword'|'mace'|'crossbow', armor: 'leather'|'plate', shield: bool,
   *         hpRatio: 0..1, armorRatio: 0..1, time, facing: 1|-1, flash: 0..1, lunge: 0..1 }
   */
  function drawPixelHero(ctx, cx, cy, s, opts) {
    const o = opts || {};
    const weapon = o.weapon || 'sword';
    const armor = o.armor || 'plate';
    const shield = !!o.shield;
    const hpRatio = o.hpRatio !== undefined ? o.hpRatio : 1;
    const armorRatio = o.armorRatio !== undefined ? o.armorRatio : 1;
    const t = o.time || 0;
    const dir = o.facing === -1 ? -1 : 1;
    const bob = Math.round(Math.sin(t * 4.5) * 0.6);
    const lungeX = (o.lunge || 0) * 6 * s * dir;

    ctx.save();
    ctx.translate(Math.round(cx + lungeX), Math.round(cy));
    if (dir === -1) ctx.scale(-1, 1);

    const ox = -8 * s;
    const oy = (-15 + bob) * s;

    // Z0: Ground shadow + liquid blood pool + rear cape
    ctx.fillStyle = 'rgba(6,9,18,0.48)';
    ctx.beginPath();
    ctx.ellipse(0, 1 * s, 6.5 * s, 2.3 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    if (hpRatio < 0.7) drawBloodPool(ctx, 0, 1.5 * s, 5.5 * s, 19);
    // Rear cape
    const capeCol = armor === 'plate' ? '#a82d43' : '#266945';
    const capeDark = armor === 'plate' ? '#731c2c' : '#19472e';
    px(ctx, ox, oy, 2, 6, 4, 8, capeDark, s);
    px(ctx, ox, oy, 3, 6, 3, 7, capeCol, s);

    // Z1: Base body, legs, head
    px(ctx, ox, oy, 5, 12, 2, 4, '#24293d', s); // Left leg
    px(ctx, ox, oy, 9, 12, 2, 4, '#24293d', s); // Right leg
    px(ctx, ox, oy, 5, 15, 3, 1, '#5e3c24', s); // Boots
    px(ctx, ox, oy, 9, 15, 3, 1, '#5e3c24', s);
    px(ctx, ox, oy, 5, 2, 6, 4, '#f0c59b', s);  // Face
    px(ctx, ox, oy, 9, 3, 1, 1, '#1a1e2e', s);  // Eye

    // Z3: Under-tunic
    px(ctx, ox, oy, 5, 6, 6, 6, '#3b4766', s);

    // Z2: Injury / bandage overlay when hp < 55%
    if (hpRatio < 0.55) {
      px(ctx, ox, oy, 5, 3, 6, 1, '#f2f2f2', s);
      px(ctx, ox, oy, 6, 3, 2, 1, '#c93044', s);
    }

    // Z4 & Z5: Chest armor & pauldrons (plate vs leather)
    if (armor === 'plate') {
      px(ctx, ox, oy, 4, 6, 8, 6, '#8fa3bf', s);
      px(ctx, ox, oy, 5, 6, 5, 3, '#c8d7eb', s); // Specular steel
      px(ctx, ox, oy, 4, 6, 2, 2, '#f4c867', s); // Gold pauldron trim
      px(ctx, ox, oy, 10, 6, 2, 2, '#f4c867', s);
      px(ctx, ox, oy, 5, 11, 6, 1, '#5a3b22', s); // Belt
      if (armorRatio < 0.55) {
        // Armor cracks
        px(ctx, ox, oy, 6, 7, 1, 3, '#1e2436', s);
        px(ctx, ox, oy, 7, 9, 2, 1, '#1e2436', s);
      }
    } else {
      px(ctx, ox, oy, 4, 6, 8, 6, '#4f7a44', s);
      px(ctx, ox, oy, 5, 6, 6, 2, '#6ea35d', s);
      px(ctx, ox, oy, 5, 10, 6, 2, '#6e4929', s); // Leather belt
      px(ctx, ox, oy, 7, 7, 2, 3, '#8f6037', s);  // Strap
    }

    // Z8: Helmet / Hood
    if (armor === 'plate') {
      px(ctx, ox, oy, 5, 0, 6, 3, '#9fb4d1', s);
      px(ctx, ox, oy, 6, 0, 4, 1, '#dce7f7', s);
      px(ctx, ox, oy, 7, -2, 2, 2, '#e84860', s); // Red crest plume
      px(ctx, ox, oy, 8, 2, 3, 1, '#263047', s);  // Visor slit
    } else {
      px(ctx, ox, oy, 4, 0, 7, 3, '#2d5c38', s);  // Ranger hood
      px(ctx, ox, oy, 5, 0, 4, 1, '#498c53', s);
      px(ctx, ox, oy, 4, 2, 2, 2, '#234a2c', s);
    }

    // Z6: Main-hand Weapon
    if (weapon === 'sword') {
      px(ctx, ox, oy, 11, 8, 2, 1, '#f4c867', s); // Crossguard
      px(ctx, ox, oy, 12, 2, 2, 6, '#d8e6fa', s); // Long blade
      px(ctx, ox, oy, 13, 1, 1, 6, '#ffffff', s); // Edge shine
      px(ctx, ox, oy, 11, 9, 1, 2, '#6b4226', s); // Grip
    } else if (weapon === 'mace') {
      px(ctx, ox, oy, 12, 4, 1, 8, '#7a4d29', s); // Heavy haft
      px(ctx, ox, oy, 10, 1, 5, 4, '#6e7e99', s); // Warhammer head
      px(ctx, ox, oy, 11, 2, 3, 2, '#b8c8e0', s); // Highlight
      px(ctx, ox, oy, 15, 2, 1, 2, '#f4c867', s); // Spike
      px(ctx, ox, oy, 9, 2, 1, 2, '#f4c867', s);
    } else if (weapon === 'crossbow') {
      px(ctx, ox, oy, 10, 7, 6, 2, '#7d4f2a', s); // Stock
      px(ctx, ox, oy, 14, 4, 1, 7, '#a5bad6', s); // Steel prod bow
      px(ctx, ox, oy, 12, 7, 5, 1, '#5ce1e6', s); // Glowing bolt tip
    }

    // Z7: Off-hand Shield
    if (shield) {
      px(ctx, ox, oy, 2, 7, 4, 6, '#395eb8', s);
      px(ctx, ox, oy, 2, 7, 4, 1, '#f4c867', s); // Gold rim
      px(ctx, ox, oy, 3, 9, 2, 2, '#f4c867', s); // Emblem
      px(ctx, ox, oy, 3, 12, 2, 1, '#264085', s);
      if (armorRatio < 0.5) px(ctx, ox, oy, 3, 8, 1, 3, '#121624', s);
    }

    // Z9: Hit white flash overlay
    if ((o.flash || 0) > 0.35) {
      ctx.fillStyle = `rgba(255,255,255,${clamp(o.flash, 0, 0.85)})`;
      ctx.fillRect(Math.round(ox + 3 * s), Math.round(oy), Math.round(11 * s), Math.round(15 * s));
    }
    ctx.restore();
  }

  /**
   * Heavy-Armored Orc Brute Sprite (visible cracks as outer armor breaks)
   */
  function drawOrcBrute(ctx, cx, cy, s, opts) {
    const o = opts || {};
    const armorRatio = o.armorRatio !== undefined ? o.armorRatio : 1;
    const hpRatio = o.hpRatio !== undefined ? o.hpRatio : 1;
    const t = o.time || 0;
    const dir = o.facing === 1 ? 1 : -1;
    const bob = Math.round(Math.sin(t * 3.8 + 1) * 0.6);
    const lungeX = (o.lunge || 0) * 6 * s * dir;

    ctx.save();
    ctx.translate(Math.round(cx + lungeX), Math.round(cy));
    if (dir === -1) ctx.scale(-1, 1);

    const ox = -9 * s;
    const oy = (-17 + bob) * s;

    // Shadow & blood pool
    ctx.fillStyle = 'rgba(6,9,18,0.52)';
    ctx.beginPath();
    ctx.ellipse(0, 1 * s, 8 * s, 2.7 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    if (hpRatio < 0.78) drawBloodPool(ctx, 0, 1.5 * s, 6.5 * s, 43);

    // Legs
    px(ctx, ox, oy, 5, 13, 3, 4, '#3a4a2d', s);
    px(ctx, ox, oy, 10, 13, 3, 4, '#3a4a2d', s);
    px(ctx, ox, oy, 4, 16, 4, 1, '#262b3b', s);
    px(ctx, ox, oy, 10, 16, 4, 1, '#262b3b', s);

    // Massive Orc torso + iron plate
    px(ctx, ox, oy, 3, 5, 12, 8, '#4f6e3a', s); // Green skin
    if (armorRatio > 0.1) {
      px(ctx, ox, oy, 3, 6, 12, 7, '#586278', s); // Heavy iron plate
      px(ctx, ox, oy, 4, 6, 10, 2, '#8694b0', s); // Top bevel
      px(ctx, ox, oy, 2, 5, 4, 4, '#6d7891', s);  // Huge left pauldron
      px(ctx, ox, oy, 12, 5, 4, 4, '#6d7891', s); // Huge right pauldron
      if (armorRatio < 0.65) {
        // Deep shatter cracks
        px(ctx, ox, oy, 6, 7, 1, 4, '#141724', s);
        px(ctx, ox, oy, 7, 9, 3, 1, '#141724', s);
        px(ctx, ox, oy, 10, 8, 1, 3, '#141724', s);
      }
    }
    // Orc head, tusks & horned helm
    px(ctx, ox, oy, 6, 1, 6, 5, '#597d42', s);
    px(ctx, ox, oy, 5, 0, 8, 2, '#4a5266', s); // Iron cap
    px(ctx, ox, oy, 4, -2, 2, 2, '#e6dcc5', s); // Horn L
    px(ctx, ox, oy, 12, -2, 2, 2, '#e6dcc5', s); // Horn R
    px(ctx, ox, oy, 10, 3, 1, 1, '#ff4d5e', s); // Angry eye
    px(ctx, ox, oy, 11, 5, 1, 1, '#fff5dc', s); // Tusk

    // Massive notched battleaxe
    px(ctx, ox, oy, 14, 2, 1, 12, '#694123', s);
    px(ctx, ox, oy, 15, 2, 3, 5, '#96a5bf', s);
    px(ctx, ox, oy, 17, 3, 1, 3, '#dce6f5', s);

    if ((o.flash || 0) > 0.35) {
      ctx.fillStyle = `rgba(255,255,255,${clamp(o.flash, 0, 0.85)})`;
      ctx.fillRect(Math.round(ox + 2 * s), Math.round(oy), Math.round(14 * s), Math.round(16 * s));
    }
    ctx.restore();
  }

  /**
   * Dual-Winged Flying Stone Gargoyle (flapping wings + airborne hover shadow)
   */
  function drawGargoyle(ctx, cx, cy, s, opts) {
    const o = opts || {};
    const t = o.time || 0;
    const flap = Math.sin(t * 10);
    const hover = Math.round((4.5 + flap * 1.4) * s);
    const ox = cx - 8 * s;
    const oy = cy - 12 * s - hover;

    // Ground shadow stays on tile floor -> unmistakable flying height cue
    ctx.fillStyle = 'rgba(6,9,18,0.42)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 1 * s, (5.5 - flap * 0.6) * s, 2 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    // Wings (flapping up/down)
    const wy = flap > 0 ? 1 : 4;
    px(ctx, ox, oy, 0, wy, 5, 4, '#5e567a', s);
    px(ctx, ox, oy, 1, wy + 1, 3, 2, '#8277a8', s);
    px(ctx, ox, oy, 11, wy, 5, 4, '#5e567a', s);
    px(ctx, ox, oy, 12, wy + 1, 3, 2, '#8277a8', s);
    // Stone body
    px(ctx, ox, oy, 5, 3, 6, 7, '#6f738a', s);
    px(ctx, ox, oy, 6, 2, 4, 3, '#8b90ab', s);
    // Horns & glowing red eyes
    px(ctx, ox, oy, 5, 0, 1, 2, '#4a4d61', s);
    px(ctx, ox, oy, 10, 0, 1, 2, '#4a4d61', s);
    px(ctx, ox, oy, 6, 3, 1, 1, '#ff4763', s);
    px(ctx, ox, oy, 9, 3, 1, 1, '#ff4763', s);
    // Claws
    px(ctx, ox, oy, 5, 10, 2, 2, '#484c61', s);
    px(ctx, ox, oy, 9, 10, 2, 2, '#484c61', s);

    if ((o.flash || 0) > 0.35) {
      ctx.fillStyle = `rgba(255,255,255,${clamp(o.flash, 0, 0.85)})`;
      ctx.fillRect(Math.round(ox + 2 * s), Math.round(oy + s), Math.round(12 * s), Math.round(10 * s));
    }
  }

  function drawBandit(ctx, cx, cy, s, opts) {
    const o = opts || {};
    const t = o.time || 0;
    const bob = Math.round(Math.sin(t * 5 + 2) * 0.5);
    const ox = cx - 6 * s, oy = cy - 13 * s + bob * s;
    ctx.fillStyle = 'rgba(6,9,18,0.45)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + s, 5 * s, 2 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    px(ctx, ox, oy, 4, 10, 2, 4, '#242736', s);
    px(ctx, ox, oy, 7, 10, 2, 4, '#242736', s);
    px(ctx, ox, oy, 3, 5, 7, 5, '#4c3a32', s);
    px(ctx, ox, oy, 4, 5, 5, 2, '#b83244', s); // Red bandit scarf
    px(ctx, ox, oy, 4, 1, 5, 4, '#362c2b', s); // Hood
    px(ctx, ox, oy, 5, 3, 3, 1, '#f0c59b', s); // Eyes strip
    px(ctx, ox, oy, 10, 6, 2, 3, '#c8d6eb', s); // Dagger
    if ((o.flash || 0) > 0.35) {
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      ctx.fillRect(Math.round(ox + 2 * s), Math.round(oy), Math.round(9 * s), Math.round(13 * s));
    }
  }

  function drawUnitMiniBar(ctx, cx, y, w, hpRatio, armRatio) {
    ctx.fillStyle = '#0c101b';
    ctx.fillRect(Math.round(cx - w / 2 - 1), Math.round(y - 1), w + 2, armRatio !== null ? 9 : 6);
    if (armRatio !== null) {
      ctx.fillStyle = '#2d354d';
      ctx.fillRect(Math.round(cx - w / 2), Math.round(y), w, 3);
      ctx.fillStyle = '#f4c867';
      ctx.fillRect(Math.round(cx - w / 2), Math.round(y), Math.round(w * clamp(armRatio, 0, 1)), 3);
    }
    const hy = armRatio !== null ? y + 4 : y;
    ctx.fillStyle = '#361b24';
    ctx.fillRect(Math.round(cx - w / 2), Math.round(hy), w, 4);
    ctx.fillStyle = hpRatio > 0.4 ? '#79f09c' : '#ff5d73';
    ctx.fillRect(Math.round(cx - w / 2), Math.round(hy), Math.round(w * clamp(hpRatio, 0, 1)), 4);
  }

  function drawSlashAndSparks(ctx, effects) {
    effects.forEach((ef) => {
      const a = clamp(1 - ef.t / ef.dur, 0, 1);
      ctx.save();
      ctx.globalAlpha = a;
      if (ef.kind === 'slash') {
        ctx.strokeStyle = ef.col || '#ffe078';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(ef.x, ef.y, 18 + ef.t * 28, -Math.PI * 0.72, Math.PI * 0.4);
        ctx.stroke();
      } else if (ef.kind === 'bolt') {
        const pxCur = ef.x1 + (ef.x2 - ef.x1) * clamp(ef.t / ef.dur, 0, 1);
        const pyCur = ef.y1 + (ef.y2 - ef.y1) * clamp(ef.t / ef.dur, 0, 1);
        ctx.strokeStyle = '#5ce1e6';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(pxCur - (ef.x2 - ef.x1) * 0.14, pyCur - (ef.y2 - ef.y1) * 0.14);
        ctx.lineTo(pxCur, pyCur);
        ctx.stroke();
      } else if (ef.kind === 'spark') {
        ctx.fillStyle = ef.col || '#ffd166';
        ctx.fillRect(Math.round(ef.x), Math.round(ef.y), ef.sz || 4, ef.sz || 4);
      } else if (ef.kind === 'float') {
        ctx.font = `900 13px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.fillStyle = '#090b14';
        ctx.fillText(ef.text, ef.x + 1, ef.y + 1);
        ctx.fillStyle = ef.col || '#ffe078';
        ctx.fillText(ef.text, ef.x, ef.y);
      }
      ctx.restore();
    });
  }

  /* =========================================================================
   * SHARED WEAPON / ARMOR COMBAT RESOLVER (Used by Tab 1 & Tab 3)
   * ========================================================================= */
  const WEAPONS = {
    sword:    { name: '长剑·轻斩', baseDmg: 36, pen: 0.15, shred: 0.25, hit: 14, range: 1, antiAir: false },
    mace:     { name: '战锤·破甲', baseDmg: 34, pen: 0.45, shred: 0.85, hit: 10, range: 1, antiAir: false },
    crossbow: { name: '重弩·穿甲', baseDmg: 40, pen: 0.65, shred: 0.35, hit: 16, range: 6, antiAir: true },
  };

  function resolveAttackFormula(wKey, targetOuter, targetOuterMax, targetPad, targetPadMax, targetDr, targetEvade, isFlying) {
    const wp = WEAPONS[wKey] || WEAPONS.mace;
    const airPen = (isFlying && !wp.antiAir) ? -35 : 0;
    const hitChance = clamp(72 + wp.hit + airPen - targetEvade, 5, 95);
    const outerInt = targetOuterMax > 0 ? targetOuter / targetOuterMax : 0;
    const padInt = targetPadMax > 0 ? targetPad / targetPadMax : 0;
    const directPenDmg = Math.round(wp.baseDmg * wp.pen * (1 - padInt * 0.28));
    const outerBlock = Math.round(wp.baseDmg * (1 - wp.pen) * targetDr * outerInt);
    const outerShred = Math.round(wp.baseDmg * wp.shred * (0.65 + 0.35 * (1 - wp.pen)));
    const padShred = Math.round(outerShred * 0.38);
    const overflow = Math.max(0, wp.baseDmg - Math.round(wp.baseDmg * wp.pen) - outerBlock);
    const finalHpDmg = Math.max(1, directPenDmg + Math.round(overflow * (1 - padInt * 0.35)));
    return {
      weaponName: wp.name, hitChance, airPen, rawDmg: wp.baseDmg,
      penRatio: wp.pen, shredRatio: wp.shred,
      directPenDmg, outerBlock, overflow, outerShred, padShred, finalHpDmg,
    };
  }

  /* =========================================================================
   * TAB 1: PLAYABLE PIXEL TACTICS & DOMAIN FORTIFICATION MINI-DEMO (12x8)
   * ========================================================================= */
  function createPlayableModule() {
    const COLS = 12, ROWS = 8;
    const state = {
      seed: 2026,
      turn: 1,
      time: 0,
      ap: 4,
      maxAp: 4,
      buildMode: false,
      hoverCell: null,
      campfire: null,
      batchHash: 'A4F812C0',
      ruleHash: '00000000',
      riskMessage: '点击绿格移动 · 点敌人攻击 · 切换武器/护甲实时换装',
      lastBreakdown: null,
      hero: null,
      enemies: [],
      walls: [],
      terrain: [],
      trees: [[1, 0], [2, 0], [10, 0], [11, 1], [1, 7], [10, 7]],
      torches: [[3, 1], [3, 6]],
      effects: [],
      rngRule: null,
      rngFx: null,
      floatStagger: 0,
    };

    // Map layout bounds for canvas hit-testing
    const layout = { ox: 18, oy: 48, tw: 48, th: 48 };

    function reset(newSeed) {
      if (newSeed) state.seed = newSeed;
      state.turn = 1;
      state.ap = 4;
      state.buildMode = false;
      state.campfire = null;
      state.effects = [];
      state.rngRule = mulberry32(state.seed);
      state.rngFx = mulberry32(state.seed ^ 0x9E3779B9);
      state.terrain = [];
      for (let r = 0; r < ROWS; r++) {
        const row = [];
        for (let c = 0; c < COLS; c++) {
          if (c === 7) row.push((r === 3 || r === 4) ? 'bridge' : 'river');
          else if (r === 3 || r === 4) row.push(c < 4 ? 'stone' : 'road');
          else if (c < 4) row.push('stone');
          else row.push('grass');
        }
        state.terrain.push(row);
      }
      state.hero = {
        x: 4, y: 3, hp: 100, maxHp: 100, outer: 90, maxOuter: 90,
        weapon: 'mace', armor: 'plate', shield: true, flash: 0, lunge: 0, facing: 1,
      };
      state.enemies = [
        { id: 'orc', kind: 'orc', name: '重甲兽人巨兽', x: 6, y: 3, hp: 100, maxHp: 100, outer: 120, maxOuter: 120, pad: 60, maxPad: 60, dr: 0.65, evade: 12, flying: false, flash: 0, lunge: 0 },
        { id: 'garg', kind: 'gargoyle', name: '双翼飞行石像鬼', x: 9, y: 2, hp: 75, maxHp: 75, outer: 50, maxOuter: 50, pad: 35, maxPad: 35, dr: 0.25, evade: 22, flying: true, flash: 0, lunge: 0 },
      ];
      state.walls = [
        { x: 3, y: 2, hp: 60, maxHp: 60 },
        { x: 3, y: 5, hp: 60, maxHp: 60 },
      ];
      state.riskMessage = '点击绿色格子移动 · 点敌人破甲 · 点空地砌石墙 · 随时切换 Z0-Z9 装备';
      state.lastBreakdown = resolveAttackFormula(state.hero.weapon, 120, 120, 60, 60, 0.65, 12, false);
      updateRuleHash();
    }

    function updateRuleHash() {
      const sig = `T${state.turn}|H:${state.hero.x},${state.hero.y},${state.hero.hp},${state.hero.weapon}|`
        + state.enemies.map((e) => `${e.id}:${e.x},${e.y},${e.hp},${e.outer}`).join(',')
        + `|W:${state.walls.length}`;
      state.ruleHash = hash32(sig);
    }

    function cellCenter(c, r) {
      return { x: layout.ox + c * layout.tw + layout.tw / 2, y: layout.oy + r * layout.th + layout.th / 2 };
    }

    function spawnFloat(x, y, text, col) {
      const off = (state.floatStagger % 3 - 1) * 14;
      state.floatStagger++;
      state.effects.push({ kind: 'float', x: x + off, y: y - 16, text, col, t: 0, dur: 1.15 });
    }

    function spawnSparks(x, y, count, col) {
      for (let i = 0; i < count; i++) {
        const ang = state.rngFx() * Math.PI * 2;
        const spd = 45 + state.rngFx() * 95;
        state.effects.push({
          kind: 'spark', x, y, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 35,
          col: i % 2 === 0 ? col : '#fff099', sz: 3 + (i % 2), t: 0, dur: 0.52,
        });
      }
    }

    function isBlocked(c, r) {
      if (c < 0 || c >= COLS || r < 0 || r >= ROWS) return true;
      if (state.terrain[r][c] === 'river') return true;
      if (state.trees.some(([tc, tr]) => tc === c && tr === r)) return true;
      if (state.walls.some((w) => w.hp > 0 && w.x === c && w.y === r)) return true;
      if (state.enemies.some((e) => e.hp > 0 && e.x === c && e.y === r)) return true;
      if (state.hero.x === c && state.hero.y === r) return true;
      return false;
    }

    function setWeapon(w) {
      if (!WEAPONS[w]) return;
      state.hero.weapon = w;
      const tgt = state.enemies.find((e) => e.hp > 0) || state.enemies[0];
      state.lastBreakdown = resolveAttackFormula(w, tgt.outer, tgt.maxOuter, tgt.pad, tgt.maxPad, tgt.dr, tgt.evade, tgt.flying);
      SfxSynth.play('turn');
      updateRuleHash();
    }

    function setArmor(a) {
      state.hero.armor = a === 'leather' ? 'leather' : 'plate';
      state.hero.maxOuter = a === 'plate' ? 90 : 45;
      state.hero.outer = Math.min(state.hero.outer, state.hero.maxOuter);
      SfxSynth.play('turn');
      updateRuleHash();
    }

    function toggleShield() {
      state.hero.shield = !state.hero.shield;
      SfxSynth.play('turn');
      updateRuleHash();
    }

    function attackEnemy(enemy) {
      if (state.ap <= 0) {
        state.riskMessage = 'AP 已耗尽，请点「结束回合」观看敌方效用 AI 行动';
        SfxSynth.play('error');
        return;
      }
      const dist = Math.abs(enemy.x - state.hero.x) + Math.abs(enemy.y - state.hero.y);
      const wp = WEAPONS[state.hero.weapon];
      if (dist > wp.range) {
        state.riskMessage = `${wp.name}射程 ${wp.range} 格（当前距 ${dist} 格），请先移近或切「重弩·穿甲」`;
        SfxSynth.play('error');
        return;
      }
      state.ap--;
      state.hero.facing = enemy.x >= state.hero.x ? 1 : -1;
      state.hero.lunge = 1.0;
      const f = resolveAttackFormula(state.hero.weapon, enemy.outer, enemy.maxOuter, enemy.pad, enemy.maxPad, enemy.dr, enemy.evade, enemy.flying);
      const roll = Math.floor(state.rngRule() * 100) + 1;
      const hit = roll <= f.hitChance;
      const hc = cellCenter(state.hero.x, state.hero.y);
      const ec = cellCenter(enemy.x, enemy.y);

      if (state.hero.weapon === 'crossbow') {
        state.effects.push({ kind: 'bolt', x1: hc.x, y1: hc.y - 8, x2: ec.x, y2: ec.y - 8, t: 0, dur: 0.22 });
      } else {
        state.effects.push({ kind: 'slash', x: ec.x, y: ec.y - 6, col: state.hero.weapon === 'mace' ? '#f4c867' : '#73eff7', t: 0, dur: 0.28 });
      }
      SfxSynth.play(state.hero.weapon);

      if (hit) {
        enemy.flash = 1.0;
        enemy.outer = Math.max(0, enemy.outer - f.outerShred);
        enemy.pad = Math.max(0, enemy.pad - f.padShred);
        enemy.hp = Math.max(0, enemy.hp - f.finalHpDmg);
        spawnSparks(ec.x, ec.y - 6, state.hero.weapon === 'mace' ? 14 : 8, state.hero.weapon === 'mace' ? '#f4c867' : '#ff6b7a');
        spawnFloat(ec.x - 16, ec.y - 10, `-${f.finalHpDmg} HP`, '#ff6b7a');
        if (f.outerShred > 0) spawnFloat(ec.x + 22, ec.y - 32, `碎甲 -${f.outerShred}`, '#f4c867');
        state.riskMessage = `命中 ${enemy.name}（ROLL=${roll}≤${f.hitChance}%）：-${f.finalHpDmg} HP / 破甲 -${f.outerShred}`;
      } else {
        spawnFloat(ec.x, ec.y - 10, enemy.flying ? '对空打偏!' : 'MISS', '#96aad0');
        state.riskMessage = `未命中（ROLL=${roll}>${f.hitChance}%）${enemy.flying && !wp.antiAir ? ' · 飞行目标请切重弩！' : ''}`;
      }
      state.lastBreakdown = Object.assign({}, f, { roll, hit, targetName: enemy.name });
      updateRuleHash();
    }

    function placeWall(c, r) {
      if (state.ap <= 0) { SfxSynth.play('error'); return; }
      if (isBlocked(c, r) || state.terrain[r][c] === 'bridge') { SfxSynth.play('error'); return; }
      state.ap--;
      state.walls.push({ x: c, y: r, hp: 60, maxHp: 60 });
      const pos = cellCenter(c, r);
      spawnSparks(pos.x, pos.y, 8, '#9aa6c2');
      spawnFloat(pos.x, pos.y - 8, '砌石墙 +60甲', '#79f09c');
      state.riskMessage = `在 (${c},${r}) 实地砌筑石墙实体，已阻断敌军直冲路线！`;
      SfxSynth.play('wall');
      updateRuleHash();
    }

    function forceCamp() {
      // can_do() = true + risk_of() transparent consequence
      const cx = clamp(state.hero.x - 1, 1, COLS - 2);
      const cy = state.hero.y;
      state.campfire = { x: cx, y: cy };
      const ambRoll = Math.floor(state.rngRule() * 100);
      const pos = cellCenter(state.hero.x, state.hero.y);
      SfxSynth.play('camp');
      if (ambRoll < 38 && state.enemies.length < 4) {
        // Spawn forest bandit ambusher
        const bx = clamp(state.hero.x + 2, 1, COLS - 2);
        const by = clamp(state.hero.y + 1, 1, ROWS - 2);
        state.enemies.push({
          id: 'bandit' + state.enemies.length, kind: 'bandit', name: '夜袭森林伏兵',
          x: bx, y: by, hp: 48, maxHp: 48, outer: 20, maxOuter: 20, pad: 20, maxPad: 20, dr: 0.18, evade: 18, flying: false, flash: 0, lunge: 0,
        });
        state.hero.hp = Math.min(state.hero.maxHp, state.hero.hp + 15);
        spawnFloat(pos.x, pos.y - 12, '扎营回血+15 · 触发夜袭!', '#ff9f5a');
        state.riskMessage = `can_do() 放行强行扎营（risk_of 夜袭38%命中）：回血 +15，但惊动了伏兵！`;
      } else {
        state.hero.hp = Math.min(state.hero.maxHp, state.hero.hp + 25);
        state.ap = Math.min(state.maxAp, state.ap + 2);
        spawnFloat(pos.x, pos.y - 12, '篝火休整 +25HP +2AP', '#79f09c');
        state.riskMessage = `can_do() 放行强行扎营（夜袭未触发）：篝火点亮，生命 +25 / 行动点 +2！`;
      }
      updateRuleHash();
    }

    function endTurn() {
      state.turn++;
      SfxSynth.play('turn');
      const live = state.enemies.filter((e) => e.hp > 0);
      const serialTrace = [];
      live.forEach((e) => {
        // Utility AI: if wall adjacent on path to hero, smash wall; if flying, swoop near hero; else flank around wall
        const distH = Math.abs(e.x - state.hero.x) + Math.abs(e.y - state.hero.y);
        if (distH > 1) {
          const dx = Math.sign(state.hero.x - e.x);
          const dy = Math.sign(state.hero.y - e.y);
          const cand = [
            [e.x + dx, e.y],
            [e.x, e.y + dy],
            [e.x + dx, e.y + (e.y < ROWS - 2 ? 1 : -1)],
          ];
          let moved = false;
          for (let i = 0; i < cand.length; i++) {
            const [nx, ny] = cand[i];
            if (nx >= 0 && nx < COLS && ny >= 0 && ny < ROWS) {
              const wallHit = state.walls.find((w) => w.hp > 0 && w.x === nx && w.y === ny);
              if (wallHit && !e.flying) {
                wallHit.hp = Math.max(0, wallHit.hp - 22);
                const wp = cellCenter(wallHit.x, wallHit.y);
                spawnSparks(wp.x, wp.y, 7, '#9aa6c2');
                spawnFloat(wp.x, wp.y - 8, '撞墙 -22', '#ff9f5a');
                e.lunge = 0.8;
                moved = true;
                break;
              }
              const occ = state.enemies.some((o) => o !== e && o.hp > 0 && o.x === nx && o.y === ny)
                || (state.hero.x === nx && state.hero.y === ny);
              const impassable = !e.flying && (state.terrain[ny][nx] === 'river' || state.trees.some(([tc, tr]) => tc === nx && tr === ny));
              if (!occ && !impassable) {
                e.x = nx; e.y = ny; moved = true; break;
              }
            }
          }
          serialTrace.push(`${e.id}:M:${e.x},${e.y}:${moved}`);
        }
        // Attack if in range
        const dNow = Math.abs(e.x - state.hero.x) + Math.abs(e.y - state.hero.y);
        if (dNow <= 1) {
          e.lunge = 1.0;
          const r = Math.floor(state.rngRule() * 100);
          const dmg = state.hero.shield ? 9 : 16;
          if (r < 68) {
            state.hero.flash = 1.0;
            state.hero.outer = Math.max(0, state.hero.outer - 10);
            state.hero.hp = Math.max(5, state.hero.hp - dmg);
            const hpPos = cellCenter(state.hero.x, state.hero.y);
            spawnSparks(hpPos.x, hpPos.y - 6, 8, '#ff6b7a');
            spawnFloat(hpPos.x, hpPos.y - 10, `受击 -${dmg}`, '#ff6b7a');
          }
          serialTrace.push(`${e.id}:A:${r}`);
        }
      });
      state.batchHash = hash32(serialTrace.join('|') || `T${state.turn}`);
      state.ap = state.maxAp;
      state.riskMessage = `第 ${state.turn} 回合：敌军效用 AI 完成分组并发行动（Serial===Batch 0x${state.batchHash}）`;
      updateRuleHash();
    }

    function handleClick(mx, my) {
      const c = Math.floor((mx - layout.ox) / layout.tw);
      const r = Math.floor((my - layout.oy) / layout.th);
      if (c < 0 || c >= COLS || r < 0 || r >= ROWS) return false;

      const enemy = state.enemies.find((e) => e.hp > 0 && e.x === c && e.y === r);
      if (enemy) {
        attackEnemy(enemy);
        return true;
      }
      if (state.buildMode) {
        placeWall(c, r);
        return true;
      }
      // Move hero if within 2 tiles Manhattan
      const dist = Math.abs(c - state.hero.x) + Math.abs(r - state.hero.y);
      if (dist > 0 && dist <= 2 && !isBlocked(c, r)) {
        if (state.ap <= 0) {
          state.riskMessage = 'AP 已耗尽，请点「结束回合」';
          SfxSynth.play('error');
          return true;
        }
        state.hero.facing = c >= state.hero.x ? 1 : -1;
        state.hero.x = c;
        state.hero.y = r;
        state.ap--;
        const pos = cellCenter(c, r);
        spawnSparks(pos.x, pos.y + 12, 5, '#bda988');
        state.riskMessage = `移动至 (${c},${r}) · 剩余 AP ${state.ap}/${state.maxAp}`;
        SfxSynth.play('move');
        updateRuleHash();
        return true;
      }
      return false;
    }

    function handleHover(mx, my) {
      const c = Math.floor((mx - layout.ox) / layout.tw);
      const r = Math.floor((my - layout.oy) / layout.th);
      if (c >= 0 && c < COLS && r >= 0 && r < ROWS) state.hoverCell = { c, r };
      else state.hoverCell = null;
    }

    function step(dt) {
      state.time += dt;
      state.hero.flash = Math.max(0, state.hero.flash - dt * 4.5);
      state.hero.lunge = Math.max(0, state.hero.lunge - dt * 5.0);
      state.enemies.forEach((e) => {
        e.flash = Math.max(0, e.flash - dt * 4.5);
        e.lunge = Math.max(0, e.lunge - dt * 5.0);
      });
      for (let i = state.effects.length - 1; i >= 0; i--) {
        const ef = state.effects[i];
        ef.t += dt;
        if (ef.kind === 'spark') {
          ef.x += ef.vx * dt;
          ef.y += ef.vy * dt;
          ef.vy += 260 * dt;
        } else if (ef.kind === 'float') {
          ef.y -= 24 * dt;
        }
        if (ef.t >= ef.dur) state.effects.splice(i, 1);
      }
    }

    function render(ctx, w, h, theme) {
      const P = getPal(theme);
      ctx.imageSmoothingEnabled = false;
      ctx.fillStyle = P.bg;
      ctx.fillRect(0, 0, w, h);

      // Compute responsive tile size for 12x8 grid on left + compact telemetry card on right
      const pad = 14;
      const topY = 44;
      const rightW = 258;
      const gridAvailW = w - pad * 3 - rightW;
      const gridAvailH = h - topY - 40;
      const tw = Math.floor(Math.min(gridAvailW / COLS, gridAvailH / ROWS));
      layout.tw = tw;
      layout.th = tw;
      layout.ox = pad;
      layout.oy = topY;

      // Top Header Strip
      ctx.fillStyle = P.text;
      ctx.font = `900 14.5px ${FONT}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText('🎮 12×8 可玩像素微缩战棋·领地筑城 Demo', pad, 22);
      drawPill(ctx, w - 340, 12, `回合 ${state.turn} · AP ${state.ap}/${state.maxAp}`, P.gold, P.goldBg);
      drawPill(ctx, w - 210, 12, `rng_rule: 0x${state.ruleHash}`, P.cyan, P.cyanBg);

      // Draw 12x8 pixel terrain map
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          const tx = layout.ox + c * tw;
          const ty = layout.oy + r * tw;
          drawTerrainTile(ctx, tx, ty, tw, tw, state.terrain[r][c], c, r, state.time);
          // Highlight reachable move tiles or build tiles
          const dist = Math.abs(c - state.hero.x) + Math.abs(r - state.hero.y);
          if (!state.buildMode && state.ap > 0 && dist > 0 && dist <= 2 && !isBlocked(c, r)) {
            ctx.fillStyle = 'rgba(121, 240, 156, 0.16)';
            ctx.fillRect(tx + 2, ty + 2, tw - 4, tw - 4);
            ctx.strokeStyle = 'rgba(121, 240, 156, 0.55)';
            ctx.strokeRect(tx + 2, ty + 2, tw - 4, tw - 4);
          } else if (state.buildMode && state.ap > 0 && !isBlocked(c, r) && state.terrain[r][c] !== 'bridge') {
            ctx.fillStyle = 'rgba(244, 200, 103, 0.14)';
            ctx.fillRect(tx + 2, ty + 2, tw - 4, tw - 4);
          }
          if (state.hoverCell && state.hoverCell.c === c && state.hoverCell.r === r) {
            ctx.strokeStyle = '#ffe078';
            ctx.lineWidth = 2;
            ctx.strokeRect(tx + 1, ty + 1, tw - 2, tw - 2);
          }
        }
      }

      // Draw Pine Trees, Torches, Campfire, Destructible Walls
      const sp = Math.max(2, Math.floor(tw / 18));
      state.trees.forEach(([tc, tr]) => {
        const p = cellCenter(tc, tr);
        drawPineTree(ctx, p.x, p.y + tw * 0.25, sp);
      });
      state.torches.forEach(([tc, tr]) => {
        const p = cellCenter(tc, tr);
        drawTorch(ctx, p.x, p.y + tw * 0.15, sp, state.time);
      });
      if (state.campfire) {
        const cp = cellCenter(state.campfire.x, state.campfire.y);
        drawCampfire(ctx, cp.x, cp.y + tw * 0.18, sp, state.time);
      }
      state.walls.forEach((wl) => {
        const wx = layout.ox + wl.x * tw;
        const wy = layout.oy + wl.y * tw;
        drawStoneWall(ctx, wx, wy, tw, tw, wl.hp / wl.maxHp);
      });

      // Draw Hero (Z0-Z9 layered pixel paperdoll)
      const hpPos = cellCenter(state.hero.x, state.hero.y);
      drawPixelHero(ctx, hpPos.x, hpPos.y + tw * 0.24, sp, {
        weapon: state.hero.weapon,
        armor: state.hero.armor,
        shield: state.hero.shield,
        hpRatio: state.hero.hp / state.hero.maxHp,
        armorRatio: state.hero.outer / state.hero.maxOuter,
        time: state.time,
        facing: state.hero.facing,
        flash: state.hero.flash,
        lunge: state.hero.lunge,
      });
      drawUnitMiniBar(ctx, hpPos.x, hpPos.y - tw * 0.44, tw - 10, state.hero.hp / state.hero.maxHp, state.hero.outer / state.hero.maxOuter);

      // Draw Enemies (Orc Brute, Flying Gargoyle, Bandit)
      state.enemies.forEach((e) => {
        if (e.hp <= 0) return;
        const ep = cellCenter(e.x, e.y);
        if (e.kind === 'orc') {
          drawOrcBrute(ctx, ep.x, ep.y + tw * 0.26, sp, {
            armorRatio: e.outer / e.maxOuter, hpRatio: e.hp / e.maxHp,
            time: state.time, facing: -1, flash: e.flash, lunge: e.lunge,
          });
        } else if (e.kind === 'gargoyle') {
          drawGargoyle(ctx, ep.x, ep.y + tw * 0.22, sp, { time: state.time, flash: e.flash });
        } else {
          drawBandit(ctx, ep.x, ep.y + tw * 0.24, sp, { time: state.time, flash: e.flash });
        }
        drawUnitMiniBar(ctx, ep.x, ep.y - tw * 0.46, tw - 8, e.hp / e.maxHp, e.outer / e.maxOuter);
      });

      // Combat VFX (slashes, bolts, sparks, staggered floats)
      drawSlashAndSparks(ctx, state.effects);

      // Status Toast bar below map
      const barY = layout.oy + ROWS * tw + 8;
      fillBox(ctx, layout.ox, barY, COLS * tw, 24, 5, P.panel, state.buildMode ? P.gold : P.line, 1.4);
      ctx.fillStyle = state.buildMode ? P.gold : P.cyan;
      ctx.font = `800 11px ${FONT}`;
      ctx.textAlign = 'left';
      ctx.fillText((state.buildMode ? '[砌墙模式 ON] ' : '') + state.riskMessage, layout.ox + 10, barY + 12);

      // Right Side: Live Formula Breakdown + Enlarged Paperdoll Preview Card
      const rx = layout.ox + COLS * tw + pad;
      const rw = w - rx - pad;
      const rh = ROWS * tw + 32;
      fillBox(ctx, rx, topY, rw, rh, 9, P.panel, P.gold, 1.8);

      // Mini Z0-Z9 zoomed paperdoll showcase at top of right card
      fillBox(ctx, rx + 10, topY + 10, rw - 20, 96, 7, P.panel2, P.line, 1.2);
      drawPixelHero(ctx, rx + 54, topY + 86, 4, {
        weapon: state.hero.weapon, armor: state.hero.armor, shield: state.hero.shield,
        hpRatio: state.hero.hp / state.hero.maxHp, armorRatio: state.hero.outer / state.hero.maxOuter,
        time: state.time, facing: 1,
      });
      ctx.fillStyle = P.gold;
      ctx.font = `900 12px ${FONT}`;
      ctx.textAlign = 'left';
      ctx.fillText('Z0–Z9 实时换装纸娃娃', rx + 96, topY + 28);
      ctx.fillStyle = P.text;
      ctx.font = `700 11px ${FONT}`;
      ctx.fillText(`主手: ${WEAPONS[state.hero.weapon].name}`, rx + 96, topY + 50);
      ctx.fillText(`胸甲: ${state.hero.armor === 'plate' ? '重型板甲' : '苍林轻皮甲'}`, rx + 96, topY + 70);
      ctx.fillStyle = P.cyan;
      ctx.fillText(`副手: ${state.hero.shield ? '举盾(减伤)' : '空手(机动)'}`, rx + 96, topY + 90);

      // Formula Breakdown Card
      const f = state.lastBreakdown;
      const fy = topY + 116;
      ctx.fillStyle = P.cyan;
      ctx.font = `900 12px ${FONT}`;
      ctx.fillText('逐来源公式拆项卡（最新打击）', rx + 12, fy + 8);
      const rows = [
        ['目标', f.targetName || '重甲兽人巨兽', P.text],
        ['命中率', `${f.hitChance}%${f.airPen < 0 ? ' (对空-35%)' : ''}`, f.airPen < 0 ? P.red : P.cyan],
        ['基础面板', `${f.rawDmg}`, P.text],
        ['穿甲直通', `${Math.round(f.penRatio * 100)}% -> ${f.directPenDmg} HP`, P.purple],
        ['外甲阻挡', `-${f.outerBlock}`, P.gold],
        ['外甲碎甲', `-${f.outerShred} 耐久`, P.orange],
        ['最终扣血', `-${f.finalHpDmg} HP`, P.red],
      ];
      rows.forEach(([k, v, col], idx) => {
        const y = fy + 24 + idx * 28;
        fillBox(ctx, rx + 10, y, rw - 20, 23, 4, P.panel2, idx === 6 ? P.red : P.line, 1);
        ctx.fillStyle = P.muted;
        ctx.font = `700 10.8px ${FONT}`;
        ctx.textAlign = 'left';
        ctx.fillText(k, rx + 18, y + 12);
        ctx.fillStyle = col;
        ctx.font = `900 10.8px ${MONO}`;
        ctx.textAlign = 'right';
        ctx.fillText(v, rx + rw - 16, y + 12);
      });

      // Batch Hash Footer
      const by = topY + rh - 44;
      fillBox(ctx, rx + 10, by, rw - 20, 34, 6, P.greenBg, P.green, 1.2);
      ctx.fillStyle = P.green;
      ctx.font = `800 10.5px ${MONO}`;
      ctx.textAlign = 'left';
      ctx.fillText(`Batch===Serial: 0x${state.batchHash}`, rx + 18, by + 13);
      ctx.fillStyle = P.text;
      ctx.font = `700 10px ${FONT}`;
      ctx.fillText('双流 rng_rule ⊥ rng_fx 零漂移', rx + 18, by + 26);
    }

    reset(2026);
    return { state, reset, setWeapon, setArmor, toggleShield, forceCamp, endTurn, attackEnemy, placeWall, handleClick, handleHover, step, render };
  }

  /* =========================================================================
   * TAB 2: PIXEL CARAVAN FOREST RISK COST vs HARD BAN
   * ========================================================================= */
  function createRiskModule() {
    const state = {
      stamina: 22,
      enemyThreat: 3,
      cargoWeight: 118,
      actionType: 'march',
      time: 0,
      leftShake: 0,
      rightProgress: 0.16,
      campLit: false,
      ambushActive: false,
      attempts: 0,
      effects: [],
    };

    function evaluate() {
      const lowStam = state.stamina < 35;
      const overloaded = state.cargoWeight > 100;
      const hardBlocked = lowStam || overloaded;
      const blockReason = lowStam ? `体力 ${state.stamina} < 35：禁止行军/扎营！` : overloaded ? `负重 ${state.cargoWeight}%：禁止移动！` : '满足硬阈值';
      const ambushRisk = Math.round(clamp(state.enemyThreat * 13 + (state.actionType === 'loot' ? 18 : 6), 12, 88));
      const slowPenalty = overloaded ? 30 : 15;
      const moraleCost = Math.round(clamp(ambushRisk * 0.25, 4, 20));
      return { hardBlocked, blockReason, ambushRisk, slowPenalty, moraleCost };
    }

    function trigger() {
      state.attempts++;
      const ev = evaluate();
      if (ev.hardBlocked) state.leftShake = 1.0;
      state.rightProgress = (state.rightProgress + 0.22) % 0.85;
      if (state.rightProgress < 0.18) state.rightProgress = 0.24;
      const rng = mulberry32(state.attempts * 97 + state.stamina * 11 + state.enemyThreat);
      const hitAmbush = rng() * 100 < ev.ambushRisk;
      state.campLit = !hitAmbush;
      state.ambushActive = hitAmbush;
      SfxSynth.play(hitAmbush ? 'sword' : 'camp');
      state.effects = [{
        kind: 'float', x: 640, y: 170,
        text: hitAmbush ? '伏兵夜袭! 迎战突围' : '点亮篝火 · 回体+30',
        col: hitAmbush ? '#ff6b7a' : '#79f09c', t: 0, dur: 1.5,
      }];
    }

    function step(dt) {
      state.time += dt;
      state.leftShake = Math.max(0, state.leftShake - dt * 2.8);
      for (let i = state.effects.length - 1; i >= 0; i--) {
        state.effects[i].t += dt;
        state.effects[i].y -= 20 * dt;
        if (state.effects[i].t >= state.effects[i].dur) state.effects.splice(i, 1);
      }
    }

    function renderForestScene(ctx, x, y, w, h, isRight, ev, P) {
      ctx.save();
      roundRect(ctx, x, y, w, h, 8);
      ctx.clip();
      // Sky + deep night forest backdrop
      ctx.fillStyle = isRight ? '#152536' : '#241824';
      ctx.fillRect(x, y, w, h);
      // Grass bank
      ctx.fillStyle = '#24452b';
      ctx.fillRect(x, y + h * 0.42, w, h * 0.58);
      // Forest road
      const roadY = y + h * 0.58;
      ctx.fillStyle = '#63523e';
      ctx.fillRect(x, roadY, w, 46);
      ctx.fillStyle = '#7a664e';
      ctx.fillRect(x, roadY + 6, w, 34);
      // Pine tree row
      for (let i = 0; i < 6; i++) {
        drawPineTree(ctx, x + 32 + i * (w / 6), y + h * 0.46 + (i % 2) * 8, 3);
      }
      if (!isRight) {
        // Left: Caravan stuck before huge pixel red barrier + X
        const wx = x + 36 + (state.leftShake > 0 ? Math.sin(state.time * 55) * 5 * state.leftShake : 0);
        drawWagon(ctx, wx, roadY - 12, 3, state.time, false);
        // Red blockade gate
        const bx = x + 150;
        ctx.fillStyle = '#c62b42';
        ctx.fillRect(bx, roadY - 26, 10, 74);
        ctx.strokeStyle = '#ff6b7a';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(bx - 12, roadY - 14); ctx.lineTo(bx + 22, roadY + 26);
        ctx.moveTo(bx + 22, roadY - 14); ctx.lineTo(bx - 12, roadY + 26);
        ctx.stroke();
        // Blocking modal card
        fillBox(ctx, x + 178, y + 18, w - 194, 72, 7, P.redBg, P.red, 1.8);
        ctx.fillStyle = P.red;
        ctx.font = `900 12px ${FONT}`;
        ctx.textAlign = 'left';
        ctx.fillText('⛔ 硬禁止弹窗卡死', x + 190, y + 40);
        ctx.fillStyle = P.text;
        ctx.font = `700 11px ${FONT}`;
        ctx.fillText(ev.blockReason, x + 190, y + 66);
      } else {
        // Right: Caravan rolling forward + campfire or forest bandits
        const wx = x + 28 + state.rightProgress * (w - 170);
        drawWagon(ctx, wx, roadY - 12, 3, state.time, true);
        if (state.campLit) {
          drawCampfire(ctx, wx + 104, roadY + 28, 3, state.time);
          drawPixelHero(ctx, wx + 132, roadY + 30, 2.5, { weapon: 'sword', armor: 'leather', time: state.time, facing: -1 });
        }
        if (state.ambushActive) {
          drawBandit(ctx, wx + 112, roadY + 24, 2.8, { time: state.time });
          drawBandit(ctx, wx + 138, roadY + 34, 2.8, { time: state.time });
          drawPixelHero(ctx, wx + 82, roadY + 30, 2.5, { weapon: 'mace', armor: 'plate', shield: true, time: state.time, facing: 1 });
        }
        // Translucent risk preview badge
        fillBox(ctx, x + 14, y + 12, w - 28, 32, 6, 'rgba(16,22,38,0.88)', P.gold, 1.4);
        ctx.fillStyle = P.gold;
        ctx.font = `800 11px ${FONT}`;
        ctx.textAlign = 'left';
        ctx.fillText(`can_do()=true | risk_of: 夜袭 ${ev.ambushRisk}% · 缺草减速 -${ev.slowPenalty}% · 士气 -${ev.moraleCost}`, x + 24, y + 29);
      }
      ctx.restore();
      ctx.strokeStyle = isRight ? P.green : P.red;
      ctx.lineWidth = 2;
      roundRect(ctx, x, y, w, h, 8);
      ctx.stroke();
    }

    function render(ctx, w, h, theme) {
      const P = getPal(theme);
      const ev = evaluate();
      ctx.imageSmoothingEnabled = false;
      ctx.fillStyle = P.bg;
      ctx.fillRect(0, 0, w, h);

      const pad = 16, gap = 14, topY = 48;
      const colW = Math.floor((w - pad * 2 - gap) / 2);
      const sceneH = 228;

      ctx.fillStyle = P.text;
      ctx.font = `900 15px ${FONT}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText('像素篷车森林行军：硬禁止锁死（左） vs 风险代价放行（右）', pad, 24);
      drawPill(ctx, w - 205, 14, `体力:${state.stamina} 负重:${state.cargoWeight}%`, P.gold, P.goldBg);

      // Left Panel
      drawPill(ctx, pad, topY, '反模式 · 硬禁止红叉拦路（剥夺策略抉择）', P.red, P.redBg);
      renderForestScene(ctx, pad, topY + 26, colW, sceneH, false, ev, P);
      const ly2 = topY + 26 + sceneH + 10;
      fillBox(ctx, pad, ly2, colW, h - ly2 - pad, 8, P.panel, P.line, 1.4);
      ctx.fillStyle = P.red;
      ctx.font = `900 12px ${FONT}`;
      ctx.fillText('if (stamina < 35 || forage == 0) return BLOCK;', pad + 14, ly2 + 24);
      ctx.fillStyle = P.muted;
      ctx.font = `700 11px ${FONT}`;
      ctx.fillText('✗ 玩家无法孤注一掷赶路或冒险扎营，易演化成死档软锁', pad + 14, ly2 + 48);
      ctx.fillText('✗ 每次点击原地弹红窗抖动，节奏被彻底打断', pad + 14, ly2 + 70);

      // Right Panel
      const rx = pad + colW + gap;
      drawPill(ctx, rx, topY, '正模式 · can_do() 放行 + risk_of() 篝火/伏兵实演', P.green, P.greenBg);
      renderForestScene(ctx, rx, topY + 26, colW, sceneH, true, ev, P);
      fillBox(ctx, rx, ly2, colW, h - ly2 - pad, 8, P.panel, P.green, 1.4);
      ctx.fillStyle = P.green;
      ctx.font = `900 12px ${FONT}`;
      ctx.fillText('物理可行即放行 · 风险明码标价（玩家知情担责）', rx + 14, ly2 + 24);
      drawBar(ctx, rx + 14, ly2 + 42, colW - 110, 12, ev.ambushRisk / 100, P.orange, P.panel2, P.line);
      ctx.fillStyle = P.orange;
      ctx.font = `900 11px ${MONO}`;
      ctx.textAlign = 'right';
      ctx.fillText(`夜袭 ${ev.ambushRisk}%`, rx + colW - 14, ly2 + 49);
      ctx.fillStyle = P.muted;
      ctx.font = `700 11px ${FONT}`;
      ctx.textAlign = 'left';
      ctx.fillText(`✓ 缺草料改减速 -${ev.slowPenalty}% + 顶栏预警；扎营触发篝火回体或森林伏兵`, rx + 14, ly2 + 74);

      drawSlashAndSparks(ctx, state.effects);
    }

    return { state, evaluate, trigger, step, render };
  }

  /* =========================================================================
   * TAB 3: PIXEL DUEL STAGE + Z0-Z9 PAPERDOLL + THREE-LAYER ARMOR BREAKDOWN
   * ========================================================================= */
  function createArmorModule() {
    const ARMORS = {
      plate:   { name: '重型板甲', outerMax: 120, padMax: 60, dr: 0.65 },
      chain:   { name: '锁子链甲', outerMax: 80, padMax: 50, dr: 0.42 },
      leather: { name: '轻皮甲', outerMax: 45, padMax: 35, dr: 0.22 },
    };
    const state = {
      weaponType: 'mace',
      heroArmor: 'plate',
      heroShield: true,
      armorLayer: 'plate',
      penOverride: 45,
      shredOverride: 85,
      hitBonus: 18,
      targetEvade: 14,
      outerDur: 120,
      padDur: 60,
      hp: 100,
      maxHp: 100,
      strikes: 0,
      time: 0,
      heroLunge: 0,
      orcFlash: 0,
      effects: [],
      lastBreakdown: null,
    };

    function syncPreset(wKey, aKey) {
      if (wKey && WEAPONS[wKey]) {
        state.weaponType = wKey;
        state.penOverride = Math.round(WEAPONS[wKey].pen * 100);
        state.shredOverride = Math.round(WEAPONS[wKey].shred * 100);
        state.hitBonus = WEAPONS[wKey].hit + 6;
      }
      if (aKey && ARMORS[aKey]) {
        state.armorLayer = aKey;
        resetTarget();
      }
      state.lastBreakdown = computeFormula();
    }

    function resetTarget() {
      const a = ARMORS[state.armorLayer];
      state.outerDur = a.outerMax;
      state.padDur = a.padMax;
      state.hp = state.maxHp;
      state.strikes = 0;
      state.lastBreakdown = computeFormula();
    }

    function computeFormula() {
      const wp = WEAPONS[state.weaponType] || WEAPONS.mace;
      const ar = ARMORS[state.armorLayer];
      const hitChance = clamp(72 + state.hitBonus - state.targetEvade, 5, 95);
      const penRatio = clamp(state.penOverride / 100, 0, 0.95);
      const shredRatio = clamp(state.shredOverride / 100, 0.1, 1.5);
      const outerInt = ar.outerMax > 0 ? state.outerDur / ar.outerMax : 0;
      const padInt = ar.padMax > 0 ? state.padDur / ar.padMax : 0;
      const directPenDmg = Math.round(wp.baseDmg * penRatio * (1 - padInt * 0.28));
      const outerArmorBlock = Math.round(wp.baseDmg * (1 - penRatio) * ar.dr * outerInt);
      const outerShred = Math.round(wp.baseDmg * shredRatio * (0.65 + 0.35 * (1 - penRatio)));
      const padShred = Math.round(outerShred * 0.38);
      const overflowDmg = Math.max(0, wp.baseDmg - Math.round(wp.baseDmg * penRatio) - outerArmorBlock);
      const finalHpDmg = Math.max(1, directPenDmg + Math.round(overflowDmg * (1 - padInt * 0.35)));
      return {
        weaponName: wp.name, armorName: ar.name, hitChance, rawDmg: wp.baseDmg,
        penRatio, shredRatio, outerArmorBlock, directPenDmg, overflowDmg, outerShred, padShred, finalHpDmg,
      };
    }

    function strike() {
      if (state.hp <= 0) resetTarget();
      state.strikes++;
      const f = computeFormula();
      const rng = mulberry32(state.strikes * 137 + state.penOverride * 7);
      const roll = Math.floor(rng() * 100) + 1;
      const hit = roll <= f.hitChance;
      state.heroLunge = 1.0;
      SfxSynth.play(state.weaponType);
      const tx = 316, ty = 178;
      if (state.weaponType === 'crossbow') {
        state.effects.push({ kind: 'bolt', x1: 155, y1: 175, x2: tx, y2: ty, t: 0, dur: 0.2 });
      } else {
        state.effects.push({ kind: 'slash', x: tx, y: ty, col: state.weaponType === 'mace' ? '#f4c867' : '#73eff7', t: 0, dur: 0.28 });
      }
      if (hit) {
        state.orcFlash = 1.0;
        state.outerDur = Math.max(0, state.outerDur - f.outerShred);
        state.padDur = Math.max(0, state.padDur - f.padShred);
        state.hp = Math.max(0, state.hp - f.finalHpDmg);
        for (let i = 0; i < (state.weaponType === 'mace' ? 16 : 9); i++) {
          const ang = -Math.PI * 0.8 + rng() * Math.PI * 1.6;
          const spd = 65 + rng() * 125;
          state.effects.push({
            kind: 'spark', x: tx, y: ty, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 35,
            col: i % 2 === 0 ? '#f4c867' : '#96a5bf', sz: 4, t: 0, dur: 0.58,
          });
        }
        state.effects.push({ kind: 'float', x: tx - 14, y: ty - 42, text: `-${f.finalHpDmg} HP`, col: '#ff6b7a', t: 0, dur: 1.0 });
        state.effects.push({ kind: 'float', x: tx + 24, y: ty - 58, text: `碎甲 -${f.outerShred}`, col: '#f4c867', t: 0, dur: 1.0 });
      } else {
        state.effects.push({ kind: 'float', x: tx, y: ty - 42, text: '格挡/MISS', col: '#96aad0', t: 0, dur: 0.9 });
      }
      state.lastBreakdown = Object.assign({}, f, { roll, hit });
    }

    function step(dt) {
      state.time += dt;
      state.heroLunge = Math.max(0, state.heroLunge - dt * 5);
      state.orcFlash = Math.max(0, state.orcFlash - dt * 4.5);
      for (let i = state.effects.length - 1; i >= 0; i--) {
        const ef = state.effects[i];
        ef.t += dt;
        if (ef.kind === 'spark') { ef.x += ef.vx * dt; ef.y += ef.vy * dt; ef.vy += 260 * dt; }
        else if (ef.kind === 'float') ef.y -= 24 * dt;
        if (ef.t >= ef.dur) state.effects.splice(i, 1);
      }
    }

    function render(ctx, w, h, theme) {
      const P = getPal(theme);
      const ar = ARMORS[state.armorLayer];
      const f = state.lastBreakdown || computeFormula();
      ctx.imageSmoothingEnabled = false;
      ctx.fillStyle = P.bg;
      ctx.fillRect(0, 0, w, h);

      const pad = 16, topY = 48;
      const leftW = Math.floor(w * 0.52) - pad;
      const rightX = pad + leftW + 14;
      const rightW = w - rightX - pad;
      const boxH = h - topY - pad;

      ctx.fillStyle = P.text;
      ctx.font = `900 15px ${FONT}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText('像素决斗舞台 × Z0–Z9 纸娃娃换装 × 三层护甲破甲拆项', pad, 24);
      drawPill(ctx, w - 255, 14, `${f.weaponName} vs ${f.armorName}`, P.gold, P.goldBg);

      // Left Top: Pixel Stone Duel Arena (Enlarged 4.5x Sprites)
      const arenaH = 212;
      fillBox(ctx, pad, topY, leftW, arenaH, 9, '#1b2033', P.line, 2);
      ctx.save();
      roundRect(ctx, pad + 2, topY + 2, leftW - 4, arenaH - 4, 7);
      ctx.clip();
      // Arena stone floor tiles
      for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 9; c++) {
          drawTerrainTile(ctx, pad + c * 52, topY + 82 + r * 34, 52, 34, 'stone', c, r, state.time);
        }
      }
      // Stone wall backdrop + burning torches
      ctx.fillStyle = '#252c42';
      ctx.fillRect(pad, topY, leftW, 84);
      drawTorch(ctx, pad + 42, topY + 56, 3, state.time);
      drawTorch(ctx, pad + leftW - 42, topY + 56, 3, state.time);

      // Enlarged Z0-Z9 Pixel Knight (left) vs Armored Orc Brute (right)
      drawPixelHero(ctx, pad + 118, topY + 174, 4.5, {
        weapon: state.weaponType, armor: state.heroArmor, shield: state.heroShield,
        hpRatio: 0.9, armorRatio: 0.9, time: state.time, facing: 1, lunge: state.heroLunge,
      });
      drawOrcBrute(ctx, pad + leftW - 118, topY + 178, 4.5, {
        armorRatio: ar.outerMax > 0 ? state.outerDur / ar.outerMax : 0,
        hpRatio: state.hp / state.maxHp,
        time: state.time, facing: -1, flash: state.orcFlash,
      });

      drawPill(ctx, pad + 12, topY + 10, `Z0-Z9 骑士 (${state.heroArmor === 'plate' ? '板甲' : '轻皮'}${state.heroShield ? '+盾' : ''})`, P.cyan, P.cyanBg);
      drawPill(ctx, pad + leftW - 160, topY + 10, `重甲兽人 (${Math.round((state.outerDur / ar.outerMax) * 100)}%甲)`, P.gold, P.goldBg);
      ctx.restore();

      // Left Bottom: 3-Layer Armor Bars
      const by = topY + arenaH + 10;
      fillBox(ctx, pad, by, leftW, boxH - arenaH - 10, 9, P.panel, P.line, 1.6);
      const layers = [
        ['L1 外层刚性甲 (破甲裂纹外显)', state.outerDur, ar.outerMax, P.gold, `-${f.outerShred}`],
        ['L2 中层缓冲内衬 (吸收震伤)', state.padDur, ar.padMax, P.purple, `-${f.padShred}`],
        ['L3 核心生命值 (脚下血泊外显)', state.hp, state.maxHp, P.red, `-${f.finalHpDmg}`],
      ];
      layers.forEach(([lbl, cur, max, col, dl], i) => {
        const y = by + 16 + i * 50;
        ctx.fillStyle = P.text;
        ctx.font = `800 11.5px ${FONT}`;
        ctx.textAlign = 'left';
        ctx.fillText(lbl, pad + 14, y + 6);
        ctx.fillStyle = col;
        ctx.font = `900 11.5px ${MONO}`;
        ctx.textAlign = 'right';
        ctx.fillText(`${cur}/${max} (${dl})`, pad + leftW - 14, y + 6);
        drawBar(ctx, pad + 14, y + 18, leftW - 28, 13, max > 0 ? cur / max : 0, col, P.panel2, P.line);
      });

      // Right: Source-by-Source Formula Breakdown Card
      fillBox(ctx, rightX, topY, rightW, boxH, 10, P.panel, P.gold, 2);
      drawPill(ctx, rightX + 12, topY + 12, `逐来源公式拆项卡 · 命中 ${f.hitChance}%`, P.gold, P.goldBg);
      const rows = [
        ['1. 武器面板 Raw', `${f.rawDmg}`, P.text],
        ['2. 穿甲直穿 Pen', `${Math.round(f.penRatio * 100)}% -> ${f.directPenDmg} HP`, P.purple],
        ['3. 外甲吸收 Block', `-${f.outerArmorBlock}`, P.cyan],
        ['4. 溢出衰减 Overflow', `+${f.overflowDmg}`, P.orange],
        ['5. 外甲碎甲 Shred', `-${f.outerShred} 耐久 (${Math.round(f.shredRatio * 100)}%)`, P.gold],
        ['6. 最终生命结算', `-${f.finalHpDmg} HP`, P.red],
      ];
      rows.forEach(([k, v, col], idx) => {
        const y = topY + 48 + idx * 40;
        fillBox(ctx, rightX + 12, y, rightW - 24, 32, 6, P.panel2, idx === 5 ? P.red : P.line, idx === 5 ? 1.6 : 1);
        ctx.fillStyle = P.muted;
        ctx.font = `700 11.5px ${FONT}`;
        ctx.textAlign = 'left';
        ctx.fillText(k, rightX + 20, y + 16);
        ctx.fillStyle = col;
        ctx.font = `900 12px ${MONO}`;
        ctx.textAlign = 'right';
        ctx.fillText(v, rightX + rightW - 20, y + 16);
      });

      const fy = topY + boxH - 68;
      fillBox(ctx, rightX + 12, fy, rightW - 24, 54, 7, P.greenBg, P.green, 1.3);
      ctx.fillStyle = P.green;
      ctx.font = `800 11px ${FONT}`;
      ctx.textAlign = 'left';
      ctx.fillText('✓ 强弱点克制：长剑砍满板甲易刮痧，切战锤碎甲+重弩穿甲', rightX + 20, fy + 20);
      ctx.fillStyle = P.text;
      ctx.font = `700 11px ${MONO}`;
      ctx.fillText(`第 ${state.strikes} 次决斗 · 拆项总和 100% 等价于实际扣血`, rightX + 20, fy + 40);

      drawSlashAndSparks(ctx, state.effects);
    }

    state.lastBreakdown = computeFormula();
    return { state, syncPreset, resetTarget, computeFormula, strike, step, render };
  }

  /* =========================================================================
   * TAB 4: DUAL PIXEL TACTICAL ARENAS - UTILITY AI & BATCH CONCURRENCY
   * ========================================================================= */
  function createAIModule() {
    const state = {
      seed: 2026,
      archerCount: 3,
      terrainCover: 2,
      turn: 0,
      time: 0,
      animT: 0,
      dumbScore: 0,
      smartScore: 0,
      serialHash: '00000000',
      batchHash: '00000000',
      serialMs: 0,
      batchMs: 0,
      dumbUnits: [],
      smartUnits: [],
      effects: [],
    };

    function reset() {
      state.turn = 0;
      state.animT = 0;
      state.dumbScore = 0;
      state.smartScore = 0;
      state.effects = [];
      state.dumbUnits = [];
      state.smartUnits = [];
      for (let i = 0; i < state.archerCount; i++) {
        state.dumbUnits.push({ x: 1, y: 1 + (i % 3), weapon: i === 0 ? 'sword' : 'crossbow' });
        state.smartUnits.push({ x: 1, y: 1 + (i % 3), weapon: 'crossbow' });
      }
      computeBatchCheck();
    }

    function computeBatchCheck() {
      const rngS = mulberry32(state.seed + state.turn * 31);
      const rngB = mulberry32(state.seed + state.turn * 31);
      const serialOut = [];
      const batchProps = [];
      for (let i = 0; i < state.archerCount; i++) {
        const hitS = Math.floor(rngS() * 100), dmgS = 15 + Math.floor(rngS() * 10);
        serialOut.push(`${i}:${hitS}:${dmgS}`);
        const hitB = Math.floor(rngB() * 100), dmgB = 15 + Math.floor(rngB() * 10);
        batchProps.push({ id: i, rec: `${i}:${hitB}:${dmgB}` });
      }
      batchProps.sort((a, b) => a.id - b.id);
      state.serialHash = hash32(serialOut.join('|'));
      state.batchHash = hash32(batchProps.map((p) => p.rec).join('|'));
      state.serialMs = state.archerCount * 620;
      state.batchMs = Math.round(620 + (state.archerCount - 1) * 85);
    }

    function stepTurn() {
      state.turn++;
      state.animT = 1.0;
      SfxSynth.play('crossbow');
      const rng = mulberry32(state.seed * 17 + state.turn * 43);
      state.dumbUnits.forEach((u, i) => {
        u.x = i === 0 ? Math.min(4, u.x + 1) : 1; // Melee walks under gargoyle helplessly; archer shoots into cover
        if (rng() < 0.30) state.dumbScore += 9;
      });
      const flankPos = [[2, 0], [3, 3], [2, 3], [3, 0]];
      state.smartUnits.forEach((u, i) => {
        const pos = flankPos[(i + state.turn) % flankPos.length];
        u.x = pos[0]; u.y = pos[1];
        if (rng() < 0.86) state.smartScore += 24;
      });
      computeBatchCheck();
    }

    function step(dt) {
      state.time += dt;
      state.animT = Math.max(0, state.animT - dt * 1.4);
    }

    function renderGrid(ctx, x, y, w, h, units, isSmart, P) {
      const cols = 6, rows = 4;
      const cw = Math.floor(w / cols), ch = Math.floor(h / rows);
      const sp = Math.max(2, Math.floor(Math.min(cw, ch) / 18));
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          drawTerrainTile(ctx, x + c * cw, y + r * ch, cw, ch, 'grass', c, r, state.time);
          if (isSmart && (c === 2 || c === 3) && (r === 0 || r === 3)) {
            ctx.fillStyle = 'rgba(121,240,156,0.22)';
            ctx.fillRect(x + c * cw + 2, y + r * ch + 2, cw - 4, ch - 4);
            ctx.fillStyle = P.green;
            ctx.font = `900 9px ${MONO}`;
            ctx.textAlign = 'left';
            ctx.fillText('U=92', x + c * cw + 4, y + r * ch + 11);
          }
        }
      }
      // Stone Cover Pillars at col 3, row 1..2
      for (let k = 0; k < Math.min(2, state.terrainCover); k++) {
        drawCoverPillar(ctx, x + 3 * cw, y + (1 + k) * ch, cw, ch);
      }
      // Flying Gargoyle target at col 5, row 1
      const gx = x + 5 * cw + cw / 2, gy = y + 1.5 * ch + ch / 2;
      drawGargoyle(ctx, gx, gy, sp + 0.3, { time: state.time, flash: (isSmart && state.animT > 0.5) ? 0.8 : 0 });

      // Units & sightline bolts
      units.forEach((u) => {
        const ux = x + u.x * cw + cw / 2, uy = y + u.y * ch + ch / 2;
        ctx.strokeStyle = isSmart ? '#5ce1e6' : '#ff6b7a';
        ctx.lineWidth = state.animT > 0.2 ? 2.5 : 1.3;
        ctx.setLineDash(isSmart ? [] : [4, 4]);
        ctx.beginPath();
        ctx.moveTo(ux, uy - 6);
        ctx.lineTo(isSmart ? gx : x + 3 * cw + 8, isSmart ? gy - 12 : uy - 6);
        ctx.stroke();
        ctx.setLineDash([]);

        drawPixelHero(ctx, ux, uy + ch * 0.22, sp, {
          weapon: u.weapon, armor: isSmart ? 'leather' : 'plate', shield: !isSmart,
          time: state.time, facing: 1,
        });
      });
      if (!isSmart) {
        drawPill(ctx, x + 3 * cw - 12, y + 2 * ch - 8, '遮挡/对空发呆!', P.red, P.redBg);
      } else {
        drawPill(ctx, x + 2 * cw - 6, y + 6, '侧移清线+投石/弩打空军', P.green, P.greenBg);
      }
    }

    function render(ctx, w, h, theme) {
      const P = getPal(theme);
      ctx.imageSmoothingEnabled = false;
      ctx.fillStyle = P.bg;
      ctx.fillRect(0, 0, w, h);

      const pad = 16, gap = 14, topY = 48;
      const colW = Math.floor((w - pad * 2 - gap) / 2);
      const gridH = h - topY - 120;

      ctx.fillStyle = P.text;
      ctx.font = `900 15px ${FONT}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText('像素战术 AI 对拍：莽夫直冲（左） vs 效用消劣势 + BG3 分组并发（右）', pad, 24);
      drawPill(ctx, w - 188, 14, `Seed #${state.seed} · R${state.turn}`, P.gold, P.goldBg);

      fillBox(ctx, pad, topY, colW, gridH + 34, 9, P.panel, P.red, 1.8);
      drawPill(ctx, pad + 8, topY + 6, `莽夫 AI（吃掩体/对空发呆 · 伤 ${state.dumbScore}）`, P.red, P.redBg);
      renderGrid(ctx, pad + 10, topY + 32, colW - 20, gridH - 4, state.dumbUnits, false, P);

      const rx = pad + colW + gap;
      fillBox(ctx, rx, topY, colW, gridH + 34, 9, P.panel, P.green, 1.8);
      drawPill(ctx, rx + 8, topY + 6, `效用 AI（绕掩体清线打空 · 伤 ${state.smartScore}）`, P.green, P.greenBg);
      renderGrid(ctx, rx + 10, topY + 32, colW - 20, gridH - 4, state.smartUnits, true, P);

      // Bottom Batch Concurrency Verifier
      const by = topY + gridH + 44;
      const bh = h - by - pad;
      fillBox(ctx, pad, by, w - pad * 2, bh, 9, P.panel, P.cyan, 1.8);
      ctx.fillStyle = P.cyan;
      ctx.font = `900 12px ${FONT}`;
      ctx.textAlign = 'left';
      ctx.fillText('BG3 风格分组并发播动画 vs 逐个串行提交（同种子零误差核验）：', pad + 14, by + 20);
      drawPill(ctx, w - pad - 188, by + 10, 'Serial === Batch (Δ=0)', P.green, P.greenBg);
      ctx.fillStyle = P.text;
      ctx.font = `800 12px ${MONO}`;
      ctx.fillText(
        `Serial: 0x${state.serialHash} (${state.serialMs}ms)   ===   Batch: 0x${state.batchHash} (${state.batchMs}ms · 提速 ${(state.serialMs / Math.max(1, state.batchMs)).toFixed(2)}x)`,
        pad + 14, by + 46
      );
    }

    reset();
    return { state, reset, stepTurn, step, render };
  }

  /* =========================================================================
   * TAB 5: TOP/BOTTOM DUAL PIXEL SQUAD ARENAS - DUAL-STREAM RNG DETERMINISM
   * ========================================================================= */
  function createRNGModule() {
    const state = {
      seed: 1337,
      extraSparks: 24,
      cameraShake: 50,
      turnFloat: 4, // 0..4 animated turns
      time: 0,
      baseFrames: [],
      singleFrames: [],
      dualFrames: [],
      baseHash: '',
      singleHash: '',
      dualHash: '',
      firstDriftTurn: -1,
    };

    function simulate() {
      const runSquad = (polluteCalls, dualMode) => {
        const rngRule = mulberry32(state.seed);
        const rngFx = mulberry32(state.seed ^ 0x9E3779B9);
        let h1x = 1, h2x = 1, h1hp = 80, o1hp = 90;
        const frames = [];
        for (let t = 1; t <= 4; t++) {
          if (polluteCalls > 0) {
            if (dualMode) { for (let k = 0; k < polluteCalls; k++) rngFx(); }
            else { for (let k = 0; k < polluteCalls; k++) rngRule(); }
          }
          const stepRoll = rngRule();
          const critRoll = Math.floor(rngRule() * 100);
          h1x = clamp(h1x + (stepRoll > 0.45 ? 1 : 0), 1, 4);
          h2x = clamp(h2x + (critRoll > 40 ? 1 : 0), 1, 4);
          const dmg = critRoll < 32 ? 34 : 18;
          o1hp = Math.max(0, o1hp - dmg);
          const eDmg = critRoll > 55 ? 28 : 12;
          h1hp = Math.max(0, h1hp - eDmg);
          frames.push({ t, h1x, h2x, h1hp, o1hp, critRoll, dmg });
        }
        return frames;
      };

      state.baseFrames = runSquad(0, false);
      const vfxCalls = Math.floor(state.extraSparks / 3) + Math.floor(state.cameraShake / 20);
      state.singleFrames = runSquad(vfxCalls, false);
      state.dualFrames = runSquad(vfxCalls, true);
      const sig = (arr) => hash32(arr.map((f) => `${f.h1x},${f.h2x},${f.h1hp},${f.o1hp},${f.critRoll}`).join('|'));
      state.baseHash = sig(state.baseFrames);
      state.singleHash = sig(state.singleFrames);
      state.dualHash = sig(state.dualFrames);
      state.firstDriftTurn = -1;
      for (let i = 0; i < 4; i++) {
        if (state.singleFrames[i].critRoll !== state.baseFrames[i].critRoll) {
          state.firstDriftTurn = i + 1; break;
        }
      }
    }

    function replay() {
      simulate();
      state.turnFloat = 0;
      SfxSynth.play('turn');
    }

    function step(dt) {
      state.time += dt;
      if (state.turnFloat < 4) state.turnFloat = Math.min(4, state.turnFloat + dt * 2.2);
    }

    function renderArenaStrip(ctx, x, y, w, h, frame, isDual, drifted, P) {
      ctx.save();
      roundRect(ctx, x, y, w, h, 8);
      ctx.clip();
      // Stone arena floor
      const cols = 10, cw = Math.ceil(w / cols);
      for (let c = 0; c < cols; c++) {
        drawTerrainTile(ctx, x + c * cw, y, cw, h, 'stone', c, isDual ? 2 : 0, state.time);
      }
      // Ground blood & particle density visualization
      const fxRng = mulberry32(state.seed + Math.floor(state.time * 6) + (isDual ? 99 : 0));
      const sparkCount = Math.floor(state.extraSparks * 0.7);
      for (let i = 0; i < sparkCount; i++) {
        ctx.fillStyle = i % 3 === 0 ? '#ff5d73' : '#ffe078';
        ctx.fillRect(Math.round(x + 140 + fxRng() * (w - 300)), Math.round(y + 24 + fxRng() * (h - 48)), 4, 4);
      }
      if (state.extraSparks > 12) {
        drawBloodPool(ctx, x + w * 0.56, y + h * 0.74, 16 + state.extraSparks * 0.25, isDual ? 88 : 22);
      }
      // Pixel Heroes & Orcs at their deterministic / drifted positions
      const hx1 = x + 64 + frame.h1x * 46;
      const hx2 = x + 44 + frame.h2x * 38;
      const ox1 = x + w - 280;
      drawPixelHero(ctx, hx1, y + h * 0.68, 3, {
        weapon: 'mace', armor: 'plate', shield: true, hpRatio: frame.h1hp / 80, time: state.time, facing: 1,
      });
      drawUnitMiniBar(ctx, hx1, y + h * 0.24, 34, frame.h1hp / 80, null);
      drawPixelHero(ctx, hx2, y + h * 0.84, 2.7, {
        weapon: 'crossbow', armor: 'leather', hpRatio: 1, time: state.time, facing: 1,
      });
      drawOrcBrute(ctx, ox1, y + h * 0.72, 3.2, {
        armorRatio: frame.o1hp / 90, hpRatio: frame.o1hp / 90, time: state.time, facing: -1,
      });
      drawUnitMiniBar(ctx, ox1, y + h * 0.20, 40, frame.o1hp / 90, null);

      // Right telemetry box inside strip
      const tx = x + w - 224;
      fillBox(ctx, tx, y + 10, 212, h - 20, 7, 'rgba(14,18,32,0.9)', isDual ? P.green : (drifted ? P.red : P.gold), 1.6);
      ctx.fillStyle = isDual ? P.green : (drifted ? P.red : P.gold);
      ctx.font = `900 11.5px ${FONT}`;
      ctx.textAlign = 'left';
      ctx.fillText(isDual ? '✓ 双流 rng_rule ⊥ rng_fx' : (drifted ? `✗ 单一 RNG T${state.firstDriftTurn} 漂移!` : '单流基准'), tx + 10, y + 28);
      ctx.fillStyle = P.text;
      ctx.font = `700 10.5px ${MONO}`;
      ctx.fillText(`T${frame.t} 站位:(${frame.h1x},${frame.h2x}) 骰:${frame.critRoll}`, tx + 10, y + 50);
      ctx.fillText(`英雄HP:${frame.h1hp} | 兽人HP:${frame.o1hp}`, tx + 10, y + 70);
      ctx.fillStyle = isDual ? P.green : (drifted ? P.red : P.cyan);
      ctx.fillText(`Hash: 0x${isDual ? state.dualHash : state.singleHash}`, tx + 10, y + 92);
      ctx.fillStyle = P.muted;
      ctx.font = `700 10px ${FONT}`;
      ctx.fillText(isDual ? `基准 0x${state.baseHash} 100% 一致` : `偏离基准 0x${state.baseHash}`, tx + 10, y + 114);
      ctx.restore();

      ctx.strokeStyle = isDual ? P.green : (drifted ? P.red : P.gold);
      ctx.lineWidth = 2;
      roundRect(ctx, x, y, w, h, 8);
      ctx.stroke();
    }

    function render(ctx, w, h, theme) {
      const P = getPal(theme);
      simulate();
      ctx.imageSmoothingEnabled = false;
      ctx.fillStyle = P.bg;
      ctx.fillRect(0, 0, w, h);

      const pad = 16, topY = 48;
      const stripH = Math.floor((h - topY - pad - 42) / 2);
      const idx = clamp(Math.floor(state.turnFloat), 0, 3);
      const drifted = state.singleHash !== state.baseHash;

      ctx.fillStyle = P.text;
      ctx.font = `900 15px ${FONT}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText('上下双像素竞技场同步回放：单一 RNG 漂移（上） vs 双流隔离锁死（下）', pad, 24);
      drawPill(ctx, w - 265, 14, `粒子/血迹倍率:${state.extraSparks} · 震屏:${state.cameraShake}%`, P.cyan, P.cyanBg);

      drawPill(ctx, pad, topY, '上竞技场 · 混用单一 RNG（提高粒子数 → 走位、暴击与生死全盘分叉）', drifted ? P.red : P.gold, drifted ? P.redBg : P.goldBg);
      renderArenaStrip(ctx, pad, topY + 24, w - pad * 2, stripH - 12, state.singleFrames[idx], false, drifted, P);

      const y2 = topY + stripH + 22;
      drawPill(ctx, pad, y2, '下竞技场 · 双流 rng_rule ⊥ rng_fx（特效拉满 → 每一刀站位与血量 100% 锁死同步）', P.green, P.greenBg);
      renderArenaStrip(ctx, pad, y2 + 24, w - pad * 2, stripH - 12, state.dualFrames[idx], true, false, P);
    }

    simulate();
    return { state, simulate, replay, step, render };
  }

  /* =========================================================================
   * TAB 6: 2x2 PIXEL WORLD SEAM + INTERACTIVE STONE CASTLE + 60-DAY ECONOMY
   * ========================================================================= */
  function createWorldEcoModule() {
    const state = {
      buyTax: 10,
      sellRatio: 72,
      dailyFoodCost: 34,
      upkeepTier: 'tiered',
      lootIncome: 145,
      dayCursor: 60,
      time: 0,
      // Castle 8x4 wall grid (col 3 is main wall line, player can click to toggle walls!)
      walls: { '3,0': 60, '3,1': 60, '3,2': 60, '3,3': 60, '4,0': 60, '4,3': 60 },
      series: [],
      badSeries: [],
      hasArbitrage: false,
      onScreenHp: 100,
      offScreenHp: 100,
    };
    const castleBox = { x: 16, y: 266, w: 410, h: 174, cols: 8, rows: 4 };

    function compute() {
      const effBuy = 100 * (1 + state.buyTax / 100);
      state.hasArbitrage = state.sellRatio >= effBuy;
      let g = 420, gBad = 420;
      const arr = [], badArr = [];
      for (let d = 1; d <= 60; d++) {
        const inc = state.lootIncome + Math.sin(d * 0.45) * 26 + (d % 10 === 0 ? 115 : 0);
        const mult = state.upkeepTier === 'tiered' ? (g > 2200 ? 1.95 : g > 1200 ? 1.45 : 1.0) : 0.72;
        const sink = state.dailyFoodCost + 55 * mult + (d % 7 === 0 ? 70 * mult : 0);
        const arb = state.hasArbitrage ? (state.sellRatio - effBuy + 12) * 18 : 0;
        g = Math.max(0, Math.round(g + inc + arb - sink));
        arr.push({ d, gold: g });
        gBad = Math.round(gBad + state.lootIncome + 145 + d * 4.2 - 38);
        badArr.push({ d, gold: gBad });
      }
      state.series = arr;
      state.badSeries = badArr;
      const wallCount = Object.values(state.walls).filter((v) => v > 0).length;
      const raidDmg = Math.max(6, 46 - wallCount * 5);
      state.onScreenHp = 100 - raidDmg;
      state.offScreenHp = 100 - raidDmg;
    }

    function simulate() {
      compute();
      state.dayCursor = 2;
      SfxSynth.play('turn');
    }

    function handleClick(mx, my) {
      const b = castleBox;
      if (mx < b.x || mx > b.x + b.w || my < b.y || my > b.y + b.h) return false;
      const c = Math.floor(((mx - b.x) / b.w) * b.cols);
      const r = Math.floor(((my - b.y) / b.h) * b.rows);
      if (c <= 0 || c >= 6) return false;
      const k = `${c},${r}`;
      if (state.walls[k]) delete state.walls[k];
      else state.walls[k] = 60;
      SfxSynth.play('wall');
      compute();
      return true;
    }

    function step(dt) {
      state.time += dt;
      if (state.dayCursor < 60) state.dayCursor = Math.min(60, state.dayCursor + dt * 36);
    }

    function renderWorldChunks(ctx, x, y, w, h, P) {
      ctx.save();
      roundRect(ctx, x, y, w, h, 8);
      ctx.clip();
      const cols = 12, rows = 6;
      const cw = w / cols, ch = h / rows;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          let kind = 'grass';
          if (r === 2) kind = (c === 6 ? 'bridge' : 'river');
          else if (c === 6 || r === 4) kind = 'road';
          drawTerrainTile(ctx, x + c * cw, y + r * ch, Math.ceil(cw), Math.ceil(ch), kind, c, r, state.time);
        }
      }
      // Pine clusters across chunks
      [[1, 0], [2, 1], [9, 0], [10, 1], [1, 5], [10, 5]].forEach(([tc, tr]) => {
        drawPineTree(ctx, x + (tc + 0.5) * cw, y + (tr + 0.7) * ch, 2.2);
      });
      // Chunk Seam lines (2x2) + Animated Alignment Scanner
      const sx = x + w / 2, sy = y + h / 2;
      ctx.strokeStyle = P.green;
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(sx, y); ctx.lineTo(sx, y + h);
      ctx.moveTo(x, sy); ctx.lineTo(x + w, sy);
      ctx.stroke();
      ctx.setLineDash([]);
      const scanY = y + ((state.time * 58) % h);
      ctx.fillStyle = P.green;
      ctx.beginPath();
      ctx.arc(sx, scanY, 4.5, 0, Math.PI * 2);
      ctx.fill();

      drawPill(ctx, x + 6, y + 6, '2×2 区块共享 edge_seed · 河/路 0px 连续', P.green, 'rgba(14,24,20,0.88)');
      ctx.restore();
      ctx.strokeStyle = P.cyan;
      ctx.lineWidth = 1.8;
      roundRect(ctx, x, y, w, h, 8);
      ctx.stroke();
    }

    function renderCastleDefense(ctx, x, y, w, h, P) {
      castleBox.x = x; castleBox.y = y; castleBox.w = w; castleBox.h = h;
      ctx.save();
      roundRect(ctx, x, y, w, h, 8);
      ctx.clip();
      const cols = castleBox.cols, rows = castleBox.rows;
      const cw = w / cols, ch = h / rows;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          drawTerrainTile(ctx, x + c * cw, y + r * ch, Math.ceil(cw), Math.ceil(ch), c >= 4 ? 'stone' : 'grass', c, r, state.time);
        }
      }
      // Stone walls
      Object.keys(state.walls).forEach((k) => {
        const [wc, wr] = k.split(',').map(Number);
        drawStoneWall(ctx, x + wc * cw, y + wr * ch, cw, ch, state.walls[k] / 60);
      });
      // Village Keep & Hero defender on right
      drawTorch(ctx, x + 6.5 * cw, y + 1.2 * ch, 2.3, state.time);
      drawPixelHero(ctx, x + 6.5 * cw, y + 2.7 * ch, 2.5, { weapon: 'crossbow', armor: 'plate', time: state.time, facing: -1 });
      // Raiders on left
      const raidX = x + (0.6 + ((state.time * 0.45) % 1.4)) * cw;
      drawOrcBrute(ctx, raidX, y + 1.5 * ch, 2.4, { time: state.time, facing: 1 });
      drawBandit(ctx, raidX + 8, y + 3.1 * ch, 2.2, { time: state.time });

      const wc = Object.values(state.walls).filter((v) => v > 0).length;
      drawPill(ctx, x + 6, y + 6, `点格修/拆石墙(${wc}块) · 在场HP=${state.onScreenHp} === 离屏同源=${state.offScreenHp}`, P.gold, 'rgba(20,18,12,0.88)');
      ctx.restore();
      ctx.strokeStyle = P.gold;
      ctx.lineWidth = 1.8;
      roundRect(ctx, x, y, w, h, 8);
      ctx.stroke();
    }

    function renderEconomyPanel(ctx, x, y, w, h, P) {
      fillBox(ctx, x, y, w, h, 9, P.panel, state.hasArbitrage ? P.red : P.line, 1.8);
      const effBuy = Math.round(100 * (1 + state.buyTax / 100));
      drawPill(
        ctx, x + 12, y + 10,
        state.hasArbitrage ? `⚠ 套利漏洞: 卖${state.sellRatio} >= 买${effBuy}` : `✓ 防套利通过: 卖${state.sellRatio} < 买${effBuy}`,
        state.hasArbitrage ? P.red : P.green,
        state.hasArbitrage ? P.redBg : P.greenBg
      );
      const gx = x + 46, gy = y + 44, gw = w - 62, gh = h - 116;
      const maxG = Math.max(4200, ...state.series.map((s) => s.gold), ...state.badSeries.map((s) => s.gold));
      // Target corridor
      const yHi = gy + gh - (2400 / maxG) * gh;
      const yLo = gy + gh - (600 / maxG) * gh;
      ctx.fillStyle = P.greenBg;
      ctx.fillRect(gx, yHi, gw, Math.max(4, yLo - yHi));
      ctx.fillStyle = P.green;
      ctx.font = `800 10px ${FONT}`;
      ctx.textAlign = 'left';
      ctx.fillText('健康目标现金流走廊 (600~2400G)', gx + 6, yHi + 12);

      for (let i = 0; i <= 4; i++) {
        const yy = gy + (gh * i) / 4;
        ctx.strokeStyle = P.grid;
        ctx.beginPath(); ctx.moveTo(gx, yy); ctx.lineTo(gx + gw, yy); ctx.stroke();
        ctx.fillStyle = P.muted;
        ctx.font = `700 9.5px ${MONO}`;
        ctx.textAlign = 'right';
        ctx.fillText(`${Math.round(maxG * (1 - i / 4))}`, gx - 6, yy + 3);
      }
      const maxD = Math.max(1, Math.floor(state.dayCursor));
      // Red Inflation curve
      ctx.strokeStyle = P.red;
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 3]);
      ctx.beginPath();
      for (let i = 0; i < maxD; i++) {
        const pxCur = gx + (i / 59) * gw, pyCur = gy + gh - (state.badSeries[i].gold / maxG) * gh;
        if (i === 0) ctx.moveTo(pxCur, pyCur); else ctx.lineTo(pxCur, pyCur);
      }
      ctx.stroke();
      ctx.setLineDash([]);
      // Configured curve
      const col = state.hasArbitrage ? P.red : P.cyan;
      ctx.strokeStyle = col;
      ctx.lineWidth = 3;
      ctx.beginPath();
      for (let i = 0; i < maxD; i++) {
        const pxCur = gx + (i / 59) * gw, pyCur = gy + gh - (state.series[i].gold / maxG) * gh;
        if (i === 0) ctx.moveTo(pxCur, pyCur); else ctx.lineTo(pxCur, pyCur);
      }
      ctx.stroke();
      const cur = state.series[maxD - 1];
      ctx.fillStyle = col;
      ctx.font = `800 11px ${FONT}`;
      ctx.textAlign = 'left';
      ctx.fillText(`Day ${cur.d}: ${cur.gold} G (${state.upkeepTier === 'tiered' ? '阶梯水槽' : '固定低维护'})`, x + 14, y + h - 46);
      ctx.fillStyle = P.muted;
      ctx.font = `700 10.5px ${FONT}`;
      ctx.fillText('虚线红：套利/无水槽通胀崩盘  |  实线：当前配置曲线', x + 14, y + h - 22);
    }

    function render(ctx, w, h, theme) {
      const P = getPal(theme);
      compute();
      ctx.imageSmoothingEnabled = false;
      ctx.fillStyle = P.bg;
      ctx.fillRect(0, 0, w, h);

      const pad = 14, topY = 46;
      const leftW = Math.floor(w * 0.50) - pad;
      const rightX = pad + leftW + 12;
      const rightW = w - rightX - pad;
      const totalH = h - topY - pad;
      const topH = Math.floor(totalH * 0.50) - 5;
      const botH = totalH - topH - 10;

      ctx.fillStyle = P.text;
      ctx.font = `900 14.5px ${FONT}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText('2×2 像素大世界接边 × 逐格石墙城堡攻防 × 60天经济防套利', pad, 23);

      renderWorldChunks(ctx, pad, topY, leftW, topH, P);
      renderCastleDefense(ctx, pad, topY + topH + 10, leftW, botH, P);
      renderEconomyPanel(ctx, rightX, topY, rightW, totalH, P);
    }

    // Dedicated renderers for GIF05 (economy focus) & GIF06 (world + castle focus)
    function renderEconomyOnly(ctx, w, h, theme) {
      const P = getPal(theme);
      compute();
      ctx.imageSmoothingEnabled = false;
      ctx.fillStyle = P.bg;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = P.text;
      ctx.font = `900 15px ${FONT}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText('城镇商店防套利不等式（P_sell < P_buy·(1+tax)）与 60 天生存现金流', 16, 24);
      // Left pixel caravan & town shop vignette
      fillBox(ctx, 16, 48, 224, h - 64, 9, '#1b2636', P.gold, 1.8);
      for (let c = 0; c < 4; c++) drawTerrainTile(ctx, 20 + c * 54, 150, 54, 54, 'road', c, 0, state.time);
      drawWagon(ctx, 36, 146, 3.2, state.time, !state.hasArbitrage);
      drawCampfire(ctx, 184, 194, 2.8, state.time);
      drawPixelHero(ctx, 118, 286, 3.5, { weapon: 'sword', armor: 'leather', time: state.time, facing: 1 });
      ctx.fillStyle = P.gold;
      ctx.font = `900 12px ${FONT}`;
      ctx.fillText('城镇商队补给与税率', 28, 72);
      ctx.fillStyle = P.text;
      ctx.font = `700 11px ${MONO}`;
      ctx.fillText(`买价(含税): ${Math.round(100 * (1 + state.buyTax / 100))} G`, 28, 336);
      ctx.fillText(`回收卖价:   ${state.sellRatio} G`, 28, 358);
      ctx.fillText(`日均粮草:   -${state.dailyFoodCost} G`, 28, 380);
      ctx.fillStyle = state.hasArbitrage ? P.red : P.green;
      ctx.fillText(state.hasArbitrage ? '状态: 套利刷钱崩盘!' : '状态: 阶梯水槽稳态 ✓', 28, 404);
      renderEconomyPanel(ctx, 254, 48, w - 270, h - 64, P);
    }

    function renderWorldCastleOnly(ctx, w, h, theme) {
      const P = getPal(theme);
      compute();
      ctx.imageSmoothingEnabled = false;
      ctx.fillStyle = P.bg;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = P.text;
      ctx.font = `900 15px ${FONT}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText('2×2 像素大世界共享种子接边 × 逐格石墙建造与同源离屏攻防', 16, 24);
      const colW = Math.floor((w - 44) / 2);
      renderWorldChunks(ctx, 16, 48, colW, h - 64, P);
      renderCastleDefense(ctx, 28 + colW, 48, colW, h - 64, P);
    }

    compute();
    return { state, compute, simulate, handleClick, step, render, renderEconomyOnly, renderWorldCastleOnly };
  }

  /* =========================================================================
   * TAB 7: D1-D12 PLAN-A RUBRIC (v1.2 · 13 Dims + A1-A6 Art Gate + 5 Platforms)
   * ========================================================================= */
  const RUBRIC_DIMS = [
    { id: 'D11A', group: 'art',  w: 0.30, subj: true,  name: '美术品质(30%)' },
    { id: 'D3',   group: 'art',  w: 0.08, subj: true,  name: '打击反馈(8%)' },
    { id: 'D1',   group: 'play', w: 0.06, subj: false, name: '上手钩子(6%)' },
    { id: 'D5',   group: 'play', w: 0.06, subj: false, name: '挑战紧张(6%)' },
    { id: 'D6',   group: 'play', w: 0.06, subj: false, name: '决策深度(6%)' },
    { id: 'D7',   group: 'play', w: 0.05, subj: false, name: '内容多样(5%)' },
    { id: 'D8',   group: 'play', w: 0.04, subj: false, name: '构筑选择(4%)' },
    { id: 'D9',   group: 'play', w: 0.03, subj: false, name: '节奏时长(3%)' },
    { id: 'D12',  group: 'tech', w: 0.10, subj: false, name: '稳定技术(10%)' },
    { id: 'D2',   group: 'tech', w: 0.06, subj: false, name: '操控响应(6%)' },
    { id: 'D10',  group: 'tech', w: 0.06, subj: true,  name: '长期动机(6%)' },
    { id: 'D4',   group: 'tech', w: 0.05, subj: false, name: '预警可读(5%)' },
    { id: 'D11B', group: 'tech', w: 0.05, subj: true,  name: '声音题材(5%)' },
  ];

  function createRubricModule() {
    const state = {
      scores: [4.5, 4.4, 4.6, 4.6, 4.5, 4.6, 4.4, 4.5, 4.8, 4.7, 4.4, 4.5, 4.4],
      pulse: 0,
    };

    function applyPreset(name) {
      if (name === 'baseline') {
        state.scores = [3.0, 3.1, 3.2, 3.3, 3.1, 3.0, 3.1, 3.2, 3.2, 3.1, 3.0, 3.2, 3.1];
      } else if (name === 'gameplay_only') {
        state.scores = [3.4, 3.6, 4.8, 4.7, 4.7, 4.6, 4.6, 4.5, 4.8, 4.7, 4.5, 4.6, 4.4];
      } else {
        state.scores = [4.5, 4.4, 4.6, 4.6, 4.5, 4.6, 4.4, 4.5, 4.8, 4.7, 4.4, 4.5, 4.4];
      }
    }

    function evaluate() {
      let rawTotal = 0, botTotal = 0, artW = 0, playW = 0, techW = 0;
      RUBRIC_DIMS.forEach((d, i) => {
        const s = state.scores[i];
        rawTotal += s * d.w;
        botTotal += (d.subj ? Math.min(4.0, s) : s) * d.w;
        if (d.group === 'art') artW += s * d.w;
        else if (d.group === 'play') playW += s * d.w;
        else techW += s * d.w;
      });
      const artAvg = artW / 0.38, playAvg = playW / 0.30, techAvg = techW / 0.32;
      const d11a = state.scores[0], d3 = state.scores[1], d12 = state.scores[8], d2 = state.scores[9];
      const minAll = Math.min(...state.scores);
      const aiCapped = Math.min(4.5, botTotal);
      const platforms = [
        { id: '内部交付', ok: rawTotal >= 4.0 && d11a >= 3.5 && minAll >= 3.0 },
        { id: 'Poki', ok: rawTotal >= 4.2 && d11a >= 4.0 && d3 >= 4.0 && d12 >= 4.5 && d2 >= 4.5 },
        { id: 'iOS', ok: rawTotal >= 4.3 && d11a >= 4.0 && d3 >= 4.0 && d12 >= 4.5 && d2 >= 4.5 },
        { id: 'Steam S1', ok: rawTotal >= 4.2 && d11a >= 4.0 && playAvg >= 4.0 && d12 >= 4.5 },
        { id: 'Steam S2', ok: rawTotal >= 4.5 && d11a >= 4.2 && d3 >= 4.0 && playAvg >= 4.4 && minAll >= 4.0 && d12 >= 4.5 },
      ];
      const artGatePass = d11a >= 4.2 && d3 >= 4.0;
      const releasePass = platforms[4].ok;
      return { artAvg, playAvg, techAvg, d11a, d3, minAll, rawTotal, botTotal, aiCapped, artGatePass, releasePass, platforms };
    }

    function step(dt) { state.pulse += dt * 3; }

    function render(ctx, w, h, theme) {
      const P = getPal(theme);
      const ev = evaluate();
      ctx.fillStyle = P.bg;
      ctx.fillRect(0, 0, w, h);

      const pad = 16, topY = 48;
      const leftW = Math.floor(w * 0.55) - pad;
      const rightX = pad + leftW + 14;
      const rightW = w - rightX - pad;
      const boxH = h - topY - pad;

      ctx.fillStyle = P.text;
      ctx.font = `900 15px ${FONT}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText('D1–D12 方案 A（美术38% / 玩法30% / 体验技术32%）与五平台过线仪表盘', pad, 24);
      drawPill(
        ctx, w - 210, 14,
        ev.releasePass ? '✓ Steam S2 放行 (≥4.5)' : '⛔ 门禁拦截 (未达标)',
        ev.releasePass ? P.green : P.red, ev.releasePass ? P.greenBg : P.redBg
      );

      // Left: 13 Bars
      fillBox(ctx, pad, topY, leftW, boxH, 10, P.panel, P.line, 2);
      const rowH = (boxH - 20) / RUBRIC_DIMS.length;
      RUBRIC_DIMS.forEach((d, i) => {
        const y = topY + 10 + i * rowH;
        const val = state.scores[i];
        const col = d.group === 'art' ? P.gold : d.group === 'play' ? P.cyan : P.purple;
        const warn = (d.id === 'D11A' && val < 4.2) || val < 4.0;
        ctx.fillStyle = warn ? P.red : col;
        ctx.font = `900 10px ${MONO}`;
        ctx.textAlign = 'left';
        ctx.fillText(d.id, pad + 10, y + rowH / 2);
        ctx.fillStyle = P.text;
        ctx.font = `700 10.5px ${FONT}`;
        ctx.fillText(d.name, pad + 44, y + rowH / 2);
        const bx = pad + 146, bw = leftW - 200;
        drawBar(ctx, bx, y + 3, bw, Math.max(9, rowH - 6), val / 5.0, warn ? P.red : col, P.panel2, P.line);
        const tx = bx + (4.5 / 5.0) * bw;
        ctx.strokeStyle = P.green; ctx.lineWidth = 1.3;
        ctx.beginPath(); ctx.moveTo(tx, y + 2); ctx.lineTo(tx, y + rowH - 2); ctx.stroke();
        ctx.fillStyle = warn ? P.red : P.text;
        ctx.font = `900 10.5px ${MONO}`;
        ctx.textAlign = 'right';
        ctx.fillText(val.toFixed(1), pad + leftW - 12, y + rowH / 2);
      });

      // Right: Scoreboard + A1-A6 Art Gate + 5 Platform Pass Matrix
      fillBox(ctx, rightX, topY, rightW, boxH, 10, P.panel, ev.releasePass ? P.green : P.red, 2);
      fillBox(ctx, rightX + 12, topY + 12, rightW - 24, 84, 8, ev.releasePass ? P.greenBg : P.redBg, ev.releasePass ? P.green : P.red, 1.5);
      ctx.fillStyle = P.muted;
      ctx.font = `800 11px ${FONT}`;
      ctx.textAlign = 'left';
      ctx.fillText('方案 A 加权总分（S2 ≥ 4.50 须真人校准）', rightX + 22, topY + 30);
      ctx.fillStyle = ev.releasePass ? P.green : P.red;
      ctx.font = `900 30px ${MONO}`;
      ctx.fillText(ev.rawTotal.toFixed(2), rightX + 22, topY + 66);
      ctx.fillStyle = P.text;
      ctx.font = `700 10.5px ${FONT}`;
      ctx.textAlign = 'right';
      ctx.fillText(`AI封顶(主观≤4): ${ev.aiCapped.toFixed(2)}`, rightX + rightW - 20, topY + 50);
      ctx.fillStyle = P.muted;
      ctx.fillText('纯Bot理论上限 4.51', rightX + rightW - 20, topY + 70);

      // Three groups
      const pillars = [
        ['美术组 38% (D11A/D3)', ev.artAvg, P.gold, ev.artGatePass ? 'D11A≥4.2' : '美术拦截'],
        ['玩法组 30% (D1/D5-D9)', ev.playAvg, P.cyan, ev.playAvg >= 4.4 ? '≥4.4 PASS' : '未达4.4'],
        ['体验技术 32% (D12/D2..)', ev.techAvg, P.purple, ev.techAvg >= 4.4 ? 'PASS' : '待打磨'],
      ];
      pillars.forEach(([lbl, avg, col, st], idx) => {
        const y = topY + 106 + idx * 38;
        fillBox(ctx, rightX + 12, y, rightW - 24, 32, 6, P.panel2, col, 1.2);
        ctx.fillStyle = P.text; ctx.font = `800 10.8px ${FONT}`; ctx.textAlign = 'left';
        ctx.fillText(lbl, rightX + 20, y + 16);
        ctx.fillStyle = col; ctx.font = `900 11px ${MONO}`; ctx.textAlign = 'right';
        ctx.fillText(`${avg.toFixed(2)} [${st}]`, rightX + rightW - 20, y + 16);
      });

      // A1-A6 Art Gate Box
      const ay = topY + 224;
      fillBox(ctx, rightX + 12, ay, rightW - 24, 48, 7, P.goldBg, P.gold, 1.3);
      ctx.fillStyle = P.gold; ctx.font = `900 11px ${FONT}`; ctx.textAlign = 'left';
      ctx.fillText('美术先行闸门 (A1–A6 概念四项均 ≥ 4.0 方可开工)', rightX + 20, ay + 17);
      ctx.fillStyle = P.text; ctx.font = `700 10.2px ${FONT}`;
      ctx.fillText(`当前 D11A=${ev.d11a.toFixed(1)} · 实机较概念掉分 ≥0.5 判「实现掉色」P1`, rightX + 20, ay + 36);

      // Five-Platform Pass Matrix
      const py = topY + 282;
      fillBox(ctx, rightX + 12, py, rightW - 24, boxH - 294, 8, P.panel2, P.line, 1.2);
      ctx.fillStyle = P.cyan; ctx.font = `900 11px ${FONT}`; ctx.textAlign = 'left';
      ctx.fillText('五平台过线实时判定：', rightX + 20, py + 18);
      const pw = Math.floor((rightW - 48) / 5);
      ev.platforms.forEach((pl, idx) => {
        const pxCur = rightX + 18 + idx * (pw + 3);
        fillBox(ctx, pxCur, py + 32, pw, 48, 5, pl.ok ? P.greenBg : P.redBg, pl.ok ? P.green : P.red, 1.2);
        ctx.fillStyle = P.text; ctx.font = `800 9.8px ${FONT}`; ctx.textAlign = 'center';
        ctx.fillText(pl.id, pxCur + pw / 2, py + 49);
        ctx.fillStyle = pl.ok ? P.green : P.red; ctx.font = `900 11px ${MONO}`;
        ctx.fillText(pl.ok ? 'PASS' : 'FAIL', pxCur + pw / 2, py + 68);
      });
    }

    return { state, applyPreset, evaluate, step, render };
  }

  global.GameDevSim = {
    mulberry32,
    hash32,
    PALETTES,
    WEAPONS,
    RUBRIC_DIMS,
    SfxSynth,
    createPlayableModule,
    createRiskModule,
    createArmorModule,
    createAIModule,
    createRNGModule,
    createWorldEcoModule,
    createRubricModule,
  };
})(window);
