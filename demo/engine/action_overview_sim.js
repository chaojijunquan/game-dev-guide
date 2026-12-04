/**
 * action_overview_sim.js - 《动作经验概述》14 项动作规律 + Capcom 五阶段惯性全功能仿真与实验室控制器
 *
 * 100% 落地《动作经验概述.txt》全部 14 项核心规律：
 *  1. 待机呼吸
 *  2. 原地左/右转身 15° / 45° / 90° / 180° / 360°
 *  3. 向前/向后匀速走 + 走动迈步渐转（左脚迈出空中渐转 7.5°/22.5° → 踩稳 → 右脚迈出再转，循环完成 15°..360°）
 *  4. 向前匀速跑动 + 急速冲刺转向（迈脚腾空 0° 锁向不转 → 踩稳瞬间蹬地猛转 7.5°/22.5° 同时跨出另一脚，循环完成 15°..360°）
 *  5. 受击-轻 / 受击-重
 *  6. 武器站姿/起手（左脚在前↔左手握前段触达更远 / 右脚在前反之；高架/低架顺逆势变架耗时；对峙切架加快防御）
 *  7. 武器五阶段攻击 P1 准备 → P2 拉伸蓄力 → P3 极速释放（脚→膝髋+2f→腰背弯曲+4f→肩肘+6f→腕刃动力链）→ P4 惯性硬直(禁取消) → P5 硬直恢复
 *     + 4 武器重量倍率 (0.55×/0.85×/1.05×/1.65×) + 轻连轻 / P5 可接他攻 / 重攻 P5 禁普攻唯必杀强取消
 *     + 7 斩起手（上/左上/左/左下/右上/右/右下）对角停刀、上方劈砍 P4 最大(1.35×)并归右、左/右突刺换侧
 *  8. 武器防御 3 阶段 G1 抬起(无防) → G2 防御持续(3 向：正面/左/右，同向泄力零硬直，错向或超限进破防受击) → G3 结束硬直(禁防/闪，唯可接偏斜)
 *  9. 武器偏斜 4 阶段 D1 准备(7 向) → D2 主动迎击化解(划开敌刃侧移零硬直，敌技巧更高进 D3，敌技巧+力量极大进无防备受击) → D3 偏斜硬直(禁一切) → D4 恢复(可闪/再偏斜，禁格挡)
 * 10. 武器被化解 2 阶段 B1 顺向踉跄 → B2 恢复(禁防/闪，唯可接偏斜自救)
 * 11. 武器闪避 4 阶段 E1 准备(非无敌) → E2 闪避 8 向(避物理但吃火球术/闪电链等范围效果 AOE) → E3 闪避硬直(禁一切) → E4 恢复(可接偏斜/闪避轻反击，重攻须等完全恢复)
 * 12. 偏斜反击（跳过 P1 直入 P2 蓄力→P3 反击，B1 必中 / B2 可偏斜自救） & 闪避反击
 * 13. 武器格挡受击（上半身泄力微仰，零硬直立回）
 * 14. 无防备受击（8 向：顺反方向连退 2 步踉跄 → 弯腰泄力 → 转身恢复，期间再被打重置）
 */
(function (root) {
  'use strict';

  const StageNS = root.PixelOverviewStage;
  const Core = root.PixelActionCore;
  if (!StageNS || !Core) throw new Error('action_overview_sim.js 需要先加载 pixel_action_core.js 与 pixel_overview_stage.js');

  const { PixelOverviewStage, WEAPONS, VIEW_PRESETS, clamp, lerp, lerpAngle } = StageNS;
  const { PixelAudio } = Core;

  const SLASH_DIRS = {
    up:        { label: '上劈 (Vertical)',      start: [0.15, 0.0, 0.85],  stop: [0.35, 0.15, -0.52], diag: '下方斜停 · 上劈 P4 惯性最大(1.35×)并归右', poiseMul: 1.35 },
    up_left:   { label: '左上斜劈',             start: [0.15, -0.65, 0.72], stop: [0.42, 0.58, -0.45], diag: '停在右下对角', poiseMul: 1.08 },
    left:      { label: '左横斩',               start: [0.15, -0.82, 0.12], stop: [0.45, 0.80, -0.08], diag: '停在右侧对角', poiseMul: 1.0 },
    down_left: { label: '左下斜撩',             start: [0.12, -0.68, -0.58], stop: [0.42, 0.62, 0.58], diag: '停在右上对角', poiseMul: 1.05 },
    up_right:  { label: '右上斜劈',             start: [0.15, 0.65, 0.72],  stop: [0.42, -0.58, -0.45], diag: '停在左下对角', poiseMul: 1.08 },
    right:     { label: '右横斩',               start: [0.15, 0.82, 0.12],  stop: [0.45, -0.80, -0.08], diag: '停在左侧对角', poiseMul: 1.0 },
    down_right:{ label: '右下斜撩',             start: [0.12, 0.68, -0.58], stop: [0.42, -0.62, 0.58], diag: '停在左上对角', poiseMul: 1.05 },
  };

  const GUARD_DIRS_3 = {
    front: { label: '正面防', anchor: [0.50, 0.0, 0.22], dir: [0.22, 0.0, 0.96] },
    left:  { label: '左侧防', anchor: [0.46, -0.34, 0.20], dir: [0.25, -0.55, 0.78] },
    right: { label: '右侧防', anchor: [0.46, 0.34, 0.20], dir: [0.25, 0.55, 0.78] },
  };

  const DEFLECT_DIRS_7 = {
    up_left:    { label: '左上偏斜', stepSide: -0.55, sweepFrom: [0.42, -0.52, 0.55], sweepTo: [0.54, 0.36, -0.18], side3: 'left' },
    left:       { label: '左偏斜',   stepSide: -0.62, sweepFrom: [0.42, -0.65, 0.10], sweepTo: [0.54, 0.42, 0.16],  side3: 'left' },
    down_left:  { label: '左下偏斜', stepSide: -0.55, sweepFrom: [0.40, -0.52, -0.38], sweepTo: [0.52, 0.36, 0.42], side3: 'left' },
    up_right:   { label: '右上偏斜', stepSide: 0.55,  sweepFrom: [0.42, 0.52, 0.55],  sweepTo: [0.54, -0.36, -0.18], side3: 'right' },
    right:      { label: '右偏斜',   stepSide: 0.62,  sweepFrom: [0.42, 0.65, 0.10],  sweepTo: [0.54, -0.42, 0.16],  side3: 'right' },
    down_right: { label: '右下偏斜', stepSide: 0.55,  sweepFrom: [0.40, 0.52, -0.38], sweepTo: [0.52, -0.36, 0.42], side3: 'right' },
    front:      { label: '正面偏斜', stepSide: -0.45, sweepFrom: [0.46, -0.22, 0.42], sweepTo: [0.58, 0.48, -0.12], side3: 'front' },
  };

  const DIR8 = {
    fwd:        { label: '前 (Fwd)',        df: 1,     dr: 0 },
    back:       { label: '后 (Back)',       df: -1,    dr: 0 },
    left:       { label: '左 (Left)',       df: 0,     dr: -1 },
    right:      { label: '右 (Right)',      df: 0,     dr: 1 },
    fwd_left:   { label: '前左 (Fwd-L)',    df: 0.71,  dr: -0.71 },
    fwd_right:  { label: '前右 (Fwd-R)',    df: 0.71,  dr: 0.71 },
    back_left:  { label: '后左 (Back-L)',   df: -0.71, dr: -0.71 },
    back_right: { label: '后右 (Back-R)',   df: -0.71, dr: 0.71 },
  };

  // 构建 5 阶段帧时长（受武器重量、高低顺逆变架、偏斜跳 P1 影响）
  function buildAttackSpec(weaponId, kind, dirKey, guardStance, skipP1, inertiaScale) {
    const w = WEAPONS[weaponId] || WEAPONS.greatsword;
    const m = w.weight;
    const isHeavy = kind === 'heavy' || kind === 'ultimate';
    const isThrust = kind === 'thrust_left' || kind === 'thrust_right';
    const base = isHeavy
      ? { p1: 12, p2: 14, p3: 7, p4: 18, p5: 14 }
      : { p1: 7,  p2: 8,  p3: 5, p4: 8,  p5: 10 };

    // 高低架顺逆势变架代价（《动作经验概述》L27-28）
    let stancePenalty = 0;
    const isUpOrigin = dirKey === 'up' || dirKey === 'up_left' || dirKey === 'up_right';
    const isDownOrigin = dirKey === 'down_left' || dirKey === 'down_right';
    if (!isThrust && !skipP1) {
      if (guardStance === 'high' && isDownOrigin) stancePenalty = Math.round(7 * m);
      else if (guardStance === 'low' && isUpOrigin) stancePenalty = Math.round(7 * m);
      else if (guardStance === 'high' && isUpOrigin) stancePenalty = -2;
      else if (guardStance === 'low' && isDownOrigin) stancePenalty = -2;
    }

    const p1 = skipP1 ? 0 : Math.max(4, Math.round(base.p1 * m) + stancePenalty);
    const p2 = Math.max(4, Math.round(base.p2 * m));
    const p3 = Math.max(4, Math.round(base.p3 * (0.72 + m * 0.3)));
    const upMul = dirKey === 'up' ? 1.35 : 1.0; // 上方劈砍后 P4 惯性硬直最大！
    const p4 = Math.max(5, Math.round(base.p4 * m * upMul * (inertiaScale || 1)));
    const p5 = Math.max(6, Math.round(base.p5 * (0.75 + m * 0.35)));
    return {
      kind, dirKey, p1, p2, p3, p4, p5,
      total: p1 + p2 + p3 + p4 + p5,
      stancePenalty,
      stanceShift: stancePenalty > 0,
      skipP1: !!skipP1,
      isHeavy,
      isThrust,
      dmg: Math.round((isHeavy ? 42 : isThrust ? 26 : 18) * (0.75 + m * 0.4)),
      power: isHeavy ? 82 : 42,
      hitstopF: isHeavy ? Math.round(4 + m * 3) : Math.round(2 + m * 1.5),
    };
  }

  function makeActorState(x, z, yaw, weaponId) {
    return {
      x, z, yaw,
      vx: 0, vz: 0,
      weaponId: weaponId || 'greatsword',
      leadFoot: 'L',       // 'L' | 'R'（左脚在前↔左手握前段）
      guardStance: 'high', // 'high' | 'low'
      hp: 1000, maxHp: 1000,
      state: 'idle',       // idle | walk | walk_bwd | run | sprint | turn_in_place | attack | guard | deflect | dodged | stagger_parried | hit_light | hit_heavy | unprotected_hit | guard_hit
      stateT: 0,
      spec: null,
      subPhase: 'IDLE',
      // 步法转向追踪
      locoMode: null,
      turnTotalDeg: 0,
      turnDir: 1,          // 1=左转(+yaw), -1=右转(-yaw)
      turnAppliedDeg: 0,
      stepPhase: 0,
      stepIdx: 0,
      swingFoot: 'L',
      footLWorld: [x + Math.cos(yaw) * 0.22 + Math.sin(yaw) * -0.14, 0, z - Math.sin(yaw) * 0.22 + Math.cos(yaw) * -0.14],
      footRWorld: [x - Math.cos(yaw) * 0.16 + Math.sin(yaw) * 0.14, 0, z + Math.sin(yaw) * 0.16 + Math.cos(yaw) * 0.14],
      footPlantOrigin: [0, 0],
      // 防御 / 偏斜 / 闪避子状态
      guardDir: 'front',
      guardPhase: 'G1',
      deflectDir: 'left',
      deflectPhase: 'D1',
      deflectResult: 'none', // none | parried | whiff | skill_fail | crush
      parriedPhase: 'B1',
      dodgeDir: 'back_left',
      dodgePhase: 'E1',
      aoeHitInE2: false,
      unprotDir: 'back',
      unprotStage: 0,
      hitDealt: false,
      flashT: 0,
      squashY: 1,
      squashV: 0,
      chainLinkCount: 0,
      // 陪练敌方属性
      skillLevel: 50,
      forceLevel: 50,
      aoeCastQueue: null,
    };
  }

  class ActionOverviewSim {
    constructor(canvas, onUiSync) {
      const offCanvas = root.document ? root.document.getElementById('stageOff') : null;
      this.stage = new PixelOverviewStage(canvas, offCanvas);
      this.audio = new PixelAudio();
      this.audio.setMuted(true);
      this.onUiSync = onUiSync || (() => {});

      this.mode = 'live'; // 'live' | 'loco' | 'attack' | 'defense'
      this.autoDemo = true;
      this.slowMo = false;
      this.hitfeel = true;
      this.compare = false;
      this.inertiaScale = 1.0;
      this.hitstopScale = 1.0;
      this.lockNotice = '';
      this.lockNoticeT = 0;
      this.pendingCounterAfterDeflect = false;
      this.pendingB2MutualDuel = false;

      this.frame = 0;
      this.hitstop = 0;
      this.hsRing = new Uint8Array(60);
      this.trauma = 0;
      this.dimTimer = 0;
      this.flashTimer = 0;
      this.inputBuffer = []; // 12f real-time buffer
      this.yawHistory = [];  // 实时偏航角波形记录

      this.keys = {};
      this.events = [];
      this.reset();
      this.autoDemo = false;
      // 仅初始化状态；如果是直接由页面挂载，默认开启自动演武
    }

    reset() {
      this.frame = 0;
      this.hitstop = 0;
      this.hsRing.fill(0);
      this.trauma = 0;
      this.dimTimer = 0;
      this.flashTimer = 0;
      this.inputBuffer = [];
      this.yawHistory = [];
      this.events = [];

      const pWeapon = this.player ? this.player.weaponId : 'greatsword';
      const pLead = this.player ? this.player.leadFoot : 'L';
      const pGuard = this.player ? this.player.guardStance : 'high';
      const eSkill = this.enemy ? this.enemy.skillLevel : 50;
      const eForce = this.enemy ? this.enemy.forceLevel : 50;

      this.player = makeActorState(-1.15, 0, 0, pWeapon);
      this.player.leadFoot = pLead;
      this.player.guardStance = pGuard;
      this.syncStanceFeet(this.player);

      this.enemy = makeActorState(1.15, 0, Math.PI, 'sword_shield');
      this.enemy.leadFoot = 'R';
      this.enemy.skillLevel = eSkill;
      this.enemy.forceLevel = eForce;
      this.syncStanceFeet(this.enemy);

      this.stage.clearVfx();
      this.lockNotice = '';
      this.lockNoticeT = 0;
      this.pendingCounterAfterDeflect = false;
      this.pendingB2MutualDuel = false;

      this.autoTimer = 0;
      this.autoIdx = 0;
      this.logEvent('调校台已重置 · 已加载《动作经验概述》14项核心规则与纯 2D 分层像素双骨 IK 骨架');
      this._renderNow(1 / 60);
    }

    logEvent(msg) {
      this.events.unshift({ f: this.frame, msg });
      if (this.events.length > 8) this.events.pop();
    }

    hsUsed() {
      let s = 0;
      for (let i = 0; i < 60; i++) s += this.hsRing[i];
      return s;
    }

    requestHitstop(frames) {
      if (!this.hitfeel) return 0;
      const scaled = Math.max(1, Math.round(frames * this.hitstopScale));
      const budget = 18 - this.hsUsed();
      const g = clamp(scaled, 0, Math.max(0, budget));
      if (g > 0) this.hitstop = Math.max(this.hitstop, g);
      return g;
    }

    // 站稳后双脚锁定在世界地面上（左脚在前 vs 右脚在前）
    syncStanceFeet(a) {
      const cos = Math.cos(a.yaw), sin = Math.sin(a.yaw);
      const fwdL = a.leadFoot === 'L' ? 0.24 : -0.18;
      const fwdR = a.leadFoot === 'R' ? 0.24 : -0.18;
      a.footLWorld = [a.x + fwdL * cos + (-0.14) * sin, 0, a.z - fwdL * sin + (-0.14) * cos];
      a.footRWorld = [a.x + fwdR * cos + (0.14) * sin, 0, a.z - fwdR * sin + (0.14) * cos];
    }

    setWeapon(id) {
      if (!WEAPONS[id]) return;
      this.player.weaponId = id;
      this.logEvent(`切换武器：${WEAPONS[id].name}（重量 ${WEAPONS[id].weight}× · 触达 ${WEAPONS[id].reach.toFixed(2)}m）`);
    }

    setCompare(on) {
      this.compare = !!on;
      this.stage.compare = this.compare;
      const doc = root.document;
      if (doc) {
        const wrap = doc.getElementById('stageWrap');
        const cMain = doc.getElementById('stage');
        const cOff = doc.getElementById('stageOff');
        if (wrap) wrap.classList.toggle('compare', this.compare);
        if (cMain) {
          cMain.width = this.compare ? 576 : 1152;
          cMain.height = this.compare ? 324 : 648;
        }
        if (cOff && this.compare) {
          cOff.width = 576;
          cOff.height = 324;
        }
        const btn = doc.getElementById('btnCompare');
        if (btn) {
          btn.classList.toggle('on', this.compare);
          btn.textContent = this.compare ? '⚖ 双屏对比: 开' : '⚖ 双屏对比: 关';
        }
      }
      this.logEvent(this.compare ? '开启双屏对比：左屏 OFF（只动胳膊线性挥砍）vs 右屏 ON（五阶段动力链）' : '切回单屏 4× 像素实战画布 (1152×648)');
      this._renderNow(1 / 60);
    }

    setStance(leadFoot, guardStance) {
      if (leadFoot === 'L' || leadFoot === 'R') this.player.leadFoot = leadFoot;
      if (guardStance === 'high' || guardStance === 'low') this.player.guardStance = guardStance;
      if (this.player.state === 'idle') this.syncStanceFeet(this.player);
      this.logEvent(`切换站姿：${this.player.leadFoot === 'L' ? '左脚在前(左手握前段·触达+12%)' : '右脚在前(右手握前段)'} · ${this.player.guardStance === 'high' ? '高架' : '低架'}`);
    }

    toggleStanceInStandoff() {
      const nextLead = this.player.leadFoot === 'L' ? 'R' : 'L';
      const nextGuard = this.player.guardStance === 'high' ? 'low' : 'high';
      this.setStance(nextLead, nextGuard);
      this.player.standoffBonusT = 45; // 对峙切架缩短下一防御/偏斜起手
    }

    // ---------------- 外部与按钮触发器（覆盖 14 项全实验） ----------------
    triggerSpec(kind, opts) {
      const o = opts || {};
      const p = this.player;
      const e = this.enemy;

      if (kind === 'idle') {
        p.state = 'idle'; p.stateT = 0; p.locoMode = null; p.subPhase = 'IDLE';
        this.syncStanceFeet(p);
        this.logEvent('1. 待机呼吸');
        return;
      }

      if (kind === 'turn_in_place') {
        const deg = o.deg || 90;
        const dir = o.dir === 'right' ? -1 : 1;
        p.state = 'turn_in_place'; p.stateT = 0;
        p.turnTotalDeg = deg; p.turnDir = dir; p.turnAppliedDeg = 0;
        p.stepIdx = 0; p.subPhase = 'STEP_TURN';
        this.logEvent(`2. 原地${dir > 0 ? '左' : '右'}转 ${deg}° 分步踩实`);
        return;
      }

      if (kind === 'locomotion') {
        const mode = o.mode || 'walk'; // walk | walk_bwd | run | sprint
        const deg = o.turnDeg || 0;
        const dir = o.turnDir === 'right' ? -1 : 1;
        p.state = mode; p.stateT = 0; p.locoMode = mode;
        p.turnTotalDeg = deg; p.turnDir = dir; p.turnAppliedDeg = 0;
        p.turnStepDeg = deg >= 45 ? 22.5 : deg > 0 ? 7.5 : 0; // 15°用7.5°/步，45°..360°用22.5°/步（完全忠于原文！）
        p.stepPhase = 0; p.stepIdx = 0;
        p.swingFoot = 'L'; // 严格左脚先跨出去！
        p.x = -1.75; p.z = 0; p.yaw = 0;
        this.syncStanceFeet(p);
        this.yawHistory = [];
        const label = mode === 'walk' ? '向前走' : mode === 'walk_bwd' ? '向后走' : mode === 'run' ? '向前跑' : '急速冲刺';
        this.logEvent(`3/4. ${label}${deg > 0 ? ` + ${dir > 0 ? '左' : '右'}转 ${deg}°（每步 ${p.turnStepDeg}°）` : ''}`);
        return;
      }

      if (kind === 'hit_react') {
        const heavy = o.level === 'heavy';
        p.state = heavy ? 'hit_heavy' : 'hit_light';
        p.stateT = 0;
        p.spec = { total: heavy ? 28 : 16, dir: o.dir || 'front' };
        p.subPhase = heavy ? 'HIT_HEAVY' : 'HIT_LIGHT';
        this.logEvent(`5. 受击演示：${heavy ? '重受击 (28f)' : '轻受击 (16f)'}`);
        return;
      }

      if (kind === 'attack') {
        const atkKind = o.atkKind || 'light'; // light | heavy | ultimate | thrust_left | thrust_right
        const dirKey = o.dirKey || (atkKind === 'heavy' ? 'up' : 'up_left');
        // 处理正在动作中的取消/连段与 12f 缓冲
        if (p.state === 'attack' && p.spec) {
          const s = p.spec;
          const t = p.stateT;
          const p3End = s.p1 + s.p2 + s.p3;
          const p4End = p3End + s.p4;
          if (t < p4End) {
            // P1..P4 阶段：必杀也不可取消 P4 惯性硬直，进入 12f 输入缓冲！
            this.inputBuffer.push({ f: this.frame, kind: 'attack', opts: o });
            if (t >= p3End) {
              this.lockNotice = '[P4 惯性硬锁·禁取消]';
              this.lockNoticeT = 42;
              this.stage.spawnTag([p.x, 2.05, p.z], 'P4 LOCKED', '#ff6b7a');
            }
            this.logEvent(`P1–P4 不可取消！输入已进 12f 缓冲 (${atkKind})`);
            return;
          }
          // P5 硬直恢复阶段
          if (s.isHeavy && atkKind !== 'ultimate') {
            this.lockNotice = '[重攻 P5 禁普攻·仅 U 必杀可取消]';
            this.lockNoticeT = 42;
            this.stage.spawnTag([p.x, 2.05, p.z], 'ONLY U-ULT', '#ff9c47');
            this.logEvent('重攻 P5 硬直恢复禁止接普通攻击（仅必杀大招可强行取消 P5）');
            this.inputBuffer.push({ f: this.frame, kind: 'attack', opts: o });
            return;
          }
        }
        // 检查偏斜成功瞬间接快攻 -> 跳过 P1 直入 P2！
        const skipP1 = (p.state === 'deflect' && p.deflectPhase === 'D2' && p.deflectResult === 'parried' && atkKind === 'light')
          || (p.state === 'dodged' && p.dodgePhase === 'E4' && atkKind === 'light');
        if (p.state === 'dodged' && p.dodgePhase !== 'E4') {
          this.inputBuffer.push({ f: this.frame, kind: 'attack', opts: o });
          return;
        }
        this._startAttack(p, atkKind, dirKey, skipP1);
        return;
      }

      if (kind === 'guard') {
        const gDir = o.dir || 'front';
        if (p.state === 'guard' && p.guardPhase === 'G3') {
          this.logEvent('G3 防御结束硬直中：禁再防与闪避（唯可按偏斜！）');
          return;
        }
        p.state = 'guard';
        p.stateT = 0;
        p.guardDir = gDir;
        p.guardPhase = 'G1';
        p.subPhase = 'G1_RAISE';
        p.hitDealt = false;
        // 若传入 testAttackDir，陪练发起对应方向或错向/巨力攻击以实测 G2/破防！
        if (o.testEnemyDir) {
          this._spawnEnemyAttackForGuardTest(o.testEnemyDir, !!o.crushForce);
        }
        this.logEvent(`8. 防御 G1→G2（方向：${GUARD_DIRS_3[gDir].label}）`);
        return;
      }

      if (kind === 'deflect') {
        const dDir = o.dir || 'left';
        p.state = 'deflect';
        p.stateT = 0;
        p.deflectDir = dDir;
        p.deflectPhase = 'D1';
        p.deflectResult = 'none';
        p.subPhase = 'D1_PREP';
        if (o.withEnemyAttack) {
          this._startEnemySwing(o.enemyDir || dDir, o.enemyPower || 45, o.enemySkill || e.skillLevel);
        }
        this.logEvent(`9. 武器偏斜 D1→D2（方向：${DEFLECT_DIRS_7[dDir].label}）`);
        return;
      }

      if (kind === 'dodge') {
        const dd = o.dir || 'back_left';
        if (p.state === 'attack' && p.spec && p.stateT < p.spec.p1 + p.spec.p2 + p.spec.p3 + p.spec.p4) {
          this.lockNotice = '[P4 惯性硬锁·禁取消]';
          this.lockNoticeT = 42;
          this.stage.spawnTag([p.x, 2.05, p.z], 'P4 LOCKED', '#ff6b7a');
          this.logEvent('P1–P4 惯性期间禁止闪避取消！');
          return;
        }
        if (p.state === 'stagger_parried') {
          this.logEvent('被化解期间 B1/B2 禁止闪避与防御（唯可偏斜自救！）');
          return;
        }
        p.state = 'dodged';
        p.stateT = 0;
        p.dodgeDir = dd;
        p.dodgePhase = 'E1';
        p.aoeHitInE2 = false;
        p.subPhase = 'E1_PREP';
        this.logEvent(`11. 8 向闪避 E1→E2→E3→E4（${(DIR8[dd] || DIR8.back).label}）`);
        return;
      }

      if (kind === 'enemy_aoe') {
        const aoeType = o.aoeType || 'fireball'; // fireball | lightning
        if (aoeType === 'fireball') {
          this.stage.spawnFireball(e.x, e.z, p.x, p.z);
          this.logEvent('陪练施放【火球术 AOE】！（E2 无敌闪避物理，但范围效果照常命中！）');
        } else {
          this.stage.spawnLightning([e.x, 1.2, e.z], [p.x, 1.0, p.z]);
          this._applyAoeHit(p.x, p.z, 2.0);
          this.logEvent('陪练施放【闪电链 AOE】！（E2 无敌闪避无法豁免范围效果）');
        }
        return;
      }

      if (kind === 'unprotected_hit') {
        const hDir = o.dir || 'fwd';
        this._enterUnprotectedHit(p, hDir, '强制演示 8 向无防备受击');
        return;
      }

      if (kind === 'parry_counter_demo') {
        // 一键演示：陪练起手挥砍 → 玩家迎击偏斜 D2 划开敌入 B1 → 立即跳过 P1 直入 P2→P3 反击！
        p.x = -0.82; p.z = 0; p.yaw = 0; this.syncStanceFeet(p);
        e.x = 0.82; e.z = 0; e.yaw = Math.PI; this.syncStanceFeet(e);
        this.triggerSpec('deflect', { dir: o.dir || 'left', withEnemyAttack: true, enemyPower: 40, enemySkill: 35 });
        e.stateT = 5; // 敌刃已在半途，于玩家 D2 中段撞击触发偏斜！
        this.pendingCounterAfterDeflect = true;
        this.pendingB2MutualDuel = false;
        return;
      }

      if (kind === 'parry_b2_duel_demo') {
        // 高手互偏对拆：玩家偏斜跳 P1 直出重压反击 → 对手于 B2 恢复期按偏斜反化解！
        p.x = -0.82; p.z = 0; p.yaw = 0; this.syncStanceFeet(p);
        e.x = 0.82; e.z = 0; e.yaw = Math.PI; this.syncStanceFeet(e);
        this.triggerSpec('deflect', { dir: o.dir || 'left', withEnemyAttack: true, enemyPower: 40, enemySkill: 45 });
        e.stateT = 5;
        this.pendingCounterAfterDeflect = true;
        this.pendingB2MutualDuel = true;
        this.logEvent('⚔️ 开启 B2 互偏对拆演练：我方偏斜跳 P1 反击 → 敌方在 B2 恢复期强行偏斜自救！');
        return;
      }

      if (kind === 'enemy_swing') {
        this._startEnemySwing(o.dir || 'left', o.power || 45, e.skillLevel);
      }
    }

    _startAttack(a, atkKind, dirKey, skipP1) {
      const spec = buildAttackSpec(a.weaponId, atkKind, dirKey, a.guardStance, skipP1, this.inertiaScale);
      a.state = 'attack';
      a.stateT = 0;
      a.spec = spec;
      a.hitDealt = false;
      a.subPhase = skipP1 ? 'P2_CHARGE(跳过P1)' : 'P1_READY';
      a.x = clamp(a.x, -3.2, 3.2);
      // 目标面对陪练
      if (a === this.player) {
        a.yaw = Math.atan2(-(this.enemy.z - a.z), this.enemy.x - a.x);
      }
      if (spec.stanceShift && a === this.player) {
        this.stage.spawnTag([a.x, 2.02, a.z], 'STANCE SHIFT', '#5ce1e6');
      }
      const dirLabel = spec.isThrust ? (atkKind === 'thrust_left' ? '左侧突刺' : '右侧突刺') : (SLASH_DIRS[dirKey] ? SLASH_DIRS[dirKey].label : dirKey);
      this.logEvent(`7. 五阶段攻击【${dirLabel}】${skipP1 ? '⚡跳过P1直入P2!' : ''}${spec.stanceShift ? ' [逆架变架+' + spec.stancePenalty + 'f]' : ''} (P1:${spec.p1} P2:${spec.p2} P3:${spec.p3} P4:${spec.p4} P5:${spec.p5})`);
    }

    _spawnEnemyAttackForGuardTest(dir3, crush) {
      const e = this.enemy;
      this.player.x = -0.88; this.player.z = 0; this.player.yaw = 0; this.syncStanceFeet(this.player);
      e.x = 0.88; e.z = 0; e.yaw = Math.PI; this.syncStanceFeet(e);
      this._startEnemySwing(dir3, crush ? 95 : 42, 40);
    }

    _startEnemySwing(dirKey, power, skill) {
      const e = this.enemy;
      e.state = 'attack';
      e.stateT = 0;
      e.hitDealt = false;
      const spec = buildAttackSpec(e.weaponId, power > 70 ? 'heavy' : 'light', dirKey === 'front' ? 'up' : (SLASH_DIRS[dirKey] ? dirKey : 'up_left'), 'high', false, 1.0);
      spec.power = power || 45;
      spec.skill = skill !== undefined ? skill : e.skillLevel;
      spec.swingDir = dirKey;
      e.spec = spec;
      e.subPhase = 'ENEMY_SWING';
    }

    _enterUnprotectedHit(actor, dir8Key, reason) {
      const normKey = dir8Key === 'front' ? 'fwd' : dir8Key === 'front_left' ? 'fwd_left' : dir8Key === 'front_right' ? 'fwd_right' : (dir8Key || 'fwd');
      const dEntry = DIR8[normKey] || DIR8.fwd;
      actor.state = 'unprotected_hit';
      actor.stateT = 0;
      actor.unprotDir = DIR8[normKey] ? normKey : 'fwd';
      actor.hitDealt = false;
      actor.subPhase = 'UNPROT_STEP1';
      actor.squashV -= 0.25;
      this.logEvent(`14. 无防备受击（${dEntry.label}方向来袭 → 反方向2步踉跄→泄力→转身恢复${reason ? ' · ' + reason : ''}）`);
    }

    _applyAoeHit(ax, az, radius) {
      const p = this.player;
      const d = Math.hypot(p.x - ax, p.z - az);
      if (d <= radius) {
        if (p.state === 'dodged' && p.dodgePhase === 'E2') {
          p.aoeHitInE2 = true;
          this.logEvent('⚠️ E2 无敌帧闪避期间被【范围效果 AOE】命中！闪避只避物理，不避火球/闪电链！');
        }
        const dirKey = p.x <= ax ? 'fwd' : 'back';
        this._enterUnprotectedHit(p, dirKey, 'AOE 命中');
        if (this.hitfeel) {
          this.requestHitstop(5);
          this.trauma = Math.min(1, this.trauma + 0.48);
          p.flashT = 2;
        }
      }
    }

    // ---------------- 主 60Hz 帧推进 ----------------
    step(count) {
      const n = Math.max(1, (count === undefined ? 1 : count) | 0);
      for (let i = 0; i < n; i++) {
        this._stepOneTick();
      }
      this._renderNow(1 / 60);
      this.onUiSync(this.getState());
      return this.frame;
    }

    _stepOneTick() {
      this.frame++;
      const ring = this.frame % 60;

      if (this.autoDemo) this._driveAutoDemo();

      const frozen = this.hitstop > 0;
      this.hsRing[ring] = frozen ? 1 : 0;

      if (this.player.flashT > 0) this.player.flashT--;
      if (this.enemy.flashT > 0) this.enemy.flashT--;
      if (this.dimTimer > 0) this.dimTimer--;
      if (this.flashTimer > 0) this.flashTimer--;
      if (this.trauma > 0) this.trauma = Math.max(0, this.trauma - 0.045);

      // 二阶挤压弹性（真实时间更新）
      for (const a of [this.player, this.enemy]) {
        a.squashV += -0.28 * (a.squashY - 1) - 0.18 * a.squashV;
        a.squashY = clamp(a.squashY + a.squashV, 0.80, 1.20);
      }

      if (this.lockNoticeT > 0) {
        this.lockNoticeT--;
        if (this.lockNoticeT === 0) this.lockNotice = '';
      }

      if (frozen) {
        this.hitstop--;
        if (this.hitstop === 0 && this.pendingKb) {
          const kb = this.pendingKb;
          this.pendingKb = null;
          kb.target.vx += kb.vx;
          kb.target.vz += kb.vz;
        }
        // 顿帧不冻粒子/火球/披风！
        this.stage.updateVfx(1 / 60, true, (fx, fz, rad) => this._applyAoeHit(fx, fz, rad));
        return;
      }

      this._updateActor(this.player, this.enemy);
      this._updateActor(this.enemy, this.player);
      this._separateActors();

      this.stage.updateVfx(1 / 60, false, (fx, fz, rad) => this._applyAoeHit(fx, fz, rad));

      // 记录偏航角历史供波形图显示
      const degYaw = ((this.player.yaw * 180 / Math.PI) % 360 + 360) % 360;
      this.yawHistory.push(degYaw > 180 ? degYaw - 360 : degYaw);
      if (this.yawHistory.length > 90) this.yawHistory.shift();
    }

    _updateActor(a, foe) {
      a.stateT++;

      // 处理实机键盘移动
      if (a === this.player && !this.autoDemo && (a.state === 'idle' || a.state === 'walk' || a.state === 'run') && !a.locoMode) {
        const mx = (this.keys.d ? 1 : 0) - (this.keys.a ? 1 : 0);
        const mz = (this.keys.s ? 1 : 0) - (this.keys.w ? 1 : 0);
        if (mx !== 0 || mz !== 0) {
          const spd = this.keys.shift ? 0.068 : 0.036;
          a.state = this.keys.shift ? 'run' : 'walk';
          const wantYaw = Math.atan2(-mz, mx);
          a.yaw = lerpAngle(a.yaw, wantYaw, this.keys.shift ? 0.09 : 0.14);
          a.x = clamp(a.x + Math.cos(a.yaw) * spd, -3.5, 3.5);
          a.z = clamp(a.z - Math.sin(a.yaw) * spd, -2.5, 2.5);
          a.stepPhase += this.keys.shift ? 0.28 : 0.16;
          this._updateWalkRunFeet(a, a.stepPhase, this.keys.shift ? 0.42 : 0.28);
          return;
        } else if (a.state === 'walk' || a.state === 'run') {
          a.state = 'idle';
          a.subPhase = 'IDLE';
          this.syncStanceFeet(a);
        }
      }

      // 物理速度衰减（顿后击退）
      if (Math.abs(a.vx) > 0.001 || Math.abs(a.vz) > 0.001) {
        a.x = clamp(a.x + a.vx, -3.6, 3.6);
        a.z = clamp(a.z + a.vz, -2.6, 2.6);
        a.vx *= 0.78;
        a.vz *= 0.78;
        if (Math.abs(a.vx) < 0.002) a.vx = 0;
        if (Math.abs(a.vz) < 0.002) a.vz = 0;
        if (a.state === 'idle') this.syncStanceFeet(a);
      }

      // 1. 待机呼吸
      if (a.state === 'idle') {
        a.subPhase = 'IDLE';
        this.syncStanceFeet(a);
        return;
      }

      // 2. 原地分步转向 (15°/45°/90°/180°/360°)
      if (a.state === 'turn_in_place') {
        const stepDeg = a.turnTotalDeg <= 15 ? 15 : a.turnTotalDeg <= 45 ? 22.5 : 45;
        const framesPerStep = 12;
        const stIdx = Math.floor((a.stateT - 1) / framesPerStep);
        const u = ((a.stateT - 1) % framesPerStep) / framesPerStep;
        const doneSteps = Math.ceil(a.turnTotalDeg / stepDeg);
        if (stIdx >= doneSteps) {
          a.yaw = a.turnDir * (a.turnTotalDeg * Math.PI / 180);
          a.state = 'idle'; a.subPhase = 'IDLE';
          this.syncStanceFeet(a);
          return;
        }
        const prevDeg = stIdx * stepDeg;
        const nextDeg = Math.min(a.turnTotalDeg, (stIdx + 1) * stepDeg);
        const curDeg = lerp(prevDeg, nextDeg, Math.sin(u * Math.PI * 0.5));
        a.yaw = a.turnDir * (curDeg * Math.PI / 180);
        this.syncStanceFeet(a);
        // 交替抬脚踩转
        if ((stIdx & 1) === 0) a.footLWorld[1] = Math.sin(u * Math.PI) * 0.14;
        else a.footRWorld[1] = Math.sin(u * Math.PI) * 0.14;
        return;
      }

      // 3 & 4. 走动迈步渐转 vs 跑动/冲刺腾空锁向 + 踩稳瞬间猛转！
      if (a.state === 'walk' || a.state === 'walk_bwd' || a.state === 'run' || a.state === 'sprint') {
        const isWalk = a.state === 'walk' || a.state === 'walk_bwd';
        const isBack = a.state === 'walk_bwd';
        const framesPerStep = a.state === 'sprint' ? 14 : a.state === 'run' ? 18 : 24;
        const speed = a.state === 'sprint' ? 0.088 : a.state === 'run' ? 0.062 : (isBack ? -0.028 : 0.035);
        const stride = a.state === 'sprint' ? 0.54 : a.state === 'run' ? 0.42 : 0.28;

        const stepTick = (a.stateT - 1) % framesPerStep;
        const stIdx = Math.floor((a.stateT - 1) / framesPerStep);
        const u = stepTick / framesPerStep;

        if (stepTick === 0) {
          a.stepStartYaw = a.yaw;
          a.swingFoot = (stIdx & 1) === 0 ? 'L' : 'R';
          // 跑动与急速冲刺：踩稳着地瞬间用力猛转 7.5°/22.5° 同时跨出另一脚！
          if (!isWalk && stIdx > 0 && a.turnTotalDeg > 0 && a.turnAppliedDeg < a.turnTotalDeg) {
            const delta = Math.min(a.turnStepDeg, a.turnTotalDeg - a.turnAppliedDeg);
            a.turnAppliedDeg += delta;
            a.yaw += a.turnDir * (delta * Math.PI / 180);
            this.stage.spawnFootprint(a.x, a.z, a.yaw, a.swingFoot, true);
          } else if (stIdx > 0) {
            this.stage.spawnFootprint(a.x, a.z, a.yaw, a.swingFoot, false);
          }
        }

        // 走路：跨步过程（空中）身体渐转 7.5°/22.5°！
        if (isWalk && a.turnTotalDeg > 0 && a.turnAppliedDeg < a.turnTotalDeg) {
          const remain = a.turnTotalDeg - a.turnAppliedDeg;
          const stepGoal = Math.min(a.turnStepDeg, remain);
          const stepInc = (stepGoal / framesPerStep);
          a.turnAppliedDeg += stepInc;
          a.yaw += a.turnDir * (stepInc * Math.PI / 180);
          a.subPhase = `WALK_TURN(${a.swingFoot}跨步渐转+${stepGoal.toFixed(1)}°)`;
        } else if (!isWalk && a.turnTotalDeg > 0) {
          a.subPhase = stepTick <= 2 ? `PLANT_SNAP(踩地猛转+${a.turnStepDeg}°)` : `AIR_LOCKED(腾空0°锁向)`;
        } else {
          a.subPhase = a.state.toUpperCase();
        }

        a.x = clamp(a.x + Math.cos(a.yaw) * speed, -3.5, 3.5);
        a.z = clamp(a.z - Math.sin(a.yaw) * speed, -2.5, 2.5);
        this._updateWalkRunFeet(a, (stIdx + u) * Math.PI, stride, a.swingFoot);

        if (a.turnTotalDeg > 0 && a.turnAppliedDeg >= a.turnTotalDeg - 0.05 && stepTick === framesPerStep - 1) {
          a.state = 'idle'; a.locoMode = null; a.subPhase = 'TURN_DONE';
          this.syncStanceFeet(a);
          this.logEvent(`${isWalk ? '走动渐转' : '跑动踩地转'} ${a.turnTotalDeg}° 完成`);
        } else if (a.turnTotalDeg === 0 && a.stateT >= framesPerStep * 4) {
          a.state = 'idle'; a.locoMode = null; a.subPhase = 'IDLE';
          this.syncStanceFeet(a);
        }
        return;
      }

      // 5. 轻 / 重受击
      if (a.state === 'hit_light' || a.state === 'hit_heavy') {
        if (a.stateT >= a.spec.total) {
          a.state = 'idle'; a.subPhase = 'IDLE';
          this.syncStanceFeet(a);
        }
        return;
      }

      // 7. 五阶段攻击状态机 (P1..P5)
      if (a.state === 'attack' && a.spec) {
        const s = a.spec;
        const t = a.stateT;
        const p1End = s.p1;
        const p2End = p1End + s.p2;
        const p3End = p2End + s.p3;
        const p4End = p3End + s.p4;
        const total = s.total;

        if (t <= p1End) a.subPhase = 'P1_准备';
        else if (t <= p2End) a.subPhase = 'P2_蓄力';
        else if (t <= p3End) a.subPhase = 'P3_释放';
        else if (t <= p4End) a.subPhase = 'P4_惯性硬直';
        else a.subPhase = 'P5_恢复';

        // 脚蹬灰尘 & 重上劈砸地崩石
        if (t === p2End + 1) {
          this.stage.burstSparks([a.x, 0.06, a.z], 5, '#9aa4bc', 2.2);
        }
        if (t === p3End + 1 && s.isHeavy && s.dirKey === 'up') {
          this.stage.spawnCrack(a.x + Math.cos(a.yaw) * 0.72, a.z - Math.sin(a.yaw) * 0.72);
        }

        // 子帧采样 Bayer 刀轨（纯 2D 像素舞台真实剑身轨迹）
        if (t >= p2End && t <= p3End + 2) {
          this.stage.recordTrailSample(a === this.player ? 'player' : 'enemy', this._buildActorPose(a, false));
        }

        // P3 释放段命中检测
        if (!a.hitDealt && t >= p2End + Math.ceil(s.p3 * 0.45) && t <= p3End) {
          a.hitDealt = true;
          this._resolveAttackHit(a, foe, s);
        }

        // P5 硬直恢复阶段：消费缓冲（轻攻可直连；重攻仅必杀可强取消）
        if (a === this.player && t >= p4End) {
          const buf = this._consumeBuffer((it) => {
            if (it.kind !== 'attack') return true;
            if (!s.isHeavy) return true;
            return it.opts && it.opts.atkKind === 'ultimate';
          });
          if (buf) {
            if (buf.kind === 'attack') {
              this._startAttack(a, buf.opts.atkKind, buf.opts.dirKey, false);
              return;
            }
          }
        }

        if (t >= total) {
          // 突刺结束后恢复到另一侧；上劈结束后归回右侧惯用侧！
          if (s.isThrust) {
            a.leadFoot = a.leadFoot === 'L' ? 'R' : 'L';
          } else if (s.dirKey === 'up') {
            a.leadFoot = 'R';
          }
          a.state = 'idle'; a.spec = null; a.subPhase = 'IDLE';
          this.syncStanceFeet(a);
        }
        return;
      }

      // 8. 武器防御 3 阶段 (G1 8f / G2 28f / G3 12f)
      if (a.state === 'guard') {
        const g1 = a.standoffBonusT > 0 ? 4 : 8;
        const g2 = g1 + 28;
        const g3 = g2 + 12;
        if (a.stateT <= g1) {
          a.guardPhase = 'G1'; a.subPhase = 'G1_抬起(无防御)';
        } else if (a.stateT <= g2) {
          a.guardPhase = 'G2'; a.subPhase = 'G2_防御持续';
        } else if (a.stateT <= g3) {
          a.guardPhase = 'G3'; a.subPhase = 'G3_结束硬直(唯可偏斜)';
        } else {
          a.state = 'idle'; a.subPhase = 'IDLE';
          this.syncStanceFeet(a);
        }
        return;
      }

      // 9. 武器偏斜 4 阶段 (D1 6f / D2 10f / D3 18f / D4 12f)
      if (a.state === 'deflect') {
        const d1 = a.standoffBonusT > 0 ? 3 : 6;
        const d2 = d1 + 10;
        const d3 = d2 + 18;
        const d4 = d3 + 12;
        if (a.stateT <= d1) {
          a.deflectPhase = 'D1'; a.subPhase = 'D1_抬武选向';
        } else if (a.stateT <= d2) {
          a.deflectPhase = 'D2'; a.subPhase = 'D2_迎击化解';
          if (this.pendingCounterAfterDeflect && a.deflectResult === 'parried' && a.stateT >= d1 + 6) {
            this.pendingCounterAfterDeflect = false;
            const useHeavyCounter = !!this.pendingB2MutualDuel;
            this._startAttack(a, useHeavyCounter ? 'heavy' : 'light', 'up_right', true); // 跳过 P1 直入 P2 反击！
            return;
          }
        } else if (a.stateT <= d3) {
          if (a.deflectResult === 'parried') {
            // 成功偏斜无 D3 硬直，直接恢复！
            a.state = 'idle'; a.subPhase = 'IDLE';
            this.syncStanceFeet(a);
            return;
          }
          a.deflectPhase = 'D3'; a.subPhase = 'D3_偏斜硬直(禁一切)';
        } else if (a.stateT <= d4) {
          a.deflectPhase = 'D4'; a.subPhase = 'D4_恢复(可闪/再偏斜,禁格挡)';
        } else {
          a.state = 'idle'; a.subPhase = 'IDLE';
          this.syncStanceFeet(a);
        }
        return;
      }

      // 10. 被化解（2 阶段：B1 顺向踉跄 14f / B2 恢复 20f，B2 唯可偏斜自救）
      if (a.state === 'stagger_parried') {
        if (a.stateT <= 14) {
          a.parriedPhase = 'B1'; a.subPhase = 'B1_顺向踉跄';
        } else if (a.stateT <= 34) {
          a.parriedPhase = 'B2'; a.subPhase = 'B2_恢复(唯可偏斜自救)';
          if (a === this.enemy && this.pendingB2MutualDuel && a.stateT === 20) {
            this.pendingB2MutualDuel = false;
            a.state = 'deflect';
            a.stateT = 0;
            a.deflectDir = 'right';
            a.deflectPhase = 'D1';
            a.deflectResult = 'none';
            a.subPhase = 'B2→D1_反偏斜自救';
            this.stage.spawnTag([a.x, 2.02, a.z], 'B2 DEFLECT!', '#ff9c47');
            this.logEvent('⚔️ 陪练在 B2 恢复期按出偏斜自救（D1→D2 迎击我方反击斩）！');
          }
        } else {
          a.state = 'idle'; a.subPhase = 'IDLE';
          this.syncStanceFeet(a);
        }
        return;
      }

      // 11. 武器闪避 4 阶段 (E1 准备 4f / E2 无敌 12f / E3 硬直 8f / E4 恢复 10f)
      if (a.state === 'dodged') {
        const dVec = DIR8[a.dodgeDir] || DIR8.back;
        if (a.stateT <= 4) {
          a.dodgePhase = 'E1'; a.subPhase = 'E1_准备(非无敌)';
        } else if (a.stateT <= 16) {
          a.dodgePhase = 'E2'; a.subPhase = 'E2_无敌闪避(避物理·吃AOE)';
          const cos = Math.cos(a.yaw), sin = Math.sin(a.yaw);
          const spd = 0.088;
          a.x = clamp(a.x + (dVec.df * cos + dVec.dr * sin) * spd, -3.5, 3.5);
          a.z = clamp(a.z + (-dVec.df * sin + dVec.dr * cos) * spd, -2.5, 2.5);
          this.syncStanceFeet(a);
        } else if (a.stateT <= 24) {
          a.dodgePhase = 'E3'; a.subPhase = 'E3_闪避硬直(禁一切)';
          this.syncStanceFeet(a);
        } else if (a.stateT <= 34) {
          a.dodgePhase = 'E4'; a.subPhase = 'E4_恢复(可偏斜/轻反击)';
          this.syncStanceFeet(a);
        } else {
          a.state = 'idle'; a.subPhase = 'IDLE';
          this.syncStanceFeet(a);
        }
        return;
      }

      // 13. 格挡泄力受击 (8f，零硬直立回)
      if (a.state === 'guard_hit') {
        a.subPhase = 'GUARD_YIELD(泄力零硬直)';
        if (a.stateT >= 8) {
          a.state = 'idle'; a.subPhase = 'IDLE';
          this.syncStanceFeet(a);
        }
        return;
      }

      // 14. 无防备受击 (8 向：两步退踉跄 18f → 弯腰泄力 10f → 转身恢复 10f)
      if (a.state === 'unprotected_hit') {
        const dVec = DIR8[a.unprotDir] || DIR8.fwd;
        const cos = Math.cos(a.yaw), sin = Math.sin(a.yaw);
        // 往受击方向的反方向连退两步
        const kbDirX = -(dVec.df * cos + dVec.dr * sin);
        const kbDirZ = -(-dVec.df * sin + dVec.dr * cos);
        if (a.stateT <= 9) {
          a.unprotStage = 1; a.subPhase = 'UNPROT_退步1';
          a.x = clamp(a.x + kbDirX * 0.055, -3.5, 3.5);
          a.z = clamp(a.z + kbDirZ * 0.055, -2.5, 2.5);
          this.syncStanceFeet(a);
          a.footLWorld[1] = Math.sin((a.stateT / 9) * Math.PI) * 0.14;
        } else if (a.stateT <= 18) {
          a.unprotStage = 2; a.subPhase = 'UNPROT_退步2';
          a.x = clamp(a.x + kbDirX * 0.045, -3.5, 3.5);
          a.z = clamp(a.z + kbDirZ * 0.045, -2.5, 2.5);
          this.syncStanceFeet(a);
          a.footRWorld[1] = Math.sin(((a.stateT - 9) / 9) * Math.PI) * 0.12;
        } else if (a.stateT <= 28) {
          a.unprotStage = 3; a.subPhase = 'UNPROT_弯腰泄力';
          this.syncStanceFeet(a);
        } else if (a.stateT <= 38) {
          a.unprotStage = 4; a.subPhase = 'UNPROT_转身恢复';
          this.syncStanceFeet(a);
        } else {
          a.state = 'idle'; a.subPhase = 'IDLE';
          this.syncStanceFeet(a);
        }
      }
    }

    _updateWalkRunFeet(a, phase, stride, swingFoot) {
      const cos = Math.cos(a.yaw), sin = Math.sin(a.yaw);
      const sL = Math.sin(phase);
      const sR = Math.sin(phase + Math.PI);
      const liftL = Math.max(0, Math.cos(phase)) * 0.18;
      const liftR = Math.max(0, -Math.cos(phase)) * 0.18;
      a.footLWorld = [a.x + sL * stride * cos - 0.14 * sin, liftL, a.z - sL * stride * sin - 0.14 * cos];
      a.footRWorld = [a.x + sR * stride * cos + 0.14 * sin, liftR, a.z - sR * stride * sin + 0.14 * cos];
    }

    _resolveAttackHit(att, def, s) {
      const wCfg = WEAPONS[att.weaponId] || WEAPONS.greatsword;
      const reachBonus = att.leadFoot === 'L' ? 1.12 : 1.0; // 左脚在前左手握前段触达更远
      const maxDist = wCfg.reach * reachBonus;
      const dist = Math.hypot(def.x - att.x, def.z - att.z);
      if (dist > maxDist) return;

      const attDir = s.swingDir || s.dirKey || 'front';

      // 判定防御方闪避 E2 无敌（避开物理武器攻击）
      if (def.state === 'dodged' && def.dodgePhase === 'E2') {
        this.logEvent('8. E2 无敌闪避：完美避开物理斩击！');
        return;
      }

      // 判定偏斜 D2 主动迎击化解（技巧/力量对抗三分支！）
      if (def.state === 'deflect' && def.deflectPhase === 'D2') {
        const atkSkill = s.skill !== undefined ? s.skill : att.skillLevel;
        const atkForce = s.power !== undefined ? s.power : att.forceLevel;
        const dirSide = DEFLECT_DIRS_7[def.deflectDir] ? DEFLECT_DIRS_7[def.deflectDir].side3 : 'front';
        const atkSide = (attDir.includes('left')) ? 'left' : (attDir.includes('right')) ? 'right' : 'front';
        const dirMatch = dirSide === atkSide || def.deflectDir === 'front' || atkSide === 'front';

        if (!dirMatch || (atkSkill >= 75 && atkForce >= 85)) {
          // 攻击者技巧+力量极大或方向未对上 -> 防御者直接进无防备受击！
          def.deflectResult = 'crush';
          this._enterUnprotectedHit(def, 'fwd', '对手技巧+力量碾压！偏斜崩溃');
          if (this.hitfeel) { this.requestHitstop(6); this.trauma = 0.65; def.flashT = 2; }
          return;
        }
        if (atkSkill >= 70) {
          // 对手技巧更高 -> 偏斜失败进入 D3 偏斜硬直！
          def.deflectResult = 'skill_fail';
          def.stateT = 17; // 直跳 D3 硬直
          def.deflectPhase = 'D3';
          this.logEvent('9. 对手技巧更高！偏斜挫败 → 直入 D3 偏斜硬直');
          if (this.hitfeel) { this.requestHitstop(4); this.audio.playClash(); }
          return;
        }
        // 成功偏斜！划开敌刃 + 侧移一步零硬直，攻击者进 B1/B2 被化解！
        def.deflectResult = 'parried';
        const sideShift = DEFLECT_DIRS_7[def.deflectDir] ? DEFLECT_DIRS_7[def.deflectDir].stepSide : -0.5;
        def.z = clamp(def.z + sideShift * 0.45, -2.0, 2.0);
        this.syncStanceFeet(def);
        att.state = 'stagger_parried';
        att.stateT = 0;
        att.parriedPhase = 'B1';
        att.subPhase = 'B1_被化解顺向踉跄';
        att.vx += Math.cos(att.yaw + 1.2) * 0.08;
        att.vz += -Math.sin(att.yaw + 1.2) * 0.08;

        if (this.hitfeel) {
          this.requestHitstop(6);
          this.trauma = Math.min(1, this.trauma + 0.45);
          this.stage.burstSparks([(att.x + def.x) * 0.5, 1.15, (att.z + def.z) * 0.5], 12, '#ffdf72', 4.2);
          this.stage.spawnTag([(att.x + def.x) * 0.5, 1.92, (att.z + def.z) * 0.5], def === this.enemy ? 'MUTUAL PARRY!' : 'PARRY!', '#ffd95e');
          this.audio.playParry(2);
        }
        this.logEvent('9. 偏斜化解成功！敌入 B1 顺向踉跄，接轻攻可跳过 P1 直入 P2 反击！');
        return;
      }

      // 判定武器防御 G2（左/右/正 3 向 + 力量上限）
      if (def.state === 'guard' && def.guardPhase === 'G2') {
        const atkSide = (attDir.includes('left')) ? 'left' : (attDir.includes('right')) ? 'right' : 'front';
        const dirOk = def.guardDir === atkSide || def.guardDir === 'front' && atkSide === 'front';
        const forceOk = (s.power || 45) <= 78;
        if (dirOk && forceOk) {
          def.state = 'guard_hit';
          def.stateT = 0;
          def.subPhase = 'GUARD_YIELD(泄力零硬直)';
          if (this.hitfeel) {
            this.requestHitstop(3);
            this.trauma = Math.min(1, this.trauma + 0.25);
            this.stage.burstSparks([(att.x + def.x) * 0.5, 1.15, (att.z + def.z) * 0.5], 7, '#ffe49c', 3.2);
            this.audio.playClash();
          }
          this.logEvent('13. 格挡成功！上半身泄力后立即恢复，零硬直！');
          return;
        }
        this._enterUnprotectedHit(def, atkSide === 'left' ? 'left' : 'right', !dirOk ? '方向未防住破防' : '力量超限破防');
        if (this.hitfeel) { this.requestHitstop(7); this.trauma = 0.65; def.flashT = 2; }
        return;
      }

      // 命中有效（含防御 G1、闪避 E1、被化解 B1 等）：计算伤害与顿帧
      const hsF = this.requestHitstop(s.hitstopF || 4);
      def.hp = Math.max(100, def.hp - (s.dmg || 20));
      if (def.hp <= 120) def.hp = def.maxHp;
      def.squashY = 0.86;
      att.squashY = 1.09;
      if (this.hitfeel) {
        def.flashT = 2;
        if (s.isHeavy) this.dimTimer = 8;
        this.trauma = Math.min(1, this.trauma + (s.isHeavy ? 0.58 : 0.28));
        this.stage.burstSparks([def.x, 1.15, def.z], s.isHeavy ? 10 : 6, '#ffb347', 4.0);
        this.audio.playSlash(s.isHeavy ? 'heavy' : 'medium');
        const kbDirX = Math.cos(att.yaw);
        const kbDirZ = -Math.sin(att.yaw);
        const kbAmt = s.isHeavy ? 0.14 : 0.06;
        if (hsF > 0) this.pendingKb = { target: def, vx: kbDirX * kbAmt, vz: kbDirZ * kbAmt };
        else { def.vx += kbDirX * kbAmt; def.vz += kbDirZ * kbAmt; }
      }
      if (def === this.player) {
        this._enterUnprotectedHit(def, 'fwd', '未防御命中');
      } else if (def.state !== 'stagger_parried') {
        def.state = s.isHeavy ? 'hit_heavy' : 'hit_light';
        def.stateT = 0;
        def.spec = { total: s.isHeavy ? 26 : 14 };
      }
    }

    _separateActors() {
      const p = this.player, e = this.enemy;
      if (p.state === 'dodged' && p.dodgePhase === 'E2') return;
      const dx = e.x - p.x, dz = e.z - p.z;
      const d = Math.hypot(dx, dz) || 0.001;
      const minD = 0.92;
      if (d < minD) {
        const push = (minD - d) * 0.5;
        p.x -= (dx / d) * push; p.z -= (dz / d) * push;
        e.x += (dx / d) * push; e.z += (dz / d) * push;
      }
    }

    _consumeBuffer(pred) {
      while (this.inputBuffer.length && this.frame - this.inputBuffer[0].f > 12) this.inputBuffer.shift();
      for (let i = 0; i < this.inputBuffer.length; i++) {
        if (!pred || pred(this.inputBuffer[i])) return this.inputBuffer.splice(i, 1)[0];
      }
      return null;
    }

    // ---------------- 自动演武编排（实战展示 4 武器 / 五阶段 / 偏斜反击 / AOE 闪避 / 踩地转向） ----------------
    _driveAutoDemo() {
      this.autoTimer++;
      const t = this.autoTimer % 460;
      if (t === 10) {
        this.player.x = -1.25; this.player.z = 0; this.player.yaw = 0; this.syncStanceFeet(this.player);
        this.enemy.x = 1.05; this.enemy.z = 0; this.enemy.yaw = Math.PI; this.syncStanceFeet(this.enemy);
        this.triggerSpec('attack', { atkKind: 'light', dirKey: 'up_left' });
      } else if (t === 55) {
        this.triggerSpec('attack', { atkKind: 'heavy', dirKey: 'up' }); // 上劈最大 P4 惯性
      } else if (t === 145) {
        this.triggerSpec('parry_counter_demo', { dir: 'left' }); // 7向偏斜侧移跳 P1 反击
      } else if (t === 225) {
        this.triggerSpec('dodge', { dir: 'back_left' });
      } else if (t === 230) {
        this.triggerSpec('enemy_aoe', { aoeType: 'fireball' }); // E2 避物理吃火球 AOE 实演
      } else if (t === 300) {
        this.triggerSpec('locomotion', { mode: 'run', turnDeg: 90, turnDir: 'left' }); // 跑动踩地瞬间转向
      }
    }

    // ---------------- 将角色逻辑状态转化为 21 关节生物力学姿势（严格从脚→腰→手动力链） ----------------
    _buildActorPose(a, isOffMode) {
      const t = a.stateT;
      const breath = Math.sin(this.frame * 0.06 + (a === this.player ? 0 : 1.8)) * 0.015;
      const isHigh = a.guardStance === 'high';

      const pose = {
        weaponId: a.weaponId,
        rawDt: 1 / 60,
        x: a.x, z: a.z, yaw: a.yaw, squashY: isOffMode ? 1.0 : a.squashY,
        pelvisDrop: 0.04 + breath, pelvisFwd: 0, pelvisSide: 0, pelvisTwist: 0,
        lumbarFlex: 0.08, thoracicFlex: 0.06, torsoTwist: 0, torsoSideBend: 0, headYaw: 0,
        footLWorld: a.footLWorld, footRWorld: a.footRWorld,
        toeLiftL: 0, toeLiftR: 0,
        frontGripSide: a.leadFoot,
        weaponAnchorLocal: [0.32, a.leadFoot === 'L' ? -0.14 : 0.14, isHigh ? 0.34 : -0.10],
        weaponDirLocal: isHigh ? [0.55, a.leadFoot === 'L' ? 0.18 : -0.18, 0.80] : [0.65, a.leadFoot === 'L' ? -0.22 : 0.22, -0.52],
        offHandLocal: [0.36, a.leadFoot === 'L' ? 0.24 : -0.24, 0.04],
        offDirLocal: [0.85, 0, 0.35],
        weaponReachBonus: a.leadFoot === 'L' ? 0.08 : 0.0,
      };

      // 反例 OFF 模式：只动胳膊匀速挥砍，零腰胯弯曲/扭转与零脚→腰→手动力链
      if (isOffMode && a.state === 'attack' && a.spec) {
        const s = a.spec;
        const dSpec = SLASH_DIRS[s.dirKey] || SLASH_DIRS.up;
        const fDir = s.isThrust ? [0.15, 0, 0.1] : dSpec.start;
        const sDir = s.isThrust ? [0.98, 0, 0.04] : dSpec.stop;
        const u = clamp(t / Math.max(1, s.total), 0, 1);
        pose.pelvisDrop = 0.04;
        pose.lumbarFlex = 0.0;
        pose.thoracicFlex = 0.0;
        pose.torsoTwist = 0.0;
        pose.weaponAnchorLocal = [lerp(0.32, 0.44, u), lerp(fDir[1] * 0.22, sDir[1] * 0.22, u), lerp(0.18 + fDir[2] * 0.18, 0.12 + sDir[2] * 0.18, u)];
        pose.weaponDirLocal = [lerp(0.35, sDir[0] + 0.35, u), lerp(fDir[1], sDir[1], u), lerp(fDir[2], sDir[2], u)];
        return pose;
      }

      // 五阶段全身动力链（脚蹬→腰弯扭→肩肘→腕刃！）
      if (a.state === 'attack' && a.spec) {
        const s = a.spec;
        const p1End = s.p1, p2End = p1End + s.p2, p3End = p2End + s.p3, p4End = p3End + s.p4;
        const dSpec = SLASH_DIRS[s.dirKey] || SLASH_DIRS.up;
        const fDir = s.isThrust ? [0.15, 0, 0.1] : dSpec.start;
        const sDir = s.isThrust ? [0.98, 0, 0.04] : dSpec.stop;
        const initAnchor = [0.32, a.leadFoot === 'L' ? -0.14 : 0.14, isHigh ? 0.34 : -0.10];
        const initDir = isHigh ? [0.55, a.leadFoot === 'L' ? 0.18 : -0.18, 0.80] : [0.65, a.leadFoot === 'L' ? -0.22 : 0.22, -0.52];

        if (t <= p1End) {
          // P1 准备阶段：若逆架起手则先明显变架抬/降武器再进 P2
          const u = t / Math.max(1, s.p1);
          const uShift = s.stanceShift ? clamp(u * 1.15, 0, 1) : 1.0;
          pose.pelvisDrop = 0.06 + u * 0.06;
          pose.weaponAnchorLocal = [
            lerp(initAnchor[0], 0.26, uShift),
            lerp(initAnchor[1], fDir[1] * 0.24, uShift),
            lerp(initAnchor[2], 0.16 + fDir[2] * 0.28, uShift),
          ];
          pose.weaponDirLocal = [
            lerp(initDir[0], 0.32, uShift),
            lerp(initDir[1], fDir[1], uShift),
            lerp(initDir[2], fDir[2], uShift),
          ];
        } else if (t <= p2End) {
          // P2 深蹲拧腰向反方向拉伸蓄力（脚蹬准备、腰背反向拧紧）
          const u = (t - p1End) / Math.max(1, s.p2);
          pose.pelvisDrop = 0.12 + u * 0.09;
          pose.pelvisFwd = -0.10 * u;
          pose.lumbarFlex = -0.18 * u; // 后仰拉弓
          pose.torsoTwist = -fDir[1] * 0.54 * u;
          pose.weaponAnchorLocal = [0.14 - u * 0.12, fDir[1] * 0.30, 0.22 + fDir[2] * 0.34];
          pose.weaponDirLocal = [-0.28, fDir[1], fDir[2] + 0.18];
        } else if (t <= p3End) {
          // P3 极速释放：严格的【脚→膝髋+2f→腰背前屈扭转+4f→肩肘+6f→腕刃】动力链！
          const u = (t - p2End) / Math.max(1, s.p3);
          const uLeg = clamp(u * 1.4, 0, 1);
          const uWaist = clamp((u - 0.12) * 1.35, 0, 1);
          const uBlade = clamp((u - 0.22) * 1.45, 0, 1);
          pose.pelvisDrop = lerp(0.22, 0.12, uLeg);
          pose.pelvisFwd = lerp(-0.10, 0.20, uLeg);
          pose.lumbarFlex = lerp(-0.18, 0.54 * (s.isHeavy ? 1.25 : 0.92), uWaist); // 显著弯腰发力！
          pose.thoracicFlex = lerp(0.0, 0.30, uWaist);
          pose.torsoTwist = lerp(-fDir[1] * 0.54, -sDir[1] * 0.52, uWaist);
          pose.weaponAnchorLocal = [lerp(0.08, 0.58, uBlade), lerp(fDir[1] * 0.24, sDir[1] * 0.26, uBlade), lerp(0.28, 0.06 + sDir[2] * 0.22, uBlade)];
          pose.weaponDirLocal = [lerp(-0.18, sDir[0] + 0.48, uBlade), lerp(fDir[1], sDir[1], uBlade), lerp(fDir[2], sDir[2], uBlade)];
          a.powerChainStage = u < 0.2 ? '1.脚蹬发力' : u < 0.45 ? '2.腰背弯扭' : '3.肩臂腕爆发';
        } else if (t <= p4End) {
          // P4 惯性随势硬直（停在对角方向，上劈 1.35× 最大且前俯拖重心！）
          const u = (t - p3End) / Math.max(1, s.p4);
          pose.pelvisDrop = 0.15 + (1 - u) * 0.05;
          pose.pelvisFwd = 0.16 * (1 - u * 0.28);
          pose.lumbarFlex = 0.46 * (s.dirKey === 'up' ? 1.28 : 1.0) * (1 - u * 0.22);
          pose.thoracicFlex = 0.26;
          pose.torsoTwist = -sDir[1] * 0.50;
          pose.weaponAnchorLocal = [0.56, sDir[1] * 0.26, 0.04 + sDir[2] * 0.24];
          pose.weaponDirLocal = [sDir[0] + 0.46, sDir[1], sDir[2]];
        } else {
          // P5 硬直恢复
          const u = (t - p4End) / Math.max(1, s.p5);
          pose.lumbarFlex = lerp(0.32, 0.08, u);
          pose.thoracicFlex = lerp(0.20, 0.06, u);
          pose.torsoTwist = lerp(-sDir[1] * 0.48, 0, u);
          pose.weaponAnchorLocal = [lerp(0.54, 0.32, u), lerp(sDir[1] * 0.24, a.leadFoot === 'L' ? -0.14 : 0.14, u), lerp(0.06 + sDir[2] * 0.22, isHigh ? 0.34 : -0.10, u)];
          pose.weaponDirLocal = [lerp(sDir[0] + 0.45, 0.55, u), lerp(sDir[1], a.leadFoot === 'L' ? 0.18 : -0.18, u), lerp(sDir[2], isHigh ? 0.80 : -0.52, u)];
        }
      } else if (a.state === 'guard' || a.state === 'guard_hit') {
        const g = GUARD_DIRS_3[a.guardDir] || GUARD_DIRS_3.front;
        const yieldK = a.state === 'guard_hit' ? Math.sin((t / 8) * Math.PI) : 0;
        pose.pelvisDrop = 0.11 + yieldK * 0.04;
        pose.lumbarFlex = 0.14 - yieldK * 0.38; // 格挡受击上半身泄力后仰！
        pose.weaponAnchorLocal = g.anchor;
        pose.weaponDirLocal = g.dir;
        pose.offHandLocal = [0.46, g.anchor[1] * 0.5, 0.16];
      } else if (a.state === 'deflect') {
        const df = DEFLECT_DIRS_7[a.deflectDir] || DEFLECT_DIRS_7.left;
        const u = clamp(t / 16, 0, 1);
        pose.pelvisDrop = 0.10;
        pose.torsoTwist = lerp(df.sweepFrom[1], df.sweepTo[1], u) * 0.5;
        pose.weaponAnchorLocal = [lerp(df.sweepFrom[0], df.sweepTo[0], u), lerp(df.sweepFrom[1], df.sweepTo[1], u), lerp(df.sweepFrom[2], df.sweepTo[2], u)];
        pose.weaponDirLocal = [0.48, lerp(df.sweepFrom[1], df.sweepTo[1], u), lerp(0.45, -0.35, u)];
      } else if (a.state === 'dodged') {
        const isE2 = a.dodgePhase === 'E2';
        pose.pelvisDrop = isE2 ? 0.28 : 0.14;
        pose.lumbarFlex = isE2 ? 0.52 : 0.18;
        pose.torsoTwist = isE2 ? -0.32 : 0;
        pose.weaponAnchorLocal = isE2 ? [0.18, 0.24, -0.05] : [0.26, 0.18, 0.04];
        pose.weaponDirLocal = isE2 ? [-0.45, 0.35, 0.42] : [0.25, 0.25, 0.50];
      } else if (a.state === 'stagger_parried') {
        const sway = Math.sin(t * 0.25) * 0.28;
        pose.pelvisDrop = 0.14;
        pose.lumbarFlex = -0.20 + sway * 0.3;
        pose.torsoTwist = 0.52;
        pose.weaponAnchorLocal = [0.22, 0.42, 0.10];
        pose.weaponDirLocal = [0.15, 0.85, 0.35];
      } else if (a.state === 'unprotected_hit') {
        if (a.unprotStage <= 2) {
          pose.pelvisDrop = 0.14;
          pose.lumbarFlex = -0.32;
          pose.thoracicFlex = -0.22;
        } else if (a.unprotStage === 3) {
          pose.pelvisDrop = 0.18;
          pose.lumbarFlex = 0.45; // 弯腰泄力
        } else {
          pose.lumbarFlex = lerp(0.45, 0.08, (t - 28) / 10);
        }
      } else if (a.state === 'hit_light' || a.state === 'hit_heavy') {
        const dur = a.spec ? a.spec.total : 16;
        const k = Math.sin(clamp(t / dur, 0, 1) * Math.PI);
        pose.lumbarFlex = -(a.state === 'hit_heavy' ? 0.48 : 0.25) * k;
        pose.pelvisDrop = 0.06 + (a.state === 'hit_heavy' ? 0.12 : 0.05) * k;
      }

      return pose;
    }

    _renderNow(rawDt) {
      const p = this.player, e = this.enemy;
      const sq = this.trauma * this.trauma;
      const sx = this.hitfeel ? Math.round(Math.sin(this.frame * 1.9) * 3.2 * sq) : 0;
      const sy = this.hitfeel ? Math.round(Math.cos(this.frame * 2.4) * 2.5 * sq) : 0;
      const midX = lerp(p.x, e.x, 0.35);
      const midZ = lerp(p.z, e.z, 0.35);
      const dim = (this.hitfeel && this.dimTimer > 0) ? 0.80 : 1.0;

      const playerPose = this._buildActorPose(p, false);
      const enemyPose = this._buildActorPose(e, false);
      playerPose.rawDt = rawDt || (1 / 60);
      enemyPose.rawDt = rawDt || (1 / 60);

      const offPlayerPose = this.compare ? this._buildActorPose(p, true) : playerPose;
      const offEnemyPose = this.compare ? this._buildActorPose(e, true) : enemyPose;

      this.stage.render({
        focusX: midX,
        focusZ: midZ,
        shakeX: sx,
        shakeY: sy,
        dimBg: dim,
        tick: this.frame,
        playerPose,
        enemyPose,
        offPlayerPose,
        offEnemyPose,
        playerFlash: p.flashT > 0 && this.hitfeel,
        enemyFlash: e.flashT > 0 && this.hitfeel,
        playerRim: p.state === 'deflect' && p.deflectPhase === 'D2',
      });
    }

    getState() {
      const p = this.player, e = this.enemy;
      return {
        ready: true,
        fps: 60,
        frames: this.frame,
        mode: this.mode,
        autoDemo: this.autoDemo,
        slowMo: this.slowMo,
        hitfeel: this.hitfeel,
        compare: this.compare,
        viewPreset: this.stage.viewPreset,
        hitstop: this.hitstop,
        hs1s: this.hsUsed(),
        weaponId: p.weaponId,
        leadFoot: p.leadFoot,
        guardStance: p.guardStance,
        state: p.state,
        subPhase: p.subPhase,
        stateT: p.stateT,
        spec: p.spec,
        powerChainStage: p.powerChainStage || '—',
        lockNotice: this.lockNotice,
        aoeHitInE2: p.aoeHitInE2,
        yawDeg: Math.round(((p.yaw * 180 / Math.PI) % 360 + 360) % 360),
        yawHistory: this.yawHistory.slice(-60),
        playerPos: [Number(p.x.toFixed(3)), Number(p.z.toFixed(3))],
        enemyPos: [Number(e.x.toFixed(3)), Number(e.z.toFixed(3))],
        enemyState: e.state,
        enemySubPhase: e.subPhase,
        enemySkill: e.skillLevel,
        enemyForce: e.forceLevel,
        events: this.events.slice(0, 6),
      };
    }
  }

  // ---------------- 页面控制器与 window.ACTION_DEMO 挂载 ----------------
  const doc = root.document;
  const canvas = doc.getElementById('stage');
  if (!canvas) return;

  function syncUI(st) {
    const setTxt = (id, t) => { const el = doc.getElementById(id); if (el) el.textContent = t; };
    setTxt('stState', `${st.state} · ${st.subPhase}`);
    setTxt('stWeapon', `${WEAPONS[st.weaponId].name} (${WEAPONS[st.weaponId].weight}×)`);
    setTxt('stStance', `${st.leadFoot === 'L' ? '左脚前/左手前段(+12%)' : '右脚前/右手前段'} · ${st.guardStance === 'high' ? '高架' : '低架'}`);
    setTxt('stChain', st.powerChainStage || '待机');
    setTxt('stHitstop', `${st.hitstop}f (${st.hs1s}/18f)`);
    setTxt('stYaw', `${st.yawDeg}°`);

    const badge = doc.getElementById('modeBadge');
    if (badge) {
      badge.textContent = st.autoDemo ? '自动演武中 · 按任意键/按钮接管' : '手动调校中 · 12f 输入缓冲';
      badge.classList.toggle('manual', !st.autoDemo);
    }

    // 5 阶段街霸式实时帧条 P1..P5
    const bar = doc.getElementById('p5Bar');
    const cur = doc.getElementById('p5Cursor');
    const lbl = doc.getElementById('p5Label');
    if (bar && cur && lbl) {
      if (st.state === 'attack' && st.spec) {
        const s = st.spec;
        const sum = Math.max(1, s.total);
        const segs = bar.querySelectorAll('.p5-seg');
        const ws = [s.p1, s.p2, s.p3, s.p4, s.p5];
        for (let i = 0; i < 5; i++) {
          if (segs[i]) segs[i].style.width = ((ws[i] / sum) * 100).toFixed(1) + '%';
        }
        cur.style.left = Math.min(99, (st.stateT / sum) * 100).toFixed(1) + '%';
        const dMeta = SLASH_DIRS[s.dirKey];
        const lockTxt = st.lockNotice ? ` · ${st.lockNotice}` : '';
        lbl.textContent = `帧 ${st.stateT}/${s.total} · ${st.subPhase}${dMeta ? ' · ' + dMeta.diag : ''}${lockTxt}`;
        lbl.style.color = st.lockNotice ? '#ff6b7a' : '';
      } else {
        cur.style.left = '0%';
        lbl.textContent = st.lockNotice ? `${st.subPhase} · ${st.lockNotice}` : `状态：${st.subPhase}`;
        lbl.style.color = st.lockNotice ? '#ff6b7a' : '';
      }
    }

    // 偏航角波形 SVG（直观对比走动渐转斜坡 vs 跑动踩地阶跃！）
    const wavePoly = doc.getElementById('yawWave');
    if (wavePoly && st.yawHistory && st.yawHistory.length > 1) {
      const pts = st.yawHistory.map((deg, idx) => {
        const px = (idx / Math.max(1, st.yawHistory.length - 1)) * 260;
        const py = 26 - clamp(deg / 180, -1, 1) * 22;
        return `${px.toFixed(1)},${py.toFixed(1)}`;
      }).join(' ');
      wavePoly.setAttribute('points', pts);
    }

    const logEl = doc.getElementById('eventLog');
    if (logEl && st.events) {
      logEl.innerHTML = st.events.map((ev) => `<li><b>f${ev.f}</b> ${ev.msg}</li>`).join('');
    }
  }

  const sim = new ActionOverviewSim(canvas, syncUI);
  sim.autoDemo = true;

  // 绑定标签页、武器、站姿、按钮与键盘
  function setMode(tab) {
    sim.mode = tab;
    doc.querySelectorAll('[data-tab-btn]').forEach((b) => b.classList.toggle('active', b.getAttribute('data-tab-btn') === tab));
    doc.querySelectorAll('[data-tab-panel]').forEach((p) => p.classList.toggle('active', p.getAttribute('data-tab-panel') === tab));
  }

  doc.querySelectorAll('[data-tab-btn]').forEach((b) => {
    b.addEventListener('click', () => setMode(b.getAttribute('data-tab-btn')));
  });
  doc.querySelectorAll('[data-weapon]').forEach((b) => {
    b.addEventListener('click', () => {
      sim.autoDemo = false;
      doc.querySelectorAll('[data-weapon]').forEach((x) => x.classList.remove('active'));
      b.classList.add('active');
      sim.setWeapon(b.getAttribute('data-weapon'));
      syncUI(sim.getState());
    });
  });
  doc.querySelectorAll('[data-view]').forEach((b) => {
    b.addEventListener('click', () => {
      doc.querySelectorAll('[data-view]').forEach((x) => x.classList.remove('active'));
      b.classList.add('active');
      sim.stage.setViewPreset(b.getAttribute('data-view'));
      sim._renderNow(1 / 60);
    });
  });
  doc.querySelectorAll('[data-spec]').forEach((b) => {
    b.addEventListener('click', () => {
      sim.autoDemo = false;
      sim.audio.unlock();
      const spec = JSON.parse(b.getAttribute('data-spec'));
      sim.triggerSpec(spec.kind, spec);
      syncUI(sim.getState());
    });
  });

  const onBtn = (id, fn) => { const el = doc.getElementById(id); if (el) el.addEventListener('click', fn); };
  onBtn('btnAuto', () => { sim.autoDemo = !sim.autoDemo; const el = doc.getElementById('btnAuto'); if (el) { el.classList.toggle('on', sim.autoDemo); el.textContent = sim.autoDemo ? '▶ 自动演武: 开' : '▶ 自动演武: 关'; } syncUI(sim.getState()); });
  onBtn('btnSlow', () => { sim.slowMo = !sim.slowMo; const el = doc.getElementById('btnSlow'); if (el) { el.classList.toggle('on', sim.slowMo); el.textContent = sim.slowMo ? '🐢 0.25× 慢放: 开' : '🐢 0.25× 慢放: 关'; } });
  onBtn('btnCompare', () => { sim.setCompare(!sim.compare); });
  onBtn('btnHitfeel', () => { sim.hitfeel = !sim.hitfeel; const el = doc.getElementById('btnHitfeel'); if (el) { el.classList.toggle('on', sim.hitfeel); el.textContent = sim.hitfeel ? '💥 打击感: 开' : '💥 打击感: 关'; } });
  onBtn('btnStep1', () => { sim.autoDemo = false; sim.step(1); });
  onBtn('btnMute', () => { const m = !sim.audio.muted; sim.audio.setMuted(m); if (!m) sim.audio.unlock(); const el = doc.getElementById('btnMute'); if (el) el.textContent = m ? '🔇 音效: 关' : '🔊 音效: 开'; });
  onBtn('btnReset', () => { sim.reset(); });
  onBtn('btnFootToggle', () => { sim.autoDemo = false; sim.setStance(sim.player.leadFoot === 'L' ? 'R' : 'L', null); sim._renderNow(1 / 60); syncUI(sim.getState()); });
  onBtn('btnGuardToggle', () => { sim.autoDemo = false; sim.setStance(null, sim.player.guardStance === 'high' ? 'low' : 'high'); sim._renderNow(1 / 60); syncUI(sim.getState()); });
  onBtn('btnStandoffSwap', () => { sim.autoDemo = false; sim.toggleStanceInStandoff(); sim._renderNow(1 / 60); syncUI(sim.getState()); });

  const slIn = doc.getElementById('slInertia'), slHs = doc.getElementById('slHitstop');
  const slSk = doc.getElementById('slEnemySkill'), slFc = doc.getElementById('slEnemyForce');
  if (slIn) slIn.addEventListener('input', () => { sim.inertiaScale = Number(slIn.value); doc.getElementById('valInertia').textContent = slIn.value + '×'; });
  if (slHs) slHs.addEventListener('input', () => { sim.hitstopScale = Number(slHs.value); doc.getElementById('valHitstop').textContent = slHs.value + '×'; });
  if (slSk) slSk.addEventListener('input', () => { sim.enemy.skillLevel = Number(slSk.value); doc.getElementById('valSkill').textContent = slSk.value; });
  if (slFc) slFc.addEventListener('input', () => { sim.enemy.forceLevel = Number(slFc.value); doc.getElementById('valForce').textContent = slFc.value; });

  root.addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    const k = e.key.toLowerCase();
    sim.keys[k] = true;
    sim.keys.shift = e.shiftKey;
    if (['w', 'a', 's', 'd', 'j', 'k', 'u', 'l', 'f', ' '].includes(k)) {
      e.preventDefault();
      sim.autoDemo = false;
    }
    if (k === 'j') sim.triggerSpec('attack', { atkKind: 'light', dirKey: 'up_left' });
    if (k === 'k') sim.triggerSpec('attack', { atkKind: 'heavy', dirKey: 'up' });
    if (k === 'u') sim.triggerSpec('attack', { atkKind: 'ultimate', dirKey: 'up' });
    if (k === 'l') sim.triggerSpec('guard', { dir: 'front', testEnemyDir: 'front' });
    if (k === 'f') sim.triggerSpec('parry_counter_demo', { dir: 'left' });
    if (e.code === 'Space') sim.triggerSpec('dodge', { dir: 'back_left' });
  });
  root.addEventListener('keyup', (e) => {
    sim.keys[e.key.toLowerCase()] = false;
    sim.keys.shift = e.shiftKey;
  });

  const isAutoSceneParam = typeof root.location !== 'undefined' && /autoscene=1/i.test(root.location.search || '');
  let lastTs = 0, acc = 0;
  function rafLoop(ts) {
    if (!lastTs) lastTs = ts;
    const dt = Math.min(0.05, Math.max(0, (ts - lastTs) / 1000));
    lastTs = ts;
    acc += dt * (sim.slowMo ? 0.25 : 1.0);
    const stepDt = 1 / 60;
    let stepped = false;
    while (acc >= stepDt) {
      sim._stepOneTick();
      acc -= stepDt;
      stepped = true;
    }
    if (stepped) {
      sim._renderNow(stepDt);
      syncUI(sim.getState());
    }
    if (!isAutoSceneParam) root.requestAnimationFrame(rafLoop);
  }
  syncUI(sim.getState());
  if (!isAutoSceneParam) root.requestAnimationFrame(rafLoop);

  root.ACTION_DEMO = {
    ready: true,
    fps: 60,
    get frames() { return sim.frame; },
    step(n) { return sim.step(n); },
    setWeapon(id) { sim.setWeapon(id); sim._renderNow(1 / 60); syncUI(sim.getState()); },
    setStance(foot, guard) { sim.setStance(foot, guard); sim._renderNow(1 / 60); syncUI(sim.getState()); },
    setMode(tab) { setMode(tab); },
    triggerSpec(kind, opts) { sim.autoDemo = false; sim.triggerSpec(kind, opts); sim._renderNow(1 / 60); syncUI(sim.getState()); },
    setHitfeel(on) { sim.hitfeel = !!on; },
    setCompare(on) { sim.setCompare(on); syncUI(sim.getState()); },
    setView(preset) { const r = sim.stage.setViewPreset(preset); sim._renderNow(1 / 60); return r; },
    setSlowMo(on) { sim.slowMo = !!on; },
    setAuto(on) { sim.autoDemo = !!on; },
    reset() { sim.reset(); syncUI(sim.getState()); },
    getState() { return sim.getState(); },
  };
})(typeof window !== 'undefined' ? window : globalThis);
