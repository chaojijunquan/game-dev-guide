/**
 * wicked_weapon_heavy.js - 重型武器：双手巨锤（霸体 / 沉重翻滚 + 肩撞 / 碎地符文）
 * 帧数口径见 skills/game-action-iso-arpg/references/wicked-combat-design.md 第 4.3 节
 */
(function (root) {
  'use strict';
  const { compileKeys, P } = root.WickedIso;
  const C = (h) => root.PixelActionCore.hexToABGR(h);
  const TAU = Math.PI * 2;
  const STEEL = [C('#6c747b'), C('#9aa3a9'), C('#41464c')];
  const DARK = [C('#4a4f55'), C('#656b71'), C('#2c3034')];

  const REST = { pd: 1.5, lean: 0.14, tw: 0.4, hY: 0.85, hP: -0.85, hD: 7, wY: 0.55, wP: -0.72, fLf: 2.9, fLr: -3.2, fRf: -2.3, fRr: 3.4 };
  const GUARD = { pd: 2.0, lean: 0.16, tw: 0.05, hY: 0.75, hP: -0.05, hD: 6.6, wY: -1.35, wP: 0.4, fLf: 3.1, fRf: -2.4 };
  const k = (keys) => compileKeys(keys, REST);

  function slamFx(w, a, r, rocks, trauma) {
    const hx = a.x + Math.cos(a.face) * 20, hy = a.y + Math.sin(a.face) * 20;
    w.fx.crack([hx, hy], r, a.face);
    w.fx.rocks([hx, hy], rocks);
    w.fx.dust([hx, hy, 0], 7, 0.8);
    w.cutGrassNear(hx, hy, r);
    if (w.hitfeel) { w.addTrauma(trauma, 0, 1); w.audio._tone(70, 34, 0.25, 'sine', 0.45); }
  }

  const moves = {
    l1: {
      name: '轻击 1 · 横抡', total: 53, startup: 20, cost: 22, tier: 'heavy', hyper: [12, 26],
      hits: [{ a: 20, b: 25, range: 26, arc: 2.4, dmg: 30, poise: 25, hs: 6, kb: 14, tier: 'heavy', cutGrass: true }],
      next: 'l2', chainFrom: 34, cancelFrom: 40, trail: [18, 28], whooshAt: 18, stepDust: [21, 24],
      keys: k([
        { t: 0, p: REST },
        { t: 14, p: { tw: 1.15, pd: 2.7, lean: 0.04, hY: 1.8, hP: 0.0, hD: 6.4, wY: 2.6, wP: 0.25, fLf: 4.2, fRf: -2.6 }, e: 'out' },
        { t: 19, p: { tw: 1.25, wY: 2.78, pd: 2.9, hP: 0.04 }, e: 'io' },
        { t: 23, p: { tw: -0.7, pd: 3.5, lean: 0.42, hY: -0.4, hP: -0.4, hD: 9.2, wY: -1.0, wP: -0.32, fLf: 5.0, fRf: -3.0 }, e: 'snap', mv: 8 },
        { t: 30, p: { tw: -1.12, hY: -0.9, wY: -1.95, wP: -0.58, pd: 3.3 }, e: 'out', mv: 10 },
        { t: 44, p: { tw: -0.55, pd: 2.3, hY: -0.4, hP: -0.8, wY: -1.0, wP: -0.82, lean: 0.2 }, e: 'io', mv: 10 },
        { t: 53, p: REST, e: 'io', mv: 10 },
      ]),
    },
    l2: {
      name: '轻击 2 · 回抡上挑', total: 59, startup: 22, cost: 24, tier: 'heavy', hyper: [12, 28], blendIn: 4,
      hits: [{ a: 22, b: 27, range: 26, arc: 2.4, dmg: 34, poise: 28, hs: 6, kb: 15, tier: 'heavy', cutGrass: true }],
      cancelFrom: 46, trail: [20, 30], whooshAt: 20, stepDust: [24],
      keys: k([
        { t: 0, p: { tw: -1.1, pd: 3.1, hY: -0.9, hP: -0.6, hD: 8, wY: -1.9, wP: -0.55, lean: 0.35 } },
        { t: 16, p: { tw: -1.25, pd: 2.9, lean: 0.1, hY: -1.55, hP: -0.12, hD: 6.4, wY: -2.62, wP: 0.05, fRf: 2.6, fLf: 1.2 }, e: 'out' },
        { t: 21, p: { wY: -2.78, tw: -1.32 }, e: 'io' },
        { t: 25, p: { tw: 0.8, pd: 3.3, lean: 0.36, hY: 0.92, hP: 0.0, hD: 9.2, wY: 1.42, wP: 0.18, fRf: 3.4, fLf: 0.8 }, e: 'snap', mv: 8 },
        { t: 32, p: { tw: 1.12, hY: 1.3, wY: 2.2, wP: 0.42 }, e: 'out', mv: 10 },
        { t: 48, p: { tw: 0.7, pd: 2.2, hY: 1.0, hP: -0.6, wY: 1.0, wP: -0.5, lean: 0.2 }, e: 'io', mv: 10 },
        { t: 59, p: REST, e: 'io', mv: 10 },
      ]),
    },
    charged: {
      name: '蓄力砸', total: 66, startup: 30, cost: 34, tier: 'heavy', hyper: [6, 36],
      chargeAt: 16, chargeMax: 50, stopGap: 18,
      hits: [{ a: 30, b: 34, range: 26, arc: 1.2, dmg: 55, poise: 50, hs: 8, kb: 20, chargeBonus: 0.45, tier: 'heavy' }],
      cancelFrom: 56, trail: [27, 33], whooshAt: 27, stepDust: [30],
      onFrame: (w, a, t) => { if (t === 30) slamFx(w, a, 16 + a.charge * 6, 6, 0.25 + a.charge * 0.2); },
      keys: k([
        { t: 0, p: REST },
        { t: 16, p: { tw: 0.22, pd: 1.0, lean: -0.25, hY: 0.2, hP: 1.35, hD: 6, wY: 0.1, wP: 2.5, fLf: 3.6, fRf: -2.3 }, e: 'out' },
        { t: 27, p: { wP: 2.66, lean: -0.3, pd: 0.8, hP: 1.42 }, e: 'io' },
        { t: 30, p: { tw: -0.05, pd: 4.4, lean: 0.72, hY: 0.05, hP: -0.9, hD: 9.8, wY: 0.03, wP: -1.25, fLf: 5.6, fRf: -3.1 }, e: 'slam', mv: 10 },
        { t: 38, p: { pd: 4.1, wP: -1.3 }, e: 'out', mv: 11 },
        { t: 54, p: { pd: 2.6, lean: 0.3, tw: 0.2, hY: 0.5, hP: -0.8, wY: 0.3, wP: -0.95 }, e: 'io', mv: 11 },
        { t: 66, p: REST, e: 'io', mv: 11 },
      ]),
    },
    rune: {
      name: '碎地', total: 60, startup: 18, cost: 0, focus: 60, tier: 'heavy', hyper: [6, 30], stopGap: 14,
      hits: [{ a: 21, b: 24, range: 30, arc: 6.3, radius: 40, dmg: 70, poise: 60, hs: 10, kb: 22, focus: 0, tier: 'heavy' }],
      cancelFrom: 52, trail: [18, 24],
      onStart: (w) => { if (w.hitfeel) w.audio.playCharge(3); },
      onFrame: (w, a, t) => {
        if (t >= 11 && t <= 22) a.z = Math.sin(Math.PI * (t - 11) / 11) * 11;
        if (t === 22) { a.z = 0; slamFx(w, a, 30, 12, 0.6); }
      },
      keys: k([
        { t: 0, p: REST },
        { t: 9, p: { pd: 3.8, lean: 0.32, tw: 0.6, hY: 1.4, hP: -0.6, wY: 2.2, wP: -0.4 }, e: 'out' },
        { t: 15, p: { pd: 0.6, lean: -0.3, tw: 0.15, hY: 0.2, hP: 1.4, hD: 6, wY: 0.1, wP: 2.55, fLz: 2.4, fRz: 1.4, fLf: 3, fRf: -1 }, e: 'out', mv: 8 },
        { t: 22, p: { pd: 4.6, lean: 0.78, tw: 0, hP: -0.95, hD: 9.8, wY: 0.03, wP: -1.3, fLz: 0, fRz: 0, fLf: 5.6, fRf: -3.2 }, e: 'slam', mv: 20 },
        { t: 32, p: { pd: 4.2 }, e: 'out', mv: 21 },
        { t: 48, p: { pd: 2.6, lean: 0.3, hP: -0.8, wP: -0.95 }, e: 'io', mv: 21 },
        { t: 60, p: REST, e: 'io', mv: 21 },
      ]),
    },
  };

  const dodge = {
    name: '沉重翻滚', total: 36, iframes: [4, 13], stamina: 28, actFrom: 30, dustAt: [4, 26], barge: { a: 4, b: 12, poise: 14 },
    keys: k([
      { t: 0, p: { pd: 2.4, lean: 0.3 } },
      { t: 4, p: { pd: 4.2, lean: 0.8, tw: 0.9, hY: 0.4, hP: -0.4, hD: 4.6, wY: 0.4, wP: 0.9, fLf: 3.8, fRf: -1.6, fRz: 2.2, roll: 0.2 }, e: 'out', mv: 12 },
      { t: 8, p: { pd: 5.4, lean: 0.85, tw: 0.5, fLz: 4.6, fRz: 4.0, fLf: 3.2, fRf: 2.0, roll: 0.9 }, e: 'io', mv: 18 },
      { t: 21, p: { roll: TAU - 0.4, pd: 5.6 }, e: 'lin', mv: 40 },
      { t: 27, p: { roll: TAU, pd: 3.8, lean: 0.4, tw: 0.4, fLz: 0, fRz: 0, fLf: 3.2, fRf: -2.4 }, e: 'out', mv: 44 },
      { t: 36, p: REST, e: 'io', mv: 44 },
    ]),
  };

  root.WickedWeapons = root.WickedWeapons || {};
  root.WickedWeapons.heavy = {
    id: 'heavy', name: '双手巨锤', weight: '重档负重', tier: 'heavy',
    weapon: { kind: 'hammer', len: 21, twoHanded: true, gripGap: 4.6 },
    dress: {
      cape: [C('#5a3f2c'), C('#7a5a3e'), C('#35251a')], legs: DARK, boots: P.boot, torso: STEEL, chest: P.tunic,
      arms: STEEL, forearm: DARK, hands: DARK, pauldron: STEEL, belt: P.wood, skirt: 6, skirtCol: C('#3a3f44'),
      head: 'helm', helm: STEEL, eye: C('#e8e2c8'),
    },
    walkSpeed: 0.7, focusGain: 15, bufferFrames: 12, attackRange: 25,
    parryWindow: 5, parryWhiff: 30, blockReduce: 0.7, blockStamina: 1.3,
    pilotBlockEvery: 2, pilotCombo: 1,
    restPose: Object.assign({}, root.WickedIso.P0, REST), guardPose: Object.assign({}, root.WickedIso.P0, GUARD),
    combo: ['l1', 'l2'], moves, dodge,
  };
})(typeof window !== 'undefined' ? window : globalThis);
