/**
 * wicked_weapon_light.js - 轻型武器：双匕首（疾闪 / 窄弹反窗口 / 影袭符文）
 * 帧数口径见 skills/game-action-iso-arpg/references/wicked-combat-design.md 第 4.1 节
 */
(function (root) {
  'use strict';
  const { compileKeys, P } = root.WickedIso;
  const C = (h) => root.PixelActionCore.hexToABGR(h);
  const TAU = Math.PI * 2;

  const REST = { pd: 1.3, lean: 0.24, tw: 0.05, hY: 0.55, hP: -0.55, hD: 7.4, wY: 0.35, wP: 0.12, lY: -0.55, lP: -0.5, lD: 7.4, lwY: -0.35, lwP: 0.1, fLf: 2.4, fLr: -3.0, fRf: -1.8, fRr: 3.0 };
  const GUARD = { pd: 1.9, lean: 0.26, tw: 0, hY: 0.3, hP: -0.05, hD: 6.2, wY: -0.65, wP: 0.6, lY: -0.3, lP: -0.05, lD: 6.2, lwY: 0.65, lwP: 0.6, fLf: 2.8, fRf: -2.0 };
  const k = (keys) => compileKeys(keys, REST);

  const moves = {
    l1: {
      name: '轻击 1 · 右手斜划', total: 22, startup: 8, cost: 8, tier: 'light',
      hits: [{ a: 8, b: 10, range: 20, arc: 1.9, dmg: 9, poise: 4, hs: 2, kb: 2, cutGrass: true }],
      next: 'l2', chainFrom: 12, cancelFrom: 14, trail: [7, 12], whooshAt: 7,
      keys: k([
        { t: 0, p: REST },
        { t: 5, p: { tw: 0.5, pd: 1.7, hY: 1.35, hP: 0.25, hD: 6.4, wY: 1.95, wP: 0.35 }, e: 'out' },
        { t: 7, p: { tw: 0.55, wY: 2.05, hP: 0.3 }, e: 'io' },
        { t: 9, p: { tw: -0.45, pd: 2.0, lean: 0.34, hY: -0.4, hP: -0.3, hD: 9.4, wY: -1.1, wP: -0.2, fLf: 3.6 }, e: 'snap', mv: 5 },
        { t: 13, p: { tw: -0.6, hY: -0.7, wY: -1.6, wP: -0.3 }, e: 'out', mv: 6 },
        { t: 22, p: REST, e: 'io', mv: 6 },
      ]),
    },
    l2: {
      name: '轻击 2 · 左手反划', total: 21, startup: 7, cost: 8, tier: 'light', blendIn: 3, trailR: false, trailL: true,
      hits: [{ a: 7, b: 9, range: 20, arc: 1.9, dmg: 9, poise: 4, hs: 2, kb: 2, cutGrass: true }],
      next: 'l3', chainFrom: 11, cancelFrom: 13, trail: [6, 11], whooshAt: 6,
      keys: k([
        { t: 0, p: { tw: -0.5, pd: 1.9, hY: -0.6, hP: -0.3, hD: 8.6, wY: -1.4, wP: -0.25, lean: 0.3 } },
        { t: 4, p: { tw: -0.6, pd: 1.7, lY: -1.4, lP: 0.25, lD: 6.4, lwY: -2.0, lwP: 0.35, hY: 0.6, hP: -0.5, hD: 6.5, wY: 0.4, wP: 0.1, fRf: 1.4, fLf: 1.6 }, e: 'out' },
        { t: 6, p: { lwY: -2.1, tw: -0.66 }, e: 'io' },
        { t: 8, p: { tw: 0.5, pd: 2.0, lean: 0.34, lY: 0.45, lP: -0.3, lD: 9.4, lwY: 1.15, lwP: -0.2 }, e: 'snap', mv: 5 },
        { t: 12, p: { tw: 0.62, lY: 0.75, lwY: 1.65, lwP: -0.3 }, e: 'out', mv: 6 },
        { t: 21, p: REST, e: 'io', mv: 6 },
      ]),
    },
    l3: {
      name: '轻击 3 · 交叉剪', total: 25, startup: 7, cost: 10, tier: 'light', blendIn: 3, trailL: true,
      hits: [{ a: 7, b: 8, range: 20, arc: 1.7, dmg: 7, poise: 3, hs: 2, kb: 1 }, { a: 10, b: 11, range: 20, arc: 1.7, dmg: 7, poise: 3, hs: 2, kb: 3 }],
      next: 'l4', chainFrom: 15, cancelFrom: 17, trail: [6, 13], whooshAt: 6,
      keys: k([
        { t: 0, p: { tw: 0.55, pd: 1.9, lY: 0.6, lP: -0.3, lD: 8.6, lwY: 1.5, lwP: -0.25, lean: 0.3 } },
        { t: 4, p: { tw: 0, pd: 2.2, lean: 0.12, hY: 1.55, hP: 0.3, hD: 7.6, wY: 1.95, wP: 0.3, lY: -1.55, lP: 0.3, lD: 7.6, lwY: -1.95, lwP: 0.3, fLf: 3.0 }, e: 'out' },
        { t: 6, p: { pd: 2.3 }, e: 'io' },
        { t: 8, p: { hY: -0.35, hP: -0.2, hD: 9.2, wY: -0.95, wP: -0.1, lean: 0.3, fLf: 3.8 }, e: 'snap', mv: 4 },
        { t: 11, p: { lY: 0.35, lP: -0.2, lD: 9.2, lwY: 0.95, lwP: -0.1, lean: 0.36 }, e: 'snap', mv: 7 },
        { t: 16, p: { pd: 2.0, hY: -0.5, wY: -1.2, lY: 0.5, lwY: 1.2 }, e: 'out', mv: 8 },
        { t: 25, p: REST, e: 'io', mv: 8 },
      ]),
    },
    l4: {
      name: '轻击 4 · 旋身终结', total: 37, startup: 11, cost: 12, tier: 'medium', blendIn: 3, trailL: true,
      hits: [{ a: 11, b: 14, range: 18, arc: 6.3, radius: 21, dmg: 16, poise: 10, hs: 4, kb: 8, tier: 'medium', cutGrass: true }],
      cancelFrom: 27, trail: [10, 16], whooshAt: 10, stepDust: [14],
      keys: k([
        { t: 0, p: { pd: 2.0, hY: -0.5, hP: -0.3, hD: 8.6, wY: -1.2, wP: -0.2, lY: 0.5, lP: -0.3, lD: 8.6, lwY: 1.2, lwP: -0.2, lean: 0.3 } },
        { t: 8, p: { tw: 0.7, spin: -0.6, pd: 2.9, lean: 0.2, hY: 1.6, hP: -0.05, hD: 9.4, wY: 1.7, wP: -0.05, lY: -1.6, lP: -0.05, lD: 9.4, lwY: -1.7, lwP: -0.05, fLf: 3.4, fRf: -2.6 }, e: 'out' },
        { t: 10, p: { spin: -0.75, pd: 3.0 }, e: 'io' },
        { t: 15, p: { spin: TAU - 0.2, tw: 0.2, pd: 2.4, lean: 0.3 }, e: 'snap', mv: 8 },
        { t: 20, p: { spin: TAU, pd: 2.6, tw: 0 }, e: 'out', mv: 9 },
        { t: 37, p: Object.assign({}, REST, { spin: TAU }), e: 'io', mv: 9 },
      ]),
    },
    charged: {
      name: '蓄力突刺', total: 38, startup: 14, cost: 22, tier: 'medium',
      chargeAt: 8, chargeMax: 36, stopGap: 20,
      hits: [{ a: 13, b: 18, range: 20, arc: 0.9, dmg: 26, poise: 18, hs: 5, kb: 10, chargeBonus: 0.55, tier: 'medium' }],
      cancelFrom: 30, trail: [12, 18], whooshAt: 12, stepDust: [13, 17],
      keys: k([
        { t: 0, p: REST },
        { t: 8, p: { pd: 3.2, lean: 0.5, tw: 0.45, hY: 0.9, hP: -0.25, hD: 4.2, wY: 0.06, wP: 0.0, lY: -1.0, lP: -0.3, lD: 5, lwY: -1.0, fLf: 3.6, fRf: -3.4 }, e: 'out' },
        { t: 14, p: { lean: 0.78, pd: 2.5, tw: -0.4, hY: 0.0, hP: -0.1, hD: 11, wY: 0.0, wP: -0.04, lY: -1.6, lP: -0.5, lD: 8, fLf: 6.6, fRf: -5.0 }, e: 'snap', mv: 44 },
        { t: 19, p: { lean: 0.7 }, e: 'out', mv: 46 },
        { t: 30, p: { pd: 1.8, lean: 0.3, tw: 0, hD: 7.5, fLf: 3.0, fRf: -2.2 }, e: 'io', mv: 46 },
        { t: 38, p: REST, e: 'io', mv: 46 },
      ]),
    },
    rune: {
      name: '影袭', total: 42, startup: 12, cost: 0, focus: 40, tier: 'medium', iframes: [4, 12], stopGap: 1, trailL: true,
      hits: [{ a: 12, b: 13, range: 20, arc: 2.2, dmg: 22, poise: 14, hs: 4, kb: 3, focus: 0, tier: 'medium' }, { a: 18, b: 19, range: 20, arc: 2.2, dmg: 22, poise: 14, hs: 6, kb: 8, focus: 0, tier: 'medium' }],
      cancelFrom: 34, trail: [10, 20],
      onFrame: (w, a, t) => {
        if (t === 8) {
          const e = w.enemy;
          if (w.hitfeel) { w.ghosts = w.ghosts || []; w.ghosts.push({ x: a.painter.ox, y: a.painter.oy, life: 16, born: w.frame, mask: copyMaskOf(a.painter.mask) }); }
          const back = e.face + Math.PI;
          a.x = e.x + Math.cos(back) * 14; a.y = e.y + Math.sin(back) * 14;
          a.face = Math.atan2(e.y - a.y, e.x - a.x); a.moveFace = a.face;
          w.fx.dust([a.x, a.y, 0], 4, 0.5);
          if (w.hitfeel) w.audio._noise(1800, 2, 0.14, 0.16);
        }
      },
      keys: k([
        { t: 0, p: REST },
        { t: 7, p: { pd: 3.4, lean: 0.55 }, e: 'out' },
        { t: 9, p: { pd: 1.4, lean: 0.12, hY: 0.4, hP: 0.9, hD: 6.5, wY: 0.3, wP: -1.25, lY: -0.4, lP: 0.9, lD: 6.5, lwY: -0.3, lwP: -1.25 }, e: 'snap' },
        { t: 12, p: { pd: 2.6, lean: 0.4, hY: 0.15, hP: -0.25, hD: 9.4, wP: -0.85 }, e: 'snap' },
        { t: 15, p: { hP: 0.6, hD: 7, wP: -1.1 }, e: 'io' },
        { t: 18, p: { pd: 2.9, lean: 0.46, lY: -0.15, lP: -0.25, lD: 9.4, lwP: -0.85 }, e: 'snap' },
        { t: 26, p: { pd: 2.2, lean: 0.3 }, e: 'out' },
        { t: 42, p: REST, e: 'io' },
      ]),
    },
  };
  function copyMaskOf(m) {
    const c = new root.PixelActionCore.Mask(m.w, m.h);
    c.u32.set(m.u32);
    return c;
  }

  const dodge = {
    name: '疾闪', total: 16, iframes: [2, 11], stamina: 14, actFrom: 12, afterimage: true, dustAt: [2, 13],
    keys: k([
      { t: 0, p: { pd: 2.2, lean: 0.4 } },
      { t: 2, p: { pd: 3.4, lean: 0.78, tw: 0, hY: 2.5, hP: -0.5, hD: 8, wY: 2.8, wP: 0.2, lY: -2.5, lP: -0.5, lD: 8, lwY: -2.8, lwP: 0.2, fLf: 4.6, fRf: -4.6, fRz: 1.6 }, e: 'out', mv: 6 },
      { t: 10, p: { fLf: -3, fRf: 4, fRz: 0, fLz: 1.6 }, e: 'lin', mv: 46 },
      { t: 13, p: { pd: 2.4, lean: 0.4, fLz: 0, fLf: 2.4, fRf: -1.8 }, e: 'out', mv: 52 },
      { t: 16, p: REST, e: 'io', mv: 52 },
    ]),
  };

  root.WickedWeapons = root.WickedWeapons || {};
  root.WickedWeapons.light = {
    id: 'light', name: '双匕首', weight: '轻档负重', tier: 'light',
    weapon: { kind: 'dagger', len: 11, offKind: 'dagger', offLen: 10 },
    dress: {
      cape: [C('#5a2e36'), C('#7d4450'), C('#36181f')], legs: P.pants, boots: P.boot,
      torso: [C('#4a3a30'), C('#66523f'), C('#2d231d')], arms: [C('#4a3a30'), C('#66523f'), C('#2d231d')], forearm: P.tunic,
      hands: P.boot, belt: P.wood, skirt: 4, skirtCol: C('#2d231d'), head: 'hood', hood: [C('#3b2a2c'), C('#56404a'), C('#22171a')], face: P.skin,
    },
    walkSpeed: 1.0, focusGain: 6, bufferFrames: 10, attackRange: 22,
    parryWindow: 5, parryWhiff: 22, blockReduce: 0.6, blockStamina: 1.6,
    pilotBlockEvery: 0, pilotCombo: 3,
    restPose: Object.assign({}, root.WickedIso.P0, REST), guardPose: Object.assign({}, root.WickedIso.P0, GUARD),
    combo: ['l1', 'l2', 'l3', 'l4'], moves, dodge,
  };
})(typeof window !== 'undefined' ? window : globalThis);
