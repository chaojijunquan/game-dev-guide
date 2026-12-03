---
name: game-action-iso-arpg
description: >-
  斜俯视魂类 ARPG 的动作设计与实现指南，以 Moon Studios《恶意不息》（No Rest for the Wicked）为参照：
  体力 / 专注 / 韧性三资源、按负重分档的闪避（疾闪 / 翻滚 / 沉重翻滚 + 肩撞）、轻中重三类武器帧表、
  格挡与弹反窗口、白光可弹 / 红光不可挡的敌人读招、出招承诺与收招取消、斜俯视下的剪影与关键帧节奏，
  并按 game-hit-feel-guide 的七通道配打击感。做斜俯视 / 等距视角的动作 RPG、魂类近战，或排查
  "攻击没重量、随便按就赢、看不懂敌人出招、闪避和武器没区别"时使用。横版重武归 game-action-fantasy。
---

# 斜俯视 ARPG 动作指南（《恶意不息》式）

目标：做出"每一刀都要付出代价、每一招都能读懂"的斜俯视近战。重量来自出招承诺和动画节奏，不靠特效堆砌。

参考与工具：
- 设计手册（资源、负重、帧表、防御、读招、动画工艺、七通道、像素实现、反模式）：[`references/wicked-combat-design.md`](references/wicked-combat-design.md)
- 招式表静态审计 CLI：[`scripts/iso_arpg_moveset_auditor.py`](scripts/iso_arpg_moveset_auditor.py)
- 状态机参考代码（三引擎）：[`examples/godot/`](examples/godot/)、[`examples/phaser/`](examples/phaser/)、[`examples/unity/`](examples/unity/)
- 可玩参考：仓库 `demo/action-wicked-light.html`、`action-wicked-medium.html`、`action-wicked-heavy.html`

## 施工步骤

1. **定资源三角**
   按手册第 2 节落地体力（上限 `100`、回复 `45/秒`、停手 `36f` 后才回、攻击中不回）、专注（命中与弹反攒，花在符文技）、韧性（敌人 `60`，破韧硬直 `90f`、受伤 `×1.3`）。
   完成标准：一套轻连招 ≤ 体力 `70%`，打完还能闪一次。

2. **按负重分闪避，按重量分武器**
   轻档疾闪 `16f`、中档翻滚 `26f`、重档沉重翻滚 `36f` 带肩撞（手册第 3 节）。武器帧表见第 4 节：轻武器起手 `7–11f`、中武器 `10–14f`、重武器 `20f+` 且带霸体。
   完成标准：同一段敌方连招，轻档能闪两次、重档只能闪一次；轻武器 3 套破韧、重武器 2–3 下破韧。

3. **做防御与读招**
   弹反窗口轻 `5f` / 中（盾）`10f` / 重 `5f`，落空硬直 ≥ `18f`；成功返还专注 `+35`。敌人普通起手 ≥ `16f`、红光不可挡 ≥ `24f`，收招留 ≥ `20f` 惩罚空档（第 5–6 节）。
   完成标准：白光招能弹、红光招只能闪，读招后一定有机会还手。

4. **按斜俯视规矩做动画**
   预备 : 挥击 : 收招 ≈ `3 : 1 : 4`；骨盆先动、根运动对齐脚步、起手前半段才允许转向、披风和衣摆用真实时间跟随、刀光沿武器真实轨迹生成（第 7 节）。
   完成标准：任意一帧截图都能认出是哪种攻击；动作之间没有瞬切。

5. **配七通道打击感**
   按第 8 节分档：顿帧轻 `2f` / 中 `3–4f` / 重 `6f`，1 秒累计 ≤ `18f`；击退在顿帧后；震屏最大 `3px`；缓冲 `10–12f`。不做全屏闪白和满屏集中线，特效 ≤ 画面 `10%`。
   完成标准：关掉打击感再打开，差别一眼可见，且画面始终看得清角色。

6. **跑审计并实机验证**
   ```bash
   python scripts/iso_arpg_moveset_auditor.py --self-test
   python scripts/iso_arpg_moveset_auditor.py --input moveset.json --format md
   ```
   完成标准：审计退出码 `0`；录一段 60fps 实机，逐帧核对起手、判定、顿帧和收招。
