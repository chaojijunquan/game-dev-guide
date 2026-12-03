---
name: game-action-fantasy
description: >-
  2D 像素剑与魔法动作动画、重兵器《怪物猎人：荒野》核心机制与七通道打击感全栈指南：开箱整合纯软件 2D 像素帧缓冲、
  3 阶明暗与 1px 像素轮廓、增厚新月刀光、顿帧不冻 Verlet 像素披风、巨剑三段真蓄力斩（11f 肉质拖刀多段火星）、肩撞铁山靠霸体跳蓄、
  角力拼刀、相杀上撩、集中模式伤口处决（2f+2f+10f），以及 game-hit-feel-guide 七通道 OFF vs ON 对照验收（18f/60f 顿帧预算、
  8f 真实时间输入缓冲、WCAG <=3/s 闪光上限）。做 2D 像素动作 RPG 或排查「像素挥剑没重量/肉质不粘刀/吞键/震屏出锯齿/白闪刺眼」时触发。
  东方武侠与修仙 2D 像素动作分别归 game-action-wuxia / game-action-xianxia。
---

# 2D 像素奇幻重武动作与七通道打击感指南

目标：用**2D 像素剪影重量工艺 +《怪物猎人：荒野》巨剑攻防机制 + 七通道打击感（`OFF vs ON` 对照可验）**，做出「一刀嵌肉、拖刀爆火星、零吞键、像素零锯齿」的重兵器动作体验。

参考与工具（按需读）：
- 2D 像素工艺、MH Wilds 巨剑量化表与七通道 `OFF vs ON` 规范：[`references/frame-data-poise-and-spellblade.md`](references/frame-data-poise-and-spellblade.md)
- 招式帧承诺、肉质顿帧预算与 WCAG 闪光静态审计 CLI：[`scripts/action_frame_poise_auditor.py`](scripts/action_frame_poise_auditor.py)
- 状态机参考代码（逻辑核）：[`examples/godot/`](examples/godot/)、[`examples/phaser/`](examples/phaser/)、[`examples/unity/`](examples/unity/)

## 施工步骤

1. **落地 2D 像素剪影、轮廓与重量感关键帧工艺**
   按 [`references/frame-data-poise-and-spellblade.md`](references/frame-data-poise-and-spellblade.md) 锁定纯软件/整数倍缩放（`3×–4×`，`imageSmoothingEnabled = false`）：角色分层绘制 3 阶定向明暗 + 单次扫描 `1px` 纯黑像素外轮廓；挥斩用增厚型新月像素刀光（外白/中主色/内深色+尾部渐细）配非对称重量缓动（蓄力 `0.68×` → 鞭甩 `1.68×` → 拖刀 `0.76×`）；5 节点 Verlet 像素披风在顿帧期间仍按真实时间飘动，招末必接卸力收刀缓冲（禁硬切回 `Idle`）。
   完成标准：任意单帧截图轮廓锐利无虚边；慢放可见蓄力拉弓、刀光弧度与收刀卸力。

2. **实现《怪物猎人：荒野》巨剑五核心机制与 60fps 帧承诺**
   - **三段真蓄力斩**：纵斩 → 强蓄 → 360° 翻身下劈真蓄，命中触发 `10–12f` **肉质拖刀多段卡肉**（第 `2/5/8` 真实帧喷射次级火星、裂甲像素粒与微颤）。
   - **肩撞铁山靠**：`4f` 起手显性霸体抗打断并跳过一段蓄力；**角力拼刀（Power Clash）**：格挡满槽脚跟蹬地滑步擦火星，推开后直接派生真蓄。
   - **相杀上撩（Offset）**：敌方命中前 `2–5f` 上撩对撞强制打断倒地接十字追击；**集中伤口处决（Focus Strike）**：瞄准发光伤口触发 `2f+2f+10f` 三段撕裂顿帧。
   - **闪避与韧性**：`11f` 垫步 / `13f` 团身滚（禁僵直木板翻）、`4.5s` 断连回韧、连击硬直 `×0.85` 衰减防无限真连。
   完成标准：所有招式 `Startup >= 4f`，快慢刀下劈前兆 `>= 3–5f`，铁山靠/相杀/伤口处决闭环跑通。

3. **深度耦合七通道打击感并守住硬护栏**
   - **时间与视觉**：轻 `2f`/中 `4f`/重 `6f`/真蓄 `10–12f`，滚动预算 **`<= 18f/60f`（`<= 30%`）**，AOE 只停主目标；`1–2f` 纯白闪白（巨兽改边光提亮 + 背景压暗 `35–50%`），**WCAG 全屏闪光 `<= 3 次/秒`**，重击叠 16 射线集中线与 8–10px 电影黑边。
   - **镜头、物理、音频与输入 UI**：2D 相机仅做像素对齐 `trauma²` 平移震屏（**严禁像素旋转 roll**）；击退严格在顿帧后首帧释放并配挤压拉伸；分层音效（斩肉/架挡/相杀/真蓄轰鸣）+ 命中 `120ms` BGM 自动 Ducking 至 `35%`；**`8f`（~133ms）真实时间输入缓冲**（顿帧不冻输入）；池化像素位图飘字与 `hurtEdge` 屏边暗角。
   完成标准：同场景 `OFF vs ON` 双屏对比差异一眼立判，重击顿帧内按翻滚/铁山靠零吞键。

4. **跑静态审计 CLI 与 `OFF vs ON` 实录验收**
   运行 `python scripts/action_frame_poise_auditor.py --self-test` 及 `--input <moveset.json>` 清零全部 P0 违规；录制 60fps 带声 `OFF vs ON` 对比片按 E1–E8 逐项核对（自动化抽帧可复用 `frame_probe.py`）。
   完成标准：审计 CLI 退出码 `0` 且 `OFF vs ON` 对比无顿帧超标、无吞键、无像素锯齿或过闪。
