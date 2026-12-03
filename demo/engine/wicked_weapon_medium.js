/**
 * wicked_weapon_medium.js - 中型武器：单手剑 + 圆盾（翻滚 / 宽弹反窗口 / 盾冲符文）
 * 帧数口径见 skills/game-action-iso-arpg/references/wicked-combat-design.md 第 4.2 节
 */
(function (root) {
  'use strict';
  const { compileKeys, P } = root.WickedIso;
  const TAU = Math.PI * 2;

  const REST = { pd: 0.7, lean: 0.1, tw: 0.15, hY: 0.55, hP: -0.75, hD: 8.5, wY: 0.3, wP: -0.12, lY: -0.25, lP: -0.45, lD: 7.6, lwY: 0.3, lwP: 0.08, fLf: 2.0, fLr: -2.8, fRf: -1.7, fRr: 3.0 };
  const GUARD = { pd: 1.6, lean: 0.2, tw: -0.25, lY: -0.05, lP: 0.12, lD: 8.4, lwY: 0.2, lwP: 0.15, hY: 0.75, hP: -0.35, hD: 6.5, wY: 0.7, wP: 0.6, fLf: 2.8, fLr: -2.9, fRf: -2.2, fRr: 3.1 };
  const k = (keys) => compileKeys(keys, REST);

  const moves = {
    l1: {
      name: '轻击 1 · 斜斩', total: 30, startup: 11, cost: 12, tier: 'medium',
      hits: [{ a: 11, b: 14, range: 22, arc: 2.0, dmg: 14, poise: 8, hs: 3, kb: 6, cutGrass: true }],
      next: 'l2', chainFrom: 17, cancelFrom: 22, trail: [10, 16], whooshAt: 10, stepDust: [12],
      keys: k([
        { t: 0, p: REST },
        { t: 7, p: { tw: 0.6, pd: 1.4, lean: 0.02, hY: 1.4, hP: 0.45, hD: 7.6, wY: 2.0, wP: 0.9, fLf: 2.6 }, e: 'out' },
        { t: 10, p: { tw: 0.68, pd: 1.6, wY: 2.2, wP: 1.0, hP: 0.5 }, e: 'io' },
        { t: 13, p: { tw: -0.55, pd: 2.4, lean: 0.28, hY: -0.5, hP: -0.5, hD: 10.4, wY: -1.0, wP: -0.6, fLf: 4.2, fRf: -2.4 }, e: 'snap', mv: 6 },
        { t: 17, p: { tw: -0.75, hY: -0.85, hP: -0.85, wY: -1.6, wP: -0.95, pd: 2.2 }, e: 'out', mv: 8 },
        { t: 24, p: { tw: -0.3, pd: 1.3, hY: -0.1, hP: -0.85, wY: -0.5, wP: -0.6, lean: 0.16 }, e: 'io', mv: 8 },
        { t: 30, p: REST, e: 'io', mv: 8 },
      ]),
    },
    l2: {
      name: '轻击 2 · 反手横斩', total: 29, startup: 10, cost: 12, tier: 'medium', blendIn: 3,
      hits: [{ a: 10, b: 13, range: 23, arc: 2.3, dmg: 14, poise: 8, hs: 3, kb: 6, cutGrass: true }],
      next: 'l3', chainFrom: 17, cancelFrom: 21, trail: [9, 15], whooshAt: 9, stepDust: [11],
      keys: k([
        { t: 0, p: { tw: -0.6, pd: 1.8, hY: -0.8, hP: -0.6, hD: 9, wY: -1.4, wP: -0.7, lean: 0.2, fLf: 3.4, fRf: -2.0 } },
        { t: 6, p: { tw: -0.85, pd: 1.6, hY: -1.0, hP: 0.05, hD: 8, wY: -2.1, wP: 0.25, lean: 0.06, fRf: 0.6, fLf: 2.6 }, e: 'out' },
        { t: 9, p: { tw: -0.92, wY: -2.3, wP: 0.3 }, e: 'io' },
        { t: 12, p: { tw: 0.65, pd: 2.2, hY: 1.05, hP: -0.2, hD: 10.2, wY: 1.6, wP: -0.05, lean: 0.24, fRf: 1.4, fLf: 1.8 }, e: 'snap', mv: 5 },
        { t: 16, p: { tw: 0.85, hY: 1.35, wY: 2.15, wP: -0.2 }, e: 'out', mv: 7 },
        { t: 23, p: { tw: 0.45, hY: 0.95, hP: -0.6, wY: 1.0, wP: -0.25, pd: 1.2 }, e: 'io', mv: 7 },
        { t: 29, p: REST, e: 'io', mv: 7 },
      ]),
    },
    l3: {
      name: '轻击 3 · 踏步直刺', total: 40, startup: 14, cost: 14, tier: 'medium', blendIn: 3,
      hits: [{ a: 14, b: 18, range: 27, arc: 0.95, dmg: 18, poise: 12, hs: 4, kb: 9 }],
      cancelFrom: 28, trail: [13, 18], whooshAt: 13, stepDust: [16],
      keys: k([
        { t: 0, p: { tw: 0.7, pd: 2.0, hY: 1.2, hP: -0.4, hD: 9.5, wY: 1.8, wP: -0.2, lean: 0.22 } },
        { t: 9, p: { tw: 0.55, pd: 2.0, lean: -0.02, hY: 1.0, hP: -0.25, hD: 4.2, wY: 0.12, wP: 0.04, lY: -0.9, lP: -0.3, fLf: 2.4, fRf: -2.2 }, e: 'out' },
        { t: 13, p: { pd: 2.2, hD: 3.8, tw: 0.62 }, e: 'io' },
        { t: 16, p: { tw: -0.45, pd: 2.8, lean: 0.4, hY: 0.05, hP: -0.12, hD: 10.8, wY: 0.0, wP: -0.06, lY: -1.2, lP: -0.6, fLf: 5.6, fRf: -3.6 }, e: 'snap', mv: 12 },
        { t: 21, p: { pd: 2.7, hD: 10.6 }, e: 'lin', mv: 13 },
        { t: 32, p: { tw: 0.0, pd: 1.3, lean: 0.16, hY: 0.4, hP: -0.6, hD: 8.2, wY: 0.2, wP: -0.25, fLf: 3.0, fRf: -2.0 }, e: 'io', mv: 13 },
        { t: 40, p: REST, e: 'io', mv: 13 },
      ]),
    },
    charged: {
      name: '蓄力劈', total: 48, startup: 22, cost: 26, tier: 'heavy',
      chargeAt: 12, chargeMax: 40,
      hits: [{ a: 22, b: 26, range: 25, arc: 1.15, dmg: 30, poise: 25, hs: 6, kb: 12, chargeBonus: 0.55, tier: 'heavy', cutGrass: true }],
      cancelFrom: 38, trail: [19, 26], whooshAt: 19, stepDust: [22],
      onFrame: (w, a, t) => { if (t === 23) w.fx.dust([a.x + Math.cos(a.face) * 16, a.y + Math.sin(a.face) * 16, 0], 4, 0.55); },
      keys: k([
        { t: 0, p: REST },
        { t: 12, p: { tw: 0.25, pd: 0.9, lean: -0.14, hY: 0.3, hP: 1.25, hD: 7, wY: 0.1, wP: 2.3, lY: -0.9, lP: -0.25, lD: 7.5, lwY: -0.6, fLf: 3.2, fRf: -2.0 }, e: 'out' },
        { t: 20, p: { wP: 2.45, hP: 1.32, pd: 0.6, lean: -0.18 }, e: 'io' },
        { t: 23, p: { tw: -0.1, pd: 3.6, lean: 0.58, hY: 0.08, hP: -0.7, hD: 10.6, wY: 0.04, wP: -0.95, lY: -0.7, lP: -0.7, fLf: 5.2, fRf: -2.8 }, e: 'slam', mv: 10 },
        { t: 28, p: { pd: 3.3, wP: -1.05 }, e: 'out', mv: 11 },
        { t: 40, p: { pd: 1.6, lean: 0.2, hY: 0.4, hP: -0.6, wP: -0.4, tw: 0.05 }, e: 'io', mv: 11 },
        { t: 48, p: REST, e: 'io', mv: 11 },
      ]),
    },
    rune: {
      name: '盾冲', total: 50, startup: 12, cost: 0, focus: 50, tier: 'heavy',
      hyper: [8, 26], stopGap: 9,
      hits: [{ a: 13, b: 25, range: 13, arc: 1.8, dmg: 24, poise: 45, hs: 6, kb: 16, focus: 0, tier: 'heavy' }],
      cancelFrom: 42, stepDust: [12, 16, 20, 24],
      onStart: (w) => { if (w.hitfeel) w.audio.playCharge(2); },
      keys: k([
        { t: 0, p: REST },
        { t: 10, p: { tw: 0.75, pd: 2.4, lean: 0.38, lY: 0.05, lP: 0.0, lD: 6.6, lwY: 0.05, lwP: 0.05, hY: 1.0, hP: -0.25, hD: 6, wY: 1.7, wP: 0.45, fLf: 3.4, fRf: -3.2 }, e: 'out' },
        { t: 12, p: { pd: 2.6 }, e: 'io' },
        { t: 22, p: { pd: 2.1, lean: 0.5, fLf: 4.5, fRf: -3.8 }, e: 'lin', mv: 52 },
        { t: 25, p: { lD: 9.2, lean: 0.56, tw: 0.9 }, e: 'out', mv: 60 },
        { t: 36, p: { lD: 8, pd: 1.6, lean: 0.25, tw: 0.4 }, e: 'io', mv: 61 },
        { t: 50, p: REST, e: 'io', mv: 61 },
      ]),
    },
  };

  const dodge = {
    name: '翻滚', total: 26, iframes: [3, 14], stamina: 20, actFrom: 20, dustAt: [3, 18],
    keys: k([
      { t: 0, p: { pd: 1.6, lean: 0.3 } },
      { t: 3, p: { pd: 5.4, lean: 0.85, tw: 0, hY: 0.2, hP: -0.3, hD: 4.2, wY: 0.4, wP: 0.8, lY: -0.2, lP: -0.2, lD: 4.2, lwY: -0.3, lwP: 0.6, fLf: 3.4, fRf: 2.2, fLz: 5.2, fRz: 4.4, roll: 0.5 }, e: 'out', mv: 7 },
      { t: 15, p: { roll: TAU - 0.5, pd: 5.6 }, e: 'lin', mv: 48 },
      { t: 19, p: { roll: TAU, pd: 2.6, lean: 0.35, fLz: 0, fRz: 0, fLf: 2.6, fRf: -1.8 }, e: 'out', mv: 57 },
      { t: 26, p: REST, e: 'io', mv: 58 },
    ]),
  };

  root.WickedWeapons = root.WickedWeapons || {};
  root.WickedWeapons.medium = {
    id: 'medium', name: '单手剑 + 圆盾', weight: '中档负重', tier: 'medium',
    weapon: { kind: 'sword', len: 17, offKind: 'shield', shieldR: 5.2 },
    dress: {
      cape: P.cloak, legs: P.pants, boots: P.boot, torso: P.tunic, chest: P.steel, arms: P.tunic, forearm: P.steel,
      hands: P.boot, pauldron: P.steel, belt: P.wood, skirt: 5, skirtCol: P.tunic[2], head: 'hood', hood: P.hood, face: P.skin,
    },
    walkSpeed: 0.85, focusGain: 9, bufferFrames: 10, attackRange: 25,
    parryWindow: 10, parryWhiff: 18, blockReduce: 0.9, blockStamina: 0.9,
    pilotBlockEvery: 3, pilotCombo: 2,
    restPose: Object.assign({}, root.WickedIso.P0, REST), guardPose: Object.assign({}, root.WickedIso.P0, GUARD),
    combo: ['l1', 'l2', 'l3'], moves, dodge,
    blurb: '攻守平衡：盾牌格挡减伤 90%、弹反窗口 10f 最宽容；三段连招 + 举剑过头的蓄力劈；符文"盾冲"带霸体，一下撞空守卫韧性。',
  };
})(typeof window !== 'undefined' ? window : globalThis);
