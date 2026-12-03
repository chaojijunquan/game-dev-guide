/**
 * wicked_iso_engine.js - 斜俯视像素 ARPG 动作引擎（《恶意不息》式）
 *
 * 依赖：./pixel_action_core.js（FB / Mask / hexToABGR / bayerPass / PixelAudio）
 * 设计口径：skills/game-action-iso-arpg/references/wicked-combat-design.md
 *
 * - 2:1 斜俯视投影：screenX = x - y，screenY = (x + y) / 2 - z
 * - 角色用三维局部关节关键帧驱动（手 / 脚用两段 IK），按朝向旋转后投影成像素，统一描 1px 轮廓
 * - 刀光沿武器真实轨迹生成（对动画做子帧采样），不使用固定弧形贴图
 * - 战斗：体力 / 专注 / 韧性、按负重分档闪避、格挡 / 弹反、白光可弹 / 红光不可挡、出招承诺
 * - 打击感七通道：顿帧（1 秒预算 18f）、受击闪白、顿帧后击退、平滑震屏、音频、输入缓冲、UI
 * - 零外部依赖，file:// 双击即可运行；暴露 window.ACTION_DEMO 供录屏与测试
 */
(function (root) {
  'use strict';

  const Core = root.PixelActionCore;
  if (!Core) throw new Error('wicked_iso_engine.js 需要先加载 pixel_action_core.js');
  const { FB, Mask, hexToABGR, bayerPass, PixelAudio } = Core;

  // ---------------------------------------------------------------------------
  // 0. 常量、调色板、数学工具
  // ---------------------------------------------------------------------------
  const FW = 256, FH = 144, CX = 128, CY = 80;
  const ARENA_R = 56;
  const col = (h) => hexToABGR(h);
  const K = Core.PAL.K;

  const P = {
    K,
    W: col('#f4f1e6'),
    g0: col('#1a1d1c'), g1: col('#272a27'), g2: col('#31342f'), g3: col('#3c3e37'), g4: col('#4b4c42'), g5: col('#5c5c4f'),
    moss0: col('#2b3624'), moss1: col('#3a4a2d'), moss2: col('#4f6338'),
    grout: col('#141615'), fog: col('#0c0e0d'),
    torch0: col('#6e3414'), torch1: col('#d9802c'), torch2: col('#ffd38a'), torchGlow: col('#3d3226'), torchGlow2: col('#4f3e2a'),
    cloak: [col('#33545c'), col('#4f7a84'), col('#1f363c')],
    tunic: [col('#7a5a3a'), col('#a27a50'), col('#4c3623')],
    steel: [col('#8e969c'), col('#c9cfd2'), col('#585f66')],
    skin: [col('#cf9874'), col('#e9ba95'), col('#99674b')],
    hood: [col('#302c28'), col('#4a433b'), col('#1c1916')],
    pants: [col('#3d3934'), col('#57514a'), col('#26231f')],
    boot: [col('#2c241e'), col('#47392e'), col('#1a1511')],
    blade: [col('#bcc5cb'), col('#f0f5f7'), col('#6b757c')],
    gold: [col('#b08636'), col('#e0bb5e'), col('#6a4f20')],
    wood: [col('#6a4a2e'), col('#8c6640'), col('#40291a')],
    iron: [col('#5a5e62'), col('#8a8f93'), col('#35383b')],
    rust: [col('#6a5546'), col('#93785f'), col('#3f3229')],
    rot: [col('#4a572f'), col('#687a3f'), col('#2b341b')],
    pale: [col('#86957a'), col('#a8b796'), col('#5a6750')],
    eye: col('#ff5a3c'),
    spark: col('#ffdf9a'), sparkHot: col('#fff8e6'),
    blood: col('#6e1a1a'), blood2: col('#9e2d28'), rotBlood: col('#56622b'),
    dust: col('#6a675a'), dustHi: col('#8a8676'),
    trailA: col('#e4ecef'), trailB: col('#93a4ad'), trailHot: col('#ffe3a6'),
    red: col('#e0453a'), redHi: col('#ff8f75'),
    focus: col('#4da6d9'), focusHi: col('#a6dcf6'),
    hp: col('#c4443a'), hpGhost: col('#e8d9b8'), stam: col('#d3be4b'), stamLow: col('#7d6f27'), poise: col('#e09a3e'),
    uiBack: col('#0c0e0d'), uiEdge: col('#3a3d36'), uiText: col('#d9d4c4'), uiDim: col('#86826f'),
  };

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const EASE = {
    lin: (u) => u,
    in: (u) => u * u,
    out: (u) => 1 - (1 - u) * (1 - u),
    io: (u) => (u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) * (1 - u)),
    snap: (u) => 1 - Math.pow(1 - u, 4),
    slam: (u) => u * u * (0.4 + 0.6 * u),
    step: (u) => (u < 1 ? 0 : 1),
  };
  function angDiff(a, b) {
    let d = a - b;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return d;
  }
  const v3 = {
    add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
    sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
    dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    len: (a) => Math.hypot(a[0], a[1], a[2]),
    norm: (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
    cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  };
  function dir3(yaw, pitch) {
    const c = Math.cos(pitch);
    return [Math.cos(yaw) * c, Math.sin(yaw) * c, Math.sin(pitch)];
  }
  function hash2(x, y) {
    let h = (x * 374761393 + y * 668265263) | 0;
    h = (h ^ (h >>> 13)) * 1274126177;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  function vnoise(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
    return lerp(lerp(a, b, u), lerp(c, d, u), v);
  }
  function makeRng(seed) {
    let s = seed >>> 0;
    return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  }

  // ---------------------------------------------------------------------------
  // 1. 姿态参数与关键帧
  // ---------------------------------------------------------------------------
  // pd 骨盆下沉 · pf 骨盆前移 · tw 躯干扭转(>0 右肩后撤=蓄力) · lean 前倾
  // hY/hP/hD 右手相对右肩的方位 · wY/wP 右手武器指向 · lY/lP/lD 左手 · lwY/lwP 左手器物指向
  // fLf/fLr/fRf/fRr 左右脚落点 · fLz/fRz 抬脚 · roll 前翻角 · spin 整体自转 · hdY 头部转向
  const PKEYS = ['pd', 'pf', 'tw', 'lean', 'hY', 'hP', 'hD', 'wY', 'wP', 'lY', 'lP', 'lD', 'lwY', 'lwP',
    'fLf', 'fLr', 'fRf', 'fRr', 'fLz', 'fRz', 'roll', 'spin', 'hdY'];
  const P0 = {
    pd: 0, pf: 0, tw: 0, lean: 0.06, hY: 0.4, hP: -1.0, hD: 9, wY: 0.15, wP: -0.4,
    lY: -0.4, lP: -1.0, lD: 9, lwY: 0, lwP: 0,
    fLf: 1.4, fLr: -2.6, fRf: -1.4, fRr: 2.6, fLz: 0, fRz: 0, roll: 0, spin: 0, hdY: 0,
  };

  function compileKeys(keys, base) {
    let cur = Object.assign({}, P0, base || {});
    let mv = 0;
    return keys.map((k) => {
      cur = Object.assign({}, cur, k.p || {});
      if (k.mv !== undefined) mv = k.mv;
      return { t: k.t, p: cur, e: k.e || 'io', mv };
    });
  }
  function samplePose(keys, t, out) {
    const n = keys.length;
    if (t <= keys[0].t) { Object.assign(out, keys[0].p); return keys[0].mv; }
    if (t >= keys[n - 1].t) { Object.assign(out, keys[n - 1].p); return keys[n - 1].mv; }
    let i = 0;
    while (i < n - 2 && keys[i + 1].t <= t) i++;
    const a = keys[i], b = keys[i + 1];
    const u = (t - a.t) / Math.max(1e-6, b.t - a.t);
    const e = (EASE[b.e] || EASE.io)(u);
    for (let j = 0; j < PKEYS.length; j++) {
      const k = PKEYS[j];
      out[k] = a.p[k] + (b.p[k] - a.p[k]) * e;
    }
    return a.mv + (b.mv - a.mv) * e;
  }
  function blendPose(out, from, to, t) {
    for (let j = 0; j < PKEYS.length; j++) {
      const k = PKEYS[j];
      out[k] = from[k] + (to[k] - from[k]) * t;
    }
  }

  // ---------------------------------------------------------------------------
  // 2. 骨骼求解（两段 IK，骨长恒定，肢体沿弧线运动）
  // ---------------------------------------------------------------------------
  function ik2(A, T, l1, l2, pole) {
    const d = v3.sub(T, A);
    let dist = v3.len(d);
    const n = dist > 1e-5 ? v3.mul(d, 1 / dist) : [1, 0, 0];
    dist = clamp(dist, Math.abs(l1 - l2) + 0.05, l1 + l2 - 0.05);
    const a = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist);
    const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
    let pp = v3.sub(pole, v3.mul(n, v3.dot(pole, n)));
    const pl = v3.len(pp);
    pp = pl > 1e-5 ? v3.mul(pp, 1 / pl) : [0, 0, -1];
    const E = v3.add(v3.add(A, v3.mul(n, a)), v3.mul(pp, h));
    const T2 = v3.add(A, v3.mul(n, dist));
    return [E, T2];
  }

  function makeRig(s) {
    return {
      s,
      hip: 15 * s, spine: 7.4 * s, neck: 2.6 * s, headR: 3.4 * s, shW: 4.2 * s, hipW: 2.3 * s,
      arm1: 5.6 * s, arm2: 5.4 * s, leg1: 7.6 * s, leg2: 7.6 * s,
    };
  }

  function solveRig(p, R, wpn) {
    const s = R.s;
    const J = {};
    const pel = [p.pf * s, 0, R.hip - p.pd * s];
    const sl = Math.sin(p.lean), cl = Math.cos(p.lean);
    const chest = [pel[0] + sl * R.spine, 0, pel[2] + cl * R.spine];
    const ct = Math.cos(p.tw), st = Math.sin(p.tw);
    const tw = (f, r) => [f * ct - r * st, f * st + r * ct];
    const sRo = tw(0, R.shW), sLo = tw(0, -R.shW);
    J.pel = pel; J.chest = chest;
    J.sR = [chest[0] + sRo[0], sRo[1], chest[2] - 0.8 * s];
    J.sL = [chest[0] + sLo[0], sLo[1], chest[2] - 0.8 * s];
    const ht = p.tw * 0.35, hc = Math.cos(ht), hs = Math.sin(ht);
    J.hipR = [pel[0] - R.hipW * hs, R.hipW * hc, pel[2]];
    J.hipL = [pel[0] + R.hipW * hs, -R.hipW * hc, pel[2]];
    J.neck = [chest[0] + sl * R.neck, 0, chest[2] + cl * R.neck];
    J.head = [J.neck[0] + sl * R.headR * 0.7, 0, J.neck[2] + R.headR * 0.8];
    J.headYaw = p.tw * -0.5 + p.hdY;

    // 右手与武器
    const reach = (R.arm1 + R.arm2) * 0.98;
    let hRt = v3.add(J.sR, v3.mul(dir3(p.hY, p.hP), Math.min(reach, p.hD * s)));
    const wd = dir3(p.wY, p.wP);
    let hLt;
    if (wpn && wpn.twoHanded) hLt = v3.add(hRt, v3.mul(wd, -(wpn.gripGap || 3.6) * s));
    else hLt = v3.add(J.sL, v3.mul(dir3(p.lY, p.lP), Math.min(reach, p.lD * s)));
    const rA = ik2(J.sR, hRt, R.arm1, R.arm2, [-0.3, 1, -0.75]);
    const lA = ik2(J.sL, hLt, R.arm1, R.arm2, [-0.3, -1, -0.75]);
    J.eR = rA[0]; J.hR = rA[1];
    J.eL = lA[0]; J.hL = lA[1];
    J.wDir = wd;
    J.lDir = dir3(p.lwY, p.lwP);

    // 双腿
    const fRt = [p.fRf * s, p.fRr * s, Math.max(0, p.fRz) * s + 0.6 * s];
    const fLt = [p.fLf * s, p.fLr * s, Math.max(0, p.fLz) * s + 0.6 * s];
    const rL = ik2(J.hipR, fRt, R.leg1, R.leg2, [1, 0.25, 0.15]);
    const lL = ik2(J.hipL, fLt, R.leg1, R.leg2, [1, -0.25, 0.15]);
    J.kR = rL[0]; J.fR = rL[1];
    J.kL = lL[0]; J.fL = lL[1];

    // 前翻（roll）与自转（spin）
    if (Math.abs(p.roll) > 1e-3 || Math.abs(p.spin) > 1e-3) {
      const cz = R.hip * 0.62, cf = 0;
      const cr = Math.cos(p.roll), sr = Math.sin(p.roll);
      const cs = Math.cos(p.spin), ss = Math.sin(p.spin);
      const tf = (q) => {
        let f = q[0] - cf, z = q[2] - cz;
        let f2 = f * cr + z * sr, z2 = -f * sr + z * cr;
        f2 += cf; z2 += cz;
        const r = q[1];
        return [f2 * cs - r * ss, f2 * ss + r * cs, z2];
      };
      const tv = (q) => {
        const f2 = q[0] * cr + q[2] * sr, z2 = -q[0] * sr + q[2] * cr;
        return [f2 * cs - q[1] * ss, f2 * ss + q[1] * cs, z2];
      };
      for (const key of ['pel', 'chest', 'sR', 'sL', 'hipR', 'hipL', 'neck', 'head', 'eR', 'hR', 'eL', 'hL', 'kR', 'fR', 'kL', 'fL']) J[key] = tf(J[key]);
      J.wDir = tv(J.wDir);
      J.lDir = tv(J.lDir);
      J.headYaw += p.spin;
      J.rolled = Math.abs(Math.sin(p.roll * 0.5)) > 0.35;
    }
    J.roll = p.roll;
    return J;
  }

  // ---------------------------------------------------------------------------
  // 3. 投影与角色绘制（Mask 内按深度排序部件，统一描 1px 轮廓）
  // ---------------------------------------------------------------------------
  function toWorld(a, lp) {
    const c = Math.cos(a.face), s = Math.sin(a.face);
    return [a.x + lp[0] * c - lp[1] * s, a.y + lp[0] * s + lp[1] * c, lp[2] + (a.z || 0)];
  }
  function proj(w) {
    return [CX + (w[0] - w[1]), CY + (w[0] + w[1]) * 0.5 - w[2]];
  }

  class ActorPainter {
    constructor(mw, mh) {
      this.mask = new Mask(mw, mh);
      this.mw = mw; this.mh = mh;
      this.parts = [];
    }
    begin(actor) {
      this.actor = actor;
      const g = proj([actor.x, actor.y, 0]);
      this.ox = Math.round(g[0] - this.mw / 2);
      this.oy = Math.round(g[1] - this.mh + 10);
      this.footX = g[0] - this.ox;
      this.footY = g[1] - this.oy;
      this.parts.length = 0;
      this.mask.clear();
    }
    S(lp) {
      const w = toWorld(this.actor, lp);
      const s = proj(w);
      return [s[0] - this.ox, s[1] - this.oy, w[0] + w[1]];
    }
    add(depth, fn) { this.parts.push({ d: depth, fn }); }
    cap(a, b, r, c, bias) {
      const A = this.S(a), B = this.S(b);
      const m = this.mask;
      this.add((A[2] + B[2]) * 0.5 + (bias || 0), () => m.capsule(A[0], A[1], B[0], B[1], r, c[0], c[1], c[2], -1));
    }
    ell(p, rx, ry, c, bias) {
      const A = this.S(p);
      const m = this.mask;
      this.add(A[2] + (bias || 0), () => m.ellipse(A[0], A[1], rx, ry, c[0], c[1], c[2], -1));
    }
    poly(pts, color, bias) {
      const S = pts.map((q) => this.S(q));
      let d = 0;
      for (const q of S) d += q[2];
      d /= S.length;
      const m = this.mask;
      this.add(d + (bias || 0), () => m.poly(S.map((q) => [q[0], q[1]]), color));
    }
    disc3(center, normal, radius, c, rimC, bias) {
      // 3D 圆盘（盾牌）：在法线垂直平面上采样 18 点
      let u = v3.cross(normal, [0, 0, 1]);
      if (v3.len(u) < 0.2) u = v3.cross(normal, [1, 0, 0]);
      u = v3.norm(u);
      const v = v3.norm(v3.cross(normal, u));
      const pts = [];
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * Math.PI * 2;
        pts.push(v3.add(center, v3.add(v3.mul(u, Math.cos(a) * radius), v3.mul(v, Math.sin(a) * radius))));
      }
      const S = pts.map((q) => this.S(q));
      const C = this.S(center);
      const m = this.mask;
      const facing = v3.dot(toWorldDir(this.actor, normal), [0.5, 0.5, 0.7]);
      this.add(C[2] + (bias || 0), () => {
        m.poly(S.map((q) => [q[0], q[1]]), rimC);
        const inner = S.map((q) => [C[0] + (q[0] - C[0]) * 0.72, C[1] + (q[1] - C[1]) * 0.72]);
        m.poly(inner, facing > 0 ? c[0] : c[2]);
        m.ellipse(C[0], C[1], 1.2, 1.2, P.iron[1], P.iron[1], P.iron[0], -1);
      });
    }
    end() {
      this.parts.sort((a, b) => a.d - b.d);
      for (const p of this.parts) p.fn();
      this.mask.outline(K);
    }
  }
  function toWorldDir(a, v) {
    const c = Math.cos(a.face), s = Math.sin(a.face);
    return [v[0] * c - v[1] * s, v[0] * s + v[1] * c, v[2]];
  }

  // 武器绘制：长刃 / 匕首 / 巨锤 / 钉锤
  function paintWeapon(pt, J, R, wpn, which) {
    const s = R.s;
    const grip = which === 'L' ? J.hL : J.hR;
    const d = which === 'L' ? J.lDir : J.wDir;
    const kind = which === 'L' ? wpn.offKind : wpn.kind;
    if (!kind) return null;
    if (kind === 'shield') {
      const c = v3.add(grip, v3.mul(d, 1.2 * s));
      pt.disc3(c, d, (wpn.shieldR || 4.6) * s, P.wood, P.iron[2], 0.6);
      return null;
    }
    if (kind === 'sword' || kind === 'dagger') {
      const len = (kind === 'sword' ? wpn.len || 17 : wpn.offLen || wpn.len || 9) * s;
      const pommel = v3.add(grip, v3.mul(d, -2.2 * s));
      const guard = v3.add(grip, v3.mul(d, 1.6 * s));
      const tip = v3.add(grip, v3.mul(d, len));
      let side = v3.cross(d, [0, 0, 1]);
      if (v3.len(side) < 0.2) side = [0, 1, 0];
      side = v3.mul(v3.norm(side), (kind === 'sword' ? 2.0 : 1.4) * s);
      pt.cap(pommel, grip, 0.9 * s, P.wood, 0.3);
      pt.cap(v3.add(guard, side), v3.sub(guard, side), 0.8 * s, P.gold, 0.4);
      const mid = v3.add(guard, v3.mul(d, len * 0.55));
      pt.cap(guard, mid, (kind === 'sword' ? 1.15 : 0.95) * s, P.blade, 0.5);
      pt.cap(mid, tip, (kind === 'sword' ? 0.85 : 0.6) * s, P.blade, 0.5);
      return { base: guard, tip };
    }
    if (kind === 'hammer' || kind === 'mace') {
      const len = (wpn.len || 22) * s;
      const butt = v3.add(grip, v3.mul(d, -(kind === 'hammer' ? 5 : 2) * s));
      const head = v3.add(grip, v3.mul(d, len));
      pt.cap(butt, head, (kind === 'hammer' ? 1.0 : 0.9) * s, P.wood, 0.3);
      let side = v3.cross(d, [0, 0, 1]);
      if (v3.len(side) < 0.2) side = v3.cross(d, [1, 0, 0]);
      side = v3.norm(side);
      if (kind === 'hammer') {
        const hw = 4.2 * s;
        pt.cap(v3.add(head, v3.mul(side, hw)), v3.sub(head, v3.mul(side, hw)), 2.9 * s, P.iron, 0.6);
        pt.cap(v3.add(head, v3.mul(side, hw * 0.55)), v3.sub(head, v3.mul(side, hw * 0.55)), 2.0 * s, P.steel, 0.65);
      } else {
        pt.ell(head, 2.8 * s, 2.6 * s, P.iron, 0.6);
        const sp = v3.add(head, v3.mul(side, 3.2 * s));
        const sp2 = v3.sub(head, v3.mul(side, 3.2 * s));
        pt.cap(sp, sp2, 0.6 * s, P.iron, 0.65);
        pt.cap(v3.add(head, [0, 0, 3.2 * s]), v3.add(head, [0, 0, -3.2 * s]), 0.6 * s, P.iron, 0.65);
      }
      return { base: v3.add(grip, v3.mul(d, len * 0.55)), tip: head };
    }
    return null;
  }

  // 人形绘制。dress 决定配色与装束。
  function paintHumanoid(pt, actor, J, R, dress, wpn) {
    const s = R.s;
    const up = (q, dz) => [q[0], q[1], q[2] + dz];
    // 斗篷（Verlet 两条边链之间填充）
    if (dress.cape && actor.cape) {
      const cp = actor.cape;
      for (let i = 0; i < cp.n - 1; i++) {
        const quad = [cp.L[i], cp.R[i], cp.R[i + 1], cp.L[i + 1]].map((w) => worldToLocal(actor, w));
        pt.poly(quad, i >= cp.n - 2 ? dress.cape[2] : dress.cape[0], -1.2);
      }
      const mt = worldToLocal(actor, cp.M);
      const mb = worldToLocal(actor, cp.Mb);
      pt.cap(mt, mb, 0.5 * s, [dress.cape[2], dress.cape[2], dress.cape[2]], -1.1);
    }
    // 腿
    pt.cap(J.hipL, J.kL, 2.3 * s, dress.legs);
    pt.cap(J.kL, J.fL, 2.0 * s, dress.legs);
    pt.ell(up(J.fL, 0.2), 2.4 * s, 1.6 * s, dress.boots, 0.2);
    pt.cap(J.hipR, J.kR, 2.3 * s, dress.legs);
    pt.cap(J.kR, J.fR, 2.0 * s, dress.legs);
    pt.ell(up(J.fR, 0.2), 2.4 * s, 1.6 * s, dress.boots, 0.2);
    // 下摆（短袍 / 战裙）
    const skirtDrop = (dress.skirt || 5) * s;
    const hl = J.hipL, hr = J.hipR;
    const flare = 1.15;
    const cxp = (J.pel[0] + J.chest[0] * 0.15) / 1.15;
    pt.poly([
      up(hl, 1.5 * s), up(hr, 1.5 * s),
      [hr[0] + (hr[0] - cxp) * 0.2, hr[1] * flare + 0.4 * s, hr[2] - skirtDrop],
      [hl[0] + (hl[0] - cxp) * 0.2, hl[1] * flare - 0.4 * s, hl[2] - skirtDrop],
    ], dress.skirtCol || dress.torso[0], 0.05);
    // 躯干
    pt.cap(J.pel, J.chest, 3.4 * s, dress.torso, 0.1);
    pt.cap(J.sL, J.sR, 2.0 * s, dress.torso, 0.15);
    if (dress.belt) pt.cap(up(J.hipL, 1.6 * s), up(J.hipR, 1.6 * s), 1.0 * s, dress.belt, 0.2);
    if (dress.chest) pt.cap(v3.add(J.chest, [0.6 * s, 0, -1.2 * s]), v3.add(J.pel, [0.8 * s, 0, 2.2 * s]), 2.3 * s, dress.chest, 0.25);
    if (dress.pauldron) {
      pt.ell(up(J.sL, 0.6 * s), 2.6 * s, 2.1 * s, dress.pauldron, 0.3);
      pt.ell(up(J.sR, 0.6 * s), 2.6 * s, 2.1 * s, dress.pauldron, 0.3);
    }
    // 手臂
    pt.cap(J.sL, J.eL, 1.7 * s, dress.arms);
    pt.cap(J.eL, J.hL, 1.5 * s, dress.forearm || dress.arms);
    pt.ell(J.hL, 1.5 * s, 1.5 * s, dress.hands, 0.1);
    pt.cap(J.sR, J.eR, 1.7 * s, dress.arms);
    pt.cap(J.eR, J.hR, 1.5 * s, dress.forearm || dress.arms);
    pt.ell(J.hR, 1.5 * s, 1.5 * s, dress.hands, 0.1);
    // 头
    const hy = J.headYaw || 0;
    const fwd = [Math.cos(hy), Math.sin(hy), 0];
    const H = J.head;
    if (dress.head === 'hood') {
      pt.ell(v3.add(H, v3.mul(fwd, -0.9 * s)), 3.7 * s, 3.6 * s, dress.hood, 0.35);
      pt.ell(v3.add(H, v3.add(v3.mul(fwd, 1.5 * s), [0, 0, -0.5 * s])), 2.1 * s, 2.2 * s, dress.face, 0.45);
      pt.cap(v3.add(H, [0, 0, 2.4 * s]), v3.add(H, v3.add(v3.mul(fwd, 1.8 * s), [0, 0, 2.0 * s])), 1.6 * s, dress.hood, 0.5);
    } else {
      pt.ell(H, 3.6 * s, 3.4 * s, dress.helm, 0.35);
      const visor = v3.add(H, v3.add(v3.mul(fwd, 2.6 * s), [0, 0, -0.2 * s]));
      const vs = pt.S(visor);
      const m = pt.mask;
      const front = Math.cos(hy + actor.face - Math.PI / 4) > -0.2;
      pt.add(vs[2] + 0.5, () => {
        if (front) {
          m.rect(vs[0] - 2, vs[1] - 0.5, 4, 1, K);
          m.px(vs[0] - 1, vs[1], dress.eye);
          m.px(vs[0] + 1, vs[1], dress.eye);
        }
      });
      pt.cap(v3.add(H, [0, 0, 3.0 * s]), v3.add(H, v3.add(v3.mul(fwd, -1.2 * s), [0, 0, 4.2 * s])), 0.9 * s, dress.helm, 0.4);
    }
    // 武器
    const right = paintWeapon(pt, J, R, wpn, 'R');
    const left = paintWeapon(pt, J, R, wpn, 'L');
    return { right, left };
  }
  function worldToLocal(a, w) {
    const c = Math.cos(a.face), s = Math.sin(a.face);
    const dx = w[0] - a.x, dy = w[1] - a.y;
    return [dx * c + dy * s, -dx * s + dy * c, w[2] - (a.z || 0)];
  }

  // ---------------------------------------------------------------------------
  // 4. 斗篷（两条 Verlet 边链，顿帧期间仍按真实时间摆动）
  // ---------------------------------------------------------------------------
  class Cape {
    constructor(n, seg, width) {
      this.n = n; this.seg = seg; this.width = width;
      this.L = []; this.R = []; this.pL = []; this.pR = [];
      this.M = [0, 0, 0]; this.Mb = [0, 0, 0];
      this.ready = false;
    }
    step(actor, J, R) {
      const aL = toWorld(actor, v3.add(J.sL, [-1.2 * R.s, 0.4 * R.s, 0.4 * R.s]));
      const aR = toWorld(actor, v3.add(J.sR, [-1.2 * R.s, -0.4 * R.s, 0.4 * R.s]));
      const back = toWorldDir(actor, [-1, 0, 0]);
      if (!this.ready) {
        for (let i = 0; i < this.n; i++) {
          const o = [back[0] * i * 0.6, back[1] * i * 0.6, -i * this.seg];
          this.L[i] = v3.add(aL, o); this.R[i] = v3.add(aR, o);
          this.pL[i] = this.L[i].slice(); this.pR[i] = this.R[i].slice();
        }
        this.ready = true;
      }
      const chains = [[this.L, this.pL, aL], [this.R, this.pR, aR]];
      for (const [C, Pp, anchor] of chains) {
        C[0] = anchor.slice(); Pp[0] = anchor.slice();
        for (let i = 1; i < this.n; i++) {
          const q = C[i], pq = Pp[i];
          const vx = (q[0] - pq[0]) * 0.86, vy = (q[1] - pq[1]) * 0.86, vz = (q[2] - pq[2]) * 0.86;
          Pp[i] = q.slice();
          q[0] += vx + back[0] * 0.05; q[1] += vy + back[1] * 0.05; q[2] += vz - 0.32;
        }
        for (let it = 0; it < 3; it++) {
          for (let i = 1; i < this.n; i++) {
            const a = C[i - 1], b = C[i];
            const d = v3.sub(b, a);
            const l = v3.len(d) || 1e-4;
            const k = (l - this.seg) / l;
            if (i === 1) { b[0] -= d[0] * k; b[1] -= d[1] * k; b[2] -= d[2] * k; }
            else {
              a[0] += d[0] * k * 0.3; a[1] += d[1] * k * 0.3; a[2] += d[2] * k * 0.3;
              b[0] -= d[0] * k * 0.7; b[1] -= d[1] * k * 0.7; b[2] -= d[2] * k * 0.7;
            }
            // 身体碰撞：保持在背后（同步修正上一帧位置，避免注入速度）；地面
            const loc = worldToLocal(actor, b);
            const lim = -1.8 * R.s - i * 0.25;
            if (loc[0] > lim && loc[2] > 2 && !J.rolled) {
              const push = Math.min(loc[0] - lim, 1.5);
              loc[0] -= push;
              const w = toWorld(actor, loc);
              const ddx = w[0] - b[0], ddy = w[1] - b[1];
              b[0] = w[0]; b[1] = w[1];
              Pp[i][0] += ddx; Pp[i][1] += ddy;
            }
            if (b[2] < 0.6) { b[2] = 0.6; Pp[i][2] = 0.6; }
            const maxZ = anchor[2] - i * 1.6;
            if (b[2] > maxZ && !J.rolled) { Pp[i][2] -= b[2] - maxZ; b[2] = maxZ; }
          }
        }
      }
      // 两链间宽度约束（下摆略张开）
      for (let i = 1; i < this.n; i++) {
        const a = this.L[i], b = this.R[i];
        const d = v3.sub(b, a);
        const l = v3.len(d) || 1e-4;
        const want = this.width * (1 + i * 0.12);
        const k = ((l - want) / l) * 0.5;
        a[0] += d[0] * k; a[1] += d[1] * k; a[2] += d[2] * k;
        b[0] -= d[0] * k; b[1] -= d[1] * k; b[2] -= d[2] * k;
      }
      this.M = v3.mul(v3.add(this.L[1], this.R[1]), 0.5);
      this.Mb = v3.mul(v3.add(this.L[this.n - 1], this.R[this.n - 1]), 0.5);
    }
  }

  // ---------------------------------------------------------------------------
  // 5. 场地：程序化像素石板地面（缓存）+ 断柱 + 火盆 + 草丛 + 雾化暗角
  // ---------------------------------------------------------------------------
  const FBW = FW * 2, FBH = FH * 2, FOX = FW / 2, FOY = FH / 2;
  function buildFloor() {
    const fb = new FB(FBW, FBH);
    const T = 12;
    for (let by = 0; by < FBH; by++) {
      for (let bx = 0; bx < FBW; bx++) {
        const sx = bx - FOX, sy = by - FOY;
        const a = sx - CX, b = 2 * (sy - CY);
        const x = (a + b) / 2, y = (b - a) / 2;
        const r = Math.hypot(x, y);
        const ti = Math.floor(x / T), tj = Math.floor(y / T);
        const u = x / T - ti, v = y / T - tj;
        const th = hash2(ti, tj);
        const nz = hash2(sx, sy);
        const moss = vnoise(x * 0.05 + 3.1, y * 0.05 - 1.7) * 0.75 + vnoise(x * 0.14, y * 0.14) * 0.25;
        let c;
        const edge = u < 0.07 || v < 0.07 || u > 0.97 || v > 0.97;
        const tones = [P.g2, P.g3, P.g3, P.g4];
        c = tones[Math.floor(th * 4)];
        if (u + v < 0.5 && bayerPass(sx, sy, 0.35)) c = th > 0.5 ? P.g4 : P.g5;
        if (u + v > 1.55 && bayerPass(sx, sy, 0.45)) c = P.g2;
        if (nz > 0.93) c = P.g1;
        if (nz < 0.04) c = P.g5;
        if (moss > 0.62 && bayerPass(sx, sy, (moss - 0.62) * 4)) c = moss > 0.72 ? P.moss1 : P.moss0;
        if (moss > 0.8 && nz > 0.6) c = P.moss2;
        if (edge) c = (moss > 0.66 && nz > 0.4) ? P.moss0 : P.grout;
        if (th > 0.86 && Math.abs(u - v) < 0.035 && u > 0.2 && u < 0.85) c = P.grout;
        // 场地外：石板碎裂、渐暗
        const fade = clamp((r - ARENA_R - 52) / 48, 0, 1);
        if (fade > 0 && bayerPass(bx, by, fade)) c = fade > 0.7 ? P.fog : P.g0;
        if (fade > 0.95) c = P.fog;
        fb.u32[by * FBW + bx] = c;
      }
    }
    return fb;
  }
  // 屏幕边缘暗角（固定在屏幕上，只压在地面层）
  function buildVignette() {
    const m = new Uint8Array(FW * FH);
    for (let sy = 0; sy < FH; sy++) {
      for (let sx = 0; sx < FW; sx++) {
        const dx = (sx - FW / 2) / (FW / 2), dy = (sy - FH / 2) / (FH / 2);
        const vg = clamp((dx * dx * 0.75 + dy * dy - 0.5) * 1.15, 0, 1);
        m[sy * FW + sx] = vg > 0 && bayerPass(sx, sy, vg * 0.8) ? 1 : 0;
      }
    }
    return m;
  }

  const PROPS = [
    { kind: 'pillar', x: -68, y: -30, h: 34, broken: 0.3 },
    { kind: 'pillar', x: -36, y: -66, h: 22, broken: 0.8 },
    { kind: 'brazier', x: -54, y: -54 },
    { kind: 'brazier', x: 40, y: -64 },
    { kind: 'pillar', x: 66, y: -48, h: 28, broken: 0.5 },
    { kind: 'rubble', x: 18, y: -72 },
    { kind: 'rubble', x: -74, y: 10 },
    { kind: 'rubble', x: 64, y: 30 },
  ];
  function createGrass() {
    const list = [];
    const rng = makeRng(77);
    for (let i = 0; i < 26; i++) {
      const a = rng() * Math.PI * 2, r = 30 + rng() * 34;
      const x = Math.cos(a) * r, y = Math.sin(a) * r;
      if (x + y > 50) continue;
      list.push({ x, y, h: 2 + Math.floor(rng() * 3), ph: rng() * 6.28, cut: 0 });
    }
    return list;
  }

  function drawProp(fb, pr, t, camX, camY) {
    const g = proj([pr.x, pr.y, 0]);
    const x = Math.round(g[0] - camX), y = Math.round(g[1] - camY);
    if (pr.kind === 'pillar') {
      const h = pr.h;
      fb.ditherEllipse(x, y + 1, 9, 4, P.fog, 0.6);
      fb.rect(x - 6, y - h, 12, h, P.g3);
      fb.rect(x - 6, y - h, 4, h, P.g4);
      fb.rect(x + 2, y - h, 4, h, P.g2);
      for (let i = 4; i < h; i += 7) fb.line(x - 6, y - i, x + 5, y - i, P.g1, 1);
      fb.rect(x - 7, y - 4, 14, 4, P.g2);
      // 断口
      const bh = Math.round(4 + pr.broken * 4);
      fb.tri(x - 6, y - h, x + 6, y - h, x + 6, y - h - bh, P.g4);
      fb.line(x - 6, y - h, x + 6, y - h - bh, P.g5, 1);
      fb.line(x - 7, y - h, x - 7, y, K, 1);
      fb.line(x + 6, y - h - bh, x + 6, y, K, 1);
      fb.line(x - 7, y - h, x + 6, y - h - bh, K, 1);
      fb.ditherRect(x - 6, y - h + 6, 3, h - 10, P.moss0, 0.35);
    } else if (pr.kind === 'brazier') {
      const fl = Math.sin(t * 0.31 + pr.x) * 0.5 + Math.sin(t * 0.17) * 0.5;
      fb.ditherEllipse(x, y + 2, 22 + fl * 1.5, 11 + fl * 0.7, P.torchGlow, 0.22);
      fb.ditherEllipse(x, y + 2, 12 + fl, 6, P.torchGlow2, 0.3);
      fb.rect(x - 1, y - 9, 3, 9, P.iron[2]);
      fb.rect(x - 4, y - 12, 9, 3, P.iron[0]);
      fb.line(x - 5, y - 12, x + 5, y - 12, K, 1);
      fb.line(x - 4, y - 9, x + 4, y - 9, K, 1);
      const fh = 6 + Math.round(fl * 2);
      fb.tri(x - 3, y - 12, x + 4, y - 12, x + Math.round(fl), y - 12 - fh, P.torch1);
      fb.tri(x - 1, y - 12, x + 2, y - 12, x + Math.round(fl * 0.5), y - 13 - Math.round(fh * 0.6), P.torch2);
    } else if (pr.kind === 'rubble') {
      fb.ditherEllipse(x, y + 1, 7, 3, P.fog, 0.55);
      fb.rect(x - 5, y - 3, 5, 3, P.g3); fb.rect(x - 4, y - 3, 3, 1, P.g4);
      fb.rect(x + 1, y - 2, 4, 2, P.g2);
      fb.rect(x - 1, y - 5, 3, 2, P.g4);
    }
  }

  function drawGrass(fb, grass, t, camX, camY, wind) {
    for (const gr of grass) {
      const g = proj([gr.x, gr.y, 0]);
      const x = Math.round(g[0] - camX), y = Math.round(g[1] - camY);
      const h = gr.cut > 0 ? 1 : gr.h;
      const sway = Math.round(Math.sin(t * 0.05 + gr.ph) * 0.7 + wind);
      fb.line(x, y, x + sway, y - h, P.moss1, 1);
      fb.line(x - 1, y, x - 1 + sway, y - h + 1, P.moss0, 1);
      fb.line(x + 1, y, x + 1 + sway, y - h, P.moss2, 1);
    }
  }

  // ---------------------------------------------------------------------------
  // 6. 粒子与飘字（对象池、写死上限）
  // ---------------------------------------------------------------------------
  class FX {
    constructor() {
      this.p = [];
      for (let i = 0; i < 160; i++) this.p.push({ on: false });
      this.texts = [];
      for (let i = 0; i < 16; i++) this.texts.push({ on: false });
      this.decals = [];
      this.ti = 0;
    }
    spawn(o) {
      let q = null;
      for (const it of this.p) if (!it.on) { q = it; break; }
      if (!q) return;
      Object.assign(q, { on: true, kind: 'spark', x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, g: 0.18, life: 8, max: 8, c: P.spark, c2: P.spark }, o);
      q.max = q.life;
    }
    sparks(w, dirAng, n, color, speed) {
      for (let i = 0; i < n; i++) {
        const a = dirAng + (hash2(i * 7 + Math.floor(w[0] * 3), Math.floor(w[1] * 5)) - 0.5) * 1.8;
        const sp = speed * (0.6 + hash2(i, Math.floor(w[2] * 7)) * 0.7);
        this.spawn({ kind: 'spark', x: w[0], y: w[1], z: w[2], vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: 0.6 + hash2(i, 3) * 1.4, life: 6 + (i % 4), c: i % 3 === 0 ? P.sparkHot : (color || P.spark) });
      }
    }
    gore(w, dirAng, n, color) {
      for (let i = 0; i < n; i++) {
        const a = dirAng + (hash2(i * 13, Math.floor(w[0] * 7)) - 0.5) * 1.4;
        const sp = 0.7 + hash2(i, 11) * 1.1;
        this.spawn({ kind: 'drop', x: w[0], y: w[1], z: w[2], vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: 0.5 + hash2(i, 5), g: 0.16, life: 26, c: color });
      }
    }
    dust(w, n, spread) {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + hash2(i, Math.floor(w[0])) * 0.8;
        const sp = (spread || 0.5) * (0.6 + hash2(i, 9) * 0.6);
        this.spawn({ kind: 'dust', x: w[0], y: w[1], z: 0.5, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: 0.1, g: 0.0, life: 16 + (i % 5), c: P.dust });
      }
    }
    rocks(w, n) {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + hash2(i, 21) * 0.9;
        const sp = 0.6 + hash2(i, 4) * 0.9;
        this.spawn({ kind: 'rock', x: w[0], y: w[1], z: 0.5, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: 1.4 + hash2(i, 8) * 1.2, g: 0.22, life: 30, c: P.g4 });
      }
    }
    leaf(w) {
      this.spawn({ kind: 'leaf', x: w[0], y: w[1], z: 2, vx: (hash2(w[0], 1) - 0.5) * 0.8, vy: (hash2(w[1], 2) - 0.5) * 0.8, vz: 0.9, g: 0.05, life: 40, c: P.moss2 });
    }
    crack(w, r, ang) {
      this.decals.push({ x: w[0], y: w[1], r, ang, life: 120, max: 120 });
      if (this.decals.length > 6) this.decals.shift();
    }
    text(str, w, color) {
      const t = this.texts[this.ti];
      this.ti = (this.ti + 1) % this.texts.length;
      Object.assign(t, { on: true, str: String(str), x: w[0], y: w[1], z: w[2], life: 30, c: color || P.uiText });
    }
    update(rate) {
      for (const q of this.p) {
        if (!q.on) continue;
        q.life -= rate;
        if (q.life <= 0) { q.on = false; continue; }
        q.x += q.vx * rate; q.y += q.vy * rate; q.z += q.vz * rate;
        q.vz -= q.g * rate;
        if (q.kind === 'dust') { q.vx *= 0.9; q.vy *= 0.9; }
        if (q.kind === 'leaf') { q.vx *= 0.97; q.vy *= 0.97; q.vz = Math.max(q.vz, -0.25); }
        if (q.z < 0) {
          q.z = 0;
          if (q.kind === 'rock') { q.vz *= -0.35; q.vx *= 0.6; q.vy *= 0.6; }
          else if (q.kind === 'drop') { q.vx = q.vy = q.vz = 0; q.g = 0; }
          else if (q.kind === 'spark') { q.life = Math.min(q.life, 2); }
        }
      }
      for (const t of this.texts) {
        if (!t.on) continue;
        t.life -= rate;
        t.z += 0.35 * rate;
        if (t.life <= 0) t.on = false;
      }
      for (let i = this.decals.length - 1; i >= 0; i--) {
        this.decals[i].life -= rate;
        if (this.decals[i].life <= 0) this.decals.splice(i, 1);
      }
    }
    drawDecals(fb, camX, camY) {
      for (const d of this.decals) {
        const a = d.life / d.max;
        for (let k = 0; k < 6; k++) {
          const an = d.ang + k * 1.05 + hash2(k, Math.floor(d.x)) * 0.5;
          const r = d.r * (0.6 + hash2(k, 3) * 0.5);
          const p0 = proj([d.x, d.y, 0]);
          const p1 = proj([d.x + Math.cos(an) * r, d.y + Math.sin(an) * r, 0]);
          const pm = proj([d.x + Math.cos(an + 0.2) * r * 0.55, d.y + Math.sin(an + 0.2) * r * 0.55, 0]);
          if (a > 0.3 || bayerPass(k, Math.floor(d.life), a * 2)) {
            fb.line(p0[0] - camX, p0[1] - camY + 1, pm[0] - camX, pm[1] - camY + 1, P.g5, 1);
            fb.line(p0[0] - camX, p0[1] - camY, pm[0] - camX, pm[1] - camY, K, 1);
            fb.line(pm[0] - camX, pm[1] - camY, p1[0] - camX, p1[1] - camY, P.g0, 1);
          }
        }
      }
    }
    drawGround(fb, camX, camY) {
      for (const q of this.p) {
        if (!q.on || q.kind !== 'drop' || q.z > 0.01) continue;
        const s = proj([q.x, q.y, 0]);
        if (q.life > 6 || bayerPass(Math.round(s[0]), Math.round(s[1]), q.life / 6)) fb.px(s[0] - camX, s[1] - camY, q.c);
      }
    }
    draw(fb, camX, camY) {
      for (const q of this.p) {
        if (!q.on) continue;
        const s = proj([q.x, q.y, q.z]);
        const x = Math.round(s[0] - camX), y = Math.round(s[1] - camY);
        if (q.kind === 'spark') {
          const t = proj([q.x - q.vx * 1.2, q.y - q.vy * 1.2, q.z - q.vz * 1.2]);
          fb.line(t[0] - camX, t[1] - camY, x, y, q.life > q.max * 0.5 ? q.c : P.spark, 1);
        } else if (q.kind === 'drop') {
          if (q.z > 0.01) fb.px(x, y, q.c);
        } else if (q.kind === 'dust') {
          const a = q.life / q.max;
          fb.ditherDisc(x, y, 1.5 + (1 - a) * 2.2, P.dust, a * 0.55);
        } else if (q.kind === 'rock') {
          const sh = proj([q.x, q.y, 0]);
          fb.px(sh[0] - camX, sh[1] - camY, P.g1);
          fb.rect(x - 1, y - 1, 2, 2, K);
          fb.px(x - 1, y - 1, q.c);
        } else if (q.kind === 'leaf') {
          fb.px(x, y, q.c);
          fb.px(x + 1, y, P.moss1);
        }
      }
      for (const t of this.texts) {
        if (!t.on) continue;
        if (t.life < 6 && (Math.floor(t.life) & 1)) continue;
        const s = proj([t.x, t.y, t.z]);
        fb.text(t.str, Math.round(s[0] - camX), Math.round(s[1] - camY), t.c, K, { align: 'center' });
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 7. 敌人：腐蚀守卫（单手钉锤 + 小圆盾）
  // ---------------------------------------------------------------------------
  const WARDEN_WEAPON = { kind: 'mace', len: 13, offKind: 'shield', shieldR: 3.6, twoHanded: false };
  const WARDEN_DRESS = {
    cape: [col('#4a3a2c'), col('#5e4a38'), col('#2e241b')],
    legs: P.pants, boots: P.boot, torso: P.rust, chest: P.rot, arms: P.rust, forearm: P.iron, hands: P.iron,
    pauldron: P.iron, belt: P.wood, skirt: 6.5, skirtCol: P.rot[2], head: 'helm', helm: P.iron, eye: P.eye,
  };
  const W_REST = { pd: 1.4, lean: 0.32, tw: 0.1, hY: 0.6, hP: -0.8, hD: 8.5, wY: 0.5, wP: 0.35, lY: -0.45, lP: -0.45, lD: 7.5, lwY: -0.75, lwP: 0.1, fLf: 2.6, fLr: -3.2, fRf: -2.2, fRr: 3.4 };

  function enemyMoves() {
    const M = {};
    M.sweep = {
      name: '横扫', total: 47, hits: [{ a: 18, b: 22, range: 24, arc: 2.2, dmg: 18, poise: 0, hs: 4, kb: 5 }],
      startup: 18, activeEnd: 22, track: 12,
      keys: compileKeys([
        { t: 0, p: W_REST },
        { t: 12, p: { tw: 0.9, pd: 2.4, hY: 1.7, hP: 0.1, hD: 8, wY: 2.4, wP: 0.4, fLf: 4.5 }, e: 'out' },
        { t: 17, p: { tw: 1.0, wY: 2.55, wP: 0.45, pd: 2.6 }, e: 'io' },
        { t: 21, p: { tw: -0.8, pd: 3, hY: -0.7, hP: -0.2, hD: 9.5, wY: -1.3, wP: -0.15, lean: 0.45 }, e: 'snap', mv: 7 },
        { t: 28, p: { tw: -1.0, hY: -1.1, wY: -1.9, wP: -0.4 }, e: 'out', mv: 9 },
        { t: 47, p: W_REST, e: 'io', mv: 9 },
      ], W_REST),
    };
    M.combo = {
      name: '两连击', total: 70,
      hits: [{ a: 16, b: 19, range: 22, arc: 1.9, dmg: 14, poise: 0, hs: 3, kb: 3 }, { a: 41, b: 44, range: 24, arc: 1.6, dmg: 16, poise: 0, hs: 4, kb: 6, glint: true }],
      startup: 16, activeEnd: 44, track: 10, track2: [24, 34],
      keys: compileKeys([
        { t: 0, p: W_REST },
        { t: 11, p: { tw: -0.7, pd: 2.2, hY: -0.4, hP: 0.6, hD: 7, wY: -1.3, wP: 1.0, fLf: 4 }, e: 'out' },
        { t: 18, p: { tw: 0.7, pd: 2.8, hY: 1.0, hP: -0.5, hD: 9.5, wY: 1.7, wP: -0.5, lean: 0.45 }, e: 'snap', mv: 6 },
        { t: 24, p: { tw: 0.8, hY: 1.2, wY: 2.0, wP: -0.6 }, e: 'out', mv: 7 },
        { t: 34, p: { tw: 0.3, pd: 2.4, hY: 0.4, hP: 0.9, hD: 6.5, wY: 0.3, wP: 1.35, lean: 0.15, fRf: 2.0 }, e: 'io', mv: 7 },
        { t: 39, p: { wP: 1.45, hP: 1.0 }, e: 'io' },
        { t: 42, p: { tw: -0.1, pd: 3.6, hY: 0.1, hP: -0.9, hD: 10, wY: 0.05, wP: -1.05, lean: 0.55 }, e: 'slam', mv: 13 },
        { t: 50, p: { pd: 3.2, wP: -1.15 }, e: 'out', mv: 14 },
        { t: 70, p: W_REST, e: 'io', mv: 14 },
      ], W_REST),
    };
    M.delayed = {
      name: '延迟下砸', total: 68, hits: [{ a: 33, b: 37, range: 25, arc: 1.3, dmg: 26, poise: 0, hs: 5, kb: 8, glint: true }],
      startup: 33, activeEnd: 37, track: 22,
      keys: compileKeys([
        { t: 0, p: W_REST },
        { t: 14, p: { tw: 0.25, pd: 0.4, lean: -0.1, hY: 0.3, hP: 1.25, hD: 7.5, wY: 0.2, wP: 1.9, lY: -0.6, lP: 0.2, fLf: 3 }, e: 'out' },
        { t: 30, p: { lean: -0.16, hP: 1.32, wP: 2.05, pd: 0.2 }, e: 'io' },
        { t: 34, p: { tw: -0.05, pd: 3.8, lean: 0.6, hY: 0.1, hP: -0.9, hD: 10, wY: 0.05, wP: -1.1, lY: -0.4, lP: -0.8 }, e: 'slam', mv: 10 },
        { t: 44, p: { pd: 3.4, wP: -1.2 }, e: 'out', mv: 11 },
        { t: 68, p: W_REST, e: 'io', mv: 11 },
      ], W_REST),
    };
    M.red = {
      name: '红光突进', total: 70, unblockable: true,
      hits: [{ a: 26, b: 34, range: 22, arc: 1.5, dmg: 35, poise: 0, hs: 6, kb: 14 }],
      startup: 26, activeEnd: 34, track: 18,
      keys: compileKeys([
        { t: 0, p: W_REST },
        { t: 18, p: { tw: 1.1, pd: 3.4, lean: 0.55, hY: 2.0, hP: -0.2, hD: 7.5, wY: 2.8, wP: 0.1, lY: 0.4, lP: -0.3, fLf: 5, fRf: -4.5 }, e: 'out' },
        { t: 25, p: { tw: 1.2, pd: 3.6, wY: 2.95 }, e: 'io' },
        { t: 30, p: { tw: -0.5, pd: 2.8, lean: 0.7, hY: 0.1, hP: -0.1, hD: 10.5, wY: 0.0, wP: -0.1, fLf: 6, fRf: -3 }, e: 'snap', mv: 46 },
        { t: 36, p: { tw: -0.7, hY: -0.4, wY: -0.6, wP: -0.3 }, e: 'out', mv: 56 },
        { t: 70, p: W_REST, e: 'io', mv: 58 },
      ], W_REST),
    };
    for (const k in M) { M[k].id = k; M[k].isEnemy = true; }
    return M;
  }

  const POSE_STAGGER = compileKeys([
    { t: 0, p: { pd: 3.5, lean: -0.35, tw: -0.4, hY: 1.4, hP: -0.6, hD: 9, wY: 1.6, wP: -1.0, lY: -1.2, lP: -0.4, fLf: -1, fRf: -3.5 } },
  ], W_REST);

  // ---------------------------------------------------------------------------
  // 8. 角色
  // ---------------------------------------------------------------------------
  class Actor {
    constructor(opt) {
      Object.assign(this, {
        x: 0, y: 0, z: 0, face: 0, vx: 0, vy: 0, kbx: 0, kby: 0,
        hp: 100, maxHp: 100, ghostHp: 100, stamina: 100, maxStamina: 100, focus: 0, maxFocus: 100,
        poise: 60, maxPoise: 60, poiseRegenT: 0, spendT: 999, exhausted: false,
        state: 'idle', stateT: 0, move: null, moveT: 0, moveFace: 0, hitDone: [],
        charge: 0, charging: false, chargeHeld: 0, guardT: 0, guardHeld: false, guardMin: 0,
        iframe: false, hyper: false, flashT: 0, flashCol: P.W, rimT: 0, walkPh: 0, speed: 0,
        lastMv: 0, comboStep: 0, combo: null, staggerT: 0, alive: true, deathT: 0,
      }, opt);
      this.pose = Object.assign({}, P0);
      this.target = Object.assign({}, P0);
      this.blendFrom = Object.assign({}, P0);
      this.blendT = 1; this.blendDur = 5;
      this.trail = [];
      this.trailL = [];
      this.painter = new ActorPainter(opt.mw || 84, opt.mh || 76);
      this.rig = makeRig(opt.scale || 1);
      this.cape = opt.dress && opt.dress.cape ? new Cape(5, 3.4 * (opt.scale || 1), 6.6 * (opt.scale || 1)) : null;
      this.J = null;
    }
    startBlend(dur) {
      this.blendFrom = Object.assign({}, this.pose);
      this.blendT = 0;
      this.blendDur = dur || 5;
    }
  }

  // ---------------------------------------------------------------------------
  // 9. 世界：战斗模拟 + 打击感导演
  // ---------------------------------------------------------------------------
  class World {
    constructor(weaponDef, opts) {
      this.W = weaponDef;
      this.opts = opts || {};
      this.fb = new FB(FW, FH);
      this.floor = buildFloor();
      this.vignette = buildVignette();
      this.fx = new FX();
      this.audio = new PixelAudio();
      this.audio.setMuted(true);
      this.enemyMoves = enemyMoves();
      this.hitfeel = true;
      this.showBoxes = false;
      this.reset();
    }

    reset() {
      const W = this.W;
      this.frame = 0;
      this.hitstop = 0;
      this.hsRing = new Uint8Array(60);
      this.trauma = 0; this.camX = 0; this.camY = 0; this.kickX = 0; this.kickY = 0; this.followX = undefined;
      this.buffer = [];
      this.input = { mx: 0, my: 0, guard: false, heavy: false };
      this.events = [];
      this.rng = makeRng(20240418);
      this.enemySeq = 0;
      this.log = [];
      this.stats = { parry: 0, block: 0, dodge: 0, hits: 0, breaks: 0, maxHs1s: 0 };
      this.player = new Actor({
        x: -18, y: 14, face: -0.6, dress: W.dress, scale: 1, mw: 92, mh: 84,
        maxStamina: 100, stamina: 100, hp: 120, maxHp: 120, ghostHp: 120,
      });
      this.player.isPlayer = true;
      this.enemy = new Actor({
        x: 18, y: -14, face: Math.PI - 0.6, dress: WARDEN_DRESS, scale: 1.16, mw: 104, mh: 96,
        hp: 320, maxHp: 320, ghostHp: 320, poise: 60, maxPoise: 60,
      });
      this.enemy.cool = 50;
      this.fx = new FX();
      this.ghosts = [];
      this.grass = createGrass();
      this.pilot = { phase: 0, plan: null, parryCount: 0, comboWant: 0, cycle: 0, lastEnemyMoveKey: null };
      this.lastHitInfo = null;
    }

    say(msg) {
      this.log.unshift({ f: this.frame, msg });
      if (this.log.length > 8) this.log.pop();
    }

    // ---------- 输入 ----------
    press(act) {
      if (act === 'guardDown') { this.input.guard = true; }
      if (act === 'guardUp') { this.input.guard = false; return; }
      if (act === 'heavyDown') this.input.heavy = true;
      if (act === 'heavyUp') { this.input.heavy = false; return; }
      this.buffer.push({ act, f: this.frame });
      if (this.buffer.length > 6) this.buffer.shift();
    }
    takeBuffered(accept) {
      const win = this.W.bufferFrames || 10;
      while (this.buffer.length && this.frame - this.buffer[0].f > win) this.buffer.shift();
      for (let i = 0; i < this.buffer.length; i++) {
        if (accept(this.buffer[i].act)) return this.buffer.splice(i, 1)[0].act;
      }
      return null;
    }

    // ---------- 打击感：顿帧预算 ----------
    hsUsed() { let s = 0; for (let i = 0; i < 60; i++) s += this.hsRing[i]; return s; }
    requestHitstop(f) {
      if (!this.hitfeel) return 0;
      const g = Math.max(0, Math.min(f, 18 - this.hsUsed()));
      this.hitstop = Math.max(this.hitstop, g);
      return g;
    }
    addTrauma(t, dx, dy) {
      if (!this.hitfeel) return;
      this.trauma = Math.min(1, this.trauma + t);
      this.kickX += (dx || 0) * t * 2.2;
      this.kickY += (dy || 0) * t * 1.6;
    }

    // ---------- 主循环 ----------
    step() {
      this.frame++;
      const ring = this.frame % 60;
      if (this.opts.autoPilot) this.runPilot();
      const frozen = this.hitstop > 0;
      this.hsRing[ring] = frozen ? 1 : 0;
      const used = this.hsUsed();
      if (used > this.stats.maxHs1s) this.stats.maxHs1s = used;
      // 真实时间通道：闪白、相机、斗篷、粒子、飘字
      for (const a of [this.player, this.enemy]) {
        if (a.flashT > 0) a.flashT--;
        if (a.rimT > 0) a.rimT--;
      }
      this.updateCamera();
      if (frozen) {
        this.hitstop--;
        if (this.hitstop === 0) this.releaseKnockback();
        this.fx.update(0.25);
        for (const a of [this.player, this.enemy]) this.poseAndCape(a, true);
        return;
      }
      this.updatePlayer(this.player);
      this.updateEnemy(this.enemy);
      this.integrate(this.player);
      this.integrate(this.enemy);
      this.separate();
      this.resolveHits(this.player, this.enemy);
      this.resolveHits(this.enemy, this.player);
      for (const a of [this.player, this.enemy]) this.poseAndCape(a, false);
      this.fx.update(1);
      for (const g of this.grass) if (g.cut > 0) g.cut--;
      // HP 残影条
      for (const a of [this.player, this.enemy]) {
        if (a.ghostHp > a.hp) a.ghostHp = Math.max(a.hp, a.ghostHp - (a.ghostDelay > 0 ? 0 : 1.2));
        if (a.ghostDelay > 0) a.ghostDelay--;
      }
    }

    updateCamera() {
      // 跟随：双方中点（偏向玩家），平滑插值
      const p = this.player, e = this.enemy;
      const k = e.alive ? 0.42 : 0;
      const wx = lerp(p.x, e.x, k), wy = lerp(p.y, e.y, k);
      const tx = clamp(wx - wy, -FW / 2 + 20, FW / 2 - 20), ty = clamp((wx + wy) * 0.5 - 4, -FH / 2 + 20, FH / 2 - 20);
      if (this.followX === undefined) { this.followX = tx; this.followY = ty; }
      this.followX += (tx - this.followX) * 0.06;
      this.followY += (ty - this.followY) * 0.06;
      let sx = 0, sy = 0;
      if (this.trauma > 0.001 || Math.abs(this.kickX) > 0.05 || Math.abs(this.kickY) > 0.05) {
        const t = this.frame, q = this.trauma * this.trauma;
        sx = Math.sin(t * 1.7) * 3 * q + this.kickX;
        sy = Math.cos(t * 2.3) * 2.2 * q + this.kickY;
        this.trauma = Math.max(0, this.trauma - 0.05);
        this.kickX *= 0.7; this.kickY *= 0.7;
      } else {
        this.kickX = 0; this.kickY = 0; this.trauma = 0;
      }
      this.shakeX = Math.round(sx); this.shakeY = Math.round(sy);
      this.camX = Math.round(this.followX) + this.shakeX;
      this.camY = Math.round(this.followY) + this.shakeY;
    }

    // ---------- 体力 ----------
    spend(a, cost) {
      a.stamina = Math.max(0, a.stamina - cost);
      a.spendT = 0;
      if (a.stamina <= 0) a.exhausted = true;
    }
    regen(a) {
      a.spendT++;
      const busy = a.state === 'attack' || a.state === 'dodge';
      const delay = a.exhausted ? 72 : 36;
      if (!busy && a.spendT > delay) {
        a.stamina = Math.min(a.maxStamina, a.stamina + (45 / 60) * (a.state === 'guard' ? 0.4 : 1));
        if (a.stamina > 30) a.exhausted = false;
      }
    }

    // ---------- 玩家 ----------
    canAct(a) { return a.state === 'idle' || a.state === 'move'; }

    startMove(a, def, opts) {
      a.state = 'attack';
      a.move = def; a.moveT = 0; a.hitDone = [];
      a.moveSerial = (a.moveSerial || 0) + 1;
      a.moveFace = a.face;
      a.charge = 0; a.chargeHeld = 0; a.charging = !!def.chargeAt;
      a.lastMv = 0; a.z = 0;
      if (a.pose.spin > Math.PI) a.pose.spin -= Math.PI * 2;
      a.trail.length = 0; a.trailL.length = 0;
      a.startBlend(def.blendIn || 4);
      if (def.cost) this.spend(a, def.cost);
      if (def.focus) a.focus = Math.max(0, a.focus - def.focus);
      if (opts && opts.combo !== undefined) a.comboStep = opts.combo;
      if (a.isPlayer) this.whoosh(def);
      if (def.onStart) def.onStart(this, a);
    }

    whoosh(def) {
      if (!this.hitfeel || !def.whooshAt) return;
      this.pendingWhoosh = { t: def.whooshAt, tier: def.tier || 'medium' };
    }

    updatePlayer(a) {
      const W = this.W;
      this.regen(a);
      a.stateT++;
      if (a.state === 'hitstun' || a.state === 'guardbreak' || a.state === 'parryWhiff') {
        if (a.stateT >= a.stateDur) { a.state = 'idle'; a.stateT = 0; a.startBlend(6); }
        return;
      }
      if (a.state === 'dodge') return this.updateDodge(a);
      if (a.state === 'attack') return this.updateAttack(a, true);
      if (a.state === 'guard') {
        a.guardT++;
        if (!this.input.guard && a.guardT >= a.guardMin) {
          a.state = 'idle'; a.stateT = 0; a.startBlend(5);
        }
        this.faceTarget(a, this.enemy, 0.15);
        return;
      }
      // 可行动：吃缓冲
      const act = this.takeBuffered((k) => {
        if (k === 'dodge') return a.stamina > 0 && !a.exhausted;
        if (k === 'rune') return a.focus >= W.moves.rune.focus;
        return a.stamina > 0;
      });
      if (act && this.doAction(a, act)) return;
      if (this.input.guard) { this.enterGuard(a); return; }
      // 移动
      const mx = this.input.mx, my = this.input.my;
      const ml = Math.hypot(mx, my);
      if (ml > 0.1) {
        const wx = (mx / ml - my / ml) * Math.SQRT1_2, wy = (-mx / ml - my / ml) * Math.SQRT1_2;
        const sp = W.walkSpeed;
        a.vx = wx * sp; a.vy = wy * sp;
        a.state = 'move';
        a.moveDirAng = Math.atan2(wy, wx);
      } else {
        a.vx *= 0.6; a.vy *= 0.6;
        if (a.state === 'move' && Math.hypot(a.vx, a.vy) < 0.05) a.state = 'idle';
      }
      const d = Math.hypot(this.enemy.x - a.x, this.enemy.y - a.y);
      if (d < 110 && this.enemy.alive) this.faceTarget(a, this.enemy, 0.2);
      else if (ml > 0.1) a.face += angDiff(a.moveDirAng, a.face) * 0.25;
    }

    doAction(a, act) {
      const W = this.W;
      if (act === 'light') {
        this.startMove(a, W.moves[W.combo[0]], { combo: 0 });
        this.faceTarget(a, this.enemy, 1);
        a.moveFace = a.face;
        return true;
      }
      if (act === 'heavyDown') {
        this.startMove(a, W.moves.charged);
        this.faceTarget(a, this.enemy, 1);
        a.moveFace = a.face;
        return true;
      }
      if (act === 'rune' && a.focus >= W.moves.rune.focus) {
        this.startMove(a, W.moves.rune);
        this.faceTarget(a, this.enemy, 1);
        a.moveFace = a.face;
        this.say('符文技：' + W.moves.rune.name);
        return true;
      }
      if (act === 'dodge') { this.startDodge(a); return true; }
      if (act === 'guardDown') { this.enterGuard(a); return true; }
      return false;
    }

    enterGuard(a) {
      if (a.state === 'guard') return;
      a.state = 'guard'; a.stateT = 0; a.guardT = 0;
      a.guardMin = this.W.parryWindow + this.W.parryWhiff;
      a.parried = false; a.blockedOnce = false;
      a.startBlend(3);
    }

    startDodge(a) {
      const W = this.W, D = W.dodge;
      this.spend(a, D.stamina);
      const mx = this.input.mx, my = this.input.my;
      let ang;
      if (Math.hypot(mx, my) > 0.1) {
        const l = Math.hypot(mx, my);
        ang = Math.atan2((-mx / l - my / l), (mx / l - my / l));
      } else {
        ang = Math.atan2(a.y - this.enemy.y, a.x - this.enemy.x);
      }
      if (this.opts.autoPilot && this.pilot.dodgeAng !== undefined) ang = this.pilot.dodgeAng;
      a.state = 'dodge'; a.stateT = 0; a.dodgeAng = ang; a.lastMv = 0;
      a.dodgeFaceFrom = a.face;
      a.face = ang;
      a.move = D; a.moveT = 0; a.hitDone = [];
      a.startBlend(2);
      this.stats.dodge++;
      if (this.hitfeel) this.audio._noise(900, 0.8, 0.12, 0.12);
      this.fx.dust([a.x, a.y, 0], 3, 0.4);
    }

    updateDodge(a) {
      const D = this.W.dodge;
      a.moveT++;
      const t = a.moveT;
      a.iframe = t >= D.iframes[0] && t <= D.iframes[1];
      const mv = samplePose(D.keys, t, a.target);
      const dm = mv - a.lastMv;
      a.lastMv = mv;
      a.x += Math.cos(a.dodgeAng) * dm;
      a.y += Math.sin(a.dodgeAng) * dm;
      // 重档肩撞
      if (D.barge && t >= D.barge.a && t <= D.barge.b && !a.hitDone[9]) {
        const e = this.enemy;
        const dd = Math.hypot(e.x - a.x, e.y - a.y);
        if (dd < 15 && e.alive) {
          a.hitDone[9] = true;
          this.hitEnemy(a, e, { dmg: 6, poise: D.barge.poise, hs: 4, kb: 6, tier: 'medium', barge: true }, [e.x, e.y, 14]);
        }
      }
      if (D.dustAt && D.dustAt.indexOf(t) >= 0) this.fx.dust([a.x, a.y, 0], 4, 0.5);
      // 后段可行动（缓冲）
      if (t >= D.actFrom) {
        const act = this.takeBuffered((k) => k === 'light' || k === 'heavyDown' || (k === 'dodge' && a.stamina > 0 && !a.exhausted));
        if (act) {
          a.iframe = false;
          if (a.pose.roll > Math.PI) a.pose.roll -= Math.PI * 2;
          a.face = a.dodgeFaceFrom;
          this.faceTarget(a, this.enemy, 1);
          if (act === 'light' && this.W.moves.dodgeAttack) { this.startMove(a, this.W.moves.dodgeAttack); a.moveFace = a.face; return; }
          this.doAction(a, act);
          return;
        }
      }
      if (t >= D.total) {
        a.iframe = false;
        a.state = 'idle'; a.stateT = 0; a.move = null;
        if (a.pose.roll > Math.PI) a.pose.roll -= Math.PI * 2;
        a.startBlend(6);
      }
    }

    updateAttack(a, isPlayer) {
      const m = a.move;
      // 蓄力：在 chargeAt 帧停住，按住期间累积
      if (isPlayer && a.charging && a.moveT >= m.chargeAt) {
        if (this.input.heavy && a.chargeHeld < m.chargeMax) {
          a.chargeHeld++;
          const lv = a.chargeHeld / m.chargeMax;
          if (a.chargeHeld === Math.floor(m.chargeMax * 0.5) || a.chargeHeld === m.chargeMax) {
            if (this.hitfeel) this.audio.playCharge(a.chargeHeld === m.chargeMax ? 3 : 2);
            a.rimT = 3;
          }
          a.charge = lv;
          this.faceTarget(a, this.enemy, 0.06);
          a.moveFace = a.face;
          return;
        }
        a.charging = false;
      }
      if (isPlayer && a.charging && a.moveT < m.chargeAt && !this.input.heavy) {
        // 提前松开：直接以最低蓄力出招
        a.charging = false;
      }
      a.moveT++;
      const t = a.moveT;
      // 起手前半段允许转向
      if (t < (m.track || m.startup * 0.5)) {
        const tgt = isPlayer ? this.enemy : this.player;
        this.faceTarget(a, tgt, isPlayer ? 0.105 : 0.08);
        a.moveFace = a.face;
      } else if (m.track2 && t >= m.track2[0] && t < m.track2[1]) {
        this.faceTarget(a, isPlayer ? this.enemy : this.player, 0.08);
        a.moveFace = a.face;
      } else {
        a.face = a.moveFace;
      }
      a.hyper = !!(m.hyper && t >= m.hyper[0] && t <= m.hyper[1]);
      a.iframe = !!(m.iframes && t >= m.iframes[0] && t <= m.iframes[1]);
      if (isPlayer && this.pendingWhoosh && t === this.pendingWhoosh.t) {
        const tier = this.pendingWhoosh.tier;
        this.audio._noise(tier === 'heavy' ? 500 : tier === 'light' ? 2200 : 1300, 1.2, tier === 'heavy' ? 0.2 : 0.1, tier === 'heavy' ? 0.22 : 0.14);
        this.pendingWhoosh = null;
      }
      if (m.onFrame) m.onFrame(this, a, t);
      // 根运动
      const mv = samplePose(m.keys, t, a.target);
      const dm = mv - a.lastMv;
      a.lastMv = mv;
      const tgt = isPlayer ? this.enemy : this.player;
      const gap = Math.hypot(tgt.x - a.x, tgt.y - a.y);
      const allow = dm > 0 && gap < (m.stopGap || 20) ? 0 : dm;
      a.x += Math.cos(a.face) * allow;
      a.y += Math.sin(a.face) * allow;
      if (m.stepDust && m.stepDust.indexOf(t) >= 0) this.fx.dust([a.x + Math.cos(a.face) * 3, a.y + Math.sin(a.face) * 3, 0], 3, 0.35);
      if (!isPlayer) {
        if (t >= m.total) { a.state = 'idle'; a.stateT = 0; a.move = null; a.hyper = false; a.startBlend(8); }
        return;
      }
      // 连招 / 取消窗口
      if (m.next && t >= m.chainFrom) {
        const act = this.takeBuffered((k) => k === 'light' && a.stamina > 0);
        if (act) {
          this.startMove(a, this.W.moves[m.next], { combo: a.comboStep + 1 });
          return;
        }
      }
      if (m.cancelFrom && t >= m.cancelFrom) {
        const act = this.takeBuffered((k) => (k === 'dodge' && a.stamina > 0 && !a.exhausted) || (k === 'rune' && a.focus >= this.W.moves.rune.focus));
        if (act) { a.state = 'idle'; this.doAction(a, act); return; }
      }
      if (t >= m.total) {
        a.state = 'idle'; a.stateT = 0; a.move = null; a.hyper = false; a.iframe = false; a.z = 0;
        if (a.pose.spin > Math.PI) a.pose.spin -= Math.PI * 2;
        a.startBlend(6);
      }
    }

    faceTarget(a, tgt, rate) {
      if (!tgt || !tgt.alive) return;
      const want = Math.atan2(tgt.y - a.y, tgt.x - a.x);
      const d = angDiff(want, a.face);
      a.face += clamp(d, -rate, rate) === d ? d : Math.sign(d) * rate;
      if (rate >= 1) a.face = want;
    }

    // ---------- 敌人 ----------
    updateEnemy(e) {
      this.regen(e);
      e.stateT++;
      if (!e.alive) {
        e.deathT++;
        if (e.deathT > 130) this.respawnEnemy();
        return;
      }
      if (e.state === 'stagger' || e.state === 'flinch') {
        if (e.stateT >= e.stateDur) {
          e.state = 'idle'; e.stateT = 0; e.cool = 26; e.startBlend(8);
          if (e.poise <= 0) e.poise = e.maxPoise;
        }
        return;
      }
      e.poiseRegenT++;
      if (e.poiseRegenT > 180) e.poise = Math.min(e.maxPoise, e.poise + 1);
      if (e.state === 'attack') {
        const m = e.move;
        // 红光提示
        if (m.unblockable && e.moveT < m.startup && e.moveT % 8 < 4) e.rimT = 2;
        this.updateAttack(e, false);
        return;
      }
      const p = this.player;
      const dx = p.x - e.x, dy = p.y - e.y;
      const d = Math.hypot(dx, dy);
      this.faceTarget(e, p, 0.09);
      if (this.opts.enemyPassive) { e.vx = 0; e.vy = 0; e.state = 'idle'; return; }
      e.cool--;
      if (d > 29) {
        const sp = 0.62;
        const side = (e.x - e.y) - (p.x - p.y) >= 0 ? 1 : -1;
        const tx = p.x + side * 26 * Math.SQRT1_2 - e.x, ty = p.y - side * 26 * Math.SQRT1_2 - e.y;
        const tl = Math.hypot(tx, ty) || 1;
        e.vx = (tx / tl) * sp - e.x * 0.008; e.vy = (ty / tl) * sp - e.y * 0.008;
        e.state = 'move';
      } else {
        const side = Math.sin(this.frame * 0.02) > 0 ? 1 : -1;
        e.vx = (-dy / d) * 0.18 * side; e.vy = (dx / d) * 0.18 * side;
        e.state = d < 21 ? 'move' : 'idle';
        if (d < 20) { e.vx -= (dx / d) * 0.4; e.vy -= (dy / d) * 0.4; }
      }
      if (e.cool <= 0 && d < 35) {
        const seq = this.opts.enemySeq || ['sweep', 'combo', 'delayed', 'red', 'combo', 'sweep', 'red', 'delayed'];
        const key = seq[this.enemySeq % seq.length];
        this.enemySeq++;
        this.startMove(e, this.enemyMoves[key]);
        e.cool = 40 + Math.floor(this.rng() * 30);
      }
    }

    respawnEnemy() {
      const e = this.enemy;
      Object.assign(e, { hp: e.maxHp, ghostHp: e.maxHp, poise: e.maxPoise, alive: true, deathT: 0, state: 'idle', stateT: 0, cool: 60 });
      const ang = Math.atan2(-this.player.y, -this.player.x);
      e.x = clamp(Math.cos(ang) * 30, -50, 50); e.y = clamp(Math.sin(ang) * 30, -50, 50);
      e.face = Math.atan2(this.player.y - e.y, this.player.x - e.x);
      e.startBlend(1);
      this.say('腐蚀守卫重新站了起来');
    }

    integrate(a) {
      if (a.state === 'move' || a.state === 'idle') {
        a.x += a.vx; a.y += a.vy;
        a.speed = Math.hypot(a.vx, a.vy);
        if (a.state === 'idle' && !a.isPlayer) { a.vx *= 0.7; a.vy *= 0.7; }
      } else {
        a.speed = 0;
      }
      a.x += a.kbx; a.y += a.kby;
      a.kbx *= 0.72; a.kby *= 0.72;
      const r = Math.hypot(a.x, a.y);
      if (r > ARENA_R) { a.x *= ARENA_R / r; a.y *= ARENA_R / r; }
    }

    separate() {
      const a = this.player, b = this.enemy;
      if (!b.alive) return;
      const dx = b.x - a.x, dy = b.y - a.y;
      const d = Math.hypot(dx, dy) || 1e-3;
      const min = 21;
      if (d < min && !(a.state === 'dodge' && a.iframe)) {
        const push = (min - d) * 0.5;
        a.x -= (dx / d) * push; a.y -= (dy / d) * push;
        b.x += (dx / d) * push; b.y += (dy / d) * push;
      }
    }

    // ---------- 命中 ----------
    resolveHits(att, def) {
      if (att.state !== 'attack' || !att.move || !def.alive) return;
      const m = att.move;
      const t = att.moveT;
      for (let i = 0; i < m.hits.length; i++) {
        const h = m.hits[i];
        if (att.hitDone[i] || t < h.a || t > h.b) continue;
        const dx = def.x - att.x, dy = def.y - att.y;
        const d = Math.hypot(dx, dy);
        const ang = Math.atan2(dy, dx);
        const inArc = Math.abs(angDiff(ang, att.face)) <= (h.arc || 1.6) / 2 || d < 7;
        if ((d <= h.range + 5 && inArc) || (h.radius && d <= h.radius)) {
          att.hitDone[i] = true;
          const tip = att.tipWorld || [def.x, def.y, 16];
          const contact = [lerp(def.x, tip[0], 0.35), lerp(def.y, tip[1], 0.35), clamp(tip[2], 8, 24)];
          if (att.isPlayer) this.hitEnemy(att, def, h, contact);
          else this.hitPlayer(att, def, h, contact);
        }
      }
    }

    hitEnemy(p, e, h, contact) {
      const W = this.W;
      const mul = 1 + (p.move && p.move.chargeMax ? p.charge * (h.chargeBonus || 0.55) : 0);
      const brk = e.state === 'stagger';
      const dmg = Math.round(h.dmg * mul * (brk ? 1.3 : 1));
      e.hp -= dmg;
      e.ghostDelay = 18;
      p.focus = Math.min(p.maxFocus, p.focus + (h.focus !== undefined ? h.focus : W.focusGain));
      this.stats.hits++;
      const dirAng = Math.atan2(e.y - p.y, e.x - p.x);
      let poiseDmg = h.poise * mul;
      let broke = false;
      if (!brk) {
        e.poise -= poiseDmg;
        e.poiseRegenT = 0;
        if (e.poise <= 0) {
          broke = true;
          e.poise = 0;
          e.state = 'stagger'; e.stateT = 0; e.stateDur = 90; e.move = null;
          e.startBlend(4);
          this.stats.breaks++;
          this.say('破韧！守卫失衡 90 帧，伤害 ×1.3');
        } else {
          // 受击反应：轻击只给身体后仰（不打断），重击或连续命中第 3 下才打断；打断后 50 帧内不可再被打断
          e.reactT = 10; e.reactDir = 1;
          const heavyHit = poiseDmg >= 12 || h.hs >= 5;
          const canFlinch = this.frame - (e.lastFlinchF || -999) > 50;
          if (canFlinch && (heavyHit ? e.state !== 'attack' || poiseDmg >= 20 : e.state !== 'attack' && (e.lightHits = (e.lightHits || 0) + 1) >= 3)) {
            e.lightHits = 0;
            e.lastFlinchF = this.frame;
            e.state = 'flinch'; e.stateT = 0; e.stateDur = h.hs >= 6 ? 22 : 14; e.move = null; e.startBlend(2);
          }
        }
      }
      // 打击感
      const hf = this.hitfeel;
      const kb = (h.kb || 3) * (broke ? 1.8 : 1);
      if (hf) {
        const hs = this.requestHitstop((h.hs || 3) + (p.move && p.move.chargeMax ? Math.round(p.charge * 2) : 0) + (broke ? 2 : 0));
        e.flashT = h.hs >= 6 ? 2 : 1; e.flashCol = P.W;
        this.pendingKb = { a: e, vx: Math.cos(dirAng) * kb * 0.28, vy: Math.sin(dirAng) * kb * 0.28 };
        if (hs === 0) this.releaseKnockback();
        const tier = h.tier || W.tier;
        this.addTrauma(tier === 'heavy' ? 0.5 + (broke ? 0.2 : 0) : tier === 'medium' ? 0.25 : 0.1, Math.cos(dirAng) - Math.sin(dirAng), (Math.cos(dirAng) + Math.sin(dirAng)) * 0.5);
        const ns = tier === 'heavy' ? 7 : tier === 'medium' ? 5 : 3;
        this.fx.sparks(contact, dirAng, ns, P.spark, tier === 'heavy' ? 1.8 : 1.3);
        this.fx.gore(contact, dirAng, tier === 'heavy' ? 6 : 3, P.rotBlood);
        if (tier === 'heavy') this.fx.dust([e.x, e.y, 0], 5, 0.7);
        this.audio.playSlash(tier === 'heavy' ? (h.hs >= 8 ? 'finisher' : 'heavy') : tier === 'medium' ? 'medium' : 'light');
        if (broke) this.audio.playClash();
        this.fx.text(dmg, [e.x, e.y, 34], brk ? P.poise : P.uiText);
        if (broke) this.fx.text('BREAK', [e.x, e.y, 42], P.poise);
      } else {
        e.kbx += Math.cos(dirAng) * kb * 0.28; e.kby += Math.sin(dirAng) * kb * 0.28;
        this.fx.text(dmg, [e.x, e.y, 34], P.uiDim);
      }
      if (h.cutGrass) this.cutGrassNear(e.x, e.y, 18);
      if (e.hp <= 0) this.killEnemy(e);
      this.lastHitInfo = { f: this.frame, dmg, poise: Math.round(poiseDmg), hs: h.hs };
    }

    releaseKnockback() {
      if (!this.pendingKb) return;
      const k = this.pendingKb;
      k.a.kbx += k.vx; k.a.kby += k.vy;
      this.pendingKb = null;
    }

    killEnemy(e) {
      e.alive = false; e.deathT = 0; e.state = 'dead'; e.move = null;
      e.startBlend(6);
      this.say('腐蚀守卫倒下');
      if (this.hitfeel) {
        this.requestHitstop(6);
        this.addTrauma(0.4, 0, 0);
        this.audio.playSlash('finisher');
      }
    }

    hitPlayer(e, p, h, contact) {
      const W = this.W;
      const m = e.move;
      const dirAng = Math.atan2(p.y - e.y, p.x - e.x);
      if (p.iframe) {
        if (this.hitfeel) this.fx.text('DODGE', [p.x, p.y, 30], P.uiDim);
        this.say('闪避成功：无敌帧躲过了' + m.name);
        return;
      }
      const facing = Math.abs(angDiff(Math.atan2(e.y - p.y, e.x - p.x), p.face)) < 1.75;
      if (p.state === 'guard' && facing && !m.unblockable) {
        if (p.guardT <= W.parryWindow) {
          // 弹反
          this.stats.parry++;
          p.parried = true;
          p.focus = Math.min(p.maxFocus, p.focus + 35);
          p.guardMin = p.guardT + 10;
          e.poise = Math.max(0, e.poise - 30); e.poiseRegenT = 0;
          e.state = 'stagger'; e.stateT = 0; e.stateDur = 48; e.move = null; e.startBlend(3);
          if (e.poise <= 0) { e.stateDur = 90; this.stats.breaks++; }
          this.say('弹反！专注 +35，守卫硬直 ' + e.stateDur + ' 帧');
          if (this.hitfeel) {
            this.requestHitstop(6);
            this.addTrauma(0.3, 0, 0);
            p.flashT = 0;
            e.flashT = 1;
            this.fx.sparks(contact, dirAng + Math.PI, 7, P.sparkHot, 1.6);
            this.audio.playParry(Math.min(4, this.stats.parry % 5));
            this.fx.text('PARRY', [p.x, p.y, 36], P.focusHi);
            this.pendingKb = { a: e, vx: -Math.cos(dirAng) * 1.4, vy: -Math.sin(dirAng) * 1.4 };
          } else {
            this.fx.text('PARRY', [p.x, p.y, 36], P.uiDim);
          }
          return;
        }
        // 格挡
        this.stats.block++;
        const sd = h.dmg * W.blockStamina;
        const chip = Math.round(h.dmg * (1 - W.blockReduce));
        p.hp = Math.max(1, p.hp - chip); p.ghostDelay = 18;
        this.spend(p, sd);
        if (p.stamina <= 0) {
          p.state = 'guardbreak'; p.stateT = 0; p.stateDur = 50; p.startBlend(3);
          this.say('体力耗尽，防御被击破！');
          if (this.hitfeel) { this.requestHitstop(5); this.addTrauma(0.35, 0, 0); this.audio.playClash(); this.fx.text('GUARD BREAK', [p.x, p.y, 36], P.red); }
        } else {
          this.say('格挡：减伤 ' + Math.round(W.blockReduce * 100) + '%，扣体力 ' + Math.round(sd));
          if (this.hitfeel) {
            this.requestHitstop(3);
            this.addTrauma(0.15, 0, 0);
            this.fx.sparks(contact, dirAng + Math.PI, 4, P.spark, 1.2);
            this.audio.playClash();
          }
        }
        p.kbx += Math.cos(dirAng) * 1.2; p.kby += Math.sin(dirAng) * 1.2;
        return;
      }
      // 吃到伤害
      const dmg = m.unblockable && p.state === 'guard' ? Math.round(h.dmg * 1.1) : h.dmg;
      p.hp = Math.max(1, p.hp - dmg); p.ghostDelay = 18;
      p.reactT = 10;
      if (!p.hyper) {
        p.z = 0;
        p.state = 'hitstun'; p.stateT = 0; p.stateDur = h.hs >= 6 ? 30 : 20; p.move = null;
        p.startBlend(2);
      }
      this.say((m.unblockable ? '红光招无法格挡，' : '') + '受到 ' + dmg + ' 点伤害' + (p.hyper ? '（霸体未被打断）' : ''));
      if (this.hitfeel) {
        this.requestHitstop(h.hs || 4);
        p.flashT = 2; p.flashCol = P.redHi;
        this.addTrauma(0.35, Math.cos(dirAng) - Math.sin(dirAng), 0);
        this.fx.gore(contact, dirAng, 4, P.blood2);
        this.audio.playSlash('medium');
        this.pendingKb = { a: p, vx: Math.cos(dirAng) * (h.kb || 4) * 0.3, vy: Math.sin(dirAng) * (h.kb || 4) * 0.3 };
        this.fx.text(dmg, [p.x, p.y, 32], P.redHi);
      } else {
        p.kbx += Math.cos(dirAng) * (h.kb || 4) * 0.3; p.kby += Math.sin(dirAng) * (h.kb || 4) * 0.3;
      }
      if (p.hp < p.maxHp * 0.25 && this.opts.autoPilot) { p.hp = p.maxHp; p.ghostHp = p.maxHp; }
    }

    cutGrassNear(x, y, r) {
      for (const g of this.grass) {
        if (g.cut > 0) continue;
        if (Math.hypot(g.x - x, g.y - y) < r) { g.cut = 600; this.fx.leaf([g.x, g.y, 0]); }
      }
    }

    // ---------- 姿态求解（每帧） ----------
    poseAndCape(a, frozen) {
      const isP = a.isPlayer;
      const W = this.W;
      const wpn = isP ? W.weapon : WARDEN_WEAPON;
      if (!frozen) {
        if (a.state === 'attack' && a.move) {
          const tt = a.charging && a.moveT >= a.move.chargeAt ? a.move.chargeAt : a.moveT;
          samplePose(a.move.keys, tt, a.target);
          if (a.charging && a.moveT >= a.move.chargeAt) {
            const tr = a.charge > 0.98 ? 0.03 : 0.012;
            a.target.pd += Math.sin(this.frame * 1.9) * tr * 6;
          }
        } else if (a.state === 'dodge') {
          samplePose(this.W.dodge.keys, a.moveT, a.target);
        } else if (a.state === 'guard') {
          Object.assign(a.target, W.guardPose);
          if (a.guardT < 4) a.target.pd += (4 - a.guardT) * 0.2;
        } else if (a.state === 'hitstun' || a.state === 'guardbreak' || a.state === 'parryWhiff') {
          Object.assign(a.target, isP ? W.restPose : W_REST);
          const k = Math.max(0, 1 - a.stateT / a.stateDur);
          a.target.lean -= 0.45 * k; a.target.pd += 2 * k; a.target.tw += 0.4 * k;
          a.target.hP += 0.6 * k;
        } else if (a.state === 'stagger' || a.state === 'flinch') {
          if (a.state === 'stagger') {
            Object.assign(a.target, POSE_STAGGER[0].p);
            a.target.lean += Math.sin(a.stateT * 0.12) * 0.08;
            a.target.tw += Math.sin(a.stateT * 0.08) * 0.15;
          } else {
            Object.assign(a.target, W_REST);
            const k = Math.max(0, 1 - a.stateT / a.stateDur);
            a.target.lean -= 0.5 * k; a.target.pd += 1.5 * k; a.target.tw -= 0.35 * k;
          }
        } else if (a.state === 'dead') {
          Object.assign(a.target, POSE_STAGGER[0].p);
          const k = clamp(a.deathT / 40, 0, 1);
          a.target.pd = lerp(3.5, 9.5, EASE.out(k));
          a.target.lean = lerp(-0.35, 1.1, EASE.in(k));
          a.target.wP = lerp(-1, -1.4, k);
        } else {
          this.locomotion(a, isP ? W.restPose : W_REST);
        }
        if (a.blendT < 1) {
          a.blendT = Math.min(1, a.blendT + 1 / a.blendDur);
          blendPose(a.pose, a.blendFrom, a.target, EASE.io(a.blendT));
        } else {
          Object.assign(a.pose, a.target);
        }
        if (a.reactT > 0) {
          const rk = a.reactT / 10;
          a.pose.lean -= 0.32 * rk; a.pose.pd += 0.9 * rk; a.pose.tw += 0.18 * rk;
          a.reactT--;
        }
      }
      a.J = solveRig(a.pose, a.rig, wpn);
      if (a.cape) a.cape.step(a, a.J, a.rig);
      // 武器尖端世界坐标（用于接触点与刀光）
      const d = a.J.wDir;
      const len = (wpn.len || 14) * a.rig.s;
      a.tipWorld = toWorld(a, v3.add(a.J.hR, v3.mul(d, len)));
      if (!frozen) this.recordTrail(a, wpn);
    }

    locomotion(a, rest) {
      Object.assign(a.target, rest);
      const sp = a.speed || 0;
      if (sp > 0.05) {
        a.walkPh += sp * 0.23;
        const ph = a.walkPh;
        const mvAng = Math.atan2(a.vy, a.vx) - a.face;
        const mf = Math.cos(mvAng), mr = Math.sin(mvAng);
        const st = 3.4 * Math.min(1, sp / 0.9);
        const sL = Math.sin(ph), sR = Math.sin(ph + Math.PI);
        a.target.fLf = rest.fLf * 0.4 + sL * st * mf; a.target.fLr = rest.fLr * 0.8 + sL * st * mr;
        a.target.fRf = rest.fRf * 0.4 + sR * st * mf; a.target.fRr = rest.fRr * 0.8 + sR * st * mr;
        a.target.fLz = Math.max(0, Math.cos(ph)) * 1.6;
        a.target.fRz = Math.max(0, -Math.cos(ph)) * 1.6;
        a.target.pd = rest.pd + 0.5 - Math.abs(Math.cos(ph)) * 0.6;
        a.target.tw = rest.tw + sL * 0.12 * mf;
        a.target.lean = rest.lean + 0.08 * mf;
        if (!a.isPlayer || !this.W.weapon.twoHanded) a.target.lP = rest.lP + sR * 0.25;
      } else {
        const b = Math.sin(this.frame * 0.045 + (a.isPlayer ? 0 : 1.7));
        a.target.pd = rest.pd + b * 0.25;
        a.target.hP = rest.hP + b * 0.03;
        a.target.wP = rest.wP + b * 0.02;
      }
    }

    recordTrail(a, wpn) {
      const m = a.state === 'attack' ? a.move : null;
      const age = 1;
      for (const tr of [a.trail, a.trailL]) for (const s of tr) s.age += age;
      while (a.trail.length && a.trail[0].age > 3) a.trail.shift();
      while (a.trailL.length && a.trailL[0].age > 3) a.trailL.shift();
      if (!m || !m.trail || !this.hitfeel) return;
      const t = a.moveT;
      if (t < m.trail[0] || t > m.trail[1]) return;
      // 子帧采样：在 [t-1, t] 内取 4 个点，得到沿真实弧线的拖尾
      const tmp = Object.assign({}, a.pose);
      for (let k = 3; k >= 0; k--) {
        const tt = t - k / 4;
        if (tt < m.trail[0]) continue;
        samplePose(m.keys, tt, tmp);
        const J = solveRig(tmp, a.rig, wpn);
        const len = (wpn.len || 14) * a.rig.s;
        const base = toWorld(a, v3.add(J.hR, v3.mul(J.wDir, len * (wpn.kind === 'hammer' ? 0.9 : 0.62))));
        const tip = toWorld(a, v3.add(J.hR, v3.mul(J.wDir, len * (wpn.kind === 'hammer' ? 1.12 : 1.0))));
        if (m.trailR !== false) a.trail.push({ b: base, t: tip, age: k / 4 });
        if (m.trailL && wpn.offKind === 'dagger') {
          const ol = (wpn.offLen || 8) * a.rig.s;
          a.trailL.push({ b: toWorld(a, v3.add(J.hL, v3.mul(J.lDir, ol * 0.6))), t: toWorld(a, v3.add(J.hL, v3.mul(J.lDir, ol))), age: k / 4 });
        }
      }
      if (a.trail.length > 28) a.trail.splice(0, a.trail.length - 28);
      if (a.trailL.length > 28) a.trailL.splice(0, a.trailL.length - 28);
    }

    // ---------- 渲染 ----------
    render(ctx, scale) {
      const fb = this.fb;
      const cx = this.camX, cy = this.camY;
      // 地面（大缓存 + 相机偏移）+ 屏幕暗角
      const src = this.floor.u32, dst = fb.u32, vg = this.vignette;
      for (let y = 0; y < FH; y++) {
        const sy = clamp(y + cy + FOY, 0, FBH - 1);
        const ro = y * FW, so = sy * FBW;
        for (let x = 0; x < FW; x++) dst[ro + x] = vg[ro + x] ? P.fog : src[so + clamp(x + cx + FOX, 0, FBW - 1)];
      }
      this.fx.drawDecals(fb, cx, cy);
      this.fx.drawGround(fb, cx, cy);
      // 敌人攻击范围提示（调试）
      if (this.showBoxes) this.drawBoxes(fb, cx, cy);
      // 阴影
      for (const a of [this.player, this.enemy]) {
        const g = proj([a.x, a.y, 0]);
        fb.ditherEllipse(g[0] - cx, g[1] - cy + 1, 8 * a.rig.s, 3.5 * a.rig.s, P.fog, 0.7);
      }
      drawGrass(fb, this.grass, this.frame, cx, cy, 0);
      // 深度排序：道具 + 角色
      const items = [];
      for (const pr of PROPS) items.push({ d: pr.x + pr.y, draw: () => drawProp(fb, pr, this.frame, cx, cy) });
      for (const a of [this.player, this.enemy]) items.push({ d: a.x + a.y, draw: () => this.drawActor(fb, a, cx, cy) });
      items.sort((p, q) => p.d - q.d);
      for (const it of items) it.draw();
      // 刀光（真实轨迹）
      for (const a of [this.player, this.enemy]) {
        this.drawTrail(fb, a.trail, cx, cy, a.isPlayer);
        this.drawTrail(fb, a.trailL, cx, cy, a.isPlayer);
      }
      this.fx.draw(fb, cx, cy);
      this.drawTelegraph(fb, cx, cy);
      this.drawHUD(fb);
      if (ctx) fb.present(ctx, scale || 4, 0, 0);
    }

    drawActor(fb, a, cx, cy) {
      const isP = a.isPlayer;
      if (!a.J || (a.cape && !a.cape.ready)) this.poseAndCape(a, false);
      const pt = a.painter;
      pt.begin(a);
      const res = paintHumanoid(pt, a, a.J, a.rig, isP ? this.W.dress : WARDEN_DRESS, isP ? this.W.weapon : WARDEN_WEAPON);
      pt.end();
      if (a.rimT > 0 && this.hitfeel) pt.mask.rimOutline(isP ? P.focusHi : P.red, 'all', -1);
      if (isP && a.charging && a.charge > 0.98 && this.hitfeel && this.frame % 6 < 3) pt.mask.rimOutline(P.trailHot, 'top', -1);
      let shake = 0;
      if (this.hitstop > 0 && this.hitfeel && ((isP && this.pendingKb && this.pendingKb.a === a) || (!isP && (a.flashT > 0 || this.pendingKb && this.pendingKb.a === a)))) {
        shake = (this.frame & 1) ? 1 : -1;
      }
      const dead = !a.alive && a.deathT > 70;
      const alpha = dead ? Math.max(0, 1 - (a.deathT - 70) / 50) : 1;
      if (alpha <= 0.02) return;
      // 闪避 / 影袭残影：画在角色身后，按真实帧衰减
      if (isP && this.ghosts) {
        const tint = (this.W.dress.cape || P.cloak)[2];
        for (let i = this.ghosts.length - 1; i >= 0; i--) {
          const g = this.ghosts[i];
          const age = this.frame - (g.born !== undefined ? g.born : this.frame);
          const life = g.life || 8;
          if (age >= life) { this.ghosts.splice(i, 1); continue; }
          g.mask.blit(fb, g.x - cx, g.y - cy, { tintCol: tint, ditherAlpha: 0.34 * (1 - age / life) });
        }
      }
      pt.mask.blit(fb, pt.ox - cx + shake, pt.oy - cy, {
        flashCol: a.flashT > 0 && this.hitfeel ? a.flashCol : 0,
        ditherAlpha: alpha,
      });
      if (isP && a.state === 'dodge' && this.W.dodge.afterimage && this.hitfeel && a.moveT >= 3 && a.moveT <= this.W.dodge.iframes[1] && a.moveT % 3 === 0 && this.lastGhostT !== a.moveT) {
        this.lastGhostT = a.moveT;
        this.ghosts = this.ghosts || [];
        this.ghosts.push({ x: pt.ox, y: pt.oy, life: 9, born: this.frame, mask: copyMask(pt.mask) });
        if (this.ghosts.length > 4) this.ghosts.shift();
      }
      // 武器白光提示（敌人可弹反的重击）
      if (!isP && a.state === 'attack' && a.move) {
        const m = a.move;
        const glintAt = m.hits.find((h) => h.glint);
        if (glintAt && !m.unblockable && a.moveT >= glintAt.a - 9 && a.moveT <= glintAt.a - 6 && this.hitfeel) {
          const s = proj(a.tipWorld);
          const x = Math.round(s[0] - cx), y = Math.round(s[1] - cy);
          fb.px(x, y, P.W); fb.px(x - 1, y, P.W); fb.px(x + 1, y, P.W); fb.px(x, y - 1, P.W); fb.px(x, y + 1, P.W);
          fb.px(x - 2, y, P.trailB); fb.px(x + 2, y, P.trailB); fb.px(x, y - 2, P.trailB); fb.px(x, y + 2, P.trailB);
        }
      }
    }

    drawTrail(fb, tr, cx, cy, isP) {
      if (tr.length < 2) return;
      for (let i = 1; i < tr.length; i++) {
        const a = tr[i - 1], b = tr[i];
        const age = (a.age + b.age) * 0.5;
        const alpha = clamp(1 - age / 3.2, 0, 1) * 0.5;
        if (alpha <= 0.03) continue;
        const pa = proj(a.b), pb = proj(b.b), ta = proj(a.t), tb = proj(b.t);
        const pts = [[pa[0] - cx, pa[1] - cy], [pb[0] - cx, pb[1] - cy], [tb[0] - cx, tb[1] - cy], [ta[0] - cx, ta[1] - cy]];
        ditherQuad(fb, pts, isP ? P.trailB : P.rust[1], alpha * 0.7);
        if (alpha > 0.18) fb.line(ta[0] - cx, ta[1] - cy, tb[0] - cx, tb[1] - cy, age < 1.5 ? P.trailA : P.trailB, 1);
      }
    }

    drawTelegraph(fb, cx, cy) {
      const e = this.enemy;
      if (e.state === 'attack' && e.move && e.move.unblockable && e.moveT < e.move.startup && this.hitfeel) {
        const s = proj([e.x, e.y, 44 * e.rig.s]);
        const x = Math.round(s[0] - cx), y = Math.round(s[1] - cy);
        if (e.moveT % 8 < 5) {
          fb.rect(x - 1, y - 4, 2, 5, P.red);
          fb.rect(x - 1, y + 2, 2, 2, P.red);
        }
      }
    }

    drawBoxes(fb, cx, cy) {
      for (const a of [this.player, this.enemy]) {
        if (a.state !== 'attack' || !a.move) continue;
        for (const h of a.move.hits) {
          const on = a.moveT >= h.a && a.moveT <= h.b;
          const r = h.radius || h.range + 5;
          const half = h.radius ? Math.PI : (h.arc || 1.6) / 2;
          const c = on ? P.red : P.uiEdge;
          let prev = null;
          for (let k = 0; k <= 12; k++) {
            const an = a.face - half + (2 * half * k) / 12;
            const q = proj([a.x + Math.cos(an) * r, a.y + Math.sin(an) * r, 0]);
            if (prev) fb.line(prev[0] - cx, prev[1] - cy, q[0] - cx, q[1] - cy, c, 1);
            prev = q;
          }
          if (!h.radius) {
            const o = proj([a.x, a.y, 0]);
            const l0 = proj([a.x + Math.cos(a.face - half) * r, a.y + Math.sin(a.face - half) * r, 0]);
            const l1 = proj([a.x + Math.cos(a.face + half) * r, a.y + Math.sin(a.face + half) * r, 0]);
            fb.line(o[0] - cx, o[1] - cy, l0[0] - cx, l0[1] - cy, c, 1);
            fb.line(o[0] - cx, o[1] - cy, l1[0] - cx, l1[1] - cy, c, 1);
          }
        }
      }
    }

    drawHUD(fb) {
      const p = this.player, e = this.enemy, W = this.W;
      // 玩家：左下
      const x = 6, y = FH - 21;
      bar(fb, x, y, 84, 4, p.hp / p.maxHp, p.ghostHp / p.maxHp, P.hp, P.hpGhost);
      const stc = p.exhausted && (this.frame % 10 < 5) ? P.stamLow : P.stam;
      bar(fb, x, y + 6, Math.round(84 * p.maxStamina / 100), 3, p.stamina / p.maxStamina, 0, stc, 0);
      // 专注：分段
      const segs = 5, sw = 15;
      for (let i = 0; i < segs; i++) {
        const fill = clamp(p.focus / p.maxFocus * segs - i, 0, 1);
        const bx = x + i * (sw + 2);
        fb.rect(bx - 1, y + 10, sw + 2, 5, K);
        fb.rect(bx, y + 11, sw, 3, P.uiBack);
        if (fill > 0) fb.rect(bx, y + 11, Math.round(sw * fill), 3, fill >= 1 ? P.focus : P.focus);
        if (fill >= 1) fb.hline(bx, y + 11, sw, P.focusHi);
      }
      const runeReady = p.focus >= W.moves.rune.focus;
      // 符文就绪：小菱形图标（不用大字遮挡画面）
      const rx = x + 89, ry = y + 12;
      const rc = runeReady ? (this.frame % 30 < 20 ? P.focusHi : P.focus) : P.uiEdge;
      fb.tri(rx - 3, ry, rx, ry - 3, rx + 3, ry, rc); fb.tri(rx - 3, ry, rx, ry + 3, rx + 3, ry, rc);
      fb.px(rx, ry, runeReady ? P.W : P.uiBack);
      // 敌人：顶部
      const ex = Math.round((FW - 120) / 2), ey = -3;
      fb.ditherRect(ex - 3, ey + 7, 3, 3, P.red, 1); fb.px(ex - 2, ey + 8, P.eye);
      bar(fb, ex, ey + 9, 120, 3, Math.max(0, e.hp) / e.maxHp, Math.max(0, e.ghostHp) / e.maxHp, P.hp, P.hpGhost);
      const pc = e.state === 'stagger' ? (this.frame % 8 < 4 ? P.poise : P.uiText) : P.poise;
      bar(fb, ex, ey + 14, 120, 2, e.state === 'stagger' ? 1 - e.stateT / e.stateDur : e.poise / e.maxPoise, 0, pc, 0);
      if (!this.hitfeel) fb.text('HIT-FEEL OFF', FW - 6, FH - 10, P.uiDim, K, { align: 'right' });
    }

    // ---------- 自动演示驾驶员（确定性） ----------
    runPilot() {
      this.runPilotCore();
      const p = this.player;
      if (this.input.mx === 0 && this.input.my === 0 && (p.state === 'idle' || p.state === 'move') && Math.hypot(p.x, p.y) > 20) this.pilotWalk(p, 0, 0, 0.45);
    }
    runPilotCore() {
      const p = this.player, e = this.enemy, W = this.W, pl = this.pilot;
      this.input.mx = 0; this.input.my = 0;
      if (this.input.heavy && pl.chargeUntil !== undefined && this.frame >= pl.chargeUntil) { this.press('heavyUp'); pl.chargeUntil = undefined; }
      if (this.input.guard && pl.guardUntil !== undefined && this.frame >= pl.guardUntil) { this.press('guardUp'); pl.guardUntil = undefined; }
      if (!e.alive) { this.pilotWalk(p, -p.x * 0.5, -p.y * 0.5, 0); return; }
      const dx = e.x - p.x, dy = e.y - p.y;
      const d = Math.hypot(dx, dy);
      // 1. 防守优先：读敌人出招
      if (e.state === 'attack' && e.move) {
        const m = e.move;
        const key = this.enemySeq + ':' + m.id;
        for (let i = 0; i < m.hits.length; i++) {
          const h = m.hits[i];
          const toHit = h.a - e.moveT;
          if (toHit < 0 || toHit > 30) continue;
          if (d > h.range + 18) continue;
          if (m.unblockable) {
            const lead = W.dodge.iframes[0] + 3;
            if (toHit === lead && this.canPilotDefend(p)) {
              const side = (pl.cycle++ % 2) ? 1 : -1;
              pl.dodgeAng = Math.atan2(dy, dx) + side * 1.75;
              this.press('dodge');
            }
          } else {
            const doBlock = W.pilotBlockEvery && (pl.parryCount % W.pilotBlockEvery === W.pilotBlockEvery - 1);
            const lead = doBlock ? W.parryWindow + 5 : Math.max(1, Math.floor(W.parryWindow / 2));
            if (toHit === lead && this.canPilotDefend(p) && !(pl.lastGuardKey === key + i)) {
              pl.lastGuardKey = key + i;
              pl.parryCount++;
              this.press('guardDown');
              pl.guardUntil = this.frame + (doBlock ? lead + 12 : W.parryWindow + W.parryWhiff + 2);
            }
          }
        }
        const canAct = p.state === 'idle' || p.state === 'move';
        if (canAct) {
          // 惩罚窗口：敌招判定已过、剩余收招够我出一刀
          let lastB = 0;
          for (const h of m.hits) lastB = Math.max(lastB, h.b);
          const remain = m.total - e.moveT;
          const su = W.moves[W.combo[0]].startup;
          if (e.moveT > lastB + 1 && remain > su + 3 && p.stamina > 20) {
            if (d > W.attackRange) this.pilotApproach(p, e, 1);
            else { this.press('light'); pl.comboWant = remain > su * 2 + 22 ? 1 : 0; }
            return;
          }
          // 保持距离，别贴脸
          if (d < 20) this.pilotWalk(p, p.x - dx, p.y - dy, 0.6);
        } else if (p.state === 'attack' && p.move && p.move.next && pl.comboWant > p.comboStep && pl.chained !== p.moveSerial && p.moveT >= p.move.chainFrom - 2) {
          pl.chained = p.moveSerial;
          this.press('light');
        }
        return;
      }
      // 2. 惩罚：守卫硬直或收招
      if (p.state === 'idle' || p.state === 'move' || p.state === 'guard') {
        if (e.state === 'stagger') {
          const left = e.stateDur - e.stateT;
          if (p.focus >= W.moves.rune.focus && left > 20) { this.pilotFace(); this.press('rune'); return; }
          if (d > W.attackRange) { this.pilotApproach(p, e, 1); return; }
          if (left > W.moves.charged.chargeAt + 20) {
            this.press('heavyDown');
            pl.chargeUntil = this.frame + Math.min(W.moves.charged.chargeAt + W.moves.charged.chargeMax, left - 12);
            return;
          }
          this.press('light');
          pl.comboWant = W.combo.length - 1;
          return;
        }
        if (e.state === 'flinch' || (e.state === 'idle' && e.cool > 24) || e.state === 'move') {
          if (d > W.attackRange) { this.pilotApproach(p, e, 1); return; }
          if (p.stamina > 40 && e.cool > 18) {
            this.press('light');
            pl.comboWant = Math.min(W.combo.length - 1, W.pilotCombo || 2);
            return;
          }
          if (d < 18) this.pilotWalk(p, p.x - dx, p.y - dy, 0.5);
          return;
        }
        if (d > W.attackRange + 10) this.pilotApproach(p, e, 0.8);
      } else if (p.state === 'attack' && p.move && p.move.next && pl.comboWant > p.comboStep && pl.chained !== p.moveSerial && p.moveT >= p.move.chainFrom - 2) {
        pl.chained = p.moveSerial;
        if (p.stamina > 10) this.press('light');
      }
    }
    canPilotDefend(p) { return p.state === 'idle' || p.state === 'move' || p.state === 'guard' || (p.state === 'attack' && p.move && p.move.cancelFrom && p.moveT >= p.move.cancelFrom); }
    pilotFace() { }
    // 走到敌人的屏幕左侧或右侧（同一水平线），让双方剪影不互相遮挡
    pilotApproach(p, e, k) {
      const side = (p.x - p.y) - (e.x - e.y) >= 0 ? 1 : -1;
      const r = this.W.attackRange - 3;
      const tx = e.x + side * r * Math.SQRT1_2, ty = e.y - side * r * Math.SQRT1_2;
      if (Math.hypot(tx - p.x, ty - p.y) < 3) { this.pilotWalk(p, e.x, e.y, 0.4); return; }
      this.pilotWalk(p, tx, ty, k);
    }
    pilotWalk(p, tx, ty, k) {
      const dx = tx - p.x, dy = ty - p.y;
      const l = Math.hypot(dx, dy);
      if (l < 2) return;
      // 世界方向 → 屏幕方向
      const wx = dx / l, wy = dy / l;
      const mx = (wx - wy) * Math.SQRT1_2, my = (-wx - wy) * Math.SQRT1_2;
      this.input.mx = mx * (k || 1); this.input.my = my * (k || 1);
    }

    // 时间轴信息（DOM 面板用）
    timeline() {
      const p = this.player;
      if ((p.state === 'attack' || p.state === 'dodge') && p.move) {
        const m = p.move;
        if (p.state === 'dodge') {
          return { name: this.W.dodge.name, total: m.total, t: p.moveT, segs: [[0, m.iframes[0], 'su'], [m.iframes[0], m.iframes[1], 'iv'], [m.iframes[1], m.total, 'rc']] };
        }
        const a = m.hits.length ? m.hits[0].a : m.startup;
        const b = m.hits.length ? m.hits[m.hits.length - 1].b : m.startup;
        return { name: m.name, total: m.total, t: Math.min(p.moveT, m.total), segs: [[0, a, 'su'], [a, b + 1, 'ac'], [b + 1, m.total, 'rc']], charge: m.chargeMax ? p.charge : null, cancelFrom: m.cancelFrom, chainFrom: m.next ? m.chainFrom : null };
      }
      return null;
    }
  }

  function copyMask(m) {
    const c = new Mask(m.w, m.h);
    c.u32.set(m.u32);
    return c;
  }

  function ditherQuad(fb, pts, c, alpha) {
    let minY = 1e9, maxY = -1e9;
    for (const q of pts) { if (q[1] < minY) minY = q[1]; if (q[1] > maxY) maxY = q[1]; }
    const y0 = Math.max(0, Math.floor(minY)), y1 = Math.min(fb.h - 1, Math.ceil(maxY));
    for (let y = y0; y <= y1; y++) {
      const xs = [];
      const sy = y + 0.5;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const a = pts[j], b = pts[i];
        if ((a[1] <= sy && b[1] > sy) || (b[1] <= sy && a[1] > sy)) xs.push(a[0] + ((sy - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
      }
      xs.sort((p, q) => p - q);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const x0 = Math.max(0, Math.ceil(xs[k])), x1 = Math.min(fb.w - 1, Math.floor(xs[k + 1]));
        for (let x = x0; x <= x1; x++) if (bayerPass(x, y, alpha)) fb.u32[y * fb.w + x] = c;
      }
    }
  }

  function bar(fb, x, y, w, h, v, ghost, c, gc) {
    fb.rect(x - 1, y - 1, w + 2, h + 2, K);
    fb.rect(x, y, w, h, P.uiBack);
    const gw = Math.round(w * clamp(ghost, 0, 1)), vw = Math.round(w * clamp(v, 0, 1));
    if (gc && gw > vw) fb.rect(x + vw, y, gw - vw, h, gc);
    if (vw > 0) fb.rect(x, y, vw, h, c);
  }

  root.WickedIso = { World, compileKeys, P, P0, EASE, FW, FH, makeRig, solveRig, samplePose };
})(typeof window !== 'undefined' ? window : globalThis);
