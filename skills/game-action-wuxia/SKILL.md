---
name: game-action-wuxia
description: >-
  一站式设计、落地并自检武侠冷兵器动作战斗（对标街霸6/只狼/影之刃零/燕云十六声/永劫无间/黑神话·识破）：原生内聚整合真 3D 蒙皮骨骼身法、
  C2 五次多项式惯性混合（消跳帧与糊模）、snappy_whip 寸劲曲线与 _Rec 收刀/KipUp 鲤鱼打挺、街霸6式 1f 完美招架（2f 窗+慢镜零硬直反打）、
  疾风生冲取消（Drive Rush）、26f 浓墨霸体反击（Drive Impact 扛2段+震跪）、0.4s 连按衰减（12f→6f→3f）、太极卸势、切手「识破」（前8f）、
  白蓝红三角克制、气血-架势联动、活体顿帧 55Hz 微颤与 CEDEC 2024 顿帧不冻衣袂物理链，以及完整七通道水墨打击感与 E1–E8 验收。
  提「武侠弹反」「拼刀」「街霸6斗气」「太极卸势」「识破」「振刀」「动画物理」「水墨打击感」时触发。西方魂系归 game-action-fantasy；修仙飞剑归 game-action-xianxia。
---

# 武侠动作战斗：街霸 6 流畅度、蒙皮身法、兵刃克制与七通道水墨打击感

本 Skill 原生整合真 3D 蒙皮骨骼、Capcom《街霸6》斗气机制与 CEDEC 2024『アニメ物理』流畅度规范及完整七通道水墨金铁打击感，可直接一站式施工与 E1–E8 自检。

参考文档、模拟脚本与三引擎参考代码：
- 蒙皮接入、街霸 6 斗气 × CEDEC 2024 物理、帧级矩阵、七通道配方与 E1–E8 标准：[`references/deflect-taiji-and-weapon-counter.md`](references/deflect-taiji-and-weapon-counter.md)
- 零依赖快慢刀决斗模拟与顿帧预算审计 CLI：[`scripts/wuxia_parry_duel_sim.py`](scripts/wuxia_parry_duel_sim.py)
- 可复制 `WuxiaDeflectPosture` 参考实现（按官方 API 编写，JS 已跑 Node 冒烟，Godot/Unity 接入先空场景验证）：[`examples/godot/wuxia_deflect_posture.gd`](examples/godot/wuxia_deflect_posture.gd) · [`examples/phaser/wuxia-deflect-posture.js`](examples/phaser/wuxia-deflect-posture.js) · [`examples/unity/WuxiaDeflectPosture.cs`](examples/unity/WuxiaDeflectPosture.cs)

## 一站式施工步骤

1. **落地真 3D 蒙皮骨骼、C2 五次惯性混合与 `snappy_whip` 收刀生命周期（严禁积木火柴人）**
   - 必须用标准蒙皮 `.glb` + `SkeletonUtils.clone` + `hand_r` 真实兵刃挂件，严禁方块圆柱积木人；以 **C2 五次多项式惯性混合**替代线性 `crossFadeTo` 并强制 `clampWhenFinished = true`，彻底消除 `1f` 弹反/识破瞬切跳帧与回弹。
   - 禁 `clip_speed > 1.8×` 暴力快进；按 `Sword_Light_A/B/C/D` ➔ 专属 `_Rec` 卸力收刀 ➔ `Sword_Idle`（倒地接 `KipUp` 鲤鱼打挺）编排，配 **`snappy_whip`** 非线性寸劲曲线（`0.72×` 蓄势 ➔ `1.75×` 破空 ➔ `0.80×` 收劲）与五大骨骼身法（沉肩坠肘、拧腰刺枪、太极圆弧引手、振刀错锋挑飞 3D 武器刚体、踏竹折身）。
   - **完成标准**：握点零悬空、识破触发蒙皮烘焙青玉残影、全招式无缝收刀零首帧闪回。

2. **实现街霸 6 斗气融合、1f 弹反衰减、太极卸势与白蓝红三角克制**
   - **1f 瞬发弹反 & 完美招架**：首 **`2f`** 核心窗触发街霸 6 式 `0.22×` 慢镜特写与零硬直反打（`+12~18f` 帧优）；常规 `12f` 宽容弹反在 `0.4s` 滚动空按内严格衰减 **`12f → 6f → 3f`**；气血决定架势回速（**半血 `<=50%` 减半 `0.5×`**）。
   - **斗气 × 武侠博弈**：命中确认耗真气触发**疾风生冲取消（Drive Rush，动捕步幅突进 `+4f` 帧优）**；**`26f` 浓墨霸体反击（Drive Impact）**高辨识前兆硬扛 2 段普攻并致敌 **`48f` 震跪**；**太极卸势**切向偏转 `65°–85°`（自损 `0`、返还 `60%–75%` 反震）；轻连取消窗派生**切手「识破」（前 `8f`）**；闭环 **`白光普攻 > 红光振刀 > 蓝霸体蓄力 > 白光普攻`**；红危 `22–30f` 前兆供「看破踩剑/踏刃跳踩」。
   - **完成标准**：3×3 三角零支配解，精准节拍 vs 乱按连拍弹反率显著分层。

3. **内聚落地七通道水墨金铁打击感、活体顿帧微颤与 CEDEC 2024『アニメ物理』链**
   - 统一经 `FeedbackDirector` 调度：**高频拼刀 `2–3f`**、**太极卸势 `4f`**、**破架势/振刀/识破 `8–10f`**（真实时间计时、`mixer.timeScale = 0.02`、1s 滚动 `<= 300ms`）；受创目标叠加 **`55Hz` 活体顿帧微颤**，顿帧期间**绝不冻结腰带/衣袂/剑穗二级弹簧物理链**（`unscaledDeltaTime` 延迟追随）。
   - 顿帧后首帧顺向击退；水墨 Catmull-Rom 刀轨 + 方向火星（1s 闪光 `<= 3 次`）；连弹金铁泛音 **`+40 cents/次`** + 爆发压 BGM 至 `35%`；3D 相机**仅 Pitch/Yaw `trauma²` 旋转震屏**；`120ms` 真实时间缓冲零吞键。
   - **完成标准**：切场景无残留慢动作，人定衣动、高频连弹丝滑不卡顿。

4. **执行 CLI 决斗模拟与 E1–E8 一站式验收**
   ```bash
   python scripts/wuxia_parry_duel_sim.py --self-test --format md
   python scripts/wuxia_parry_duel_sim.py --self-test --format json
   ```
   - 对照 `references/deflect-taiji-and-weapon-counter.md` 第 10.2 节逐项打分 E1–E8（AI 自评封顶 `4.5`，`5.0` 留真人实机确认），脚本退出码必须为 `0`。
