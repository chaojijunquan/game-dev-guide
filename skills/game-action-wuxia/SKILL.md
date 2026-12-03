---
name: game-action-wuxia
description: >-
  一站式设计、落地并自检武侠冷兵器动作战斗（对标只狼/影之刃零/燕云十六声/永劫无间/黑神话·识破）：原生内聚整合武侠骨骼身法关键帧
  （沉肩坠肘、拧腰刺枪、太极圆弧引手、振刀发力、踏竹腾空折身）、1f 瞬发弹反与 0.4s 连按衰减（12f→6f→3f）、太极卸势向量引偏与借力反震、
  轻连切手「识破」（前 8f）、白光普攻➔蓝霸体蓄力➔红光振刀三角克制、红危「踏刃跳踩/看破踩剑」、气血-架势双槽联动（半血减半）、
  完整七通道水墨金铁打击感（2–3f 拼刀轻顿、8–10f 破防/振刀/识破爆发、+40 cents 连弹泛音、3D 仅 Pitch/Yaw 震屏、120ms 缓冲）与 E1–E8 验收。
  提「武侠弹反」「拼刀」「太极卸势」「识破」「振刀」「武侠身法」「水墨打击感」时触发。西方魂系归 game-action-fantasy；修仙飞剑归 game-action-xianxia。
---

# 武侠动作战斗：骨骼身法、瞬发弹反、兵刃克制与七通道水墨打击感

本 Skill 原生整合武侠骨骼身法与完整七通道水墨金铁打击感，可直接一站式施工与 E1–E8 自检，无需拆分外部打击感技能。

参考文档、模拟脚本与三引擎参考代码：
- 骨骼身法、帧级矩阵、七通道水墨金铁配方与 E1–E8 验收标准：[`references/deflect-taiji-and-weapon-counter.md`](references/deflect-taiji-and-weapon-counter.md)
- 零依赖快慢刀决斗模拟与顿帧预算审计 CLI：[`scripts/wuxia_parry_duel_sim.py`](scripts/wuxia_parry_duel_sim.py)
- 可复制 `WuxiaDeflectPosture` 参考实现（按官方 API 编写，JS 已跑 Node 冒烟，Godot/Unity 接入先空场景验证）：[`examples/godot/wuxia_deflect_posture.gd`](examples/godot/wuxia_deflect_posture.gd) · [`examples/phaser/wuxia-deflect-posture.js`](examples/phaser/wuxia-deflect-posture.js) · [`examples/unity/WuxiaDeflectPosture.cs`](examples/unity/WuxiaDeflectPosture.cs)

## 一站式施工步骤

1. **定死真 3D 蒙皮骨骼与五类武侠身法关键帧（严禁几何积木火柴人）**
   - 3D 演示与原型必须用标准蒙皮 `.glb`（`SkeletonUtils.clone` + `hand_r` 真实兵刃挂件 + `AnimationMixer` 驱动 `Sword_Light_Combo`/`Sword_Dash`/`Sword_Block` 1f 瞬切/`Sword_UpperCut` 挑飞刚体/`NinjaJump_Start`+`Sword_Aerial_A`+`KipUp` 鲤鱼打挺），严禁方块圆柱积木人。
   - 落地五大姿态链：**沉肩坠肘**（`1f` 立架垂肘）、**拧腰刺枪/转胯出刃**（足蹬地→髋先转 `2–3f`→鞭梢透刺）、**太极圆弧引手**（`65°–85°` 化圆）、**振刀架势发力**（十字错锋挑飞 3D 兵刃）、**踏竹腾空折身**（折膝 `3f`→空劈/空弹→落地屈膝 `4f`）。
   - **完成标准**：握点与护具特写零悬空穿模，识破触发蒙皮烘焙青玉残影，全招式见腰胯先导。

2. **实现 `1f` 瞬发弹反衰减、太极卸势、切手「识破」与三角克制**
   - 弹反 `1f` 起效（失手回落普通格挡），`0.4s` 滚动空按严格衰减 **`12f → 6f → 3f`**（成功弹反仅撤回当次按键，保留先前空按惩罚）；气血决定架势回速（**半血 `<=50%` 减半 `0.5×`**，静立防御 `×1.8`），架势满触发 `1.8s` 破绽忍杀。
   - **太极卸势**切向引偏重砸 `65°–85°`（自损架势 `0`、返还 `60%–75%` 反震冲量）；轻连取消窗按重击派生**切手「识破」**（前 **`8f`** 化解反打）；强制闭环 **`白光普攻 > 红光振刀 > 蓝霸体蓄力 > 白光普攻`**；红危给足 `22–30f` 前兆供「看破踩剑 / 踏刃跳踩」。
   - **完成标准**：3×3 三角零支配解，精准节拍 vs 乱按连拍弹反率显著分层。

3. **内聚落地七通道水墨金铁打击感导演（单一入口）**
   - 所有命中/弹反/卸势/识破/振刀统一走 `FeedbackDirector`：**高频拼刀 `2–3f`**、**太极卸势 `4f`**、**破架势/振刀/识破 `8–10f`**（真实时间计时、递增 ID 恢复、`time_scale >= 0.02`、1s 滚动 `<= 300ms`）；顿帧结束后首帧施顺向击退（只动视觉不抖碰撞体）。
   - 视觉配水墨刀轨 + 方向火星 + `1–2f` 局部提亮（1s 闪光 `<= 3 次`）；音频配 `40–80Hz` 低频 + **连弹金铁泛音 `+40 cents/次`**（封顶 `+240 cents`）+ 振刀/识破前半拍压 BGM 至 `35%`；3D 相机**仅 Pitch/Yaw `trauma²` 旋转震屏**（禁平移、HUD 纹丝不动）；`120ms` 真实时间输入缓冲防吞键；粒子/飘字对象池封顶且内置「减少震屏/减少闪光」开关。
   - **完成标准**：切场景无残留慢动作，高频 8 连弹丝滑不卡顿且无吞键。

4. **执行 CLI 决斗模拟与 E1–E8 一站式验收**
   ```bash
   python scripts/wuxia_parry_duel_sim.py --self-test --format md
   python scripts/wuxia_parry_duel_sim.py --self-test --format json
   ```
   - 对照 `references/deflect-taiji-and-weapon-counter.md` 第 9.2 节逐项打分 E1–E8（AI 自评封顶 `4.5`，`5.0` 留真人实机确认）。
   - **完成标准**：脚本退出码 `0`（1s 峰值顿帧 `<= 300ms`、闪光 `<= 3/s`、三角闭环与衰减全绿）且 E1–E8 无红线项。
