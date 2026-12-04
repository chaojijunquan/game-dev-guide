---
name: game-action-fantasy
description: >-
  2D 像素剑与魔法动作动画、重兵器《怪物猎人：荒野》核心机制与克制防光污染七通道打击感全栈指南：开箱整合纯软件 2D 像素帧缓冲、
  3 阶明暗与 1px 轮廓、细锐 Bayer 半透新月刀光（4–10px 不遮剪影）、顿帧不冻 Verlet 披风、巨剑三段真蓄力斩（11f 肉质拖刀微颤火星）、
  肩撞铁山靠霸体跳蓄、角力拼刀、相杀上撩、集中伤口处决（2f+2f+10f），以及 game-hit-feel-guide 七通道 OFF vs ON 对照验收
  （高亮 VFX 屏占比 <=10%、禁全屏白闪与满屏放射线、18f/60f 顿帧预算、8f 输入缓冲、WCAG <=3/s）。做 2D 像素动作 RPG 或排查
  「挥剑没重量/特效太花成光污染/肉质不粘刀/吞键/像素锯齿」时触发。东方武侠与修仙分别归 game-action-wuxia / game-action-xianxia。
---

# 2D 像素奇幻重武动作与克制七通道打击感指南

目标：把 **90% 打击感归还角色剪影、重量曲线、11f 肉质微颤、延迟击退与披风惯性**，以**克制防光污染（高亮 VFX `<= 10%` 屏占比）+ `OFF vs ON` 对照可验**打造扎实重兵手感。

参考与工具（按需读）：
- 2D 像素防光污染工艺、MH Wilds 量化表与七通道 `OFF vs ON` 规范：[`references/frame-data-poise-and-spellblade.md`](references/frame-data-poise-and-spellblade.md)
- 招式帧承诺、肉质顿帧预算与防光污染静态审计 CLI：[`scripts/action_frame_poise_auditor.py`](scripts/action_frame_poise_auditor.py)
- 状态机参考代码（逻辑核）：[`examples/godot/`](examples/godot/)、[`examples/phaser/`](examples/phaser/)、[`examples/unity/`](examples/unity/)

## 施工步骤

1. **落地 2D 像素剪影、五阶段动力链与防光污染工艺**
   按 [`references/frame-data-poise-and-spellblade.md`](references/frame-data-poise-and-spellblade.md) 锁定整数倍缩放（`3×–4×`，`imageSmoothingEnabled = false`）：3 阶定向明暗 + `1px` 纯黑像素外轮廓；严格遵循 `game-action-core` 五阶段（`P1 准备/变架 → P2 反拉蓄力 → P3 脚-腰-手动力链释放 → P4 不可取消惯性硬直 → P5 恢复`）与足部锁地转向；新月刀光收敛为 **`4–10px` 细锐弧**（仅外缘 `1–2px` 实色领航，中尾段 `4×4 Bayer` 半透、寿命 `3–5f`），配非对称重量缓动（`0.68× → 1.68× → 0.76×`）与顿帧不冻 5 节点 Verlet 披风。
   完成标准：单帧高亮 VFX 屏占比 `<= 10%`；慢放可见脚→腰→手传递、`P4` 惯性锁死与收刀卸力。

2. **实现《怪物猎人：荒野》巨剑五核心机制与 60fps 帧承诺**
   - **三段真蓄力斩**：纵斩 → 强蓄 → 360° 翻身下劈真蓄，`10–12f` **肉质拖刀多段卡肉**（第 `2/5/8` 真实帧喷 `3` 颗 `1px` 细火星 + `1` 碎屑与 `1–2px` 躯干微颤）。
   - **肩撞铁山靠**：`4f` 起手显性霸体跳蓄；**角力拼刀（Power Clash）**：格挡满槽脚跟蹬地滑步擦火星，推开后直接派生真蓄。
   - **相杀上撩（Offset）**：敌招前 `2–5f` 对撞强打断倒地接十字追击；**集中伤口处决（Focus Strike）**：瞄准伤口触发 `2f+2f+10f` 三段撕裂顿帧。
   - **闪避与韧性**：`11f` 垫步 / `13f` 团身滚（禁木板翻）、`4.5s` 断连回韧、硬直 `×0.85` 衰减防无限真连。
   完成标准：所有招式 `Startup >= 4f`，快慢刀下劈前兆 `>= 3–5f`，五大机制闭环跑通。

3. **深度耦合克制七通道打击感并守住硬护栏**
   - **时间与克制视觉**：轻 `2f`/中 `4f`/重 `6f`/真蓄 `10–12f`，滚动预算 **`<= 18f/60f`（`<= 30%`）**，AOE 只停主目标；仅受击体 `Mask` 内 `1–2f` 闪白（巨兽改 `1px` 边光），**严禁全屏白闪洗屏与满屏放射线**（仅允许接触点 `4–8px` 十字火星 + `4–6` 条局部短切风线）；真蓄仅 `15–20%` 柔和压暗 + `5px` 细黑边；WCAG 闪光 `<= 3/s`。
   - **镜头、物理、音频与输入 UI**：2D 仅整数像素平移震屏（`maxPx <= 3.5`，**禁像素旋转 roll**）；击退严格在顿帧后首帧释放配挤压拉伸；分层音效 + `120ms` BGM Ducking 至 `35%`；**`8f`（~133ms）真实时间输入缓冲**（顿帧不冻输入）；`1×`（`5×7px`）清爽池化飘字与轻微 `hurtEdge` 屏边暗角。
   完成标准：`OFF vs ON` 对照重量感立判且无光污染；重击顿帧按翻滚/铁山靠零吞键。

4. **跑防光污染静态审计 CLI 与 `OFF vs ON` 实录验收**
   运行 `python scripts/action_frame_poise_auditor.py --self-test` 及 `--input <moveset.json>` 清零 P0 违规（含 `vfx_screen_coverage_pct <= 10` 与 `fullscreen_speedlines == false`）；录 60fps 带声 `OFF vs ON` 对比按 E1–E8 核验（抽帧可复用 `frame_probe.py`）。
   完成标准：审计 CLI 退出码 `0` 且实录无过闪、无遮挡剪影、无顿帧超标与吞键。
