---
name: game-action-xianxia
description: >-
  原生整合修仙动作编排、Capcom 级高速魔武流畅度与高频防崩七通道打击感（含骨骼关键帧、C2 惯性混合、状态机与 E1–E8 自检，一站式施工）：
  覆盖掐诀剑指/宽袖飘带/缩地折身/法相蓄力、C2 五次多项式惯性混合与 _Rec 卸力收剑、celestial_flow 仙法速度曲线、MonsterTransformation 2.23s 咆哮法相接 Sword_GroundPound 劈劫雷、
  活体顿帧微颤与顿帧不冻仙袂灵环弹簧链、1→36 柄真飞剑 InstancedMesh 三阵（两仪护体/诛仙剑雨/锁妖绞杀）、本命法宝（番天印/太极图）词条联动、
  八卦阵眼、五行生克、跨境界威压（6f 完美闪避烘焙金色残影破压）、万剑首击 2f/余剑 0f、1s<=300ms 顿帧、五声音阶剑鸣与 WCAG<=3/s 紫金侧光。
  专治动作卡顿糊模、万剑变 PPT、天劫白屏、跨境界死墙与法相失重。自带 scripts/xianxia_array_hitfeel_budget.py 与三引擎参考代码。西方剑与魔法归 game-action-fantasy，武侠归 game-action-wuxia。
---

# 修仙动作战斗：骨骼身法、御剑阵列与原生七通道打击感指南

本 Skill 原生整合修仙骨骼姿态编排、36 剑/法宝/渡劫攻防系统与高频防崩七通道打击感，可直接一站式完成施工与 E1–E8 自检。

- 骨骼关键帧、36 剑轨道、法宝五行、威压法相、七通道与 E1–E8 细则：[`references/sword-array-artifacts-and-tribulation.md`](references/sword-array-artifacts-and-tribulation.md)
- 三引擎参考实现：[`examples/godot/xianxia_sword_array.gd`](examples/godot/xianxia_sword_array.gd) · [`examples/phaser/xianxia-sword-array.js`](examples/phaser/xianxia-sword-array.js) · [`examples/unity/XianxiaSwordArray.cs`](examples/unity/XianxiaSwordArray.cs)

## 施工步骤

1. **落地真 3D 蒙皮骨骼、C2 惯性混合与真飞剑 36 剑阵列**
   - **严禁圆锥/圆柱积木道袍小人或方盒飞剑**：使用标准蒙皮 `.glb` + `SkeletonUtils.clone`，用 **C2 五次多项式惯性混合**（`0.08–0.14s`、`clampWhenFinished=true`、`clip_speed≤1.8×`）无缝编织：移动掐诀（`Spell_Double_*` 配 `celestial_flow` `0.74×→1.52×→0.82×` 曲线）➔ 缩地成寸（`Dodge/BackFlip` 6f 窗 `applyBoneTransform` 烘焙金色残影池）➔ 近身快剑（`Sword_Light_A/B/C` + 专属 `_Rec` 卸力收剑）+ 动捕 Root Motion 防滑冰。
   - 从真实飞剑 `.glb` 抽取合并 `BufferGeometry` 构建单批次 `36` 剑 `InstancedMesh`/`MultiMesh` 并实现三阵切换（两仪护体挡弹 / 诛仙剑雨 `16f` 预警三波俯冲 / 锁妖绞杀螺旋破罡），按 `3` 组交错扫掠碰撞。
   - 完成标准：36 剑单 Draw Call 稳跑 60fps，24fps+ 审片无穿胸糊模与首帧回弹，近景剑柄握实掌心、冠甲无悬空。

2. **接入本命法宝、八卦阵眼与五行异常反应**
   - 番天印（`22f` 前摇破罡 `8f` 顿帧）、太极图（`6f` 瞬展反弹弹幕）与词条联动（镇岳重压/剑随印落/阴阳倒转/五灵归元）与剑阵解耦并行。
   - 地面八卦贴花不遮红圈预警，破 3 处阵眼触发 `4.5s` Boss 反噬虚弱；单目标仅持 1 枚主导五行灵印，按相生/相克触发燎原/锁灵/断脉/蒸爆/熔甲。
   - 完成标准：法宝与剑阵可并发无无限刷新死循环，五行反应声画一眼可辨。

3. **实现跨境界威压破局、九重天劫与法天象地**
   - 跨境界威压减伤封顶 `75%`；`6f` 完美闪避留金色残影吸火反斩、清 `35` 点威压并叠「破境心剑」（最多 `3` 层每层消 `28%` 威压，满 3 层触发 `8s` 剑心破压）。
   - 九重天劫采用地面 `45f` 卦纹预警 + 紫金边缘辉光 + 天空压暗 `20%`，终重需御剑逆天斩雷；**法天象地**完整播足 `MonsterTransformation`（`2.23s` 咆哮升格至 `2.6–3.0×`、相机拉远 `2.4×`）接 `Sword_GroundPound`（`0.68×→1.65×→0.78×` 劈碎天雷、`8–10f` 顿帧）。
   - 完成标准：跨 2 大境靠 3 次完美闪避可击穿威压；法天象地播足 2.23s 变身节奏、视角不穿墙不晕镜。

4. **内置七通道高频防崩限流、活体顿帧与 E1–E8 闭环自检**
   - 统一 `FeedbackDirector` 调度七通道：**万剑归宗仅首剑命中主目标停 `2f`、其余 35 剑 `0f`**，1s 累计顿帧 `≤300ms`（`mixer.timeScale=0.02` + 受击点 `50–55Hz` **活体微颤** + 仙袂/灵环弹簧链走 `unscaledDt` **顿帧不冻**）；全屏闪光硬限 WCAG `≤3 次/s`；五声音阶剑鸣 `40ms` 节流（并发 `≤12`）；法相/番天印配 `40–70Hz` 低频与 BGM 瞬压 `35%`；3D 仅 Pitch/Yaw `trauma²` 旋转震屏禁平移；顿帧后首帧再击退；`120ms` 真实时间缓冲；粒子池 `≤240`、伤害数字池 `≤48`（`150ms` 合并）。
   ```bash
   python scripts/xianxia_array_hitfeel_budget.py --self-test --format md
   python scripts/xianxia_array_hitfeel_budget.py --input scenario.json --format json
   ```
   - 完成标准：预算脚本退出码 `0`，并对照参考手册第 7.2 节逐项核验 60fps 带声录屏 E1–E8（AI 封顶 `4.5`，`5.0` 须真人确认）。

## 硬护栏

- 严禁圆锥/圆柱积木道袍小人与拉伸方盒飞剑；严禁 36 剑逐剑顿帧或同帧叠播 36 路爆炸音；严禁天劫每道雷全屏白闪（超 `≤3 次/s`）；严禁 3D 平移震屏、顿帧冻结输入队列或跨境界强制 `miss`。
- 交付前输出：`xianxia_array_hitfeel_budget.py` 审计表 + 骨骼关键帧与七通道实测参数表 + E1–E8 自检打分与改前/改后对比。
