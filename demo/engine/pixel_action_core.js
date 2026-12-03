/**
 * pixel_action_core.js - Pure-Software 2D Pixel Action & 7-Channel Hit-Feel Engine
 * Zero external dependencies, 100% file:// double-click compatible, attaches window.PixelActionCore.
 *
 * Designed for 60Hz deterministic pixel-art action demos:
 *   1. FB(w, h)             - Uint32Array ABGR software framebuffer, Bayer 4x4 dithering,
 *                             thickened crescent / 2.5D isoCrescent blade smears, speedlines,
 *                             letterbox, hurtEdge, starburst, 5x7/4x6 crisp pixel fonts, integer present()
 *   2. Mask(w, h)           - Layered character/monster sprite mask with 3-tone directional shading,
 *                             articulated capsules, pixel weapon forge, 1px black/rim outlines,
 *                             hit-flash, squash-stretch, shear, and Bayer ghost afterimages
 *   3. VerletPixelCape      - 5-node Verlet cloth/ribbon chain that stays alive during hitstop (realDt)
 *   4. FeedbackDirector     - Unified 7-channel hit-feel director (tiered hitstop + 18f/60f budget +
 *                             MH Wilds meat-drag multi-tick sparks, living tremor & deferred knockback
 *                             + wall slam, 2nd-order SquashSpring, trauma^2 smooth camera shake + zoom,
 *                             pooled ParticlePool, 8f InputBuffer with BUFFER/DROP badges, GhostBar,
 *                             zero-asset Web Audio PixelAudio with +40c parry escalation & 120ms ducking,
 *                             and WCAG <= 3/s full-screen flash guard)
 */
(function (root) {
  'use strict';

  // ---------------------------------------------------------------------------
  // 1. Color Utilities & 48-Color High-Contrast Pixel Palette (Little-Endian ABGR)
  // ---------------------------------------------------------------------------
  function rgbToABGR(r, g, b, a) {
    const aa = a === undefined ? 255 : (a & 255);
    return ((aa << 24) | ((b & 255) << 16) | ((g & 255) << 8) | (r & 255)) >>> 0;
  }

  function hexToABGR(hex, a) {
    if (typeof hex === 'number') {
      const r = (hex >>> 16) & 255;
      const g = (hex >>> 8) & 255;
      const b = hex & 255;
      return rgbToABGR(r, g, b, a === undefined ? 255 : a);
    }
    const clean = String(hex).replace('#', '').trim();
    const num = parseInt(clean, 16) || 0;
    return rgbToABGR((num >>> 16) & 255, (num >>> 8) & 255, num & 255, a === undefined ? 255 : a);
  }

  function darkenABGR(abgr, factor) {
    const a = (abgr >>> 24) & 255;
    if (a === 0) return 0;
    const f = factor < 0 ? 0 : factor > 1 ? 1 : factor;
    const r = ((abgr & 255) * f) | 0;
    const g = (((abgr >>> 8) & 255) * f) | 0;
    const b = (((abgr >>> 16) & 255) * f) | 0;
    return ((a << 24) | (b << 16) | (g << 8) | r) >>> 0;
  }

  function lerpABGR(c0, c1, t) {
    const k = t <= 0 ? 0 : t >= 1 ? 1 : t;
    const r0 = c0 & 255, g0 = (c0 >>> 8) & 255, b0 = (c0 >>> 16) & 255, a0 = (c0 >>> 24) & 255;
    const r1 = c1 & 255, g1 = (c1 >>> 8) & 255, b1 = (c1 >>> 16) & 255, a1 = (c1 >>> 24) & 255;
    const r = (r0 + (r1 - r0) * k) | 0;
    const g = (g0 + (g1 - g0) * k) | 0;
    const b = (b0 + (b1 - b0) * k) | 0;
    const a = (a0 + (a1 - a0) * k) | 0;
    return ((a << 24) | (b << 16) | (g << 8) | r) >>> 0;
  }

  const PAL_HEX = {
    // Neutrals & Ink
    K: '#0c0d14',
    INK_DEEP: '#141624',
    BG_DARK: '#1c2033',
    SLATE_DARK: '#2d344e',
    SLATE: '#475273',
    SLATE_HI: '#7886ab',
    GRAY_LIGHT: '#b4bfd6',
    W: '#ffffff',
    // Steel & Armor
    STEEL_SH: '#3d4860',
    STEEL_MID: '#7585a3',
    STEEL_HI: '#b8c8e0',
    STEEL_GLINT: '#e8f2ff',
    // Skin & Leather / Wood
    SKIN_SH: '#9c6244',
    SKIN_MID: '#d6946b',
    SKIN_HI: '#f7c59e',
    LEATHER_SH: '#3b2218',
    LEATHER_MID: '#6e3f28',
    LEATHER_HI: '#a66742',
    // Crimson / Fire / Blood / Wound
    RED_SH: '#5c121f',
    RED_MID: '#b82538',
    RED_HI: '#f24b59',
    ORANGE_MID: '#f27d29',
    ORANGE_HI: '#ffb347',
    // Gold / Charge / Spark / Seal
    GOLD_SH: '#8a5214',
    GOLD_MID: '#e09b24',
    GOLD_HI: '#ffd95e',
    GOLD_WHITE: '#fff4b8',
    // Jade / Bamboo / Wuxia Drive Rush
    JADE_SH: '#124a3f',
    JADE_MID: '#24947a',
    JADE_HI: '#52e0b5',
    JADE_GLINT: '#bdfce7',
    // Cyan / Focus / Buffer / Spirit Sword
    CYAN_SH: '#17456e',
    CYAN_MID: '#2b92d6',
    CYAN_HI: '#6be0ff',
    CYAN_GLINT: '#d9f8ff',
    // Violet / Xianxia Thunder / Demon Aura
    VIOLET_SH: '#36195c',
    VIOLET_MID: '#7838c2',
    VIOLET_HI: '#be7aff',
    VIOLET_GLINT: '#f0d6ff',
    // Stone / Wyvern Hide / Arena Floor
    STONE_SH: '#252734',
    STONE_MID: '#42455a',
    STONE_HI: '#6c708a',
    HIDE_SH: '#4d2a1c',
    HIDE_MID: '#8a482c',
    HIDE_HI: '#c97144',
    // Semantic HUD
    HP_RED: '#e63946',
    HP_GHOST: '#fff2d9',
    POISE_AMBER: '#f5a623',
    PARRY_GOLD: '#ffe066',
  };

  const PAL = { TRANSPARENT: 0 };
  for (const key in PAL_HEX) {
    if (Object.prototype.hasOwnProperty.call(PAL_HEX, key)) {
      PAL[key] = hexToABGR(PAL_HEX[key], 255);
    }
  }
  // Ergonomic aliases
  PAL.BLACK = PAL.K;
  PAL.WHITE = PAL.W;
  PAL.RED = PAL.RED_HI;
  PAL.ORANGE = PAL.ORANGE_HI;
  PAL.GOLD = PAL.GOLD_HI;
  PAL.JADE = PAL.JADE_HI;
  PAL.CYAN = PAL.CYAN_HI;
  PAL.VIOLET = PAL.VIOLET_HI;

  function createPalette(overrides) {
    const out = Object.assign({}, PAL);
    if (overrides) {
      for (const k in overrides) {
        if (Object.prototype.hasOwnProperty.call(overrides, k)) {
          const v = overrides[k];
          out[k] = typeof v === 'string' ? hexToABGR(v, 255) : (v >>> 0);
        }
      }
    }
    return out;
  }

  // ---------------------------------------------------------------------------
  // 2. 4x4 Ordered Bayer Matrix & Asymmetric Action Easings
  // ---------------------------------------------------------------------------
  const BAYER = new Uint8Array([
    0, 8, 2, 10,
    12, 4, 14, 6,
    3, 11, 1, 9,
    15, 7, 13, 5,
  ]);

  function bayerPass(x, y, alpha) {
    if (alpha >= 0.999) return true;
    if (alpha <= 0.001) return false;
    const idx = ((y & 3) << 2) | (x & 3);
    return (BAYER[idx] + 0.5) < alpha * 16;
  }

  const EASE = {
    clamp01(t) {
      return t <= 0 ? 0 : t >= 1 ? 1 : t;
    },
    smoothstep(t) {
      const u = t <= 0 ? 0 : t >= 1 ? 1 : t;
      return u * u * (3 - 2 * u);
    },
    quinticDecay(u) {
      const t = u <= 0 ? 0 : u >= 1 ? 1 : u;
      return 1 - t * t * t * (10 - 15 * t + 6 * t * t);
    },
    inQuad(t) {
      const u = t <= 0 ? 0 : t >= 1 ? 1 : t;
      return u * u;
    },
    outCubic(t) {
      const u = t <= 0 ? 0 : t >= 1 ? 1 : t;
      const v = 1 - u;
      return 1 - v * v * v;
    },
    outBack(t, s) {
      const u = t <= 0 ? 0 : t >= 1 ? 1 : t;
      const c1 = s === undefined ? 1.70158 : s;
      const c3 = c1 + 1;
      const v = u - 1;
      return 1 + c3 * v * v * v + c1 * v * v;
    },
    // Asymmetric MH Wilds heavy pull-back -> explosive whip -> heavy settle
    heavySwing(t) {
      const u = t <= 0 ? 0 : t >= 1 ? 1 : t;
      if (u < 0.35) return 0.14 * (u / 0.35) * (u / 0.35);
      if (u < 0.68) {
        const k = (u - 0.35) / 0.33;
        return 0.14 + 0.78 * (1 - Math.pow(1 - k, 3));
      }
      const k = (u - 0.68) / 0.32;
      return 0.92 + 0.08 * (1 - (1 - k) * (1 - k));
    },
    // Wuxia snappy whip slash
    whipSnap(t) {
      const u = t <= 0 ? 0 : t >= 1 ? 1 : t;
      if (u < 0.22) return 0.10 * (u / 0.22);
      if (u < 0.55) {
        const k = (u - 0.22) / 0.33;
        return 0.10 + 0.84 * (1 - Math.pow(1 - k, 4));
      }
      const k = (u - 0.55) / 0.45;
      return 0.94 + 0.06 * k;
    },
    // Xianxia flowing cast & release
    celestialFlow(t) {
      const u = t <= 0 ? 0 : t >= 1 ? 1 : t;
      return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
    },
  };

  // ---------------------------------------------------------------------------
  // 3. Crisp 5x7 Pixel Bitmap Font (Zero anti-aliasing)
  // ---------------------------------------------------------------------------
  // Each glyph is 7 rows of 5-bit integers (MSB = left pixel, bit 4..0)
  const FONT = {
    ' ': [0, 0, 0, 0, 0, 0, 0],
    'A': [14, 17, 17, 31, 17, 17, 17],
    'B': [30, 17, 17, 30, 17, 17, 30],
    'C': [14, 17, 16, 16, 16, 17, 14],
    'D': [28, 18, 17, 17, 17, 18, 28],
    'E': [31, 16, 16, 30, 16, 16, 31],
    'F': [31, 16, 16, 30, 16, 16, 16],
    'G': [14, 17, 16, 23, 17, 17, 15],
    'H': [17, 17, 17, 31, 17, 17, 17],
    'I': [14, 4, 4, 4, 4, 4, 14],
    'J': [7, 2, 2, 2, 18, 18, 12],
    'K': [17, 18, 20, 24, 20, 18, 17],
    'L': [16, 16, 16, 16, 16, 16, 31],
    'M': [17, 27, 21, 21, 17, 17, 17],
    'N': [17, 25, 21, 19, 17, 17, 17],
    'O': [14, 17, 17, 17, 17, 17, 14],
    'P': [30, 17, 17, 30, 16, 16, 16],
    'Q': [14, 17, 17, 17, 21, 18, 13],
    'R': [30, 17, 17, 30, 20, 18, 17],
    'S': [15, 16, 16, 14, 1, 1, 30],
    'T': [31, 4, 4, 4, 4, 4, 4],
    'U': [17, 17, 17, 17, 17, 17, 14],
    'V': [17, 17, 17, 17, 17, 10, 4],
    'W': [17, 17, 17, 21, 21, 27, 17],
    'X': [17, 17, 10, 4, 10, 17, 17],
    'Y': [17, 17, 10, 4, 4, 4, 4],
    'Z': [31, 1, 2, 4, 8, 16, 31],
    '0': [14, 17, 19, 21, 25, 17, 14],
    '1': [4, 12, 4, 4, 4, 4, 14],
    '2': [14, 17, 1, 6, 8, 16, 31],
    '3': [30, 1, 1, 14, 1, 1, 30],
    '4': [2, 6, 10, 18, 31, 2, 2],
    '5': [31, 16, 30, 1, 1, 17, 14],
    '6': [14, 16, 30, 17, 17, 17, 14],
    '7': [31, 1, 2, 4, 8, 8, 8],
    '8': [14, 17, 17, 14, 17, 17, 14],
    '9': [14, 17, 17, 15, 1, 2, 12],
    '!': [4, 4, 4, 4, 4, 0, 4],
    '+': [0, 4, 4, 31, 4, 4, 0],
    '-': [0, 0, 0, 31, 0, 0, 0],
    ':': [0, 4, 0, 0, 0, 4, 0],
    '/': [1, 2, 2, 4, 8, 8, 16],
    '%': [25, 25, 2, 4, 8, 19, 19],
    '.': [0, 0, 0, 0, 0, 0, 4],
    ',': [0, 0, 0, 0, 0, 4, 8],
    '*': [0, 21, 14, 31, 14, 21, 0],
    '(': [2, 4, 8, 8, 8, 4, 2],
    ')': [8, 4, 2, 2, 2, 4, 8],
    '[': [14, 8, 8, 8, 8, 8, 14],
    ']': [14, 2, 2, 2, 2, 2, 14],
    '#': [10, 31, 10, 10, 31, 10, 0],
    '=': [0, 0, 31, 0, 31, 0, 0],
    '>': [16, 8, 4, 2, 4, 8, 16],
    '<': [2, 4, 8, 16, 8, 4, 2],
    '_': [0, 0, 0, 0, 0, 0, 31],
    '|': [4, 4, 4, 4, 4, 4, 4],
    '?': [14, 17, 1, 6, 4, 0, 4],
    '~': [0, 10, 21, 0, 0, 0, 0],
    "'": [4, 4, 0, 0, 0, 0, 0],
    '×': [0, 17, 10, 4, 10, 17, 0],
  };

  function measureText(str, scale) {
    const s = scale || 1;
    const text = String(str || '');
    return text.length > 0 ? (text.length * 6 - 1) * s : 0;
  }

  // ---------------------------------------------------------------------------
  // 4. Pure-Software Pixel Framebuffer FB(w, h)
  // ---------------------------------------------------------------------------
  class FB {
    constructor(w, h) {
      this.w = w | 0;
      this.h = h | 0;
      this.len = this.w * this.h;
      this.img = typeof ImageData !== 'undefined'
        ? new ImageData(this.w, this.h)
        : { data: new Uint8ClampedArray(this.len * 4), width: this.w, height: this.h };
      this.u32 = new Uint32Array(this.img.data.buffer);
      this._offCanvas = null;
      this._offCtx = null;
    }

    clear(c) {
      this.u32.fill((c === undefined ? PAL.BG_DARK : c) >>> 0);
      return this;
    }

    clone() {
      const copy = new FB(this.w, this.h);
      copy.u32.set(this.u32);
      return copy;
    }

    copyFrom(src) {
      if (src && src.u32 && src.u32.length === this.u32.length) {
        this.u32.set(src.u32);
      }
      return this;
    }

    darkCopy(factor) {
      const f = factor === undefined ? 0.45 : factor;
      const copy = this.clone();
      copy.dimBg(f);
      return copy;
    }

    dimBg(factor) {
      const f = factor === undefined ? 0.45 : (factor < 0 ? 0 : factor > 1 ? 1 : factor);
      const scale256 = (f * 256) | 0;
      const buf = this.u32;
      for (let i = 0, n = buf.length; i < n; i++) {
        const px = buf[i];
        const a = px & 0xff000000;
        const r = ((px & 255) * scale256) >>> 8;
        const g = (((px >>> 8) & 255) * scale256) >>> 8;
        const b = (((px >>> 16) & 255) * scale256) >>> 8;
        buf[i] = (a | (b << 16) | (g << 8) | r) >>> 0;
      }
      return this;
    }

    px(x, y, c) {
      const ix = x | 0;
      const iy = y | 0;
      if (ix >= 0 && ix < this.w && iy >= 0 && iy < this.h && c) {
        this.u32[iy * this.w + ix] = c >>> 0;
      }
    }

    pxAlpha(x, y, c, alpha) {
      const ix = x | 0;
      const iy = y | 0;
      if (ix < 0 || ix >= this.w || iy < 0 || iy >= this.h || !c || alpha <= 0) return;
      if (alpha >= 0.999) {
        this.u32[iy * this.w + ix] = c >>> 0;
        return;
      }
      const idx = iy * this.w + ix;
      this.u32[idx] = lerpABGR(this.u32[idx], c >>> 0, alpha);
    }

    hline(x, y, len, c) {
      const iy = y | 0;
      if (iy < 0 || iy >= this.h || !c) return;
      let x0 = x | 0;
      let x1 = (x + len) | 0;
      if (x0 > x1) { const tmp = x0; x0 = x1; x1 = tmp; }
      if (x0 < 0) x0 = 0;
      if (x1 > this.w) x1 = this.w;
      const row = iy * this.w;
      const col = c >>> 0;
      for (let ix = x0; ix < x1; ix++) this.u32[row + ix] = col;
    }

    vline(x, y, len, c) {
      const ix = x | 0;
      if (ix < 0 || ix >= this.w || !c) return;
      let y0 = y | 0;
      let y1 = (y + len) | 0;
      if (y0 > y1) { const tmp = y0; y0 = y1; y1 = tmp; }
      if (y0 < 0) y0 = 0;
      if (y1 > this.h) y1 = this.h;
      const col = c >>> 0;
      for (let iy = y0; iy < y1; iy++) this.u32[iy * this.w + ix] = col;
    }

    rect(x, y, w, h, c) {
      if (!c) return;
      let x0 = x | 0, y0 = y | 0;
      let x1 = (x + w) | 0, y1 = (y + h) | 0;
      if (x0 < 0) x0 = 0;
      if (y0 < 0) y0 = 0;
      if (x1 > this.w) x1 = this.w;
      if (y1 > this.h) y1 = this.h;
      if (x0 >= x1 || y0 >= y1) return;
      const col = c >>> 0;
      for (let iy = y0; iy < y1; iy++) {
        const row = iy * this.w;
        for (let ix = x0; ix < x1; ix++) this.u32[row + ix] = col;
      }
    }

    box(x, y, w, h, c, thickness) {
      const t = Math.max(1, (thickness || 1) | 0);
      for (let i = 0; i < t; i++) {
        this.hline(x + i, y + i, w - i * 2, c);
        this.hline(x + i, y + h - 1 - i, w - i * 2, c);
        this.vline(x + i, y + i, h - i * 2, c);
        this.vline(x + w - 1 - i, y + i, h - i * 2, c);
      }
    }

    line(x0, y0, x1, y1, c, thickness) {
      if (!c) return;
      let ix0 = x0 | 0, iy0 = y0 | 0, ix1 = x1 | 0, iy1 = y1 | 0;
      const dx = Math.abs(ix1 - ix0);
      const dy = Math.abs(iy1 - iy0);
      const sx = ix0 < ix1 ? 1 : -1;
      const sy = iy0 < iy1 ? 1 : -1;
      let err = dx - dy;
      const t = (thickness || 1) | 0;
      const r = t > 1 ? ((t - 1) >> 1) : 0;
      for (let guard = 0; guard < 2048; guard++) {
        if (r > 0) this.disc(ix0, iy0, r, c);
        else this.px(ix0, iy0, c);
        if (ix0 === ix1 && iy0 === iy1) break;
        const e2 = err << 1;
        if (e2 > -dy) { err -= dy; ix0 += sx; }
        if (e2 < dx) { err += dx; iy0 += sy; }
      }
    }

    circle(cx, cy, r, c) {
      const ir = r | 0;
      if (ir <= 0 || !c) { if (ir === 0) this.px(cx, cy, c); return; }
      let x = ir, y = 0, err = 1 - x;
      const icx = cx | 0, icy = cy | 0;
      while (x >= y) {
        this.px(icx + x, icy + y, c);
        this.px(icx + y, icy + x, c);
        this.px(icx - y, icy + x, c);
        this.px(icx - x, icy + y, c);
        this.px(icx - x, icy - y, c);
        this.px(icx - y, icy - x, c);
        this.px(icx + y, icy - x, c);
        this.px(icx + x, icy - y, c);
        y++;
        if (err < 0) err += 2 * y + 1;
        else { x--; err += 2 * (y - x) + 1; }
      }
    }

    disc(cx, cy, r, c) {
      if (r < 0.5 || !c) { if (r >= 0) this.px(cx, cy, c); return; }
      const icx = cx | 0, icy = cy | 0;
      const ir = Math.ceil(r);
      const r2 = r * r;
      const y0 = Math.max(0, icy - ir);
      const y1 = Math.min(this.h - 1, icy + ir);
      const col = c >>> 0;
      for (let y = y0; y <= y1; y++) {
        const dy = y - cy;
        const rem = r2 - dy * dy;
        if (rem < 0) continue;
        const span = Math.sqrt(rem);
        const x0 = Math.max(0, Math.ceil(cx - span));
        const x1 = Math.min(this.w - 1, Math.floor(cx + span));
        const row = y * this.w;
        for (let x = x0; x <= x1; x++) this.u32[row + x] = col;
      }
    }

    ellipse(cx, cy, rx, ry, c, filled) {
      if (rx <= 0 || ry <= 0 || !c) return;
      const isFilled = filled === undefined ? true : !!filled;
      const col = c >>> 0;
      if (!isFilled) {
        const steps = Math.max(16, Math.ceil(Math.PI * 2 * Math.max(rx, ry)));
        for (let i = 0; i < steps; i++) {
          const a = (i / steps) * Math.PI * 2;
          this.px(Math.round(cx + Math.cos(a) * rx), Math.round(cy + Math.sin(a) * ry), col);
        }
        return;
      }
      const y0 = Math.max(0, Math.floor(cy - ry));
      const y1 = Math.min(this.h - 1, Math.ceil(cy + ry));
      const invRy2 = 1 / (ry * ry);
      for (let y = y0; y <= y1; y++) {
        const dy = y - cy;
        const term = 1 - dy * dy * invRy2;
        if (term < 0) continue;
        const span = rx * Math.sqrt(term);
        const x0 = Math.max(0, Math.ceil(cx - span));
        const x1 = Math.min(this.w - 1, Math.floor(cx + span));
        const row = y * this.w;
        for (let x = x0; x <= x1; x++) this.u32[row + x] = col;
      }
    }

    tri(x0, y0, x1, y1, x2, y2, c) {
      if (!c) return;
      const minX = Math.max(0, Math.floor(Math.min(x0, x1, x2)));
      const maxX = Math.min(this.w - 1, Math.ceil(Math.max(x0, x1, x2)));
      const minY = Math.max(0, Math.floor(Math.min(y0, y1, y2)));
      const maxY = Math.min(this.h - 1, Math.ceil(Math.max(y0, y1, y2)));
      const area = (x1 - x0) * (y2 - y0) - (y1 - y0) * (x2 - x0);
      if (Math.abs(area) < 1e-4) return;
      const sign = area > 0 ? 1 : -1;
      const col = c >>> 0;
      for (let y = minY; y <= maxY; y++) {
        const row = y * this.w;
        const py = y + 0.5;
        for (let x = minX; x <= maxX; x++) {
          const px = x + 0.5;
          const e0 = ((x1 - x0) * (py - y0) - (y1 - y0) * (px - x0)) * sign;
          const e1 = ((x2 - x1) * (py - y1) - (y2 - y1) * (px - x1)) * sign;
          const e2 = ((x0 - x2) * (py - y2) - (y0 - y2) * (px - x2)) * sign;
          if (e0 >= 0 && e1 >= 0 && e2 >= 0) this.u32[row + x] = col;
        }
      }
    }

    poly(pts, c) {
      if (!pts || pts.length < 3 || !c) return;
      let minY = this.h, maxY = 0;
      for (let i = 0; i < pts.length; i++) {
        const py = pts[i][1];
        if (py < minY) minY = py;
        if (py > maxY) maxY = py;
      }
      const y0 = Math.max(0, Math.floor(minY));
      const y1 = Math.min(this.h - 1, Math.ceil(maxY));
      const col = c >>> 0;
      const xs = [];
      for (let y = y0; y <= y1; y++) {
        xs.length = 0;
        const sy = y + 0.5;
        for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
          const ax = pts[j][0], ay = pts[j][1];
          const bx = pts[i][0], by = pts[i][1];
          if ((ay <= sy && by > sy) || (by <= sy && ay > sy)) {
            xs.push(ax + ((sy - ay) / (by - ay)) * (bx - ax));
          }
        }
        xs.sort((a, b) => a - b);
        const row = y * this.w;
        for (let k = 0; k + 1 < xs.length; k += 2) {
          const sx0 = Math.max(0, Math.ceil(xs[k]));
          const sx1 = Math.min(this.w - 1, Math.floor(xs[k + 1]));
          for (let x = sx0; x <= sx1; x++) this.u32[row + x] = col;
        }
      }
    }

    ditherRect(x, y, w, h, c, alpha) {
      if (!c) return;
      const a = alpha === undefined ? 0.5 : alpha;
      let x0 = Math.max(0, x | 0), y0 = Math.max(0, y | 0);
      let x1 = Math.min(this.w, (x + w) | 0), y1 = Math.min(this.h, (y + h) | 0);
      const col = c >>> 0;
      for (let iy = y0; iy < y1; iy++) {
        const row = iy * this.w;
        for (let ix = x0; ix < x1; ix++) {
          if (bayerPass(ix, iy, a)) this.u32[row + ix] = col;
        }
      }
    }

    ditherDisc(cx, cy, r, c, alpha) {
      if (r < 0.5 || !c) return;
      const a = alpha === undefined ? 0.5 : alpha;
      const ir = Math.ceil(r);
      const r2 = r * r;
      const y0 = Math.max(0, Math.floor(cy - ir));
      const y1 = Math.min(this.h - 1, Math.ceil(cy + ir));
      const col = c >>> 0;
      for (let y = y0; y <= y1; y++) {
        const dy = y - cy;
        const rem = r2 - dy * dy;
        if (rem < 0) continue;
        const span = Math.sqrt(rem);
        const x0 = Math.max(0, Math.ceil(cx - span));
        const x1 = Math.min(this.w - 1, Math.floor(cx + span));
        const row = y * this.w;
        for (let x = x0; x <= x1; x++) {
          if (bayerPass(x, y, a)) this.u32[row + x] = col;
        }
      }
    }

    ditherEllipse(cx, cy, rx, ry, c, alpha) {
      if (rx <= 0 || ry <= 0 || !c) return;
      const a = alpha === undefined ? 0.5 : alpha;
      const y0 = Math.max(0, Math.floor(cy - ry));
      const y1 = Math.min(this.h - 1, Math.ceil(cy + ry));
      const invRy2 = 1 / (ry * ry);
      const col = c >>> 0;
      for (let y = y0; y <= y1; y++) {
        const dy = y - cy;
        const term = 1 - dy * dy * invRy2;
        if (term < 0) continue;
        const span = rx * Math.sqrt(term);
        const x0 = Math.max(0, Math.ceil(cx - span));
        const x1 = Math.min(this.w - 1, Math.floor(cx + span));
        const row = y * this.w;
        for (let x = x0; x <= x1; x++) {
          if (bayerPass(x, y, a)) this.u32[row + x] = col;
        }
      }
    }

    ditherFade(c, alpha) {
      this.ditherRect(0, 0, this.w, this.h, c === undefined ? PAL.K : c, alpha === undefined ? 0.5 : alpha);
    }

    /**
     * Restrained sharp Bayer-translucent pixel crescent blade arc (side view).
     * palTriplet: [outerHighlightCol, midMainCol, innerTrailCol]
     * sw: sweep width / taper factor (default 1.0, radial thickness clamped <= 11px)
     */
    crescent(cx, cy, rOut, rIn, a0, a1, palTriplet, sw) {
      this.isoCrescent(cx, cy, rOut, rIn, a0, a1, palTriplet, sw, 1.0);
    }

    /**
     * 2.5D Isometric / Oblique projected restrained crescent pixel blade arc.
     * Only outer 1-2px leading edge is solid highlight; mid-body & tail use 4x4 Bayer dithering
     * so character, weapon & monster silhouettes stay 100% readable through the slash.
     */
    isoCrescent(cx, cy, rOut, rIn, a0, a1, palTriplet, sw, tiltY) {
      const sweep = a1 - a0;
      if (Math.abs(sweep) < 1e-4) return;
      const ty = tiltY === undefined ? 0.54 : tiltY;
      const taper = sw === undefined ? 1.0 : sw;
      const cols = Array.isArray(palTriplet) ? palTriplet : [PAL.W, PAL.GOLD_HI, PAL.ORANGE_MID];
      const cHi = cols[0] >>> 0;
      const cMid = (cols[1] || cols[0]) >>> 0;
      const cSh = (cols[2] || cols[1] || cols[0]) >>> 0;

      const minX = Math.max(0, Math.floor(cx - rOut - 2));
      const maxX = Math.min(this.w - 1, Math.ceil(cx + rOut + 2));
      const minY = Math.max(0, Math.floor(cy - rOut * ty - 2));
      const maxY = Math.min(this.h - 1, Math.ceil(cy + rOut * ty + 2));
      const absSweep = Math.abs(sweep);
      const dir = sweep >= 0 ? 1 : -1;
      const invTy = 1 / Math.max(0.15, ty);
      // Restrained razor-steel thickness cap <= 11px (no 25px solid neon slabs)
      const baseThick = Math.min(11, Math.max(2, (rOut - rIn) * taper));
      const effRIn = Math.max(0, rOut - baseThick);
      const TWO_PI = Math.PI * 2;

      for (let y = minY; y <= maxY; y++) {
        const dy = (y - cy) * invTy;
        const row = y * this.w;
        for (let x = minX; x <= maxX; x++) {
          const dx = x - cx;
          const r = Math.hypot(dx, dy);
          if (r > rOut || r < effRIn - 1) continue;

          const ang = Math.atan2(dy, dx);
          let delta = (ang - a0) * dir;
          delta = ((delta % TWO_PI) + TWO_PI) % TWO_PI;
          if (delta > absSweep) continue;
          const u = delta / absSweep; // 0 = thin tail, 1 = leading blade edge

          const env = Math.pow(u, 0.70) * (1 - 0.16 * Math.pow(Math.max(0, u - 0.86) / 0.14, 2));
          const localIn = rOut - baseThick * env;
          if (r < localIn) continue;

          const radialFrac = (r - localIn) / Math.max(1e-4, rOut - localIn);

          // Only the crisp outer 1-2px leading blade edge renders solid highlight
          if (radialFrac > 0.84 && u > 0.45) {
            this.u32[row + x] = cHi;
            continue;
          }

          // Mid-body & tail always pass 4x4 Bayer ordered transparency to preserve silhouette clarity
          const alpha = 0.22 + 0.38 * u * radialFrac;
          if (!bayerPass(x, y, alpha)) continue;
          this.u32[row + x] = radialFrac > 0.42 ? cMid : cSh;
        }
      }
    }

    /**
     * Local restrained wind-cut dashes (4-6 short 8-14px, 1px-thin, Bayer 0.45 translucent).
     * Never stretches across the screen or overlaps HUD.
     */
    speedlines(cx, cy, count, col, phase) {
      const rawN = count === undefined ? 5 : count;
      const n = Math.min(6, Math.max(4, rawN | 0));
      const c = (col === undefined ? PAL.W : col) >>> 0;
      const ph = phase || 0;
      for (let i = 0; i < n; i++) {
        const ang = (i / n) * Math.PI * 2 + ph + ((i & 1) ? 0.12 : -0.08);
        const startR = 16 + ((i * 5) % 7); // 16..22px around contact point
        const segLen = 8 + ((i * 3) % 7);  // 8..14px short crisp wind dash
        const ca = Math.cos(ang), sa = Math.sin(ang);
        const steps = Math.ceil(segLen * 1.5);
        for (let s = 0; s <= steps; s++) {
          const dist = startR + (s / steps) * segLen;
          const ix = Math.round(cx + ca * dist);
          const iy = Math.round(cy + sa * dist);
          if (bayerPass(ix, iy, 0.45)) this.px(ix, iy, c);
        }
      }
    }

    letterbox(barH, col) {
      const h = Math.min(6, Math.max(0, (barH === undefined ? 5 : barH) | 0));
      if (h <= 0) return;
      const c = (col === undefined ? PAL.K : col) >>> 0;
      this.rect(0, 0, this.w, h, c);
      this.rect(0, this.h - h, this.w, h, c);
    }

    hurtEdge(col, alpha, border) {
      const c = (col === undefined ? PAL.RED_HI : col) >>> 0;
      const a = Math.min(0.28, alpha === undefined ? 0.18 : alpha);
      const b = Math.min(7, Math.max(2, (border === undefined ? 6 : border) | 0));
      if (a <= 0.01) return;
      for (let y = 0; y < this.h; y++) {
        const dy = Math.min(y, this.h - 1 - y);
        const row = y * this.w;
        for (let x = 0; x < this.w; x++) {
          const dx = Math.min(x, this.w - 1 - x);
          const d = dx < dy ? dx : dy;
          if (d >= b) continue;
          const localA = a * (1 - d / b);
          if (bayerPass(x, y, localA)) this.u32[row + x] = c;
        }
      }
    }

    /**
     * Crisp 1px restrained contact cross-needle starburst (default 4 rays, radius 4-8px).
     */
    starburst(cx, cy, r, rays, colCore, colEdge, rot) {
      const n = Math.min(6, Math.max(4, (rays === undefined ? 4 : rays) | 0));
      const cr = Math.min(10, Math.max(3, r || 6));
      const cCore = (colCore === undefined ? PAL.W : colCore) >>> 0;
      const cEdge = (colEdge === undefined ? PAL.GOLD_HI : colEdge) >>> 0;
      const baseRot = rot || 0;
      for (let i = 0; i < n; i++) {
        const ang = baseRot + (i / n) * Math.PI * 2;
        const len = (i & 1) === 0 ? cr : cr * 0.72;
        const ca = Math.cos(ang), sa = Math.sin(ang);
        this.line(cx, cy, cx + ca * len, cy + sa * len, cEdge, 1);
        this.line(cx, cy, cx + ca * (len * 0.55), cy + sa * (len * 0.55), cCore, 1);
      }
      this.px(cx, cy, cCore);
      this.px(cx + 1, cy, cCore);
      this.px(cx - 1, cy, cCore);
      this.px(cx, cy + 1, cCore);
      this.px(cx, cy - 1, cCore);
    }

    ring(cx, cy, r, thickness, col, tiltY) {
      const t = Math.max(1, (thickness || 1) | 0);
      const ty = tiltY === undefined ? 1.0 : tiltY;
      const c = (col === undefined ? PAL.W : col) >>> 0;
      for (let k = 0; k < t; k++) {
        this.ellipse(cx, cy, Math.max(1, r - k), Math.max(1, (r - k) * ty), c, false);
      }
    }

    text(str, x, y, col, shadowCol, opts) {
      const s = String(str || '').toUpperCase();
      const options = opts || {};
      const scale = Math.max(1, (options.scale || 1) | 0);
      const align = options.align || 'left';
      const c = (col === undefined ? PAL.W : col) >>> 0;
      const sh = shadowCol === undefined ? PAL.K : (shadowCol >>> 0);
      const totalW = measureText(s, scale);
      let startX = x | 0;
      if (align === 'center') startX = (x - totalW * 0.5) | 0;
      else if (align === 'right') startX = (x - totalW) | 0;
      const startY = y | 0;

      for (let i = 0; i < s.length; i++) {
        const ch = s[i];
        const glyph = FONT[ch] || FONT[' '];
        const gx = startX + i * 6 * scale;
        for (let row = 0; row < 7; row++) {
          const bits = glyph[row];
          if (!bits) continue;
          for (let colBit = 0; colBit < 5; colBit++) {
            if (bits & (16 >> colBit)) {
              const px = gx + colBit * scale;
              const py = startY + row * scale;
              if (sh) this.rect(px + scale, py + scale, scale, scale, sh);
              this.rect(px, py, scale, scale, c);
            }
          }
        }
      }
      return totalW;
    }

    present(ctx, scale, ox, oy) {
      const sc = scale || 1;
      const dx = ox || 0;
      const dy = oy || 0;
      if (!this._offCanvas && typeof document !== 'undefined') {
        this._offCanvas = document.createElement('canvas');
        this._offCanvas.width = this.w;
        this._offCanvas.height = this.h;
        this._offCtx = this._offCanvas.getContext('2d');
      }
      if (!this._offCtx) return;
      this._offCtx.putImageData(this.img, 0, 0);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(this._offCanvas, 0, 0, this.w, this.h, dx, dy, this.w * sc, this.h * sc);
    }
  }

  // ---------------------------------------------------------------------------
  // 5. Layered Pixel Character / Monster Mask(w, h) v2.0
  // ---------------------------------------------------------------------------
  class Mask {
    constructor(w, h) {
      this.w = w | 0;
      this.h = h | 0;
      this.u32 = new Uint32Array(this.w * this.h);
      this._tmp = new Uint32Array(this.w * this.h);
    }

    clear() {
      this.u32.fill(0);
      return this;
    }

    px(x, y, c) {
      const ix = x | 0, iy = y | 0;
      if (ix >= 0 && ix < this.w && iy >= 0 && iy < this.h) {
        this.u32[iy * this.w + ix] = c >>> 0;
      }
    }

    rect(x, y, w, h, c) {
      if (!c) return;
      const x0 = Math.max(0, x | 0), y0 = Math.max(0, y | 0);
      const x1 = Math.min(this.w, (x + w) | 0), y1 = Math.min(this.h, (y + h) | 0);
      const col = c >>> 0;
      for (let iy = y0; iy < y1; iy++) {
        const row = iy * this.w;
        for (let ix = x0; ix < x1; ix++) this.u32[row + ix] = col;
      }
    }

    tri(x0, y0, x1, y1, x2, y2, c) {
      if (!c) return;
      const minX = Math.max(0, Math.floor(Math.min(x0, x1, x2)));
      const maxX = Math.min(this.w - 1, Math.ceil(Math.max(x0, x1, x2)));
      const minY = Math.max(0, Math.floor(Math.min(y0, y1, y2)));
      const maxY = Math.min(this.h - 1, Math.ceil(Math.max(y0, y1, y2)));
      const area = (x1 - x0) * (y2 - y0) - (y1 - y0) * (x2 - x0);
      if (Math.abs(area) < 1e-4) return;
      const sign = area > 0 ? 1 : -1;
      const col = c >>> 0;
      for (let y = minY; y <= maxY; y++) {
        const row = y * this.w;
        const py = y + 0.5;
        for (let x = minX; x <= maxX; x++) {
          const px = x + 0.5;
          const e0 = ((x1 - x0) * (py - y0) - (y1 - y0) * (px - x0)) * sign;
          const e1 = ((x2 - x1) * (py - y1) - (y2 - y1) * (px - x1)) * sign;
          const e2 = ((x0 - x2) * (py - y2) - (y0 - y2) * (px - x2)) * sign;
          if (e0 >= 0 && e1 >= 0 && e2 >= 0) this.u32[row + x] = col;
        }
      }
    }

    poly(pts, c) {
      if (!pts || pts.length < 3 || !c) return;
      let minY = this.h, maxY = 0;
      for (let i = 0; i < pts.length; i++) {
        if (pts[i][1] < minY) minY = pts[i][1];
        if (pts[i][1] > maxY) maxY = pts[i][1];
      }
      const y0 = Math.max(0, Math.floor(minY));
      const y1 = Math.min(this.h - 1, Math.ceil(maxY));
      const col = c >>> 0;
      const xs = [];
      for (let y = y0; y <= y1; y++) {
        xs.length = 0;
        const sy = y + 0.5;
        for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
          const ax = pts[j][0], ay = pts[j][1];
          const bx = pts[i][0], by = pts[i][1];
          if ((ay <= sy && by > sy) || (by <= sy && ay > sy)) {
            xs.push(ax + ((sy - ay) / (by - ay)) * (bx - ax));
          }
        }
        xs.sort((a, b) => a - b);
        const row = y * this.w;
        for (let k = 0; k + 1 < xs.length; k += 2) {
          const sx0 = Math.max(0, Math.ceil(xs[k]));
          const sx1 = Math.min(this.w - 1, Math.floor(xs[k + 1]));
          for (let x = sx0; x <= sx1; x++) this.u32[row + x] = col;
        }
      }
    }

    /**
     * 3-tone directionally shaded pixel ellipse (highlight top-front, mid center, shadow bottom-back).
     */
    ellipse(cx, cy, rx, ry, colMid, colHi, colSh, dirX) {
      if (rx <= 0 || ry <= 0 || !colMid) return;
      const d = dirX === undefined ? 1 : (dirX >= 0 ? 1 : -1);
      const cMid = colMid >>> 0;
      const cHi = (colHi || colMid) >>> 0;
      const cSh = (colSh || colMid) >>> 0;
      const y0 = Math.max(0, Math.floor(cy - ry));
      const y1 = Math.min(this.h - 1, Math.ceil(cy + ry));
      const invRx = 1 / rx;
      const invRy = 1 / ry;
      for (let y = y0; y <= y1; y++) {
        const ny = (y - cy) * invRy;
        const ny2 = ny * ny;
        if (ny2 > 1) continue;
        const span = rx * Math.sqrt(1 - ny2);
        const x0 = Math.max(0, Math.ceil(cx - span));
        const x1 = Math.min(this.w - 1, Math.floor(cx + span));
        const row = y * this.w;
        for (let x = x0; x <= x1; x++) {
          const nx = (x - cx) * invRx;
          const shade = nx * d * 0.52 - ny * 0.85;
          this.u32[row + x] = shade > 0.34 ? cHi : shade < -0.28 ? cSh : cMid;
        }
      }
    }

    /**
     * Seamless 3-tone shaded capsule limb connecting (x0,y0) -> (x1,y1) with radius r.
     */
    capsule(x0, y0, x1, y1, r, colMid, colHi, colSh, dirX) {
      if (r <= 0 || !colMid) return;
      const d = dirX === undefined ? 1 : (dirX >= 0 ? 1 : -1);
      const cMid = colMid >>> 0;
      const cHi = (colHi || colMid) >>> 0;
      const cSh = (colSh || colMid) >>> 0;
      const minX = Math.max(0, Math.floor(Math.min(x0, x1) - r - 1));
      const maxX = Math.min(this.w - 1, Math.ceil(Math.max(x0, x1) + r + 1));
      const minY = Math.max(0, Math.floor(Math.min(y0, y1) - r - 1));
      const maxY = Math.min(this.h - 1, Math.ceil(Math.max(y0, y1) + r + 1));
      const vx = x1 - x0, vy = y1 - y0;
      const len2 = vx * vx + vy * vy;
      const r2 = r * r;
      const invR = 1 / Math.max(0.5, r);
      for (let y = minY; y <= maxY; y++) {
        const row = y * this.w;
        for (let x = minX; x <= maxX; x++) {
          let t = 0;
          if (len2 > 1e-4) {
            t = ((x - x0) * vx + (y - y0) * vy) / len2;
            if (t < 0) t = 0;
            else if (t > 1) t = 1;
          }
          const px = x0 + vx * t;
          const py = y0 + vy * t;
          const dx = x - px, dy = y - py;
          if (dx * dx + dy * dy <= r2) {
            const shade = (dx * d * 0.5 - dy * 0.86) * invR;
            this.u32[row + x] = shade > 0.30 ? cHi : shade < -0.28 ? cSh : cMid;
          }
        }
      }
    }

    /**
     * Draw a detailed pixel-art blade (Greatsword / Tangdao / Spear / Flying Sword / Taiji Sword)
     * into the Mask with spine shadow, metallic fuller, razor cutting edge, guard, pommel & 3-tier charge glow.
     */
    drawPixelBlade(x0, y0, angle, len, width, palette, glowLevel) {
      const p = palette || {};
      const type = p.type || 'greatsword';
      const cGrip = (p.grip || PAL.LEATHER_MID) >>> 0;
      const cGuard = (p.guard || PAL.GOLD_MID) >>> 0;
      const cSh = (p.bladeSh || PAL.STEEL_SH) >>> 0;
      const cMid = (p.bladeMid || PAL.STEEL_MID) >>> 0;
      const cHi = (p.bladeHi || PAL.STEEL_HI) >>> 0;
      const cEdge = (p.edge || PAL.W) >>> 0;
      const glow = glowLevel || 0;
      const cGlow = glow >= 3 ? PAL.RED_HI : glow >= 2 ? PAL.GOLD_HI : glow >= 1 ? PAL.W : (p.glow || 0);

      const cos = Math.cos(angle), sin = Math.sin(angle);
      const nx = -sin, ny = cos; // normal across blade width
      const gripLen = type === 'spear' ? len * 0.72 : type === 'greatsword' ? Math.max(6, len * 0.24) : Math.max(4, len * 0.20);
      const bladeLen = len;
      const halfW = Math.max(1.0, width * 0.5);

      // 1. Handle / Shaft extending behind (x0, y0)
      const hx0 = x0 - cos * gripLen;
      const hy0 = y0 - sin * gripLen;
      this.capsule(hx0, hy0, x0, y0, Math.max(1.0, halfW * (type === 'spear' ? 0.42 : 0.48)), cGrip, p.gripHi || PAL.LEATHER_HI, PAL.LEATHER_SH);
      // Pommel orb
      this.ellipse(hx0, hy0, Math.max(1.4, halfW * 0.65), Math.max(1.4, halfW * 0.65), cGuard, PAL.GOLD_HI, PAL.GOLD_SH);

      // 2. Crossguard / Spear Tassel
      const guardHalf = type === 'greatsword' ? halfW * 2.15 : type === 'spear' ? halfW * 1.45 : halfW * 1.65;
      const guardCol = type === 'spear' ? (p.tassel || PAL.RED_HI) : cGuard;
      this.capsule(
        x0 + nx * guardHalf, y0 + ny * guardHalf,
        x0 - nx * guardHalf, y0 - ny * guardHalf,
        Math.max(1.1, halfW * 0.42), guardCol, PAL.GOLD_HI, PAL.GOLD_SH
      );

      // 3. Pixel-sampled blade body with taper, fuller, cutting edge & charge glow
      const stepCount = Math.max(8, Math.ceil(bladeLen * 2));
      for (let i = 0; i <= stepCount; i++) {
        const u = i / stepCount; // 0 = base near guard, 1 = tip
        const dist = u * bladeLen;
        let localHalfW = halfW;
        if (type === 'greatsword') {
          // Broad butcher belly swelling slightly at 0.55 then chiseling to heavy point
          localHalfW = u < 0.76 ? halfW * (0.88 + 0.22 * Math.sin(u * Math.PI)) : halfW * Math.max(0.15, (1 - u) / 0.24);
        } else if (type === 'spear') {
          localHalfW = u < 0.30 ? halfW * (0.45 + 0.65 * (u / 0.30)) : halfW * Math.max(0.12, (1 - u) / 0.70);
        } else {
          // Tangdao / Taiji / Flying sword sleek taper
          localHalfW = u < 0.80 ? halfW * (1.0 - 0.15 * u) : halfW * Math.max(0.12, (1 - u) / 0.20);
        }

        const bx = x0 + cos * dist;
        const by = y0 + sin * dist;
        const wSteps = Math.max(2, Math.ceil(localHalfW * 2.5));
        for (let j = -wSteps; j <= wSteps; j++) {
          const v = j / wSteps; // -1 = back spine, +1 = sharp cutting edge
          const px = Math.round(bx + nx * v * localHalfW);
          const py = Math.round(by + ny * v * localHalfW);
          let col = cMid;
          if (v > 0.62 || u > 0.92) col = cEdge;
          else if (v > 0.12) col = cHi;
          else if (v < -0.45) col = cSh;
          // Greatsword spine serration notch accents
          if (type === 'greatsword' && v < -0.7 && u > 0.2 && u < 0.72 && ((i >> 2) & 1)) {
            col = cGuard;
          }
          this.px(px, py, col);
          if (glow > 0 && (Math.abs(v) > 0.85 || u > 0.93)) {
            this.px(Math.round(bx + nx * (v * (localHalfW + 1.1))), Math.round(by + ny * (v * (localHalfW + 1.1))), cGlow);
          }
        }
      }
      return { tipX: x0 + cos * bladeLen, tipY: y0 + sin * bladeLen };
    }

    /**
     * Single-pass 4-neighbor scan that wraps all opaque mask pixels in a crisp 1px dark silhouette outline.
     */
    outline(colK) {
      const c = (colK === undefined ? PAL.K : colK) >>> 0;
      const w = this.w, h = this.h;
      const src = this.u32, dst = this._tmp;
      dst.set(src);
      for (let y = 0; y < h; y++) {
        const row = y * w;
        for (let x = 0; x < w; x++) {
          const idx = row + x;
          if (src[idx] !== 0) continue;
          if (
            (x > 0 && src[idx - 1] !== 0) ||
            (x + 1 < w && src[idx + 1] !== 0) ||
            (y > 0 && src[idx - w] !== 0) ||
            (y + 1 < h && src[idx + w] !== 0)
          ) {
            dst[idx] = c;
          }
        }
      }
      src.set(dst);
      return this;
    }

    /**
     * Optional 1px colored rim glow outside the current silhouette (for charge, super-armor, red parry cue).
     */
    rimOutline(colRim, mode, dirX) {
      if (!colRim) return this;
      const c = colRim >>> 0;
      const m = mode || 'all';
      const d = dirX === undefined ? 1 : (dirX >= 0 ? 1 : -1);
      const w = this.w, h = this.h;
      const src = this.u32, dst = this._tmp;
      dst.set(src);
      for (let y = 0; y < h; y++) {
        const row = y * w;
        for (let x = 0; x < w; x++) {
          const idx = row + x;
          if (src[idx] !== 0) continue;
          const hitL = x > 0 && src[idx - 1] !== 0;
          const hitR = x + 1 < w && src[idx + 1] !== 0;
          const hitU = y > 0 && src[idx - w] !== 0;
          const hitD = y + 1 < h && src[idx + w] !== 0;
          let paint = false;
          if (m === 'top') paint = hitD;
          else if (m === 'front') paint = (d > 0 ? hitL : hitR) || hitD;
          else paint = hitL || hitR || hitU || hitD;
          if (paint) dst[idx] = c;
        }
      }
      src.set(dst);
      return this;
    }

    /**
     * Blit mask onto software FB with hit-flash, flip, squash-stretch, dash shear & Bayer ghost dither.
     */
    blit(fb, ox, oy, opts) {
      const o = opts || {};
      const flipX = !!o.flipX;
      const sx = o.scaleX === undefined ? 1 : o.scaleX;
      const sy = o.scaleY === undefined ? 1 : o.scaleY;
      const shearX = o.shearX || 0;
      const flashCol = o.flashCol ? (o.flashCol >>> 0) : 0;
      const flashKeepOutline = o.flashKeepOutline === undefined ? true : !!o.flashKeepOutline;
      const tintCol = o.tintCol ? (o.tintCol >>> 0) : 0;
      const ditherAlpha = o.ditherAlpha === undefined ? 1.0 : o.ditherAlpha;
      if (ditherAlpha <= 0.01) return;

      const pivX = o.pivotX === undefined ? this.w * 0.5 : o.pivotX;
      const pivY = o.pivotY === undefined ? this.h - 1 : o.pivotY;
      const anchorX = o.anchorX === undefined ? (o.center ? this.w * 0.5 : 0) : o.anchorX;
      const anchorY = o.anchorY === undefined ? (o.center ? this.h * 0.5 : 0) : o.anchorY;
      const baseX = ox - anchorX;
      const baseY = oy - anchorY;

      // Fast path when unscaled & unsheared
      if (Math.abs(sx - 1) < 1e-3 && Math.abs(sy - 1) < 1e-3 && Math.abs(shearX) < 1e-3) {
        const bx = Math.round(baseX), by = Math.round(baseY);
        for (let y = 0; y < this.h; y++) {
          const dy = by + y;
          if (dy < 0 || dy >= fb.h) continue;
          const srcRow = y * this.w;
          const dstRow = dy * fb.w;
          for (let x = 0; x < this.w; x++) {
            const raw = this.u32[srcRow + (flipX ? (this.w - 1 - x) : x)];
            if (raw === 0) continue;
            const dx = bx + x;
            if (dx < 0 || dx >= fb.w) continue;
            if (ditherAlpha < 0.999 && !bayerPass(dx, dy, ditherAlpha)) continue;
            let outCol = raw;
            if (flashCol) outCol = (flashKeepOutline && raw === PAL.K) ? PAL.K : flashCol;
            else if (tintCol) outCol = (raw === PAL.K) ? darkenABGR(tintCol, 0.45) : tintCol;
            fb.u32[dstRow + dx] = outCol;
          }
        }
        return;
      }

      // Inverse-mapped crisp nearest-neighbor transform (zero holes during squash/stretch/shear!)
      const invSx = 1 / Math.max(0.15, sx);
      const invSy = 1 / Math.max(0.15, sy);
      const padX = Math.ceil(Math.abs(shearX) * this.h + this.w * Math.max(1, sx) * 0.5) + 2;
      const padY = Math.ceil(this.h * Math.max(1, sy)) + 2;
      const worldPivX = baseX + pivX;
      const worldPivY = baseY + pivY;
      const minX = Math.max(0, Math.floor(worldPivX - padX));
      const maxX = Math.min(fb.w - 1, Math.ceil(worldPivX + padX));
      const minY = Math.max(0, Math.floor(worldPivY - padY));
      const maxY = Math.min(fb.h - 1, Math.ceil(worldPivY + padY * 0.5));

      for (let dy = minY; dy <= maxY; dy++) {
        const localY = (dy - worldPivY) * invSy + pivY;
        const srcY = Math.floor(localY + 0.5);
        if (srcY < 0 || srcY >= this.h) continue;
        const shearShift = (pivY - localY) * shearX;
        const srcRow = srcY * this.w;
        const dstRow = dy * fb.w;
        for (let dx = minX; dx <= maxX; dx++) {
          const localX = (dx - worldPivX - shearShift) * invSx + pivX;
          let srcX = Math.floor(localX + 0.5);
          if (srcX < 0 || srcX >= this.w) continue;
          if (flipX) srcX = this.w - 1 - srcX;
          const raw = this.u32[srcRow + srcX];
          if (raw === 0) continue;
          if (ditherAlpha < 0.999 && !bayerPass(dx, dy, ditherAlpha)) continue;
          let outCol = raw;
          if (flashCol) outCol = (flashKeepOutline && raw === PAL.K) ? PAL.K : flashCol;
          else if (tintCol) outCol = (raw === PAL.K) ? darkenABGR(tintCol, 0.45) : tintCol;
          fb.u32[dstRow + dx] = outCol;
        }
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 6. Unfrozen 5-Node Verlet Pixel Cape / Ribbon Chain
  // ---------------------------------------------------------------------------
  class VerletPixelCape {
    constructor(nodeCount, segLen, gravity, drag) {
      this.count = Math.max(3, (nodeCount || 5) | 0);
      this.segLen = segLen === undefined ? 4.5 : segLen;
      this.gravity = gravity === undefined ? 0.24 : gravity;
      this.drag = drag === undefined ? 0.90 : drag;
      this.x = new Float32Array(this.count);
      this.y = new Float32Array(this.count);
      this.px = new Float32Array(this.count);
      this.py = new Float32Array(this.count);
      this.clock = 0;
      this.initialized = false;
    }

    reset(ax, ay, dirX) {
      const d = dirX === undefined ? -1 : (dirX >= 0 ? 1 : -1);
      for (let i = 0; i < this.count; i++) {
        this.x[i] = this.px[i] = ax + d * i * this.segLen * 0.72;
        this.y[i] = this.py[i] = ay + i * this.segLen * 0.65;
      }
      this.initialized = true;
      return this;
    }

    /**
     * Always step with real unscaled dt (keeps cape fluttering naturally during hitstop!).
     */
    step(ax, ay, windX, windY, realDt, hitstopActive) {
      if (!this.initialized) this.reset(ax, ay, windX >= 0 ? 1 : -1);
      const dt = Math.min(0.05, Math.max(0.004, realDt === undefined ? (1 / 60) : realDt));
      const scale60 = dt * 60;
      this.clock += dt;

      this.x[0] = this.px[0] = ax;
      this.y[0] = this.py[0] = ay;

      const wx = windX || 0;
      const wy = windY || 0;
      const flutterAmp = hitstopActive ? 0.34 : 0.18;

      for (let i = 1; i < this.count; i++) {
        const vx = (this.x[i] - this.px[i]) * this.drag;
        const vy = (this.y[i] - this.py[i]) * this.drag;
        this.px[i] = this.x[i];
        this.py[i] = this.y[i];
        const wave = Math.sin(this.clock * 15 - i * 1.15) * flutterAmp * (i / this.count);
        this.x[i] += vx + (wx * 0.18 + wave) * scale60;
        this.y[i] += vy + (this.gravity + wy * 0.14 + Math.cos(this.clock * 12 - i) * 0.06) * scale60;
      }

      // Distance constraint relaxation (4 iterations for taut, crisp silhouette)
      for (let iter = 0; iter < 4; iter++) {
        this.x[0] = ax;
        this.y[0] = ay;
        for (let i = 1; i < this.count; i++) {
          const dx = this.x[i] - this.x[i - 1];
          const dy = this.y[i] - this.y[i - 1];
          const dist = Math.hypot(dx, dy) || 1e-4;
          const diff = (dist - this.segLen) / dist;
          if (i === 1) {
            this.x[i] -= dx * diff;
            this.y[i] -= dy * diff;
          } else {
            this.x[i - 1] += dx * diff * 0.35;
            this.y[i - 1] += dy * diff * 0.35;
            this.x[i] -= dx * diff * 0.65;
            this.y[i] -= dy * diff * 0.65;
          }
        }
      }
      return this;
    }

    drawToMask(mask, ox, oy, widthTop, widthBot, colMid, colHi, colSh, dirX) {
      const w0 = widthTop === undefined ? 2.5 : widthTop;
      const w1 = widthBot === undefined ? 5.5 : widthBot;
      const d = dirX === undefined ? 1 : dirX;
      for (let i = 0; i < this.count - 1; i++) {
        const u = i / (this.count - 1);
        const r = (w0 + (w1 - w0) * u) * 0.5;
        mask.capsule(
          this.x[i] - ox, this.y[i] - oy,
          this.x[i + 1] - ox, this.y[i + 1] - oy,
          r, colMid, colHi, colSh, d
        );
      }
    }

    drawToFB(fb, widthTop, widthBot, colMid, colHi, colSh, colOutline) {
      const w0 = widthTop === undefined ? 3 : widthTop;
      const w1 = widthBot === undefined ? 6 : widthBot;
      const cOut = colOutline === undefined ? PAL.K : colOutline;
      // Pass 1: 1px outline under-pass
      if (cOut) {
        for (let i = 0; i < this.count - 1; i++) {
          const u = i / (this.count - 1);
          const th = Math.round(w0 + (w1 - w0) * u) + 2;
          fb.line(this.x[i], this.y[i], this.x[i + 1], this.y[i + 1], cOut, th);
        }
      }
      // Pass 2: Shaded ribbon body + bright top rim
      for (let i = 0; i < this.count - 1; i++) {
        const u = i / (this.count - 1);
        const th = Math.max(1, Math.round(w0 + (w1 - w0) * u));
        const bodyCol = u > 0.65 && colSh ? colSh : colMid;
        fb.line(this.x[i], this.y[i], this.x[i + 1], this.y[i + 1], bodyCol, th);
        if (colHi) {
          fb.line(this.x[i], this.y[i] - 1, this.x[i + 1], this.y[i + 1] - 1, colHi, 1);
        }
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 7. Channel 3: 2nd-Order Squash & Stretch Spring
  // ---------------------------------------------------------------------------
  class SquashSpring {
    constructor(k, damp) {
      this.k = k === undefined ? 0.30 : k;
      this.damp = damp === undefined ? 0.17 : damp;
      this.st = 0;
      this.stv = 0;
    }

    impulse(v) {
      this.stv += v;
      return this;
    }

    reset() {
      this.st = 0;
      this.stv = 0;
    }

    update() {
      this.stv += -this.k * this.st - this.damp * this.stv;
      this.st += this.stv;
      if (this.st > 0.85) this.st = 0.85;
      else if (this.st < -0.85) this.st = -0.85;
      return this.getScale();
    }

    getScale() {
      return {
        scaleX: Math.max(0.62, Math.min(1.42, 1 - this.st * 0.42)),
        scaleY: Math.max(0.62, Math.min(1.42, 1 + this.st * 0.42)),
      };
    }
  }

  // ---------------------------------------------------------------------------
  // 8. Channel 6: 8-Frame Input Buffer with BUFFER / DROP Feedback
  // ---------------------------------------------------------------------------
  class InputBuffer {
    constructor(windowFrames) {
      this.windowFrames = windowFrames === undefined ? 8 : windowFrames;
      this.queue = [];
      this.bufferedCount = 0;
      this.droppedCount = 0;
      this.lastEvent = null; // { type: 'BUFFER'|'DROP', action, frame }
    }

    push(action, frame) {
      this.queue.push({ action, frame });
    }

    prune(frame, onDrop) {
      while (this.queue.length > 0 && (frame - this.queue[0].frame) > this.windowFrames) {
        const expired = this.queue.shift();
        this.droppedCount++;
        this.lastEvent = { type: 'DROP', action: expired.action, frame };
        if (onDrop) onDrop(expired);
      }
    }

    consume(frame, predicate) {
      this.prune(frame);
      for (let i = 0; i < this.queue.length; i++) {
        const item = this.queue[i];
        if (!predicate || predicate(item.action)) {
          this.queue.splice(i, 1);
          const waited = frame - item.frame;
          if (waited > 0) {
            this.bufferedCount++;
            this.lastEvent = { type: 'BUFFER', action: item.action, frame, waited };
          }
          return { action: item.action, waited, wasBuffered: waited > 0 };
        }
      }
      return null;
    }

    clear() {
      this.queue.length = 0;
    }
  }

  // ---------------------------------------------------------------------------
  // 9. Channel 5: Zero-GC Pooled Particle & Floating Text System
  // ---------------------------------------------------------------------------
  class ParticlePool {
    constructor(maxParticles, maxTexts) {
      this.maxParticles = maxParticles || 240;
      this.maxTexts = maxTexts || 32;
      this.particles = [];
      for (let i = 0; i < this.maxParticles; i++) {
        this.particles.push({
          alive: false, kind: 'spark',
          x: 0, y: 0, vx: 0, vy: 0,
          grav: 0, drag: 0.94, bounce: 0.45, groundY: 9999,
          life: 0, maxLife: 1, size: 1, col: PAL.W, col2: PAL.GOLD_HI,
          rot: 0, tiltY: 1.0,
        });
      }
      this.texts = [];
      for (let i = 0; i < this.maxTexts; i++) {
        this.texts.push({
          alive: false, str: '', x: 0, y: 0, vy: -0.6,
          life: 0, maxLife: 30, col: PAL.W, shadowCol: PAL.K, scale: 1,
        });
      }
      this._pCursor = 0;
      this._tCursor = 0;
      this.activeCount = 0;
    }

    _allocP() {
      for (let i = 0; i < this.maxParticles; i++) {
        const idx = (this._pCursor + i) % this.maxParticles;
        if (!this.particles[idx].alive) {
          this._pCursor = (idx + 1) % this.maxParticles;
          return this.particles[idx];
        }
      }
      const p = this.particles[this._pCursor];
      this._pCursor = (this._pCursor + 1) % this.maxParticles;
      return p;
    }

    spawn(opts) {
      const p = this._allocP();
      p.alive = true;
      p.kind = opts.kind || 'spark';
      p.x = opts.x || 0;
      p.y = opts.y || 0;
      p.vx = opts.vx || 0;
      p.vy = opts.vy || 0;
      p.grav = opts.grav === undefined ? 0.14 : opts.grav;
      p.drag = opts.drag === undefined ? 0.94 : opts.drag;
      p.bounce = opts.bounce === undefined ? 0.45 : opts.bounce;
      p.groundY = opts.groundY === undefined ? 9999 : opts.groundY;
      p.life = opts.life || 16;
      p.maxLife = p.life;
      p.size = opts.size === undefined ? 1 : opts.size;
      p.col = (opts.col === undefined ? PAL.GOLD_HI : opts.col) >>> 0;
      p.col2 = (opts.col2 === undefined ? PAL.W : opts.col2) >>> 0;
      p.rot = opts.rot || 0;
      p.tiltY = opts.tiltY === undefined ? 1.0 : opts.tiltY;
      return p;
    }

    spawnSparks(x, y, dirAngle, count, col, spread, speed) {
      const n = Math.min(10, Math.max(1, (count === undefined ? 5 : count) | 0));
      const sp = spread === undefined ? 0.78 : spread;
      const spd = speed === undefined ? 2.6 : speed;
      for (let i = 0; i < n; i++) {
        // Deterministic pseudo-random spread based on index & coordinates
        const h1 = Math.sin((i + 1) * 12.9898 + x * 0.17 + y * 0.31) * 43758.5453;
        const r1 = h1 - Math.floor(h1);
        const h2 = Math.sin((i + 3) * 78.233 + x * 0.29 + y * 0.11) * 24634.6345;
        const r2 = h2 - Math.floor(h2);
        const ang = dirAngle + (r1 - 0.5) * 2 * sp;
        const v = spd * (0.45 + r2 * 0.85);
        this.spawn({
          kind: 'spark',
          x, y,
          vx: Math.cos(ang) * v,
          vy: Math.sin(ang) * v - 0.45,
          grav: 0.12, drag: 0.90,
          life: (6 + r2 * 3.5) | 0,
          size: 1,
          col: r1 > 0.72 ? PAL.W : (col || PAL.GOLD_HI),
          col2: col || PAL.ORANGE_MID,
        });
      }
    }

    spawnShards(x, y, count, col, groundY, dirX) {
      const n = Math.min(6, Math.max(1, (count === undefined ? 4 : count) | 0));
      const d = dirX === undefined ? 1 : dirX;
      for (let i = 0; i < n; i++) {
        const h1 = Math.sin((i + 5) * 45.164 + x * 0.23) * 19134.12;
        const r1 = h1 - Math.floor(h1);
        const h2 = Math.sin((i + 9) * 91.73 + y * 0.37) * 31415.92;
        const r2 = h2 - Math.floor(h2);
        this.spawn({
          kind: 'shard',
          x, y,
          vx: d * (0.7 + r1 * 2.1) + (r2 - 0.5) * 1.1,
          vy: -(1.2 + r2 * 1.9),
          grav: 0.22, drag: 0.95, bounce: 0.38,
          groundY: groundY === undefined ? y + 24 : groundY,
          life: (14 + r1 * 10) | 0,
          size: 1,
          col: col || PAL.HIDE_HI,
          col2: PAL.K,
        });
      }
    }

    spawnDust(x, y, dirX, count, col) {
      const n = Math.min(6, Math.max(1, (count === undefined ? 4 : count) | 0));
      const d = dirX === undefined ? 0 : dirX;
      for (let i = 0; i < n; i++) {
        const r = ((i * 37) % 10) / 10;
        this.spawn({
          kind: 'dust',
          x: x + (r - 0.5) * 5,
          y: y - r * 2,
          vx: d * (0.35 + r * 0.95) + (r - 0.5) * 0.7,
          vy: -(0.2 + r * 0.5),
          grav: -0.01, drag: 0.90,
          life: (10 + i * 2) | 0,
          size: 2 + (i % 2),
          col: col || PAL.STONE_HI,
        });
      }
    }

    spawnStarburst(x, y, radius, colCore, colEdge, life) {
      return this.spawn({
        kind: 'star',
        x, y, vx: 0, vy: 0, grav: 0, drag: 1,
        size: Math.min(9, Math.max(4, radius || 6)),
        col: colCore === undefined ? PAL.W : colCore,
        col2: colEdge === undefined ? PAL.GOLD_HI : colEdge,
        life: life ? Math.min(5, Math.max(2, life)) : 4,
      });
    }

    spawnRing(x, y, maxR, col, tiltY, life) {
      return this.spawn({
        kind: 'ring',
        x, y, vx: 0, vy: 0, grav: 0, drag: 1,
        size: maxR || 20,
        col: col === undefined ? PAL.W : col,
        tiltY: tiltY === undefined ? 0.52 : tiltY,
        life: life || 10,
      });
    }

    spawnText(str, x, y, col, opts) {
      const t = this.texts[this._tCursor];
      this._tCursor = (this._tCursor + 1) % this.maxTexts;
      const o = opts || {};
      t.alive = true;
      t.str = String(str);
      t.x = x;
      t.y = y;
      t.vy = o.vy === undefined ? -0.45 : o.vy;
      t.life = Math.min(26, o.life || 22);
      t.maxLife = t.life;
      t.col = (col === undefined ? PAL.W : col) >>> 0;
      t.shadowCol = (o.shadowCol === undefined ? PAL.K : o.shadowCol) >>> 0;
      t.scale = 1; // Always crisp 5x7px scale=1 (never giant scale=2 text covering characters)
      return t;
    }

    update(dtScale) {
      const s = dtScale === undefined ? 1.0 : dtScale;
      let count = 0;
      for (let i = 0; i < this.maxParticles; i++) {
        const p = this.particles[i];
        if (!p.alive) continue;
        p.life -= s;
        if (p.life <= 0) {
          p.alive = false;
          continue;
        }
        count++;
        if (p.kind === 'ring' || p.kind === 'star') continue;
        p.vy += p.grav * s;
        p.vx *= Math.pow(p.drag, s);
        p.vy *= Math.pow(p.drag, s);
        p.x += p.vx * s;
        p.y += p.vy * s;
        if (p.y > p.groundY) {
          p.y = p.groundY;
          p.vy = -Math.abs(p.vy) * p.bounce;
          p.vx *= 0.72;
        }
      }
      for (let i = 0; i < this.maxTexts; i++) {
        const t = this.texts[i];
        if (!t.alive) continue;
        t.life -= s;
        if (t.life <= 0) {
          t.alive = false;
          continue;
        }
        t.y += t.vy * s;
        t.vy *= Math.pow(0.92, s);
      }
      this.activeCount = count;
    }

    draw(fb) {
      for (let i = 0; i < this.maxParticles; i++) {
        const p = this.particles[i];
        if (!p.alive) continue;
        const frac = p.life / Math.max(1, p.maxLife);
        if (p.kind === 'spark') {
          const tx = p.x - p.vx * 1.1;
          const ty = p.y - p.vy * 1.1;
          fb.line(tx, ty, p.x, p.y, frac > 0.45 ? p.col : p.col2, 1);
        } else if (p.kind === 'shard') {
          const sz = p.size;
          fb.rect(p.x - 1, p.y - 1, sz + 2, sz + 2, p.col2);
          fb.rect(p.x, p.y, sz, sz, p.col);
        } else if (p.kind === 'dust') {
          const r = p.size * (0.7 + (1 - frac) * 0.7);
          fb.ditherDisc(p.x, p.y, r, p.col, Math.min(0.65, frac * 0.7));
        } else if (p.kind === 'star') {
          const r = p.size * (0.55 + Math.sin(frac * Math.PI) * 0.45);
          fb.starburst(p.x, p.y, r, 4, p.col, p.col2, (1 - frac) * 0.25);
        } else if (p.kind === 'ring') {
          const r = Math.max(2, p.size * (1 - frac * 0.85));
          fb.ring(p.x, p.y, r, 1, p.col, p.tiltY);
        } else {
          fb.rect(p.x, p.y, p.size, p.size, p.col);
        }
      }
      for (let i = 0; i < this.maxTexts; i++) {
        const t = this.texts[i];
        if (!t.alive) continue;
        if (t.life < 6 && (t.life & 1)) continue; // crisp retro blink out
        fb.text(t.str, t.x, t.y, t.col, t.shadowCol, { align: 'center', scale: t.scale });
      }
    }

    clear() {
      for (let i = 0; i < this.maxParticles; i++) this.particles[i].alive = false;
      for (let i = 0; i < this.maxTexts; i++) this.texts[i].alive = false;
      this.activeCount = 0;
    }
  }

  // ---------------------------------------------------------------------------
  // 10. Channel 7A: Delayed-White Ghost Health / Poise Bar
  // ---------------------------------------------------------------------------
  class GhostBar {
    constructor(maxVal, delayFrames, catchupRate) {
      this.max = Math.max(1, maxVal || 100);
      this.value = this.max;
      this.ghost = this.max;
      this.delayFrames = delayFrames === undefined ? 14 : delayFrames;
      this.catchupRate = catchupRate === undefined ? 0.09 : catchupRate;
      this.delayTimer = 0;
      this.flashTimer = 0;
    }

    set(val) {
      const clamped = Math.max(0, Math.min(this.max, val));
      if (clamped < this.value) {
        this.delayTimer = this.delayFrames;
        this.flashTimer = 4;
      } else if (clamped > this.ghost) {
        this.ghost = clamped;
      }
      this.value = clamped;
    }

    damage(amount) {
      this.set(this.value - amount);
    }

    reset(val) {
      const v = val === undefined ? this.max : val;
      this.value = this.ghost = v;
      this.delayTimer = 0;
      this.flashTimer = 0;
    }

    update() {
      if (this.flashTimer > 0) this.flashTimer--;
      if (this.delayTimer > 0) {
        this.delayTimer--;
      } else if (this.ghost > this.value) {
        const diff = this.ghost - this.value;
        this.ghost -= Math.max(this.max * 0.004, diff * this.catchupRate);
        if (this.ghost < this.value) this.ghost = this.value;
      }
    }

    draw(fb, x, y, w, h, colors) {
      const c = colors || {};
      const cBg = (c.bg || PAL.INK_DEEP) >>> 0;
      const cBorder = (c.border || PAL.K) >>> 0;
      const cGhost = (c.ghost || PAL.HP_GHOST) >>> 0;
      const cFill = this.flashTimer > 0 ? PAL.W : ((c.fill || PAL.HP_RED) >>> 0);
      const cHi = (c.hi || 0) >>> 0;

      fb.rect(x - 1, y - 1, w + 2, h + 2, cBorder);
      fb.rect(x, y, w, h, cBg);
      const gw = Math.round((this.ghost / this.max) * w);
      const vw = Math.round((this.value / this.max) * w);
      if (gw > vw) fb.rect(x + vw, y, gw - vw, h, cGhost);
      if (vw > 0) {
        fb.rect(x, y, vw, h, cFill);
        if (cHi && h >= 3) fb.hline(x, y, vw, cHi);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 11. Channel 7B: Zero-Asset Layered Web Audio Synthesizer (with 120ms Ducking)
  // ---------------------------------------------------------------------------
  class PixelAudio {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.bgmBus = null;
      this.sfxBus = null;
      this.noiseBuf = null;
      this.muted = false;
      this.lastDuckMs = 0;
    }

    unlock() {
      if (this.muted || typeof window === 'undefined') return false;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      if (!this.ctx) {
        try {
          this.ctx = new AC();
          this.master = this.ctx.createGain();
          this.master.gain.value = 0.55;
          this.master.connect(this.ctx.destination);

          this.bgmBus = this.ctx.createGain();
          this.bgmBus.gain.value = 0.45;
          this.bgmBus.connect(this.master);

          this.sfxBus = this.ctx.createGain();
          this.sfxBus.gain.value = 0.90;
          this.sfxBus.connect(this.master);

          // Pre-bake 0.5s white noise buffer for tear/crunch/thunder layers
          const sr = this.ctx.sampleRate;
          this.noiseBuf = this.ctx.createBuffer(1, (sr * 0.5) | 0, sr);
          const data = this.noiseBuf.getChannelData(0);
          for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
        } catch (_) {
          this.ctx = null;
          return false;
        }
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return !!this.ctx;
    }

    setMuted(m) {
      this.muted = !!m;
      if (this.master && this.ctx) {
        this.master.gain.setTargetAtTime(this.muted ? 0 : 0.55, this.ctx.currentTime, 0.015);
      }
    }

    duck(ms) {
      if (!this.bgmBus || !this.ctx || this.muted) return;
      const durSec = (ms === undefined ? 120 : ms) / 1000;
      const now = this.ctx.currentTime;
      this.lastDuckMs = ms === undefined ? 120 : ms;
      this.bgmBus.gain.cancelScheduledValues(now);
      this.bgmBus.gain.setValueAtTime(this.bgmBus.gain.value, now);
      this.bgmBus.gain.linearRampToValueAtTime(0.16, now + 0.012);
      this.bgmBus.gain.linearRampToValueAtTime(0.45, now + durSec);
    }

    _tone(freq0, freq1, dur, type, vol, delay) {
      if (!this.unlock() || !this.ctx || this.muted) return;
      const t0 = this.ctx.currentTime + (delay || 0);
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type || 'triangle';
      osc.frequency.setValueAtTime(Math.max(20, freq0), t0);
      if (freq1 && freq1 !== freq0) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, freq1), t0 + dur);
      }
      gain.gain.setValueAtTime(vol, t0);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
      osc.connect(gain);
      gain.connect(this.sfxBus);
      osc.start(t0);
      osc.stop(t0 + dur + 0.01);
    }

    _noise(freq, q, dur, vol, delay) {
      if (!this.unlock() || !this.ctx || !this.noiseBuf || this.muted) return;
      const t0 = this.ctx.currentTime + (delay || 0);
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const filt = this.ctx.createBiquadFilter();
      filt.type = 'bandpass';
      filt.frequency.setValueAtTime(freq, t0);
      filt.Q.value = q || 1.4;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(vol, t0);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
      src.connect(filt);
      filt.connect(gain);
      gain.connect(this.sfxBus);
      src.start(t0);
      src.stop(t0 + dur + 0.01);
    }

    playSlash(tier) {
      const k = tier || 'heavy';
      if (k === 'finisher' || k === 'tcs') {
        this.duck(140);
        this._tone(62, 28, 0.28, 'sine', 0.65);          // 55Hz sub impact
        this._noise(950, 0.9, 0.22, 0.45);               // flesh/armor rip
        this._tone(1320, 620, 0.16, 'sawtooth', 0.22);   // metallic overtone
      } else if (k === 'heavy') {
        this.duck(120);
        this._tone(72, 34, 0.20, 'sine', 0.52);
        this._noise(1200, 1.1, 0.14, 0.35);
        this._tone(1180, 680, 0.10, 'triangle', 0.18);
      } else if (k === 'medium') {
        this.duck(90);
        this._tone(95, 48, 0.12, 'sine', 0.36);
        this._noise(1650, 1.4, 0.09, 0.24);
      } else {
        this._tone(150, 75, 0.07, 'triangle', 0.22);
        this._noise(2400, 1.8, 0.06, 0.16);
      }
    }

    playMeatDrag(tickIdx) {
      const idx = tickIdx || 0;
      const mult = Math.pow(1.06, idx);
      this._tone(58 * mult, 32, 0.08, 'sawtooth', 0.28);
      this._noise(780 * mult, 1.5, 0.07, 0.28);
    }

    playParry(comboIdx) {
      const n = comboIdx || 0;
      // +40 cents harmonic escalation per consecutive deflect
      const pitch = Math.pow(2, (n * 40) / 1200);
      this.duck(120);
      this._tone(1046 * pitch, 980 * pitch, 0.18, 'triangle', 0.34);
      this._tone(2350 * pitch, 1920 * pitch, 0.14, 'sine', 0.22);
      this._noise(3600, 3.0, 0.05, 0.22);
    }

    playClash() {
      this.duck(120);
      this._tone(880, 640, 0.22, 'sawtooth', 0.26);
      this._tone(1760, 1420, 0.18, 'triangle', 0.20);
      this._noise(2800, 2.2, 0.18, 0.26);
    }

    playCharge(level) {
      const lv = Math.max(1, Math.min(3, level || 1));
      const base = lv === 3 ? 440 : lv === 2 ? 330 : 220;
      this._tone(base, base * 1.48, 0.22, 'sine', 0.26);
      this._tone(base * 2, base * 2.5, 0.16, 'triangle', 0.14);
    }

    playDisarm() {
      this.duck(120);
      this._tone(1568, 2093, 0.28, 'sine', 0.34);
      this._tone(3136, 2637, 0.22, 'triangle', 0.20);
      this._noise(4200, 3.5, 0.07, 0.22);
    }

    playThunder() {
      this.duck(150);
      this._tone(55, 24, 0.42, 'sawtooth', 0.55);
      this._noise(420, 0.6, 0.38, 0.48);
      this._noise(2400, 1.2, 0.12, 0.32, 0.02);
    }
  }

  // ---------------------------------------------------------------------------
  // 12. Unified 7-Channel FeedbackDirector
  // ---------------------------------------------------------------------------
  const HITSTOP_TIERS = {
    light: 2,
    medium: 4,
    heavy: 6,
    finisher: 11,
    tcs: 11,
  };

  class FeedbackDirector {
    constructor(opts) {
      const o = opts || {};
      this.enabled = o.enabled === undefined ? true : !!o.enabled;
      this.allowScreenFlash = !!o.allowScreenFlash; // Anti-light-pollution: disabled by default
      this.maxBudgetFrames = o.maxBudgetFrames === undefined ? 18 : o.maxBudgetFrames; // <= 30% of 60f
      this.maxFlashPerSec = o.maxFlashPerSec === undefined ? 3 : o.maxFlashPerSec;    // WCAG hard cap

      this.hitstop = 0;
      this.hitstopElapsed = 0;
      this.hitstopTotal = 0;
      this.realFrame = 0;
      this.simFrame = 0;

      // Rolling 60-frame windows for hitstop budget & WCAG flash cap
      this._budgetRing = new Uint8Array(60);
      this._budgetIdx = 0;
      this._flashRing = new Uint8Array(60);
      this._flashIdx = 0;

      // Active hitstop metadata (meat-drag ticks + deferred knockback)
      this._meatDrag = null;
      this._deferredKnockbacks = [];

      // Camera trauma & kick & zoom pulse
      this.trauma = 0;
      this.camX = 0;
      this.camY = 0;
      this.kickX = 0;
      this.kickY = 0;
      this.zoomPulse = 0;
      this.screenFlashTimer = 0;
      this.screenFlashCol = PAL.W;
      this.bgDimTimer = 0;
      this.bgDimFactor = 1.0;

      // Subsystems
      this.particles = new ParticlePool(o.maxParticles || 240, o.maxTexts || 32);
      this.inputBuffer = new InputBuffer(o.bufferWindow || 8);
      this.audio = o.audio || new PixelAudio();
    }

    setEnabled(flag) {
      this.enabled = !!flag;
      if (!this.enabled) {
        this.hitstop = 0;
        this.trauma = 0;
        this.camX = 0;
        this.camY = 0;
        this.kickX = 0;
        this.kickY = 0;
        this.zoomPulse = 0;
        this.screenFlashTimer = 0;
        this.bgDimTimer = 0;
        this._meatDrag = null;
      }
    }

    reset() {
      this.hitstop = 0;
      this.hitstopElapsed = 0;
      this.hitstopTotal = 0;
      this.realFrame = 0;
      this.simFrame = 0;
      this._budgetRing.fill(0);
      this._flashRing.fill(0);
      this._meatDrag = null;
      this._deferredKnockbacks.length = 0;
      this.trauma = 0;
      this.camX = 0;
      this.camY = 0;
      this.kickX = 0;
      this.kickY = 0;
      this.zoomPulse = 0;
      this.screenFlashTimer = 0;
      this.bgDimTimer = 0;
      this.particles.clear();
      this.inputBuffer.clear();
    }

    getBudgetUsedFrames() {
      let sum = 0;
      for (let i = 0; i < 60; i++) sum += this._budgetRing[i];
      return sum;
    }

    getFlashCount1s() {
      let sum = 0;
      for (let i = 0; i < 60; i++) sum += this._flashRing[i];
      return sum;
    }

    addTrauma(amount, dirX, dirY) {
      if (!this.enabled) return;
      this.trauma = Math.min(1.0, this.trauma + (amount || 0.22));
      if (dirX) this.kickX += dirX * 2.2 * Math.min(1, amount || 0.3);
      if (dirY) this.kickY += dirY * 1.7 * Math.min(1, amount || 0.3);
    }

    requestScreenFlash(frames, col) {
      if (!this.enabled || !this.allowScreenFlash) return false;
      if (this.getFlashCount1s() >= this.maxFlashPerSec) return false; // WCAG hard guard!
      this.screenFlashTimer = Math.max(this.screenFlashTimer, Math.min(2, frames || 1));
      this.screenFlashCol = (col === undefined ? PAL.W : col) >>> 0;
      this._flashRing[this._flashIdx] = 1;
      return true;
    }

    requestBgDim(frames, factor) {
      if (!this.enabled) return;
      this.bgDimTimer = Math.max(this.bgDimTimer, frames || 6);
      // Restrained gentle background dim (default 0.80 = -20%, floor 0.72 so arena never blacks out)
      const f = factor === undefined ? 0.80 : factor;
      this.bgDimFactor = Math.max(0.72, Math.min(1.0, f));
    }

    /**
     * Trigger a unified 7-channel combat hit event.
     * In OFF mode (this.enabled === false), skips hitstop/shake/flash/meat-drag/particles
     * and applies knockback immediately so OFF vs ON comparison is stark and honest.
     */
    triggerHit(spec) {
      const s = spec || {};
      const tier = s.tier || 'heavy';
      const x = s.x || 0, y = s.y || 0;
      const dirX = s.dirX === undefined ? 1 : s.dirX;
      const dirY = s.dirY === undefined ? 0 : s.dirY;

      if (!this.enabled) {
        // Honest OFF mode: apply knockback immediately without hitstop/juice
        if (s.target && (s.knockbackVx || s.knockbackVy)) {
          s.target.vx = (s.target.vx || 0) + (s.knockbackVx || 0);
          s.target.vy = (s.target.vy || 0) + (s.knockbackVy || 0);
        }
        if (s.dmg !== undefined) {
          this.particles.spawnText(String(s.dmg), x, y - 10, PAL.GRAY_LIGHT, { life: 24 });
        }
        return { appliedHitstop: 0, flashed: false };
      }

      // Channel 1: Tiered hitstop strictly clamped by 18f/60f rolling budget
      const wantFrames = s.frames !== undefined ? s.frames : (HITSTOP_TIERS[tier] || 4);
      const remainingBudget = Math.max(0, this.maxBudgetFrames - this.getBudgetUsedFrames());
      const granted = Math.min(wantFrames, remainingBudget);
      if (granted > 0) {
        this.hitstop = Math.max(this.hitstop, granted);
        this.hitstopTotal = this.hitstop;
        this.hitstopElapsed = 0;
      }

      // MH Wilds meat-drag multi-tick spark hook inside heavy hitstop (real frames 2, 5, 8)
      if (s.meatDrag && granted >= 5) {
        this._meatDrag = {
          x, y, dirX, dirY,
          ticks: s.meatDragTicks || [2, 5, 8],
          fired: 0,
          col: s.sparkCol || PAL.GOLD_HI,
          shardCol: s.shardCol || PAL.RED_HI,
          groundY: s.groundY === undefined ? y + 24 : s.groundY,
          onTick: s.onMeatDragTick || null,
        };
      } else {
        this._meatDrag = null;
      }

      // Channel 2: Deferred knockback released when hitstop ends
      if (s.target && (s.knockbackVx || s.knockbackVy)) {
        if (granted > 0) {
          this._deferredKnockbacks.push({
            target: s.target,
            vx: s.knockbackVx || 0,
            vy: s.knockbackVy || 0,
            onRelease: s.onKnockbackRelease || null,
          });
        } else {
          s.target.vx = (s.target.vx || 0) + (s.knockbackVx || 0);
          s.target.vy = (s.target.vy || 0) + (s.knockbackVy || 0);
          if (s.onKnockbackRelease) s.onKnockbackRelease(s.target);
        }
      }

      // Channel 3: Squash & stretch impulse on victim / attacker
      if (s.victimSpring) s.victimSpring.impulse(s.victimSquash === undefined ? -0.34 : s.victimSquash);
      if (s.attackerSpring) s.attackerSpring.impulse(s.attackerSquash === undefined ? 0.24 : s.attackerSquash);

      // Channel 4: Smooth trauma^2 shake + directional kick + micro-zoom
      const trauma = s.trauma !== undefined ? s.trauma : (tier === 'finisher' || tier === 'tcs' ? 0.82 : tier === 'heavy' ? 0.52 : tier === 'medium' ? 0.30 : 0.16);
      this.addTrauma(trauma, dirX, dirY);
      if (tier === 'finisher' || tier === 'tcs' || s.zoom) {
        this.zoomPulse = Math.max(this.zoomPulse, s.zoom || 0.75);
      }

      // Optional WCAG-guarded subtle edge flash (off by default) & gentle background dim (0.80)
      let flashed = false;
      if (s.screenFlash === true && this.allowScreenFlash) {
        flashed = this.requestScreenFlash(s.screenFlashFrames || 1, s.screenFlashCol || PAL.W);
      }
      if (s.bgDim || tier === 'finisher' || tier === 'tcs') {
        this.requestBgDim(s.bgDimFrames || Math.max(5, granted), s.bgDimFactor === undefined ? 0.80 : s.bgDimFactor);
      }

      // Channel 5: Restrained local contact sparks, 4-ray cross needle, explicit shards & crisp scale=1 digits
      const isFin = tier === 'finisher' || tier === 'tcs';
      const defaultSparks = isFin ? 9 : tier === 'heavy' ? 6 : tier === 'medium' ? 4 : 3;
      const sparkCount = s.sparkCount !== undefined ? Math.min(10, s.sparkCount) : defaultSparks;
      const defaultStarR = isFin ? 8 : tier === 'heavy' ? 6 : tier === 'medium' ? 5 : 4;
      const starR = s.starRadius !== undefined ? Math.min(9, s.starRadius) : defaultStarR;
      const baseAng = Math.atan2(dirY, dirX);
      this.particles.spawnStarburst(x, y, starR, PAL.W, s.sparkCol || PAL.GOLD_HI, 4);
      this.particles.spawnSparks(x, y, baseAng, sparkCount, s.sparkCol || PAL.GOLD_HI, 0.78, isFin ? 3.1 : 2.5);
      // Only spawn shards on explicit armor/shield break (s.shards > 0), never auto-spam
      if (s.shards && s.shards > 0) {
        this.particles.spawnShards(x, y, Math.min(6, s.shards), s.shardCol || PAL.HIDE_HI, s.groundY, dirX);
      }
      if (s.dmg !== undefined) {
        this.particles.spawnText(String(s.dmg), x, y - 12, s.dmgCol || (isFin ? PAL.GOLD_HI : PAL.W), { scale: 1, life: 22 });
      }
      if (s.label && s.showLabel === true) {
        this.particles.spawnText(s.label, x, y - 22, s.labelCol || PAL.GOLD_HI, { scale: 1, life: 22 });
      }

      // Channel 7: Web Audio layered impact
      if (!s.silent) {
        if (s.sound === 'parry') this.audio.playParry(s.parryCombo || 0);
        else if (s.sound === 'clash') this.audio.playClash();
        else if (s.sound === 'disarm') this.audio.playDisarm();
        else if (s.sound === 'thunder') this.audio.playThunder();
        else this.audio.playSlash(tier);
      }

      return { appliedHitstop: granted, flashed };
    }

    /**
     * Step director by 1 real 60Hz tick.
     * Returns { frozen: boolean, simScale: number } so caller skips gameplay sim while frozen
     * but continues updating Verlet capes, living tremor & camera decay!
     */
    step() {
      this.realFrame++;
      this._budgetIdx = (this._budgetIdx + 1) % 60;
      this._flashIdx = (this._flashIdx + 1) % 60;
      this._flashRing[this._flashIdx] = 0;

      if (this.screenFlashTimer > 0) this.screenFlashTimer--;
      if (this.bgDimTimer > 0) this.bgDimTimer--;

      let frozen = false;
      if (this.enabled && this.hitstop > 0) {
        frozen = true;
        this._budgetRing[this._budgetIdx] = 1;
        this.hitstop--;
        this.hitstopElapsed++;

        // MH Wilds meat-drag multi-tick sparks during heavy hitstop (restrained: 3 sparks + 1 chip per tick)
        if (this._meatDrag) {
          const md = this._meatDrag;
          if (md.ticks.indexOf(this.hitstopElapsed) !== -1) {
            md.fired++;
            const jitterY = (md.fired - 1) * 2;
            this.particles.spawnSparks(md.x, md.y + jitterY, Math.atan2(md.dirY, md.dirX) + 0.3, 3, md.col, 0.65, 2.4);
            this.particles.spawnShards(md.x, md.y + jitterY, 1, md.shardCol, md.groundY, md.dirX);
            this.audio.playMeatDrag(md.fired - 1);
            if (md.onTick) md.onTick(md.fired, md.x, md.y + jitterY);
          }
        }

        // Hitstop just ended -> release deferred knockbacks in a crisp explosion!
        if (this.hitstop === 0) {
          this._meatDrag = null;
          while (this._deferredKnockbacks.length > 0) {
            const kb = this._deferredKnockbacks.shift();
            if (kb.target) {
              kb.target.vx = (kb.target.vx || 0) + kb.vx;
              kb.target.vy = (kb.target.vy || 0) + kb.vy;
              if (kb.onRelease) kb.onRelease(kb.target);
            }
          }
        }
      } else {
        this._budgetRing[this._budgetIdx] = 0;
        this.simFrame++;
      }

      // Channel 4: Smooth restrained trauma^2 camera shake (maxPx 3.5) + directional kick
      if (this.enabled && (this.trauma > 0.002 || Math.abs(this.kickX) > 0.05 || Math.abs(this.kickY) > 0.05)) {
        const sq = this.trauma * this.trauma;
        const maxPx = 3.5;
        const t = this.realFrame;
        this.camX = Math.round(Math.sin(t * 1.93) * maxPx * sq + this.kickX);
        this.camY = Math.round(Math.cos(t * 2.41) * maxPx * 0.75 * sq + this.kickY);
        this.trauma = Math.max(0, this.trauma - 0.048);
        this.kickX *= 0.70;
        this.kickY *= 0.70;
      } else {
        this.camX = 0;
        this.camY = 0;
        this.trauma = 0;
        this.kickX = 0;
        this.kickY = 0;
      }
      this.zoomPulse *= 0.84;
      if (this.zoomPulse < 0.01) this.zoomPulse = 0;

      // Particles tick slowly during hitstop so sparks stay alive & readable
      this.particles.update(frozen ? 0.25 : 1.0);

      // Prune input buffer and show DROP badge if expired
      this.inputBuffer.prune(this.realFrame, (expired) => {
        if (this.enabled && expired.x !== undefined) {
          this.particles.spawnText('DROP', expired.x, expired.y - 24, PAL.RED_HI, { life: 22 });
        }
      });

      return { frozen, simScale: frozen ? 0 : 1 };
    }

    /**
     * Channel 2: Living hitstop tremor (+/-2px for victim, +/-1px for attacker).
     */
    getTremorOffset(isVictim) {
      if (!this.enabled || this.hitstop <= 0) return { x: 0, y: 0 };
      const sign = (this.realFrame & 1) ? 1 : -1;
      const amp = isVictim ? 2 : 1;
      return { x: sign * amp, y: isVictim ? ((this.realFrame & 2) ? 1 : 0) : 0 };
    }

    /**
     * Channel 2: Wall slam bounce when knocked-back entity hits arena edge.
     */
    checkWallSlam(entity, minX, maxX, onSlam) {
      if (!entity) return false;
      let hitWall = false;
      if (entity.x < minX && (entity.vx || 0) < -1.6) {
        entity.x = minX;
        entity.vx = Math.abs(entity.vx) * 0.55;
        hitWall = true;
      } else if (entity.x > maxX && (entity.vx || 0) > 1.6) {
        entity.x = maxX;
        entity.vx = -Math.abs(entity.vx) * 0.55;
        hitWall = true;
      }
      if (hitWall && this.enabled) {
        this.addTrauma(0.24, entity.vx > 0 ? 1 : -1, 0);
        this.particles.spawnDust(entity.x, entity.y || 0, entity.vx > 0 ? 1 : -1, 4, PAL.STONE_HI);
        this.particles.spawnSparks(entity.x, (entity.y || 0) - 10, entity.vx > 0 ? 0 : Math.PI, 4, PAL.GOLD_HI);
        if (onSlam) onSlam(entity);
      }
      return hitWall;
    }

    /**
     * Channel 6 helper: Consume buffered input and automatically spawn cyan BUFFER pixel badge.
     */
    consumeBufferedInput(x, y, predicate) {
      const res = this.inputBuffer.consume(this.realFrame, predicate);
      if (res && res.wasBuffered && this.enabled) {
        this.particles.spawnText('BUFFER', x, y - 24, PAL.CYAN_HI, { scale: 1, life: 20 });
      }
      return res;
    }

    /**
     * Anti-light-pollution post-FX: default no-op (never washes out the full screen).
     * Only when allowScreenFlash === true does it apply a subtle <= 0.18 screen-edge tint.
     */
    applyPostFX(fb) {
      if (!this.enabled || !this.allowScreenFlash) return;
      if (this.screenFlashTimer > 0) {
        fb.hurtEdge(this.screenFlashCol, 0.16, 6);
      }
    }

    getTelemetry() {
      const used = this.getBudgetUsedFrames();
      const flashes = this.getFlashCount1s();
      return {
        enabled: this.enabled,
        hitstop: this.hitstop,
        budgetUsedFrames: used,
        budgetMaxFrames: this.maxBudgetFrames,
        budgetRatio: +(used / 60).toFixed(3),
        flashCount1s: flashes,
        wcagPass: flashes <= this.maxFlashPerSec,
        trauma: +this.trauma.toFixed(3),
        camX: this.camX,
        camY: this.camY,
        zoomPulse: +this.zoomPulse.toFixed(3),
        particlesActive: this.particles.activeCount,
        bufferedCount: this.inputBuffer.bufferedCount,
        droppedCount: this.inputBuffer.droppedCount,
        realFrame: this.realFrame,
        simFrame: this.simFrame,
      };
    }
  }

  // ---------------------------------------------------------------------------
  // 13. Export Surface on window.PixelActionCore (and globalThis)
  // ---------------------------------------------------------------------------
  const PixelActionCore = {
    VERSION: '2.1.0',
    // Color & Palette
    PAL,
    PAL_HEX,
    rgbToABGR,
    hexToABGR,
    darkenABGR,
    lerpABGR,
    createPalette,
    // Dithering, Font & Easing
    BAYER,
    bayerPass,
    FONT,
    measureText,
    EASE,
    HITSTOP_TIERS,
    // Core Classes
    FB,
    Mask,
    VerletPixelCape,
    SquashSpring,
    InputBuffer,
    ParticlePool,
    GhostBar,
    PixelAudio,
    FeedbackDirector,
  };

  root.PixelActionCore = PixelActionCore;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = PixelActionCore;
  }
})(typeof window !== 'undefined' ? window : globalThis);
