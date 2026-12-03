---
name: game-action-wuxia
description: >-
  设计或调优武侠冷兵器动作战斗（对标只狼/影之刃零/燕云十六声/永劫无间/黑神话·识破）：1f 瞬发弹反与 0.4s 连按防瞎按衰减
  （12f→6f→3f）、太极卸势向量引偏与借力反震克重砸、轻连段切手「识破」（前 8f 化解反击）、白光普攻➔蓝霸体蓄力➔红光振刀夺刃三角克制、
  红危「踏刃跳踩/看破踩剑」、气血-架势双槽联动（半血恢复减半）、竹林轻功入连段与破绽忍杀。用户提「武侠弹反」「拼刀节奏」「太极卸势」
  「识破」「振刀」「架势槽」「水墨打击感」时触发。深度衔接 game-hit-feel-brief/add/eval（高频拼刀 2–3f 轻顿、破防/振刀/识破 8–10f
  爆发、+40 cents 金铁泛音、3D 仅 Pitch/Yaw 旋转震屏、120ms 缓冲）；西方魂系翻滚归 game-action-fantasy；修仙飞剑归 game-action-xianxia。
---

# 武侠动作战斗：瞬发弹反、太极卸势、兵刃克制与水墨金铁打击感

交付「听声辨拍零延迟、连按防瞎按、白蓝红博弈闭环、高频拼刀丝滑不卡顿」的 60fps 武侠冷兵器动作体系。

参考、模拟脚本与三引擎参考代码：
- 帧级设计矩阵、太极卸势、十八般兵刃与水墨金铁七通道：[`references/deflect-taiji-and-weapon-counter.md`](references/deflect-taiji-and-weapon-counter.md)
- 零依赖快慢刀决斗模拟与顿帧预算审计 CLI：[`scripts/wuxia_parry_duel_sim.py`](scripts/wuxia_parry_duel_sim.py)
- 可复制 `WuxiaDeflectPosture` 参考实现（按官方 API 编写，JS 已跑 Node 冒烟，Godot/Unity 接入请先空场景验证）：[`examples/godot/wuxia_deflect_posture.gd`](examples/godot/wuxia_deflect_posture.gd) · [`examples/phaser/wuxia-deflect-posture.js`](examples/phaser/wuxia-deflect-posture.js) · [`examples/unity/WuxiaDeflectPosture.cs`](examples/unity/WuxiaDeflectPosture.cs)

## 施工步骤

1. **落地 `1f` 瞬发弹反、`0.4s` 连按衰减与气血-架势双槽联动**
   - 弹反按下首帧（`Startup = 0f`）立即开启 `12f` 有效窗，失手回落普通格挡不直接暴毙；`0.4s` 滚动窗内连续空按严格衰减 **`12f → 6f → 3f`**（仅撤回已命中当次按键，保留先前空按惩罚）。
   - 气血直接决定架势恢复倍率（`>75%` 为 `1.0×`、`50–75%` 为 `0.75×`、**半血 `<=50%` 减半为 `0.5×`**、`<25%` 为 `0.25×`），静立防御回气 `×1.8`；架势满触发 `1.8s` 红金「破绽忍杀」处决窗口。
   - **完成标准**：快慢刀连段中精准节拍 `100%` 满窗弹反并破架势，闭眼狂按迅速衰减至 `3f` 吃破防。

2. **实现太极卸势化劲、轻连切手「识破」与红危精准反制**
   - **太极卸势**：面对超大冲量重砸，将来袭向量切向偏转 `65°–85°`（自损架势 `0`），返还 `60%–75%` 借力反震冲量令敌人失衡露背。
   - **切手「识破」**：轻连取消窗按重击派生，前 **`8f`** 化解来袭并霸体反斩削架势；**红危**给足 `22–30f`「危」字声光前兆，突刺走「看破踩剑」、下扫走「踏刃跳踩」、竹林轻功跑墙/蹬竹无缝接空中下劈或空中弹反。
   - **完成标准**：重砸可卸势反震、前 `8f` 识破稳定无吞键、红危零瞬发帧杀。

3. **锁死白/蓝/红兵刃三角克制与七通道水墨金铁打击感（衔接 `game-hit-feel-*`）**
   - 强制石头剪刀布闭环：`白光普攻 > 红光振刀 > 蓝霸体蓄力 > 白光普攻`（振刀命中蓝霸体夺刃触发 `8–10f` 爆发 + 处决）。
   - 统一经 `FeedbackDirector.hit(tier, event)` 调度：**高频拼刀单次顿帧严压 `2–3f`**，破架势/振刀/识破爆发 **`8–10f`**（顿帧结束后首帧击退）；连弹金铁泛音递增 **`+40 cents/次`**（封顶 `+240 cents`）+ 水墨刀轨 + 3D **仅 Pitch/Yaw `trauma²` 旋转震屏** + `120ms` 真实时间输入缓冲 + 1s 顿帧 `<= 300ms`、闪光 `<= 3/s`。
   - **完成标准**：3×3 矩阵零支配解，切场景/暂停自动复原 `time_scale`，交 `game-hit-feel-eval` 跑 60fps E1–E8 录屏验分。

4. **运行决斗模拟与预算门禁自检**
   ```bash
   python scripts/wuxia_parry_duel_sim.py --self-test --format md
   python scripts/wuxia_parry_duel_sim.py --self-test --format json
   ```
   - **完成标准**：脚本退出码 `0`（精准 vs 乱按分离、三角闭环、1s 峰值顿帧 `<= 300ms` & 闪光 `<= 3/s` 全绿）。

## 武侠动作硬护栏

| 维度 | 硬线阈值 | 验收方式 |
|---|---|---|
| 弹反与识破 | `1f` 瞬发 · `0.4s` 衰减 `12f→6f→3f` · 切手识破前 `8f` · 缓冲 `120ms` | `wuxia_parry_duel_sim.py` + 录屏 |
| 克制与架势 | 白/蓝/红反对称闭环 · 半血架势回速 `0.5×` · 太极卸势自损 `0` | 3×3 博弈断言 + 状态机单测 |
| 水墨打击感 | 拼刀 `2–3f` · 破防/振刀/识破 `8–10f` · 1s 顿帧 `<=300ms` · 仅 Pitch/Yaw | 预算门阀自测 + `game-hit-feel-eval` |
