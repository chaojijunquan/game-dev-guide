/**
 * pixel_overview_stage.js - 纯软件 2D 像素《动作经验概述》斜 45° 偏侧面舞台与双骨 IK 绘手引擎
 *
 * 仅依赖：./pixel_action_core.js（FB / Mask / hexToABGR / bayerPass）
 * 零外部依赖，100% file:// 离线直开；逻辑画布 FW=288, FH=162：
 *   - 单屏实战模式：4× 整数缩放至 1152×648 (#stage)
 *   - 双屏对比模式：2× 整数缩放至 576×324 (#stageOff 反例 vs #stage 正例)
 */
(function (root) {
  'use strict';

  const Core = root.PixelActionCore;
  if (!Core) throw new Error('pixel_overview_stage.js 需要先加载 pixel_action_core.js');
  const { FB, Mask, hexToABGR, bayerPass } = Core;

  const FW = 288;
  const FH = 162;

  const WEAPONS = {
    dual_daggers: {
      id: 'dual_daggers',
      name: '双持短刃',
      weight: 0.55,
      twoHanded: false,
      offShield: false,
      offDagger: true,
      reach: 1.55,
      bladeLen: 0.62,
      bladeHalfW: 1.15,
      guardSpan: 0.16,
      gripLen: 0.18,
      trailPal: ['#ffffff', '#9ef0ff', '#3898c8'],
    },
    dueling_sword: {
      id: 'dueling_sword',
      name: '单手决斗剑',
      weight: 0.85,
      twoHanded: false,
      offShield: false,
      offDagger: false,
      reach: 1.92,
      bladeLen: 0.98,
      bladeHalfW: 1.25,
      guardSpan: 0.22,
      gripLen: 0.22,
      trailPal: ['#ffffff', '#ffe49c', '#d48d28'],
    },
    sword_shield: {
      id: 'sword_shield',
      name: '单手剑+圆盾',
      weight: 1.05,
      twoHanded: false,
      offShield: true,
      offDagger: false,
      reach: 1.88,
      bladeLen: 0.90,
      bladeHalfW: 1.35,
      guardSpan: 0.22,
      gripLen: 0.22,
      trailPal: ['#fff8dc', '#f4c867', '#b8761c'],
    },
    greatsword: {
      id: 'greatsword',
      name: '双手大剑',
      weight: 1.65,
      twoHanded: true,
      offShield: false,
      offDagger: false,
      reach: 2.65,
      bladeLen: 1.44,
      bladeHalfW: 1.95,
      guardSpan: 0.34,
      gripLen: 0.42,
      trailPal: ['#fff6d2', '#ffbe55', '#cc5a1e'],
    },
  };

  const VIEW_PRESETS = {
    oblique_side: { id: 'oblique_side', label: '斜 45° 侧视 (默认)', azDeg: 38, elDeg: 26, pxPerM: 29.5 },
    true_side:    { id: 'true_side',    label: '正侧视 12°',         azDeg: 10, elDeg: 14, pxPerM: 31.0 },
    high_iso:     { id: 'high_iso',     label: '斜俯视 42°',         azDeg: 42, elDeg: 42, pxPerM: 27.0 },
  };

  const col = (h) => hexToABGR(h, 255);
  const K = Core.PAL.K;

  const P = {
    K,
    W: col('#f4f1e6'),
    g0: col('#141720'), g1: col('#1d2230'), g2: col('#262d3f'), g3: col('#323b50'), g4: col('#414d66'), g5: col('#566585'),
    moss0: col('#24382c'), moss1: col('#33503b'), moss2: col('#476e4a'),
    grout: col('#11141c'), fog: col('#0b0d14'),
    ring: col('#495b80'), ringHi: col('#6c84b2'),
    torch0: col('#6e3214'), torch1: col('#e07c28'), torch2: col('#ffd97a'),
    torchGlow: col('#3d2f22'), torchGlow2: col('#563e24'),
    compass: col('#5ce1e6'), compassArrow: col('#f4c867'),
    spark: col('#ffe088'), sparkHot: col('#fff9e6'),
    dust: col('#6b7488'), dustHi: col('#9aa4bc'),
    fireOuter: col('#eb5120'), fireMid: col('#ff9830'), fireCore: col('#fff09a'),
    aoeRing: col('#f24b4b'), aoeRingHi: col('#ff9a7a'),
    bolt: col('#6be0ff'), boltCore: col('#ffffff'),
    crack: col('#181c26'),
    gold: [col('#dfab3e'), col('#ffe382'), col('#845814')],
    steel: [col('#b8c4d6'), col('#f0f6ff'), col('#5a667c')],
    wood: [col('#785032'), col('#a27048'), col('#442a18')],
    iron: [col('#5c6472'), col('#8d97a8'), col('#323842')],
  };

  const PAL_PLAYER = {
    armor:   [col('#4a6e9e'), col('#7ea8de'), col('#2b4062')],
    armorHi: [col('#6b91c4'), col('#a8ccf8'), col('#3d5780')],
    cloth:   [col('#27334d'), col('#3d4e72'), col('#171e2f')],
    boots:   [col('#34425c'), col('#5c7299'), col('#1b2232')],
    trim:    [col('#dfab3e'), col('#ffe382'), col('#845814')],
    skin:    [col('#d49a76'), col('#f0c09a'), col('#99664a')],
    cape:    [col('#9e2438'), col('#d43f55'), col('#581320')],
    shield:  [col('#335482'), col('#5580ba'), col('#1d314d')],
    eye:     col('#6be0ff'),
  };

  const PAL_ENEMY = {
    armor:   [col('#843038'), col('#c2505a'), col('#4d1820')],
    armorHi: [col('#a8444e'), col('#e06e76'), col('#66222c')],
    cloth:   [col('#2e1c24'), col('#462b36'), col('#1a1014')],
    boots:   [col('#42252d'), col('#70404c'), col('#221318')],
    trim:    [col('#cc8c44'), col('#f2be72'), col('#70481e')],
    skin:    [col('#bf8b6d'), col('#dcad8c'), col('#875c46')],
    cape:    [col('#5e2234'), col('#8f364e'), col('#32121c')],
    shield:  [col('#52242e'), col('#803846'), col('#2c1218')],
    eye:     col('#ff9c47'),
  };

  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function lerpAngle(a, b, t) {
    let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (d < -Math.PI) d += Math.PI * 2;
    return a + d * t;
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

  // 轻量三维向量运算（仅用于正交平面投影与解析两骨 IK，零外部依赖）
  const v3 = {
    add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
    sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
    dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    len: (a) => Math.hypot(a[0], a[1], a[2]),
    norm: (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
    cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  };

  /**
   * 恒定骨长解析两骨 IK（返回肘/膝及末端点，避免骨骼拉伸变形）
   */
  function solveTwoBone(rootP, targetP, len1, len2, poleDir) {
    const delta = v3.sub(targetP, rootP);
    const rawDist = v3.len(delta);
    const maxR = (len1 + len2) * 0.992;
    const minR = Math.abs(len1 - len2) + 0.04;
    const d = clamp(rawDist, minR, maxR);
    const dir = rawDist > 1e-5 ? v3.mul(delta, 1 / rawDist) : [0, -1, 0];
    const endP = v3.add(rootP, v3.mul(dir, d));

    const pProj = v3.sub(poleDir, v3.mul(dir, v3.dot(poleDir, dir)));
    const pLen = v3.len(pProj);
    let bendDir;
    if (pLen > 1e-4) {
      bendDir = v3.mul(pProj, 1 / pLen);
    } else {
      const fallback = Math.abs(dir[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
      bendDir = v3.norm(v3.cross(dir, fallback));
    }

    const cosA = clamp((len1 * len1 + d * d - len2 * len2) / (2 * len1 * d), -1, 1);
    const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
    const midP = v3.add(
      v3.add(rootP, v3.mul(dir, len1 * cosA)),
      v3.mul(bendDir, len1 * sinA)
    );
    return { mid: midP, end: endP };
  }

  // ---------------------------------------------------------------------------
  // 2. 双链 Verlet 像素披风 & 3 节点盔缨（顿帧期间继续按真实时间飘动）
  // ---------------------------------------------------------------------------
  class VerletDualCape {
    constructor() {
      this.n = 5;
      this.seg = 0.14;
      this.L = [];
      this.R = [];
      this.pL = [];
      this.pR = [];
      this.plume = [];
      this.pPlume = [];
      this.init = false;
    }

    reset() { this.init = false; }

    step(anchorL, anchorR, plumeRoot, backDir, rawDt) {
      const dt = clamp(rawDt || (1 / 60), 0.004, 0.035);
      if (!this.init) {
        this.L.length = 0; this.R.length = 0; this.pL.length = 0; this.pR.length = 0;
        for (let i = 0; i < this.n; i++) {
          const lp = [anchorL[0] + backDir[0] * 0.06 * i, Math.max(0.08, anchorL[1] - i * this.seg), anchorL[2] + backDir[2] * 0.06 * i];
          const rp = [anchorR[0] + backDir[0] * 0.06 * i, Math.max(0.08, anchorR[1] - i * this.seg), anchorR[2] + backDir[2] * 0.06 * i];
          this.L.push(lp); this.pL.push(lp.slice());
          this.R.push(rp); this.pR.push(rp.slice());
        }
        this.plume.length = 0; this.pPlume.length = 0;
        for (let i = 0; i < 3; i++) {
          const pp = [plumeRoot[0] + backDir[0] * 0.09 * i, plumeRoot[1] + 0.05 - i * 0.04, plumeRoot[2] + backDir[2] * 0.09 * i];
          this.plume.push(pp); this.pPlume.push(pp.slice());
        }
        this.init = true;
      }

      const drag = 0.87;
      const gStep = 8.4 * dt * dt;
      for (const [pts, prev, anc] of [[this.L, this.pL, anchorL], [this.R, this.pR, anchorR]]) {
        pts[0][0] = anc[0]; pts[0][1] = anc[1]; pts[0][2] = anc[2];
        prev[0][0] = anc[0]; prev[0][1] = anc[1]; prev[0][2] = anc[2];
        for (let i = 1; i < this.n; i++) {
          const c = pts[i], p = prev[i];
          const vx = (c[0] - p[0]) * drag;
          const vy = (c[1] - p[1]) * drag;
          const vz = (c[2] - p[2]) * drag;
          p[0] = c[0]; p[1] = c[1]; p[2] = c[2];
          c[0] += vx + backDir[0] * 0.22 * dt;
          c[1] += vy - gStep;
          c[2] += vz + backDir[2] * 0.22 * dt;
        }
        for (let it = 0; it < 3; it++) {
          pts[0][0] = anc[0]; pts[0][1] = anc[1]; pts[0][2] = anc[2];
          for (let i = 1; i < this.n; i++) {
            const d = v3.sub(pts[i], pts[i - 1]);
            const l = v3.len(d) || 1e-4;
            const k = (l - this.seg) / l;
            pts[i][0] -= d[0] * k; pts[i][1] -= d[1] * k; pts[i][2] -= d[2] * k;
            if (pts[i][1] < 0.07) pts[i][1] = 0.07;
          }
        }
      }
      for (let i = 1; i < this.n; i++) {
        const a = this.L[i], b = this.R[i];
        const d = v3.sub(b, a);
        const l = v3.len(d) || 1e-4;
        const want = 0.28 * (1 + i * 0.14);
        const k = ((l - want) / l) * 0.5;
        a[0] += d[0] * k; a[1] += d[1] * k; a[2] += d[2] * k;
        b[0] -= d[0] * k; b[1] -= d[1] * k; b[2] -= d[2] * k;
      }

      // 3 节点盔缨惯性飘动
      this.plume[0][0] = plumeRoot[0]; this.plume[0][1] = plumeRoot[1]; this.plume[0][2] = plumeRoot[2];
      this.pPlume[0][0] = plumeRoot[0]; this.pPlume[0][1] = plumeRoot[1]; this.pPlume[0][2] = plumeRoot[2];
      for (let i = 1; i < 3; i++) {
        const c = this.plume[i], p = this.pPlume[i];
        const vx = (c[0] - p[0]) * 0.84;
        const vy = (c[1] - p[1]) * 0.84;
        const vz = (c[2] - p[2]) * 0.84;
        p[0] = c[0]; p[1] = c[1]; p[2] = c[2];
        c[0] += vx + backDir[0] * 0.35 * dt;
        c[1] += vy - 4.2 * dt * dt;
        c[2] += vz + backDir[2] * 0.35 * dt;
      }
      for (let it = 0; it < 2; it++) {
        this.plume[0][0] = plumeRoot[0]; this.plume[0][1] = plumeRoot[1]; this.plume[0][2] = plumeRoot[2];
        for (let i = 1; i < 3; i++) {
          const d = v3.sub(this.plume[i], this.plume[i - 1]);
          const l = v3.len(d) || 1e-4;
          const k = (l - 0.11) / l;
          this.plume[i][0] -= d[0] * k; this.plume[i][1] -= d[1] * k; this.plume[i][2] -= d[2] * k;
        }
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 3. 分层 2D 像素武者画师（Mask 120×108 · 三阶明暗 + 1px 外轮廓 + 前景肢体分离边）
  // ---------------------------------------------------------------------------
  class PixelHumanoidPainter {
    constructor() {
      this.mask = new Mask(120, 108);
      this.parts = [];
      this.joints = {
        weaponBase: [0, 1, 0],
        weaponTip: [0, 2, 0],
        footL: [0, 0, 0],
        footR: [0, 0, 0],
        thorax: [0, 1.2, 0],
        head: [0, 1.65, 0],
      };
    }

    /**
     * 纯几何解析 21 关节与武器起止世界坐标（供渲染与子帧刀轨采样共用，避免重复数学）
     */
    solveSkeleton(pose) {
      const cfg = WEAPONS[pose.weaponId || 'greatsword'] || WEAPONS.greatsword;
      const cosY = Math.cos(pose.yaw || 0);
      const sinY = Math.sin(pose.yaw || 0);
      const toW = (f, r, u, bx, by, bz) => [
        (bx || 0) + f * cosY + r * sinY,
        (by || 0) + u,
        (bz || 0) - f * sinY + r * cosY,
      ];
      const dirW = (f, r, u) => v3.norm([f * cosY + r * sinY, u, -f * sinY + r * cosY]);

      const squashY = pose.squashY || 1;
      const pelvisY = Math.max(0.46, (0.90 - (pose.pelvisDrop || 0)) * squashY);
      const pelvis = toW(pose.pelvisFwd || 0, pose.pelvisSide || 0, pelvisY, pose.x, 0, pose.z);

      const lumbFlex = pose.lumbarFlex || 0;
      const thorFlex = pose.thoracicFlex || 0;
      const twist = pose.torsoTwist || 0;
      const sideBend = pose.torsoSideBend || 0;
      const torsoYaw = (pose.yaw || 0) + twist;
      const cT = Math.cos(torsoYaw), sT = Math.sin(torsoYaw);
      const toTorsoW = (f, r, u, base) => [
        base[0] + f * cT + r * sT,
        base[1] + u,
        base[2] - f * sT + r * cT,
      ];

      const lumbar = [
        pelvis[0] + Math.sin(lumbFlex) * 0.18 * cT,
        pelvis[1] + Math.cos(lumbFlex) * 0.24,
        pelvis[2] - Math.sin(lumbFlex) * 0.18 * sT,
      ];
      const totalFlex = lumbFlex + thorFlex;
      const chest = [
        lumbar[0] + Math.sin(totalFlex) * 0.25 * cT + Math.sin(sideBend) * 0.12 * sT,
        lumbar[1] + Math.cos(totalFlex) * 0.29,
        lumbar[2] - Math.sin(totalFlex) * 0.25 * sT + Math.sin(sideBend) * 0.12 * cT,
      ];
      const headYaw = (pose.yaw || 0) + twist * 0.5 + (pose.headYaw || 0);
      const head = [
        chest[0] + Math.sin(totalFlex * 0.65) * 0.12 * Math.cos(headYaw),
        chest[1] + 0.24,
        chest[2] - Math.sin(totalFlex * 0.65) * 0.12 * Math.sin(headYaw),
      ];

      const hipL = toW(0, -0.14, -0.02, pelvis[0], pelvis[1], pelvis[2]);
      const hipR = toW(0, 0.14, -0.02, pelvis[0], pelvis[1], pelvis[2]);
      const shL = toTorsoW(0.02, -0.24, -0.03, chest);
      const shR = toTorsoW(0.02, 0.24, -0.03, chest);

      const fLT = pose.footLWorld ? [pose.footLWorld[0], Math.max(0.04, pose.footLWorld[1]), pose.footLWorld[2]] : toW(0.18, -0.14, 0.04, pose.x, 0, pose.z);
      const fRT = pose.footRWorld ? [pose.footRWorld[0], Math.max(0.04, pose.footRWorld[1]), pose.footRWorld[2]] : toW(-0.18, 0.14, 0.04, pose.x, 0, pose.z);
      const legIKL = solveTwoBone(hipL, fLT, 0.46, 0.46, dirW(1.0, -0.22, 0.24));
      const legIKR = solveTwoBone(hipR, fRT, 0.46, 0.46, dirW(1.0, 0.22, 0.24));

      const reachBoost = pose.weaponReachBonus || 0;
      const wa = pose.weaponAnchorLocal || [0.34, -0.14, 0.24];
      const wd = pose.weaponDirLocal || [0.55, 0.18, 0.80];
      const wAnchor = toW(wa[0] + reachBoost, wa[1], wa[2], chest[0], chest[1] - 0.08, chest[2]);
      const wDir = dirW(wd[0], wd[1], wd[2]);

      let targetL, targetR, offAnchor, offDir;
      if (cfg.twoHanded) {
        const frontGrip = v3.add(wAnchor, v3.mul(wDir, 0.10));
        const rearGrip = v3.add(wAnchor, v3.mul(wDir, -0.20));
        if (pose.frontGripSide === 'L') { targetL = frontGrip; targetR = rearGrip; }
        else { targetR = frontGrip; targetL = rearGrip; }
      } else {
        const oa = pose.offHandLocal || [0.36, 0.24, 0.02];
        const od = pose.offDirLocal || [0.85, 0.0, 0.35];
        offAnchor = toW(oa[0], oa[1], oa[2], chest[0], chest[1] - 0.08, chest[2]);
        offDir = dirW(od[0], od[1], od[2]);
        if (pose.frontGripSide === 'L') { targetL = wAnchor; targetR = offAnchor; }
        else { targetR = wAnchor; targetL = offAnchor; }
      }

      const armIKL = solveTwoBone(shL, targetL, 0.32, 0.30, dirW(-0.4, -0.9, -0.5));
      const armIKR = solveTwoBone(shR, targetR, 0.32, 0.30, dirW(-0.4, 0.9, -0.5));
      const handL = armIKL.end, handR = armIKR.end;
      const frontHand = pose.frontGripSide === 'L' ? handL : handR;
      const offHand = pose.frontGripSide === 'L' ? handR : handL;
      const wOrigin = cfg.twoHanded ? v3.add(frontHand, v3.mul(wDir, -0.06)) : frontHand;
      const wGuard = v3.add(wOrigin, v3.mul(wDir, cfg.gripLen * 0.32));
      const wTip = v3.add(wGuard, v3.mul(wDir, cfg.bladeLen));

      this.joints.weaponBase = wGuard;
      this.joints.weaponTip = wTip;
      this.joints.footL = legIKL.end;
      this.joints.footR = legIKR.end;
      this.joints.thorax = chest;
      this.joints.head = head;

      return {
        cfg, dirW, toTorsoW, pelvis, lumbar, chest, head, headYaw,
        hipL, hipR, shL, shR, legIKL, legIKR, armIKL, armIKR,
        handL, handR, offHand, offDir, wOrigin, wDir, wGuard, wTip,
      };
    }

    /**
     * 将生物力学姿态解析为世界骨骼关节点，并通过 Mask 绘出分层像素铠甲骑士
     */
    paint(fb, pose, cape, pal, projFn, flashCol, rimCol) {
      const m = this.mask;
      m.clear();
      this.parts.length = 0;

      const sk = this.solveSkeleton(pose);
      const {
        cfg, dirW, toTorsoW, pelvis, lumbar, chest, head, headYaw,
        hipL, hipR, shL, shR, legIKL, legIKR, armIKL, armIKR,
        handL, handR, offHand, offDir, wOrigin, wDir,
      } = sk;

      // 更新 Verlet 披风与盔缨（传入真实世界锚点）
      if (cape) {
        const capeL = toTorsoW(-0.14, -0.15, 0.02, chest);
        const capeR = toTorsoW(-0.14, 0.15, 0.02, chest);
        const plumeRoot = [head[0] - Math.cos(headYaw) * 0.06, head[1] + 0.15, head[2] + Math.sin(headYaw) * 0.06];
        const backD = dirW(-1, 0, 0);
        cape.step(capeL, capeR, plumeRoot, backD, pose.rawDt || (1 / 60));
      }

      // 投影坐标转换到 Mask 局部空间
      const gScreen = projFn([pose.x, 0, pose.z]);
      const ox = Math.round(gScreen[0] - m.w * 0.5);
      const oy = Math.round(gScreen[1] - m.h + 18);
      const Pj = (w) => {
        const p = projFn(w);
        return [p[0] - ox, p[1] - oy, p[2]];
      };

      const add = (depth, fn) => this.parts.push({ d: depth, fn });
      const dirX = Math.cos(pose.yaw || 0) >= 0 ? 1 : -1;

      const cap = (a, b, r, trip, bias, sepOutline) => {
        const A = Pj(a), B = Pj(b);
        add((A[2] + B[2]) * 0.5 + (bias || 0), () => {
          if (sepOutline) m.capsule(A[0], A[1], B[0], B[1], r + 0.95, K, K, K, dirX);
          m.capsule(A[0], A[1], B[0], B[1], r, trip[0], trip[1], trip[2], dirX);
        });
      };
      const ell = (w, rx, ry, trip, bias, sepOutline) => {
        const A = Pj(w);
        add(A[2] + (bias || 0), () => {
          if (sepOutline) m.ellipse(A[0], A[1], rx + 0.9, ry + 0.9, K, K, K, dirX);
          m.ellipse(A[0], A[1], rx, ry, trip[0], trip[1], trip[2], dirX);
        });
      };

      // --- A. 双链 Verlet 披风 ---
      if (cape && cape.init) {
        for (let i = 0; i < cape.n - 1; i++) {
          const q = [Pj(cape.L[i]), Pj(cape.R[i]), Pj(cape.R[i + 1]), Pj(cape.L[i + 1])];
          const avgD = (q[0][2] + q[1][2] + q[2][2] + q[3][2]) * 0.25;
          const colSeg = i >= cape.n - 2 ? pal.cape[2] : i === 0 ? pal.cape[1] : pal.cape[0];
          add(avgD - 0.16, () => {
            m.poly(q.map((pt) => [pt[0], pt[1]]), colSeg);
          });
        }
      }

      // --- B. 双腿战裤 + 护膝 + 护胫 + 战靴（鞋跟/鞋尖分明） ---
      const footYaw = pose.footYaw !== undefined ? pose.footYaw : (pose.yaw || 0);
      const fwdFoot = [Math.cos(footYaw), 0, -Math.sin(footYaw)];
      for (const [hip, ik, toeLift] of [[hipL, legIKL, pose.toeLiftL || 0], [hipR, legIKR, pose.toeLiftR || 0]]) {
        cap(hip, ik.mid, 2.55, pal.cloth, 0.0, false);
        ell(ik.mid, 2.35, 2.15, pal.armorHi, 0.04, false); // 护膝
        cap(ik.mid, ik.end, 2.25, pal.armor, 0.02, false);  // 护胫
        const heel = [ik.end[0] - fwdFoot[0] * 0.06, ik.end[1], ik.end[2] - fwdFoot[2] * 0.06];
        const toe = [ik.end[0] + fwdFoot[0] * 0.16, ik.end[1] + Math.max(0, toeLift * 0.08), ik.end[2] + fwdFoot[2] * 0.16];
        cap(heel, toe, 2.0, pal.boots, 0.06, false);
        ell(toe, 1.8, 1.35, pal.trim, 0.08, false);
      }

      // --- C. 骨盆 + 金扣腰带 + 战裙甲片 + 宽肩胸甲 ---
      const skL = toTorsoW(0.06, -0.22, -0.24, pelvis);
      const skR = toTorsoW(0.06, 0.22, -0.24, pelvis);
      const skBL = toTorsoW(-0.14, -0.18, -0.22, pelvis);
      const skBR = toTorsoW(-0.14, 0.18, -0.22, pelvis);
      const sPts = [Pj(hipL), Pj(hipR), Pj(skR), Pj(skL)];
      add((sPts[0][2] + sPts[1][2]) * 0.5 + 0.02, () => {
        m.poly(sPts.map((pt) => [pt[0], pt[1]]), pal.cloth[0]);
        const bPts = [Pj(skBL), Pj(skBR), Pj(skR), Pj(skL)];
        m.poly(bPts.map((pt) => [pt[0], pt[1]]), pal.armor[2]);
      });

      cap(pelvis, lumbar, 3.8, pal.cloth, 0.04, false);
      cap(lumbar, chest, 4.4, pal.armor, 0.06, false);
      cap(toTorsoW(0.04, -0.14, -0.02, lumbar), toTorsoW(0.04, 0.14, -0.02, lumbar), 1.35, pal.trim, 0.09, false); // 腰带
      cap(toTorsoW(0.11, -0.11, 0.08, lumbar), toTorsoW(0.11, 0.11, 0.12, chest), 3.1, pal.armorHi, 0.11, false); // 胸甲浮雕
      cap(shL, shR, 2.4, pal.armor, 0.07, false);
      ell([shL[0], shL[1] + 0.05, shL[2]], 3.0, 2.4, pal.armorHi, 0.14, true); // 左肩甲
      ell([shR[0], shR[1] + 0.05, shR[2]], 3.0, 2.4, pal.armorHi, 0.14, true); // 右肩甲

      // --- D. 头盔 + 方向性眼缝 + 3 节点飘动盔缨 ---
      ell(head, 3.6, 3.7, pal.armorHi, 0.16, true);
      const visCenter = [head[0] + Math.cos(headYaw) * 0.13, head[1], head[2] - Math.sin(headYaw) * 0.13];
      const visP = Pj(visCenter);
      const facingCam = Math.sin(headYaw - 0.6) < 0.72;
      add(visP[2] + 0.22, () => {
        if (facingCam) {
          m.rect(visP[0] - 2, visP[1] - 1, 5, 1, K);
          m.px(visP[0] - 1, visP[1] - 1, pal.eye);
          m.px(visP[0] + 1, visP[1] - 1, pal.eye);
        }
      });
      if (cape && cape.plume.length === 3) {
        cap(cape.plume[0], cape.plume[1], 1.45, pal.cape, 0.18, true);
        cap(cape.plume[1], cape.plume[2], 1.05, pal.cape, 0.19, true);
      }

      // --- E. 双臂（带前景 1px 深色分离边，清晰分辨前手/后手握柄位置） ---
      const shLD = Pj(shL)[2], shRD = Pj(shR)[2];
      const sepL = shLD >= shRD - 0.08;
      const sepR = shRD >= shLD - 0.08;
      cap(shL, armIKL.mid, 1.95, pal.armor, 0.08, sepL);
      cap(armIKL.mid, handL, 1.75, pal.armorHi, 0.12, sepL);
      ell(handL, 1.85, 1.85, pose.frontGripSide === 'L' ? pal.trim : pal.skin, 0.18, true);

      cap(shR, armIKR.mid, 1.95, pal.armor, 0.08, sepR);
      cap(armIKR.mid, handR, 1.75, pal.armorHi, 0.12, sepR);
      ell(handR, 1.85, 1.85, pose.frontGripSide === 'R' ? pal.trim : pal.skin, 0.18, true);

      // --- F. 锻造像素武器（主手剑刃 + 副手圆盾/短匕） ---
      const paintBlade = (origin, dirVec, bLen, bHalfW, gSpan, gLen) => {
        const pommel = v3.add(origin, v3.mul(dirVec, -gLen * 0.55));
        const guardC = v3.add(origin, v3.mul(dirVec, gLen * 0.32));
        const midB = v3.add(guardC, v3.mul(dirVec, bLen * 0.62));
        const tip = v3.add(guardC, v3.mul(dirVec, bLen));
        let side = v3.cross(dirVec, [0, 1, 0]);
        if (v3.len(side) < 0.15) side = v3.cross(dirVec, [1, 0, 0]);
        side = v3.norm(side);
        const gL = v3.add(guardC, v3.mul(side, gSpan));
        const gR = v3.sub(guardC, v3.mul(side, gSpan));
        cap(pommel, guardC, 1.05, P.wood, 0.22, true);
        cap(gL, gR, 1.15, P.gold, 0.24, true);
        cap(guardC, midB, bHalfW, P.steel, 0.25, true);
        cap(midB, tip, Math.max(0.7, bHalfW * 0.65), P.steel, 0.26, true);
        // 血槽/剑脊高光细线
        const tipP = Pj(tip), gP = Pj(guardC);
        add((tipP[2] + gP[2]) * 0.5 + 0.28, () => {
          m.px(Math.round(tipP[0]), Math.round(tipP[1]), P.W);
        });
      };

      paintBlade(wOrigin, wDir, cfg.bladeLen, cfg.bladeHalfW, cfg.guardSpan, cfg.gripLen);

      if (cfg.offShield && offDir) {
        const sc = v3.add(offHand, v3.mul(offDir, 0.12));
        const sP = Pj(sc);
        add(sP[2] + 0.28, () => {
          m.ellipse(sP[0], sP[1], 7.4, 8.2, K, K, K, dirX);
          m.ellipse(sP[0], sP[1], 6.4, 7.2, P.gold[0], P.gold[1], P.gold[2], dirX);
          m.ellipse(sP[0], sP[1], 4.8, 5.4, pal.shield[0], pal.shield[1], pal.shield[2], dirX);
          m.ellipse(sP[0], sP[1], 1.7, 1.7, P.steel[0], P.steel[1], P.steel[2], dirX);
        });
      } else if (cfg.offDagger && offDir) {
        paintBlade(offHand, offDir, 0.54, 1.05, 0.14, 0.16);
      }

      // 按屏幕纵深排序绘制所有分层图元，再统一扫描 1px 外轮廓
      this.parts.sort((a, b) => a.d - b.d);
      for (let i = 0; i < this.parts.length; i++) this.parts[i].fn();
      m.outline(K);
      if (rimCol) m.rimOutline(rimCol, 'front', dirX);

      // 将 Mask Blit 到目标软件帧缓冲
      m.blit(fb, ox, oy, {
        flashCol: flashCol || 0,
        flashKeepOutline: true,
      });
    }
  }

  // ---------------------------------------------------------------------------
  // 4. 2D 像素演武场缓存地面 + 火盆石柱 + 子帧 Bayer 刀轨 + AOE 特效池
  // ---------------------------------------------------------------------------
  class PixelOverviewStage {
    constructor(canvasMain, canvasOff) {
      this.canvasMain = canvasMain;
      this.canvasOff = canvasOff || null;
      this.ctxMain = canvasMain ? canvasMain.getContext('2d') : null;
      this.ctxOff = canvasOff ? canvasOff.getContext('2d') : null;
      this.fb = new FB(FW, FH);
      this.fbOff = new FB(FW, FH);

      this.viewPreset = 'oblique_side';
      this.azOffsetDeg = 0;
      this.compare = false;

      this.playerPainter = new PixelHumanoidPainter();
      this.enemyPainter = new PixelHumanoidPainter();
      this.offPlayerPainter = new PixelHumanoidPainter();
      this.offEnemyPainter = new PixelHumanoidPainter();

      this.playerCape = new VerletDualCape();
      this.enemyCape = new VerletDualCape();
      this.offPlayerCape = new VerletDualCape();
      this.offEnemyCape = new VerletDualCape();

      this.playerTrail = [];
      this.enemyTrail = [];
      this.sparks = [];
      this.footprints = [];
      this.cracks = [];
      this.fireballs = [];
      this.bolts = [];
      this.tags = [];

      this.floorCache = {};
      this.vignetteMask = this._buildVignette();

      this.props = [
        { kind: 'pillar',  x: -3.2, y: 0, z: -2.4, h: 30, broken: 0.35 },
        { kind: 'brazier', x: -2.2, y: 0, z: -2.5 },
        { kind: 'brazier', x:  2.2, y: 0, z: -2.5 },
        { kind: 'pillar',  x:  3.2, y: 0, z: -2.4, h: 26, broken: 0.70 },
        { kind: 'rubble',  x: -3.6, y: 0, z:  1.1 },
        { kind: 'rubble',  x:  3.6, y: 0, z:  1.2 },
      ];
    }

    setViewPreset(presetId, azOffsetDeg) {
      if (presetId && VIEW_PRESETS[presetId]) this.viewPreset = presetId;
      if (azOffsetDeg !== undefined) this.azOffsetDeg = clamp(azOffsetDeg, -50, 50);
      return this.viewPreset;
    }

    _buildVignette() {
      const m = new Uint8Array(FW * FH);
      for (let sy = 0; sy < FH; sy++) {
        for (let sx = 0; sx < FW; sx++) {
          const dx = (sx - FW * 0.5) / (FW * 0.5);
          const dy = (sy - FH * 0.5) / (FH * 0.5);
          const vg = clamp((dx * dx * 0.72 + dy * dy - 0.58) * 1.15, 0, 1);
          m[sy * FW + sx] = vg > 0 && bayerPass(sx, sy, vg * 0.75) ? 1 : 0;
        }
      }
      return m;
    }

    _project(w, focusX, focusZ, shakeX, shakeY, presetOverride) {
      const p = VIEW_PRESETS[presetOverride || this.viewPreset] || VIEW_PRESETS.oblique_side;
      const az = ((p.azDeg + this.azOffsetDeg) * Math.PI) / 180;
      const el = (p.elDeg * Math.PI) / 180;
      const sc = p.pxPerM;
      const dx = w[0] - focusX;
      const dy = w[1];
      const dz = w[2] - focusZ;
      const camX = dx * Math.cos(az) - dz * Math.sin(az);
      const depth = dx * Math.sin(az) + dz * Math.cos(az);
      const sx = FW * 0.5 + camX * sc + (shakeX || 0);
      const sy = FH * 0.65 + depth * Math.sin(el) * sc - dy * Math.cos(el) * sc + (shakeY || 0);
      return [sx, sy, depth];
    }

    _getFloorFB(presetId) {
      const key = `${presetId}_${Math.round(this.azOffsetDeg)}`;
      if (this.floorCache[key]) return this.floorCache[key];

      const p = VIEW_PRESETS[presetId] || VIEW_PRESETS.oblique_side;
      const az = ((p.azDeg + this.azOffsetDeg) * Math.PI) / 180;
      const el = (p.elDeg * Math.PI) / 180;
      const sc = p.pxPerM;
      const sinEl = Math.max(0.18, Math.sin(el));
      const cosAz = Math.cos(az), sinAz = Math.sin(az);

      // 缓存比单屏大一些以便相机轻微跟随与震屏偏移无边缘漏底
      const padX = 48, padY = 32;
      const cw = FW + padX * 2, ch = FH + padY * 2;
      const cache = new FB(cw, ch);
      const T = 0.68;

      for (let by = 0; by < ch; by++) {
        const sy = by - padY;
        const depth = (sy - FH * 0.65) / (sinEl * sc);
        for (let bx = 0; bx < cw; bx++) {
          const sx = bx - padX;
          const camX = (sx - FW * 0.5) / sc;
          const wx = camX * cosAz + depth * sinAz;
          const wz = -camX * sinAz + depth * cosAz;

          const ti = Math.floor(wx / T), tj = Math.floor(wz / T);
          const u = wx / T - ti, v = wz / T - tj;
          const th = hash2(ti, tj);
          const nz = hash2(bx, by);
          const moss = vnoise(wx * 1.1 + 2.3, wz * 1.1 - 1.4) * 0.72 + vnoise(wx * 3.1, wz * 3.1) * 0.28;

          const tones = [P.g1, P.g2, P.g2, P.g3];
          let c = tones[Math.floor(th * 4)];
          if (u + v < 0.48 && bayerPass(bx, by, 0.38)) c = th > 0.5 ? P.g3 : P.g4;
          if (u + v > 1.56 && bayerPass(bx, by, 0.42)) c = P.g1;
          if (nz > 0.94) c = P.g0;
          if (nz < 0.04) c = P.g4;
          if (moss > 0.62 && bayerPass(bx, by, (moss - 0.62) * 3.8)) c = moss > 0.72 ? P.moss1 : P.moss0;
          if (moss > 0.80 && nz > 0.62) c = P.moss2;

          const edge = u < 0.065 || v < 0.065 || u > 0.97 || v > 0.97;
          if (edge) c = (moss > 0.66 && nz > 0.45) ? P.moss0 : P.grout;
          if (th > 0.84 && Math.abs(u - v) < 0.035 && u > 0.2 && u < 0.82) c = P.grout;

          // 演武圈石板嵌环 (R = 2.95m)
          const r = Math.hypot(wx, wz);
          if (Math.abs(r - 2.95) < 0.055) c = (r < 2.95) ? P.ringHi : P.ring;

          // 外缘渐隐融入深蓝夜雾
          const fade = clamp((r - 3.6) / 2.2, 0, 1);
          if (fade > 0 && bayerPass(bx, by, fade)) c = fade > 0.72 ? P.fog : P.g0;
          if (fade > 0.96) c = P.fog;

          cache.u32[by * cw + bx] = c;
        }
      }
      this.floorCache[key] = { fb: cache, padX, padY };
      return this.floorCache[key];
    }

    recordTrailSample(who, pose) {
      const painter = who === 'player' ? this.playerPainter : this.enemyPainter;
      const sk = painter.solveSkeleton(pose);
      const wCfg = WEAPONS[pose.weaponId || 'greatsword'] || WEAPONS.greatsword;
      this.pushTrail(who, sk.wGuard, sk.wTip, who === 'player' ? wCfg.trailPal : ['#fff0f0', '#ff646e', '#991e28']);
    }

    pushTrail(who, baseW, tipW, palTriplet) {
      const list = who === 'player' ? this.playerTrail : this.enemyTrail;
      list.push({ base: baseW.slice(), tip: tipW.slice(), age: 0, pal: palTriplet });
      if (list.length > 14) list.shift();
    }

    burstSparks(wPos, count, colHex, speed) {
      for (let i = 0; i < (count || 8); i++) {
        const a = (i / (count || 8)) * Math.PI * 2 + (Math.random() - 0.5) * 0.5;
        const spd = (speed || 3.4) * (0.45 + Math.random() * 0.75);
        this.sparks.push({
          x: wPos[0], y: wPos[1], z: wPos[2],
          vx: Math.cos(a) * spd, vy: 1.4 + Math.random() * 2.4, vz: Math.sin(a) * spd,
          life: 0.22 + Math.random() * 0.14, maxLife: 0.36,
          col: colHex ? hexToABGR(colHex, 255) : P.spark,
        });
      }
      if (this.sparks.length > 80) this.sparks.splice(0, this.sparks.length - 80);
    }

    spawnFootprint(x, z, yaw, footSide, isPlantSnap) {
      this.footprints.push({
        x, z, yaw, footSide, isPlantSnap: !!isPlantSnap,
        life: 2.2, maxLife: 2.2,
      });
      if (this.footprints.length > 36) this.footprints.shift();
    }

    spawnCrack(x, z) {
      this.cracks.push({ x, z, life: 2.6, maxLife: 2.6 });
      if (this.cracks.length > 10) this.cracks.shift();
    }

    spawnTag(wPos, text, colHex) {
      // 若同区域已有浮动标签则替换为最新或上下错开，防止像素文字叠字
      for (let i = this.tags.length - 1; i >= 0; i--) {
        if (Math.hypot(this.tags[i].x - wPos[0], this.tags[i].z - wPos[2]) < 1.35) {
          this.tags.splice(i, 1);
        }
      }
      this.tags.push({ x: wPos[0], y: wPos[1], z: wPos[2], text, col: hexToABGR(colHex || '#ffd95e', 255), life: 0.72, maxLife: 0.72 });
      if (this.tags.length > 6) this.tags.shift();
    }

    spawnFireball(fromX, fromZ, targetX, targetZ) {
      const dx = targetX - fromX, dz = targetZ - fromZ;
      const dist = Math.hypot(dx, dz) || 1;
      this.fireballs.push({
        active: true, phase: 'fly',
        x: fromX, y: 1.05, z: fromZ,
        vx: (dx / dist) * 12.5, vz: (dz / dist) * 12.5,
        targetX, targetZ, life: 0.72, hit: false,
      });
    }

    spawnLightning(fromPos, toPos) {
      const pts = [];
      for (let i = 0; i < 9; i++) {
        const u = i / 8;
        const jx = (i === 0 || i === 8) ? 0 : Math.sin(i * 7.3 + fromPos[0]) * 0.22;
        const jy = (i === 0 || i === 8) ? 0 : Math.cos(i * 5.1) * 0.20 + Math.sin(u * Math.PI) * 0.35;
        const jz = (i === 0 || i === 8) ? 0 : Math.sin(i * 11.7) * 0.22;
        pts.push([lerp(fromPos[0], toPos[0], u) + jx, lerp(fromPos[1], toPos[1], u) + jy, lerp(fromPos[2], toPos[2], u) + jz]);
      }
      this.bolts.push({ pts, life: 0.26, maxLife: 0.26 });
      this.burstSparks(toPos, 8, '#6be0ff', 3.8);
    }

    updateVfx(dt, frozen, onAoeDetonate) {
      const trailDt = frozen ? dt * 0.25 : dt;
      for (const tr of [this.playerTrail, this.enemyTrail]) {
        for (let i = tr.length - 1; i >= 0; i--) {
          tr[i].age += trailDt;
          if (tr[i].age > 0.16) tr.splice(i, 1);
        }
      }
      const vdt = frozen ? dt * 0.35 : dt;
      for (let i = this.sparks.length - 1; i >= 0; i--) {
        const s = this.sparks[i];
        s.life -= vdt;
        if (s.life <= 0) { this.sparks.splice(i, 1); continue; }
        s.vy -= 11.5 * vdt;
        s.x += s.vx * vdt; s.y += s.vy * vdt; s.z += s.vz * vdt;
        if (s.y < 0.04) { s.y = 0.04; s.vy *= -0.4; }
      }
      for (let i = this.footprints.length - 1; i >= 0; i--) {
        this.footprints[i].life -= vdt;
        if (this.footprints[i].life <= 0) this.footprints.splice(i, 1);
      }
      for (let i = this.cracks.length - 1; i >= 0; i--) {
        this.cracks[i].life -= vdt;
        if (this.cracks[i].life <= 0) this.cracks.splice(i, 1);
      }
      for (let i = this.tags.length - 1; i >= 0; i--) {
        this.tags[i].life -= vdt;
        this.tags[i].y += 0.32 * vdt;
        if (this.tags[i].life <= 0) this.tags.splice(i, 1);
      }
      for (let i = this.bolts.length - 1; i >= 0; i--) {
        this.bolts[i].life -= vdt;
        if (this.bolts[i].life <= 0) this.bolts.splice(i, 1);
      }
      for (let i = this.fireballs.length - 1; i >= 0; i--) {
        const fb = this.fireballs[i];
        fb.life -= vdt;
        if (fb.phase === 'fly') {
          fb.x += fb.vx * vdt;
          fb.z += fb.vz * vdt;
          const d = Math.hypot(fb.x - fb.targetX, fb.z - fb.targetZ);
          if (d < 0.35 || fb.life <= 0.34) {
            fb.phase = 'boom';
            fb.life = 0.28;
            this.burstSparks([fb.x, 0.75, fb.z], 12, '#ff8f32', 4.5);
            this.spawnCrack(fb.x, fb.z);
            if (!fb.hit && onAoeDetonate) {
              fb.hit = true;
              onAoeDetonate(fb.x, fb.z, 1.55);
            }
          }
        } else if (fb.life <= 0) {
          this.fireballs.splice(i, 1);
        }
      }
    }

    clearVfx() {
      this.playerTrail.length = 0;
      this.enemyTrail.length = 0;
      this.sparks.length = 0;
      this.footprints.length = 0;
      this.cracks.length = 0;
      this.fireballs.length = 0;
      this.bolts.length = 0;
      this.tags.length = 0;
      this.playerCape.reset();
      this.enemyCape.reset();
      this.offPlayerCape.reset();
      this.offEnemyCape.reset();
    }

    _drawProp(fb, pr, projFn, tick) {
      const g = projFn([pr.x, 0, pr.z]);
      const x = Math.round(g[0]), y = Math.round(g[1]);
      if (pr.kind === 'pillar') {
        const h = pr.h;
        fb.ditherEllipse(x, y + 1, 9, 4, P.fog, 0.55);
        fb.rect(x - 6, y - h, 12, h, P.g3);
        fb.rect(x - 6, y - h, 4, h, P.g4);
        fb.rect(x + 2, y - h, 4, h, P.g2);
        for (let i = 5; i < h; i += 7) fb.line(x - 6, y - i, x + 5, y - i, P.g1, 1);
        fb.rect(x - 7, y - 4, 14, 4, P.g2);
        const bh = Math.round(4 + pr.broken * 4);
        fb.tri(x - 6, y - h, x + 6, y - h, x + 6, y - h - bh, P.g4);
        fb.line(x - 7, y - h, x - 7, y, K, 1);
        fb.line(x + 6, y - h - bh, x + 6, y, K, 1);
        fb.line(x - 7, y - h, x + 6, y - h - bh, K, 1);
        fb.ditherRect(x - 6, y - h + 6, 3, h - 10, P.moss0, 0.35);
      } else if (pr.kind === 'brazier') {
        const fl = Math.sin(tick * 0.31 + pr.x * 3) * 0.5 + Math.sin(tick * 0.17) * 0.5;
        fb.ditherEllipse(x, y + 2, 22 + fl * 1.5, 10 + fl * 0.6, P.torchGlow, 0.24);
        fb.ditherEllipse(x, y + 2, 11 + fl, 5, P.torchGlow2, 0.32);
        fb.rect(x - 1, y - 9, 3, 9, P.iron[2]);
        fb.rect(x - 4, y - 12, 9, 3, P.iron[0]);
        fb.line(x - 5, y - 12, x + 5, y - 12, K, 1);
        fb.line(x - 4, y - 9, x + 4, y - 9, K, 1);
        const fh = 6 + Math.round(fl * 2);
        fb.tri(x - 3, y - 12, x + 4, y - 12, x + Math.round(fl), y - 12 - fh, P.torch1);
        fb.tri(x - 1, y - 12, x + 2, y - 12, x + Math.round(fl * 0.5), y - 13 - Math.round(fh * 0.6), P.torch2);
      } else if (pr.kind === 'rubble') {
        fb.ditherEllipse(x, y + 1, 7, 3, P.fog, 0.55);
        fb.rect(x - 5, y - 3, 5, 3, P.g3);
        fb.rect(x - 4, y - 3, 3, 1, P.g4);
        fb.rect(x + 1, y - 2, 4, 2, P.g2);
        fb.rect(x - 1, y - 5, 3, 2, P.g4);
      }
    }

    _drawTrail(fb, list, projFn) {
      if (list.length < 2) return;
      for (let i = 1; i < list.length; i++) {
        const s0 = list[i - 1], s1 = list[i];
        const pal = s1.pal || ['#ffffff', '#ffd95e', '#cc6b1e'];
        const cHi = hexToABGR(pal[0], 255);
        const cMid = hexToABGR(pal[1], 255);
        const cSh = hexToABGR(pal[2], 255);
        const b0 = projFn(v3.add(s0.base, v3.mul(v3.sub(s0.tip, s0.base), 0.34)));
        const b1 = projFn(v3.add(s1.base, v3.mul(v3.sub(s1.tip, s1.base), 0.34)));
        const t0 = projFn(s0.tip);
        const t1 = projFn(s1.tip);
        const u = i / (list.length - 1);
        const alpha = 0.25 + 0.50 * u;
        const fillTri = (p0, p1, p2, cCol) => {
          const minX = Math.max(0, Math.floor(Math.min(p0[0], p1[0], p2[0])));
          const maxX = Math.min(FW - 1, Math.ceil(Math.max(p0[0], p1[0], p2[0])));
          const minY = Math.max(0, Math.floor(Math.min(p0[1], p1[1], p2[1])));
          const maxY = Math.min(FH - 1, Math.ceil(Math.max(p0[1], p1[1], p2[1])));
          const area = (p1[0] - p0[0]) * (p2[1] - p0[1]) - (p1[1] - p0[1]) * (p2[0] - p0[0]);
          if (Math.abs(area) < 0.25) return;
          const sg = area > 0 ? 1 : -1;
          for (let y = minY; y <= maxY; y++) {
            const row = y * FW;
            for (let x = minX; x <= maxX; x++) {
              const e0 = ((p1[0] - p0[0]) * (y + 0.5 - p0[1]) - (p1[1] - p0[1]) * (x + 0.5 - p0[0])) * sg;
              const e1 = ((p2[0] - p1[0]) * (y + 0.5 - p1[1]) - (p2[1] - p1[1]) * (x + 0.5 - p1[0])) * sg;
              const e2 = ((p0[0] - p2[0]) * (y + 0.5 - p2[1]) - (p0[1] - p2[1]) * (x + 0.5 - p2[0])) * sg;
              if (e0 >= 0 && e1 >= 0 && e2 >= 0 && bayerPass(x, y, alpha)) fb.u32[row + x] = cCol;
            }
          }
        };
        const segC = u > 0.65 ? cMid : cSh;
        fillTri(b0, t0, t1, segC);
        fillTri(b0, t1, b1, segC);
        if (u > 0.4) fb.line(Math.round(t0[0]), Math.round(t0[1]), Math.round(t1[0]), Math.round(t1[1]), cHi, 1);
      }
    }

    _renderOneFB(fb, scene, isOffMode) {
      const fx = scene.focusX || 0, fz = scene.focusZ || 0;
      const sx = isOffMode ? 0 : (scene.shakeX || 0);
      const sy = isOffMode ? 0 : (scene.shakeY || 0);
      const projFn = (w) => this._project(w, fx, fz, sx, sy);

      // 1. 铺放缓存像素石板地面（按相机追踪偏移）
      const floorData = this._getFloorFB(this.viewPreset);
      const originS = this._project([0, 0, 0], fx, fz, sx, sy);
      const zeroS = this._project([0, 0, 0], 0, 0, 0, 0);
      const shiftX = Math.round(originS[0] - zeroS[0]);
      const shiftY = Math.round(originS[1] - zeroS[1]);
      const cFB = floorData.fb;
      for (let y = 0; y < FH; y++) {
        const sySrc = clamp(y + floorData.padY - shiftY, 0, cFB.h - 1);
        const dstRow = y * FW;
        const srcRow = sySrc * cFB.w;
        for (let x = 0; x < FW; x++) {
          const sxSrc = clamp(x + floorData.padX - shiftX, 0, cFB.w - 1);
          let c = cFB.u32[srcRow + sxSrc];
          if (this.vignetteMask[dstRow + x]) c = P.fog;
          fb.u32[dstRow + x] = c;
        }
      }

      // 2. 地面裂痕、足印与站姿方位罗盘
      for (const cr of this.cracks) {
        const cp = projFn([cr.x, 0, cr.z]);
        const cx = Math.round(cp[0]), cy = Math.round(cp[1]);
        fb.line(cx - 7, cy - 2, cx + 6, cy + 2, P.crack, 1);
        fb.line(cx - 3, cy + 3, cx + 4, cy - 3, P.crack, 1);
      }
      if (!isOffMode) {
        for (const fp of this.footprints) {
          const p = projFn([fp.x, 0.01, fp.z]);
          const px = Math.round(p[0]), py = Math.round(p[1]);
          const fc = fp.isPlantSnap ? P.gold[1] : P.compass;
          if (bayerPass(px, py, fp.life / fp.maxLife)) fb.rect(px - 1, py - 1, 3, 2, fc);
        }
      }

      // 玩家脚下 8 向朝向罗盘环
      const pc = projFn([scene.playerPose.x, 0.01, scene.playerPose.z]);
      fb.ditherEllipse(Math.round(pc[0]), Math.round(pc[1]), 14, 7, P.fog, 0.55);
      const pYaw = scene.playerPose.yaw || 0;
      const tipW = [scene.playerPose.x + Math.cos(pYaw) * 0.52, 0.02, scene.playerPose.z - Math.sin(pYaw) * 0.52];
      const tipS = projFn(tipW);
      fb.line(Math.round(pc[0]), Math.round(pc[1]), Math.round(tipS[0]), Math.round(tipS[1]), P.compassArrow, 1);
      fb.rect(Math.round(tipS[0]) - 1, Math.round(tipS[1]) - 1, 2, 2, P.compassArrow);

      // 敌方接地影
      const ec = projFn([scene.enemyPose.x, 0.01, scene.enemyPose.z]);
      fb.ditherEllipse(Math.round(ec[0]), Math.round(ec[1]), 13, 6, P.fog, 0.55);

      // 火球 AOE 地面警戒环
      for (const fball of this.fireballs) {
        const rp = projFn([fball.targetX, 0.02, fball.targetZ]);
        const rx = Math.round(rp[0]), ry = Math.round(rp[1]);
        const radX = fball.phase === 'boom' ? 30 : 24;
        const radY = Math.round(radX * 0.48);
        for (let a = 0; a < 28; a++) {
          const th = (a / 28) * Math.PI * 2;
          const x0 = Math.round(rx + Math.cos(th) * radX);
          const y0 = Math.round(ry + Math.sin(th) * radY);
          fb.px(x0, y0, fball.phase === 'boom' ? P.aoeRingHi : P.aoeRing);
        }
      }

      // 3. 按场景纵深排序绘制场景道具与双武者
      const pPainter = isOffMode ? this.offPlayerPainter : this.playerPainter;
      const ePainter = isOffMode ? this.offEnemyPainter : this.enemyPainter;
      const pCape = isOffMode ? this.offPlayerCape : this.playerCape;
      const eCape = isOffMode ? this.offEnemyCape : this.enemyCape;

      const items = [];
      for (const pr of this.props) {
        const g = projFn([pr.x, 0, pr.z]);
        items.push({ d: g[2], draw: () => this._drawProp(fb, pr, projFn, scene.tick) });
      }
      const pDepth = projFn([scene.playerPose.x, 0, scene.playerPose.z])[2];
      const eDepth = projFn([scene.enemyPose.x, 0, scene.enemyPose.z])[2];
      items.push({
        d: pDepth,
        draw: () => pPainter.paint(
          fb,
          isOffMode ? scene.offPlayerPose : scene.playerPose,
          pCape, PAL_PLAYER, projFn,
          (!isOffMode && scene.playerFlash) ? col('#ff6b6b') : 0,
          (!isOffMode && scene.playerRim) ? col('#ffd95e') : 0
        ),
      });
      items.push({
        d: eDepth,
        draw: () => ePainter.paint(
          fb,
          isOffMode ? scene.offEnemyPose : scene.enemyPose,
          eCape, PAL_ENEMY, projFn,
          (!isOffMode && scene.enemyFlash) ? col('#ffe29c') : 0,
          0
        ),
      });
      items.sort((a, b) => a.d - b.d);
      for (let i = 0; i < items.length; i++) items[i].draw();

      // 4. 子帧 Bayer 刀轨、火星、火球、闪电链与像素浮动标签
      if (!isOffMode) {
        this._drawTrail(fb, this.playerTrail, projFn);
        this._drawTrail(fb, this.enemyTrail, projFn);

        for (const sp of this.sparks) {
          const p = projFn([sp.x, sp.y, sp.z]);
          fb.rect(Math.round(p[0]), Math.round(p[1]), sp.life > 0.14 ? 2 : 1, 1, sp.col);
        }
        for (const fball of this.fireballs) {
          const p = projFn([fball.x, fball.y, fball.z]);
          const fx2 = Math.round(p[0]), fy2 = Math.round(p[1]);
          const r = fball.phase === 'boom' ? 11 : 5;
          fb.ditherEllipse(fx2, fy2, r + 2, r + 2, P.fireOuter, 0.72);
          fb.ellipse(fx2, fy2, r, r, P.fireMid);
          fb.ellipse(fx2, fy2, Math.max(2, (r * 0.55) | 0), Math.max(2, (r * 0.55) | 0), P.fireCore);
        }
        for (const b of this.bolts) {
          for (let i = 1; i < b.pts.length; i++) {
            const p0 = projFn(b.pts[i - 1]), p1 = projFn(b.pts[i]);
            fb.line(Math.round(p0[0]), Math.round(p0[1]), Math.round(p1[0]), Math.round(p1[1]), P.bolt, 2);
            fb.line(Math.round(p0[0]), Math.round(p0[1]), Math.round(p1[0]), Math.round(p1[1]), P.boltCore, 1);
          }
        }
        for (const tg of this.tags) {
          const p = projFn([tg.x, tg.y, tg.z]);
          const tx = clamp(Math.round(p[0] - tg.text.length * 2.5), 4, FW - tg.text.length * 5 - 4);
          const ty = clamp(Math.round(p[1]), 6, FH - 10);
          fb.text(tg.text, tx + 1, ty + 1, K, 1);
          fb.text(tg.text, tx, ty, tg.col, 1);
        }
      }

      // 受击/顿帧暗角（克制 ≤20% 压暗，不闪白屏）
      if (!isOffMode && scene.dimBg && scene.dimBg < 0.99) {
        for (let y = 0; y < FH; y++) {
          for (let x = 0; x < FW; x++) {
            if (((x + y) & 1) === 0 && (x < 28 || x > FW - 28 || y < 18 || y > FH - 18)) {
              fb.u32[y * FW + x] = P.fog;
            }
          }
        }
      }

      // 双屏对比角标
      if (this.compare) {
        const label = isOffMode ? 'OFF: ARM-ONLY LINEAR' : 'ON: P1-P5 KINETICS';
        const cTag = isOffMode ? col('#ff7a84') : col('#79f09c');
        fb.rect(4, 4, label.length * 5 + 6, 9, K);
        fb.text(label, 7, 6, cTag, 1);
      }
    }

    render(scene) {
      if (this.compare && this.ctxOff) {
        this._renderOneFB(this.fbOff, scene, true);
        this.fbOff.present(this.ctxOff, 2);
        this._renderOneFB(this.fb, scene, false);
        if (this.ctxMain) this.fb.present(this.ctxMain, 2);
      } else {
        this._renderOneFB(this.fb, scene, false);
        if (this.ctxMain) this.fb.present(this.ctxMain, 4);
      }
    }
  }

  root.PixelOverviewStage = {
    FW,
    FH,
    WEAPONS,
    VIEW_PRESETS,
    PixelOverviewStage,
    clamp,
    lerp,
    lerpAngle,
  };
})(typeof window !== 'undefined' ? window : globalThis);
