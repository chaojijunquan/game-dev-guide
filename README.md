<div align="center">

# 游戏开发实战指南（Game Dev Guide）

**17 大核心与动作系统 · 1,730 条版本溯源实战经验 · 8 套 100% 零外部依赖纯软件 2D 像素可玩实验室（双击 `file://` 即玩 · 内置 `OFF vs ON` 双屏打击感与动力学对比） · 13 个零依赖审计 CLI · 30 份 Godot 4 / Phaser / Unity 参考实现 · D1–D12 方案 A（4.5 分）全平台评测门禁**

[![License: MIT](https://img.shields.io/badge/License-MIT-7ef29d?style=flat-square)](LICENSE)
[![Godot 4](https://img.shields.io/badge/Godot-4.x-478cbf?style=flat-square&logo=godotengine&logoColor=white)](code/godot)
[![Phaser / Canvas](https://img.shields.io/badge/Phaser%20%2F%20Canvas-JS-8f5cf7?style=flat-square)](code/phaser)
[![Unity](https://img.shields.io/badge/Unity-C%23-222c37?style=flat-square&logo=unity&logoColor=white)](code/unity)
[![Agent Skills](https://img.shields.io/badge/Agent%20Skills-17-f3c969?style=flat-square)](skills)
[![2D Pixel Labs](https://img.shields.io/badge/2D%20Pixel%20Labs-8%20Offline%20HTML-38bdf8?style=flat-square)](#动作游戏专题篇动作调校核心总纲台--六大纯软件-2d-像素动作实验室)
[![Field Cases](https://img.shields.io/badge/Field%20Cases-1%2C730-ff7b72?style=flat-square)](游戏开发实战指南.md)

[**▶ 在线试玩（战棋总台）**](https://chaojijunquan.github.io/game-dev-guide/) · [**🎯 动作核心总纲台**](https://chaojijunquan.github.io/game-dev-guide/demo/action-overview-lab.html) · [**⚔️ 七大 2D 像素动作实验室**](#动作游戏专题篇动作调校核心总纲台--六大纯软件-2d-像素动作实验室) · [17 章完整图文指南](游戏开发实战指南.md) · [17 联 Agent Skills](#17-联-agent-skills一键安装)

<img src="images/gif00-hero-showcase.gif" alt="游戏开发实战指南全景实机演示：可玩像素战棋破甲、Z0–Z9 分层纸娃娃换装、森林篷车强行扎营风险预览、效用 AI 侧移消劣势与逐格石墙领地攻防" width="100%">

<sub>第一部 2D 全像素可玩微缩战棋·领地实验室 + 第二部七大纯软件 2D 像素动作实验室（旗舰斜 45° 动作调校核心总纲台 + 横版奇幻重武 MH Wilds / 东方武侠拼刀振刀 / 修仙 36 剑限流 + 斜俯视 2:1 《恶意不息》式轻双匕首 / 中剑盾 / 重双手巨锤三联台）。全仓 100% 零外部依赖、双击 <code>file://</code> 即玩，全部画面由本仓库纯软件 2D 像素引擎确定性渲染，零商业游戏录屏。</sub>

</div>

---

一份面向独立游戏开发者与 AI 编程助手的**全系统与纯软件 2D 像素动作游戏开发实战手册 + 17 联 Agent Skills 工具集**（与 [`game-ui-guide`](https://github.com/chaojijunquan/game-ui-guide)、[`game-hit-feel-guide`](https://github.com/chaojijunquan/game-hit-feel-guide) 共同构成 **24-Skill 全链路游戏开发三仓协同体系**）：

- **1,730 条真实长期研发血泪 100% 零丢失沉淀（第一部 · 12 大系统）**：覆盖从立项设计原则到终局攻防与发布流水线的全生命周期，每条经验带 `[要求]` / `[否决]` / `[坑]` / `[做法]` / `[流程]` / `[默认]` 标签与版本出处，抽象为跨品类（RPG / 战棋 SRPG / 策略模拟 / 生存建造 / 肉鸽）通用工程法则
- **七大 100% 零依赖纯软件 2D 像素动作实验室（第二部 · 动作核心总纲台 + 六大流派像素台 · 双击 `file://` 即玩）**：
  - **旗舰总纲台（[`demo/action-overview-lab.html`](demo/action-overview-lab.html)）**：基于纯软件 2D 像素帧缓冲 [`demo/engine/pixel_action_core.js`](demo/engine/pixel_action_core.js) 与 [`demo/engine/pixel_overview_stage.js`](demo/engine/pixel_overview_stage.js)（`288×162` 整数 `4×` 至 `1152×648` / 一键双屏 `2×` `576×324` 对比：`OFF 只动胳膊线性挥击` vs `ON 脚→腰→手五阶段惯性+七通道`、`Mask` 3 阶定向明暗 + `1px` 外轮廓与前景手臂分离暗边、不冻 Verlet 披风/盔缨），100% 实机落地《动作经验概述》全部 14 项法则 × Capcom 三作五阶段重量惯性、走/跑踩地转向、站姿变架、`P4` 硬锁提示与防御/偏斜/`B1` 必中与 `B2` 双方互偏对拆/闪避 AOE 穿透/8 向两步踉跄闭环；
  - **六大流派纯软件 2D 像素台**：基于统一零依赖纯软件像素帧缓冲内核 [`demo/engine/pixel_action_core.js`](demo/engine/pixel_action_core.js) 与斜俯视引擎 [`demo/engine/wicked_iso_engine.js`](demo/engine/wicked_iso_engine.js)（防光污染 `VFX < 10%`、不冻 Verlet 衣袂、`OFF vs ON` 双屏对比），覆盖横版三大流派（**《怪物猎人：荒野》重武肉质拖刀 / 东方武侠拼刀振刀一闪 / 修仙 36 剑限流法相斩雷**）与**《恶意不息》式 2:1 斜俯视轻/中/重三联台**；五大动作 Skill 原生内聚七通道打击感与 `E1–E8` 自检，可独立一站式落地
- **7 页签全像素可玩微缩战棋·领地总台**：基于离线程序化像素引擎 [`demo/engine/gamedev_sim.js`](demo/engine/gamedev_sim.js)（内建 `Z0–Z9` 分层像素精灵与 Web Audio 合成音效），首屏即玩 12×8 像素战棋·领地微缩关卡，其余 6 页签实机对比核心系统工程法则，顶部全像素导航一键互跳全部 8 套纯软件 2D 像素实验室
- **13 个零外部依赖 Python 3 审计 / 模拟 CLI + 30 份 Godot 4 / Phaser / Unity 多引擎代码镜像**：一键扫描硬禁止与隐藏缩放、验证双流 RNG、跑 AI 蒙特卡洛、校验升级向导、查防套利环、验地图无缝接边、审事件节奏、按方案 A（4.5 分）判平台闸门，并覆盖动作总纲五阶段惯性攻防与四大动作流派的帧表/肉质顿帧/弹反博弈/36 剑高频预算/斜俯视三资源招式表机检

> [!NOTE]
> 文中所有战斗命中目标（50–65%）、动作帧窗（五阶段 `P1..P5` 与逆势 `+6f~+12f` 变架、真蓄肉质卡肉 `10–12f`、铁山靠 `4f` 霸体、武侠 `1f` 弹反 `12f→6f→3f`、缩地 `6f` 完美闪避）、顿帧预算（滚动 `≤18f/60f / 300ms/s`、万剑仅首剑 `2f`）与防套利买卖钳制（`卖价 ≤ 0.90 × 买价`）均为**工程起步值**。落地后请结合自动化模拟与真人实机试玩校准。

---

## 动作游戏专题篇：动作调校核心总纲台 + 六大纯软件 2D 像素动作实验室

### 🎯 动作调校核心总纲台（斜 45° 纯软件 2D 像素 · 五阶段重量惯性 · `OFF vs ON` 对比 · 4 武器全攻防博弈）

> 融合原创《动作经验概述》全部 14 项动作规则 × Capcom《怪物猎人：荒野》《街霸 6》《龙之信条 2》底层工艺（[第 17 章](游戏开发实战指南.md#第-17-章--通用动作调校核心总纲五阶段重量惯性步法架势动力链与攻防派生闭环斜-45-纯-2d-像素实践) · Skill [`game-action-core`](skills/game-action-core/)）：100% 零外部依赖纯软件 2D 像素帧缓冲（`288×162` 单屏 `4×` `1152×648` / 双屏 `2×` `576×324` 实时对比 **`OFF 只动胳膊线性挥击` vs `ON 脚→腰→手五阶段惯性+七通道`**，`Mask` 3 阶定向明暗 + `1px` 深黑外轮廓与前景手臂 `1px` 分离内边 + 不冻 Verlet 双链披风/盔缨），默认斜 45° 纯 2D 侧视正交投影实时调校 **走动空中渐转 vs 跑冲踩地蹬转 · 前后脚握柄触达与高/低架 `STANCE SHIFT` 变架 · 4 武器严格 `P1..P5` 全身动力链与 `P4` 硬锁提示 · 7 斩对角停刀与左右突刺换侧 · 3 向防御 / 7 向偏斜跳 `P1` 反击与 `B1` 必中/`B2` 双方互偏对拆 / 8 向闪避避物理吃火球闪电链 AOE / 8 向两步踉跄无防备受击**，双击 `file://` 即玩！

<table>
  <tr>
    <td width="50%" valign="top">
      <b>🎯 动作核心总纲台实机演示（斜 45° 纯软件 2D 像素 · `OFF vs ON`）</b><br>
      <sub>4 大工作页签 · 4 武器重量（0.55×~1.65×）· 街霸 6 式 P1–P5 实时帧条 · `B1/B2` 偏斜互拆 · 0.25× 慢放与 +1f 步进</sub><br><br>
      <a href="https://chaojijunquan.github.io/game-dev-guide/demo/action-overview-lab.html"><img src="images/gif14-action-overview-pixel.gif" alt="斜 45° 纯软件 2D 像素动作调校总纲台实机演示：OFF 只动胳膊线性挥击 vs ON 脚腰手五阶段动力链、锁地转向、4 武器对角停刀、7 向偏斜反击与 B2 双方互偏对拆、8 向闪避吃火球 AOE" width="100%"></a><br>
      <sub><a href="https://chaojijunquan.github.io/game-dev-guide/demo/action-overview-lab.html">▶ 在线试玩</a> · <a href="demo/action-overview-lab.html">源码（双击即玩）</a> · <a href="游戏开发实战指南.md#第-17-章--通用动作调校核心总纲五阶段重量惯性步法架势动力链与攻防派生闭环斜-45-纯-2d-像素实践">第 17 章完整规范</a> · <a href="skills/game-action-core/">Skill</a></sub>
    </td>
    <td width="50%" valign="top">
      <b>📐 五阶段重量惯性、步法架势与攻防派生架构图（浅/深自适应）</b><br>
      <sub>走/跑转向相位分离 · 脚→膝髋→腰背→肩肘→腕刃动力链 · 防御 G1–G3 / 偏斜 D1–D4 / 被化解 B1–B2 互拆 / 闪避 E1–E4</sub><br><br>
      <a href="游戏开发实战指南.md#第-17-章--通用动作调校核心总纲五阶段重量惯性步法架势动力链与攻防派生闭环斜-45-纯-2d-像素实践">
        <picture>
          <source media="(prefers-color-scheme: dark)" srcset="images/diagrams/dark/fig17-five-stage-kinematics-and-deflect.png">
          <img alt="通用动作调校核心总纲架构：走/跑足部锁地转向、4 武器五阶段全身动力链、7 斩对角停刀与防御/偏斜/被化解互拆/闪避/无防备受击闭环" src="images/diagrams/light/fig17-five-stage-kinematics-and-deflect.png" width="100%">
        </picture>
      </a><br>
      <sub><a href="游戏开发实战指南.md#第-17-章--通用动作调校核心总纲五阶段重量惯性步法架势动力链与攻防派生闭环斜-45-纯-2d-像素实践">点击直达第 17 章</a> · <a href="skills/game-action-core/scripts/five_stage_action_auditor.py">静态审计 CLI</a></sub>
    </td>
  </tr>
</table>

### 横版纯软件 2D 像素三联动作台（奇幻重武 · 东方武侠 · 修仙御剑 · `OFF vs ON`）

> 第二部（[纯软件 2D 像素动作工艺与防光污染总纲](游戏开发实战指南.md#像素动作总纲--纯软件-2d-像素帧缓冲工艺与-off-vs-on-七通道打击感) + [第 13–15 章](游戏开发实战指南.md#第-13-章--剑与魔法动作系统60fps-帧承诺韧性削韧盾反处决与魔武咏唱)）全面贯彻 **「克制特效与防光污染原则（VFX 屏占比 `< 10%`）」**：**90% 打击感归还角色关键帧剪影、兵器重量曲线、`11f` 肉质拖刀卡肉震颤、延迟击退与顿帧不冻 Verlet 衣袂**；废除全屏白闪洗屏与满屏放射集中线，刀光收敛为 `3–10px` 细锐 Bayer 半透弧光（`3–5f` 不遮剪影），火星收敛为 `4–8px` 局部点芒，大招仅 `15–20%` 温和微压暗与 `5px` 细黑边。全部三个实验室双击 `file://` 即玩且默认开启 **左 `OFF` vs 右 `ON` 同屏实景对比**！

<table>
  <tr>
    <td width="33.3%" valign="top">
      <b>🗡️ 奇幻重武 2D 像素台（MH Wilds 肉质拖刀 · OFF vs ON）</b><br>
      <sub>三段真蓄力斩 11f 肉质拖刀点芒 · 细锐弧光与 5px 细黑边 · 铁山靠 · 角力拼刀 · 相杀 · 伤口处决</sub><br><br>
      <a href="https://chaojijunquan.github.io/game-dev-guide/demo/action-fantasy-lab.html"><img src="images/gif08-action-fantasy.gif" alt="2D 像素剑与魔法动作实验室 OFF vs ON 双屏对比：巨剑三段真蓄力斩 11f 肉质拖刀火星、防光污染细锐弧光与相杀伤口处决" width="100%"></a><br>
      <sub><a href="https://chaojijunquan.github.io/game-dev-guide/demo/action-fantasy-lab.html">▶ 在线试玩</a> · <a href="demo/action-fantasy-lab.html">源码（双击即玩）</a> · <a href="游戏开发实战指南.md#第-13-章--剑与魔法动作系统60fps-帧承诺韧性削韧盾反处决与魔武咏唱">第 13 章</a></sub>
    </td>
    <td width="33.3%" valign="top">
      <b>🎋 东方武侠 2D 像素台（拼刀振刀一闪 · OFF vs ON）</b><br>
      <sub>3 连弹反 +40¢ 局部点芒 · 绿冲 Bayer 残影 · 太极卸势 · 红振刀插地 · 1px 刀丝 + 13×13 朱印「斩」</sub><br><br>
      <a href="https://chaojijunquan.github.io/game-dev-guide/demo/action-wuxia-lab.html"><img src="images/gif09-action-wuxia.gif" alt="2D 像素东方武侠实验室 OFF vs ON 双屏对比：3 连弹反递增金石点芒、红光振刀敌刃插地与 1px 刀丝 13×13 朱印斩处决" width="100%"></a><br>
      <sub><a href="https://chaojijunquan.github.io/game-dev-guide/demo/action-wuxia-lab.html">▶ 在线试玩</a> · <a href="demo/action-wuxia-lab.html">源码（双击即玩）</a> · <a href="游戏开发实战指南.md#第-14-章--东方武侠动作系统1f-弹反衰减太极卸势蓝霸体振刀三角克制与破绽一闪">第 14 章</a></sub>
    </td>
    <td width="33.3%" valign="top">
      <b>☯️ 修仙御剑 2D 像素台（36 剑限流 vs PPT · OFF vs ON）</b><br>
      <sub>左逐剑 4f 顿帧卡 PPT + 36 路乱飘字糊脸 vs 右首剑 2f 丝滑限流 · 本尊+2.1× 半透法相劈淡紫劫雷</sub><br><br>
      <a href="https://chaojijunquan.github.io/game-dev-guide/demo/action-xianxia-lab.html"><img src="images/gif10-action-xianxia.gif" alt="2D 像素修仙御剑实验室 OFF vs ON 双屏对比：逐剑 4f 顿帧卡 PPT 与乱飘字对比首剑 2f 丝滑限流及 2.1× 半透法相劈淡紫劫雷" width="100%"></a><br>
      <sub><a href="https://chaojijunquan.github.io/game-dev-guide/demo/action-xianxia-lab.html">▶ 在线试玩</a> · <a href="demo/action-xianxia-lab.html">源码（双击即玩）</a> · <a href="游戏开发实战指南.md#第-15-章--修仙御剑神通动作系统36-剑阵列本命法宝破境界威压九重渡劫与法天象地高频打击感护栏">第 15 章</a></sub>
    </td>
  </tr>
</table>

### 《恶意不息》式 2:1 斜俯视魂类像素三联动作台（轻：双匕首 · 中：剑盾 · 重：双手巨锤）

> 对标 Moon Studios《恶意不息》（[第 16 章](游戏开发实战指南.md#第-16-章--斜俯视魂类-arpg-动作系统三资源博弈三档负重闪避轻中重帧承诺白光弹反与红光危技七通道打击感)）：逻辑画布 `256×144` 默认单屏 `5×` 整数放大（`1280×720`）+ 一键切换双屏 `OFF vs ON`（`3×`），原生落地体力/专注/韧性三资源三角、轻中重三档负重闪避与沉重肩撞、武器 `5f` vs 盾牌 `10f` 弹反返专注 `+35`、白光可弹/红光不可挡（`≥24f`）读招及子帧真实武器轨迹刀光，双击 `file://` 即玩！

<table>
  <tr>
    <td width="33.3%" valign="top">
      <b>🗡️ 轻档 · 双匕首斜俯视台（疾闪 16f · 影袭背刺）</b><br>
      <sub>≤50% 负重 16f 疾闪 · 4 连快速剪斩 · 5f 武器弹反返专注 · 影袭瞬闪背刺</sub><br><br>
      <a href="https://chaojijunquan.github.io/game-dev-guide/demo/action-wicked-light.html"><img src="images/gif11-action-wicked-light.gif" alt="2:1 斜俯视魂类像素台·轻档双匕首实机演示：16f 疾闪、4 连剪斩、白光弹反与影袭背刺" width="100%"></a><br>
      <sub><a href="https://chaojijunquan.github.io/game-dev-guide/demo/action-wicked-light.html">▶ 在线试玩</a> · <a href="demo/action-wicked-light.html">源码（双击即玩）</a> · <a href="游戏开发实战指南.md#第-16-章--斜俯视魂类-arpg-动作系统三资源博弈三档负重闪避轻中重帧承诺白光弹反与红光危技七通道打击感">第 16 章</a></sub>
    </td>
    <td width="33.3%" valign="top">
      <b>🛡️ 中档 · 单手剑盾斜俯视台（翻滚 26f · 10f 盾反）</b><br>
      <sub>50–75% 负重 26f 翻滚 · 90% 盾挡与 10f 宽容盾反 · 蓄力下劈 · 举盾冲撞破韧</sub><br><br>
      <a href="https://chaojijunquan.github.io/game-dev-guide/demo/action-wicked-medium.html"><img src="images/gif12-action-wicked-medium.gif" alt="2:1 斜俯视魂类像素台·中档剑盾实机演示：26f 翻滚、10f 盾反返专注与举盾冲撞破韧" width="100%"></a><br>
      <sub><a href="https://chaojijunquan.github.io/game-dev-guide/demo/action-wicked-medium.html">▶ 在线试玩</a> · <a href="demo/action-wicked-medium.html">源码（双击即玩）</a> · <a href="游戏开发实战指南.md#第-16-章--斜俯视魂类-arpg-动作系统三资源博弈三档负重闪避轻中重帧承诺白光弹反与红光危技七通道打击感">第 16 章</a></sub>
    </td>
    <td width="33.3%" valign="top">
      <b>🔨 重档 · 双手巨锤斜俯视台（沉滚肩撞 36f · 霸体碎地）</b><br>
      <sub>>75% 负重 36f 沉滚附肩撞 · f12 霸体横抡 2–3 下破韧 · 高举蓄力砸与碎地冲击</sub><br><br>
      <a href="https://chaojijunquan.github.io/game-dev-guide/demo/action-wicked-heavy.html"><img src="images/gif13-action-wicked-heavy.gif" alt="2:1 斜俯视魂类像素台·重档双手巨锤实机演示：36f 沉重翻滚带肩撞、霸体横抡与碎地冲击" width="100%"></a><br>
      <sub><a href="https://chaojijunquan.github.io/game-dev-guide/demo/action-wicked-heavy.html">▶ 在线试玩</a> · <a href="demo/action-wicked-heavy.html">源码（双击即玩）</a> · <a href="游戏开发实战指南.md#第-16-章--斜俯视魂类-arpg-动作系统三资源博弈三档负重闪避轻中重帧承诺白光弹反与红光危技七通道打击感">第 16 章</a></sub>
    </td>
  </tr>
</table>

<a href="游戏开发实战指南.md#第-16-章--斜俯视魂类-arpg-动作系统三资源博弈三档负重闪避轻中重帧承诺白光弹反与红光危技七通道打击感">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="images/diagrams/dark/fig16-wicked-iso-arpg-combat.png">
    <img alt="2:1 斜俯视魂类 ARPG 动作架构：体力专注韧性三资源 × 轻中重三档负重闪避与帧承诺 × 白光弹反返专注与红光危技 × 克制七通道打击感" src="images/diagrams/light/fig16-wicked-iso-arpg-combat.png" width="100%">
  </picture>
</a>

### 五大像素动作专题（1 总纲 + 4 流派）× 克制防光污染七通道对照表（VFX 屏占比 `< 10%`）

| 动作专题（独立闭环 Skill） | 核心像素工艺与战斗机制 | 顿帧节奏（`≤18f/60f`） | 视觉与镜头护栏（零光污染 / 0 白闪） | 音频与输入通道 |
|---|---|---|---|---|
| **通用动作核心总纲**（[`game-action-core`](skills/game-action-core/)） | 纯软件 2D 像素 `288×162`（单屏 `4×` / 双屏 `2×` `OFF vs ON`）+ `Mask` 3 阶明暗与前景分离暗边 + 不冻双链 Verlet 披风 · 走动空中渐转 vs 跑冲踩地蹬转 · 4 武器严格 `P1..P5` 全身动力链与 `P4` 硬锁提示 · 7 斩对角/突刺换侧 · 3 向防御 / 7 向偏斜跳 `P1` 反击与 `B1/B2` 互拆 / 8 向闪避 AOE 穿透 / 8 向两步踉跄 | 轻 `2–3f` · 中 `4f` · 重 `6–8f` · 偏斜化解 `5–6f`（**1s `≤ 18f`**，顿后首帧击退/踉跄） | 仅受击体 `1–2f` 局部闪白 + 子帧 2D Bayer 半透刀轨 + 整数对齐震屏 `≤ 3px`，`VFX ≤ 10%` 零全屏白闪 | 分层金属/斩肉/偏斜清脆音 + `120ms` BGM 压至 35% + **`10–12f`** 真实时间缓冲 |
| **剑与魔法**（[`game-action-fantasy`](skills/game-action-fantasy/)） | 3 阶明暗 + 1px 轮廓 + `3–10px` 细锐 Bayer 弧光 + 不冻 Verlet 披风 · MH Wilds 真蓄力斩（11f 肉质拖刀局部点芒）/ 铁山靠（`4f` 霸体）/ 角力 / 相杀 / 伤口处决（`2f+2f+10f`） | 轻 `2f` · 中 `4f` · 重 `6f` · 真蓄 **`10–12f`** 肉质卡肉（**顿后首帧击退**） | 2D 整数对齐 `trauma²` 平移震屏（**禁 roll**）；仅受击体 `1–2f` 闪白/巨兽 `rimOutline` + `15–20%` 微压暗 + `5px` 细黑边（实测峰值 `1.69%`） | 斩肉/架挡/相杀/真蓄轰鸣 + `120ms` BGM 压至 35% + **`8f`（~133ms）真实时间缓冲** |
| **东方武侠**（[`game-action-wuxia`](skills/game-action-wuxia/)） | 三兵器细锐像素签章（唐横刀/红缨长枪/太极剑）+ 不冻 Verlet 衣袂 · `1f` 弹反衰减 `12f→6f→3f` · 绿冲 Bayer 残影 · `26f` 浓墨霸体 · 太极阴阳阵 · 红振刀敌刃插地 · 一闪 | 高频拼刀严控 **`2–3f`** 保丝滑；卸势 `4f`；看破/振刀/一闪爆发 **`8–10f`** | 像素平移微震 + `4–8px` 金石点芒 + 一闪 `15–20%` 微压暗 `5px` 细黑边 + **`1px` 冷白刀丝 + `13×13px` 朱红篆印「斩」**（实测峰值 `2.96%`） | 连弹金铁泛音递增 **`+40 cents/次`**（顶 `+240`）+ `120ms` BGM 闪避 + `8f` 缓冲 |
| **修仙御剑**（[`game-action-xianxia`](skills/game-action-xianxia/)） | 3 层 Bayer 云海 + 八卦祭坛 + 不冻 Verlet 仙袂 · 36 飞剑三阵（莲花/剑雨/万剑）· 缩地 3 道金色残影破威压 · 翻天印碎盾 + 6 剑追击 · **本尊前景 + `2.1×` 半透鎏金法相虚影劈 `2–3px` 淡紫劫雷** | 万剑齐射**仅首剑主目标 `2f`、余 35 剑 `0f`**；翻天印 `8f`；法相斩雷 `10f` | 左屏反例对比「逐剑 `4f` 顿帧卡 PPT + 36 路乱飘字糊脸」；温和微压暗 `15–20%` + 紫金侧光，**0 全屏白闪**（实测峰值 `3.53%`） | **五声音阶**递增剑鸣（`40ms` 节流）防爆音；法相配 `40–70Hz` 低频与 `120ms` BGM 闪避 |
| **斜俯视魂类 ARPG**（[`game-action-iso-arpg`](skills/game-action-iso-arpg/)） | 2:1 斜俯视剪影放大 + `3:1:4` 关键帧 + 子帧真实武器轨迹刀光 · 体力/专注/韧性三资源 · 轻 `16f`/中 `26f`/重 `36f`（带肩撞）负重闪避 · 武器 `5f`/盾 `10f` 弹反返专注 `+35` · 白光可弹/红光危技 `≥24f` | 轻 `2f`（终 `4f`）· 中 `3–4f`（蓄 `6–8f`）· 重 `6f`（蓄 `8–10f`），**1s `≤ 18f`** | `3–8px` 抖动真实轨迹刀光 + 仅受击者 `1–2f` 闪白 + `1px` 火花 + 震屏 **`≤ 3px`**（HUD 不动），`VFX ≤ 10%` | 轻高频/中金属/重低频压 BGM `35%` + **`10–12f`** 真实时间输入缓冲 |

<table>
  <tr>
    <td width="33.3%" valign="top">
      <a href="游戏开发实战指南.md#第-13-章--剑与魔法动作系统60fps-帧承诺韧性削韧盾反处决与魔武咏唱">
        <picture>
          <source media="(prefers-color-scheme: dark)" srcset="images/diagrams/dark/fig13-fantasy-frame-poise-spellblade.png">
          <img alt="2D 像素剑与魔法动作：帧承诺、MH Wilds 肉质拖刀、相杀与伤口处决架构图" src="images/diagrams/light/fig13-fantasy-frame-poise-spellblade.png" width="100%">
        </picture>
      </a>
    </td>
    <td width="33.3%" valign="top">
      <a href="游戏开发实战指南.md#第-14-章--东方武侠动作系统1f-弹反衰减太极卸势蓝霸体振刀三角克制与破绽一闪">
        <picture>
          <source media="(prefers-color-scheme: dark)" srcset="images/diagrams/dark/fig14-wuxia-deflect-taiji-counter.png">
          <img alt="2D 像素武侠动作：1f 弹反衰减、太极卸势与蓝霸体红振刀三角克制架构图" src="images/diagrams/light/fig14-wuxia-deflect-taiji-counter.png" width="100%">
        </picture>
      </a>
    </td>
    <td width="33.3%" valign="top">
      <a href="游戏开发实战指南.md#第-15-章--修仙御剑神通动作系统36-剑阵列本命法宝破境界威压九重渡劫与法天象地高频打击感护栏">
        <picture>
          <source media="(prefers-color-scheme: dark)" srcset="images/diagrams/dark/fig15-xianxia-sword-array-tribulation.png">
          <img alt="2D 像素修仙动作：36 剑三阵、首剑 2f 高频限流、残影破威压与法天象地斩雷架构图" src="images/diagrams/light/fig15-xianxia-sword-array-tribulation.png" width="100%">
        </picture>
      </a>
    </td>
  </tr>
</table>

---

## 在线 7 页签全像素可玩微缩战棋·领地总台（第一部）

点击下方截图直接进入 GitHub Pages 在线实验室（顶部已集成 4 页全像素导航直达三联动作台，本地亦可直接双击 `file://` 打开）：完全离线零外部 CDN，内置 **Web Audio 合成音效开关** 与 **浅/深主题实时切换**，支持快捷键 **`1–7`** 一键切换全部 **7 大全像素实机页签**：

- **页签 `1 · 🎮 可玩微缩战棋·领地 Demo`（默认首屏）**：12×8 像素战术网格 + 领地筑城微缩关卡——点击格子移动英雄、攻击重甲兽人巨兽或双翼飞行石像鬼；一键切换武器（`长剑·轻斩` / `战锤·破甲` / `重弩·穿甲`）与护甲（`轻皮甲` / `重板甲` / `举盾`）即时刷新 `Z0–Z9` 像素纸娃娃与克制伤害；点击「强行扎营（`risk_of` 风险卡）」触发篝火回体或夜袭伏兵；点击空地「实地砌石墙」封路御敌；结束回合观看敌方效用 AI 走位与分组并发攻击，右侧同步展示 `rng_rule` 种子哈希、剩余 AP 与逐来源公式拆解卡。
- **页签 `2–7`（六大核心系统全像素实机对比实验台）**：`2` 森林篷车风险代价 vs 硬禁止 · `3` 三层护甲破甲与放大 `Z0–Z9` 纸娃娃决斗舞台 · `4` 双像素战术网格效用 AI × 分组并发零误差 · `5` 上下双像素竞技场 `rng_rule ⊥ rng_fx` 双流回放 · `6` 2×2 跨图接边像素大世界、逐格筑城攻防与 60 天防套利经济曲线 · `7` D1–D12 方案 A（4.5 分）与 A1–A6 美术闸门仪表盘。

<a href="https://chaojijunquan.github.io/game-dev-guide/demo/gamedev-lab.html"><img src="images/lab-screenshot.png" alt="Game Dev Lab 七页签全像素可玩微缩战棋与领地在线交互实验室全景截图" width="100%"></a>

---

## 全像素实机系统对比演示（4×2 动图画廊）

<table>
  <tr>
    <td width="50%" valign="top">
      <b>① 风险代价 <code>can_do + risk_of</code> vs 硬禁止（双篷车行军）</b><br>
      <sub>左：红叉弹窗锁死卡关；右：夜袭/缺草风险卡放行点亮篝火或迎击伏兵</sub><br><br>
      <img src="images/gif01-risk-vs-hardban.gif" alt="双像素篷车森林行军：硬禁止弹窗锁死与 can_do + risk_of 风险预览放行实机对比" width="100%">
    </td>
    <td width="50%" valign="top">
      <b>② 三层护甲 · 穿透破甲与 <code>Z0–Z9</code> 分层像素纸娃娃</b><br>
      <sub>长剑砍板甲火星刮痧 vs 战锤碎甲裂纹 + 脚下液体血泊 + 逐项公式拆解卡</sub><br><br>
      <img src="images/gif02-armor-layers-breakdown.gif" alt="像素决斗舞台实时换装：重甲抗轻斩、战锤穿透破甲、脚下血泊及逐来源公式拆解" width="100%">
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <b>③ 效用 AI 绕掩体消劣势 × 分组并发零误差（双网格对拍）</b><br>
      <sub>莽夫吃掩体/对空发呆 vs 效用 AI 侧移消劣势、投石打空军且分组哈希零漂移</sub><br><br>
      <img src="images/gif03-tactical-ai-batch.gif" alt="双像素战术网格对拍：莽夫直冲与效用消劣势 AI 及分组并发 Serial Hash === Batch Hash" width="100%">
    </td>
    <td width="50%" valign="top">
      <b>④ 双流随机数隔离：<code>rng_rule</code> ⊥ <code>rng_fx</code>（双竞技场回放）</b><br>
      <sub>调粒子/血迹倍率时，上单 RNG 走位生死分叉；下双流隔离站位血量 100% 锁死</sub><br><br>
      <img src="images/gif04-dual-rng-determinism.gif" alt="上下双像素小队竞技场自动回放：混用单一 RNG 漂移与 rng_rule/rng_fx 双流 100% 确定性复现" width="100%">
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <b>⑤ 防套利定价不等式与 60 天生存现金流</b><br>
      <sub>卖价硬钳制 ≤0.9× 买价消灭倒卖印钞，阶梯维护费与补给稳定 60 天经济</sub><br><br>
      <img src="images/gif05-economy-sink-faucet.gif" alt="无风险套利通胀崩盘与防套利阶梯维护费 60 天健康现金流实机对比" width="100%">
    </td>
    <td width="50%" valign="top">
      <b>⑥ 2×2 共享种子无缝接边 × 逐格石墙城堡攻防</b><br>
      <sub>河流道路跨缝 0px 连续，逐格砌墙/炸口补墙与在场/离屏同源结算精确核对</sub><br><br>
      <img src="images/gif06-world-seam-and-domain.gif" alt="2×2 相邻区块像素大世界跨图接边与逐格石墙城堡建造攻防同源推演演示" width="100%">
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <b>⑦ 单版本回归门禁 × D1–D12 方案 A（4.5 分）仪表盘</b><br>
      <sub>美术 38% 最高 + A1–A6 概念闸门前置 + AI 主观封顶 4.0 + 五平台自动判闸</sub><br><br>
      <img src="images/gif07-release-rubric-gate.gif" alt="单版本回归断言与 D1–D12 方案 A 美术闸门及 4.5 分评测仪表盘演示" width="100%">
    </td>
    <td width="50%" valign="top">
      <b>⑧ 在线 7 页签全像素可玩战棋·领地实验室（含合成音效）</b><br>
      <sub>点击直达 GitHub Pages 亲自操作 12×8 像素战棋、换装、扎营、筑城与全部 7 页签</sub><br><br>
      <a href="https://chaojijunquan.github.io/game-dev-guide/demo/gamedev-lab.html"><img src="images/lab-screenshot.png" alt="点击进入 7 页签全像素可玩微缩战棋与领地在线实验室" width="100%"></a>
    </td>
  </tr>
</table>

---

## 17 章全景架构图谱（17 组浅/深双主题高清图解）

全部 **17 组浅/深双主题图解（共 34 张 2× DPR PNG）** 自动跟随 GitHub 主题切换，17 章完整图文教科书见 [**📖 游戏开发实战指南.md**](游戏开发实战指南.md)。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/diagrams/dark/fig01-ecosystem-skill-architecture.png">
  <img alt="三大指南仓协同全景：17 大研发与动作指南 Skill × game-ui-guide × game-hit-feel-guide" src="images/diagrams/light/fig01-ecosystem-skill-architecture.png" width="100%">
</picture>

| 系统板块 | 核心工程法则速览 | 指南章节直达 |
|---|---|---|
| **设计铁律 · 战斗 · AI · 回合 VFX** | `can_do + risk_of` 替代硬禁止 · 强点不封顶 + 弱点击穿 · 正交 AC/三层护甲穿透破甲 · 效用 AI 消劣势与分组零误差 · 回合顿帧 `≤167ms/300ms` 预算与 `rng_fx` 分流 | [第 1–4 章](游戏开发实战指南.md#第-1-章--核心设计原则风险代价替代硬禁止与强弱点克制) |
| **策略 UI · 纸娃娃装备 · 角色成长** | 1920 基准 / 2560 重分栏一屏放下 · 禁点写因与拆项悬停 · 全手动镜头 · 四层装备叠加不抹底 + `Z0–Z9` 分层管线 · 零死锁 BG3 式升级向导 | [第 5–7 章](游戏开发实战指南.md#第-5-章--策略高密度-ui-与全手动战术镜头) |
| **大世界 · 生存经济 · 领地 · 叙事** | 三层地图统一时钟 + 共享边种子接边 · 卖价 `≤0.9×` 买价防套利 + 阶梯水槽 · RimWorld 式逐格墙块与离屏真打 · 事件 12h 冷却 + 失败改变世界 | [第 8–11 章](游戏开发实战指南.md#第-8-章--大地图多尺度时间与无缝接边探索) |
| **研发流水线 · GDD · D1–D12 评测** | 单版本 7 步流水线 + 回归必非零退出 · 两部制现行规则 GDD · 方案 A（美术 38% / 玩法 30% / 体验技术 32%）· 美术闸门前置 · Steam 发售 4.5 分与真人校准 | [第 12 章](游戏开发实战指南.md#第-12-章--单版本研发流水线现行规则-gdd-与-d1d12-方案-a-45-分评测门禁) |
| **第二部 · 动作核心总纲与四大纯软件 2D 像素动作流派** | 五阶段重量惯性/步法锁地转向/7 斩对角/防御偏斜 `B1/B2` 互拆与闪避 AOE 闭环（斜 45° 纯软件 2D 像素）· 奇幻 MH Wilds 巨剑肉质拖刀/相杀 · 武侠 1f 弹反/太极卸势/红振刀一闪 · 修仙 36 剑首剑 2f 限流/法相斩雷 · 《恶意不息》斜俯视三资源/负重/白红读招 | [第 17 章总纲](游戏开发实战指南.md#第-17-章--通用动作调校核心总纲五阶段重量惯性步法架势动力链与攻防派生闭环斜-45-纯-2d-像素实践) · [第 13–16 章](游戏开发实战指南.md#像素动作总纲--纯软件-2d-像素帧缓冲工艺与-off-vs-on-七通道打击感) |

<table>
  <tr>
    <td width="50%" valign="top">
      <a href="游戏开发实战指南.md#第-1-章--核心设计原则风险代价替代硬禁止与强弱点克制">
        <picture>
          <source media="(prefers-color-scheme: dark)" srcset="images/diagrams/dark/fig02-risk-cost-vs-hard-ban.png">
          <img alt="can_do() + risk_of() 双层判定替代硬禁止架构" src="images/diagrams/light/fig02-risk-cost-vs-hard-ban.png" width="100%">
        </picture>
      </a>
    </td>
    <td width="50%" valign="top">
      <a href="游戏开发实战指南.md#第-2-章--战斗规则正交护甲穿透破甲与双流确定性">
        <picture>
          <source media="(prefers-color-scheme: dark)" srcset="images/diagrams/dark/fig03-combat-armor-and-breakdown.png">
          <img alt="命中闪避 × 三层护甲穿透破甲 × 逐来源公式拆项管线" src="images/diagrams/light/fig03-combat-armor-and-breakdown.png" width="100%">
        </picture>
      </a>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <a href="游戏开发实战指南.md#第-4-章--回合制打击感渲染层级与双流表现随机数">
        <picture>
          <source media="(prefers-color-scheme: dark)" srcset="images/diagrams/dark/fig05-dual-stream-rng-determinism.png">
          <img alt="双流随机数隔离：rng_rule 逻辑确定性 vs rng_fx 画面表现分流" src="images/diagrams/light/fig05-dual-stream-rng-determinism.png" width="100%">
        </picture>
      </a>
    </td>
    <td width="50%" valign="top">
      <a href="游戏开发实战指南.md#第-12-章--单版本研发流水线现行规则-gdd-与-d1d12-方案-a-45-分评测门禁">
        <picture>
          <source media="(prefers-color-scheme: dark)" srcset="images/diagrams/dark/fig12-pipeline-and-rubric-45.png">
          <img alt="单版本研发回归流水线、现行规则 GDD 与 D1–D12 方案 A 4.5 分评测门禁" src="images/diagrams/light/fig12-pipeline-and-rubric-45.png" width="100%">
        </picture>
      </a>
    </td>
  </tr>
</table>

---

## 17 联 Agent Skills（一键安装）

每个 Skill 的主 `SKILL.md` 均严格精简至 **`≤ 60` 行**、YAML frontmatter 仅保留 `name` 与 `description`、**100% 自包含零跨目录引用**，将 **1,730 条**实战经验、动作总纲与四大像素动作流派帧级手册、30 份多引擎参考代码与 13 个可执行 CLI 沉淀在各自目录内：

| # | Skill | 核心职责与施工边界 | 经验 / 专题 | 内置 CLI / 桥接 | 目录 |
|---:|---|---|---|---|---|
| **1** | **`game-dev-principles`** | 全系 17 Skill 总纲路由；风险代价 `can_do+risk_of`、强弱点克制、数值归属、单源压小不封顶 | 107 条 | [`hard_ban_scanner.py`](skills/game-dev-principles/scripts/hard_ban_scanner.py) | [`skills/game-dev-principles/`](skills/game-dev-principles/) |
| **2** | **`game-combat-rules`** | 正交 AC 与三层护甲、穿透破甲、伤害分项拆解、AP/反应经济、双流 RNG 确定性 | 278 条 | [`determinism_and_formula_audit.py`](skills/game-combat-rules/scripts/determinism_and_formula_audit.py) | [`skills/game-combat-rules/`](skills/game-combat-rules/) |
| **3** | **`game-combat-ai`** | 效用价值函数、近战压上/待机、远程消劣势与三性格、飞行降级链、分组并发不改结果 | 83 条 | [`ai_matchup_sim.py`](skills/game-combat-ai/scripts/ai_matchup_sim.py) | [`skills/game-combat-ai/`](skills/game-combat-ai/) |
| **4** | **`game-turnbased-vfx`** | 回合制顿帧硬预算（167ms/300ms）、液体血迹地面层、断肢换图、`rng_fx` 分流、禁用动作技巧 | 103 条 | 桥接 `game-hit-feel-*` | [`skills/game-turnbased-vfx/`](skills/game-turnbased-vfx/) |
| **5** | **`game-strategy-ui`** | 策略/CRPG 高密度一屏分栏、2560 重分栏不放大、禁点写因、拆项悬停、全手动格点镜头 | 188 条 | 桥接 `game-ui-*` | [`skills/game-strategy-ui/`](skills/game-strategy-ui/) |
| **6** | **`game-gear-paperdoll`** | 身体/断肢同源装备位、轻中重甲克制、四层叠加不抹底、档次硬上限、`Z0–Z9` 分层美术管线 | 97 条 | UI 桥接 `game-ui-add` | [`skills/game-gear-paperdoll/`](skills/game-gear-paperdoll/) |
| **7** | **`game-progression`** | 多维正交成长轴、前置只看熟练防死循环、BG3 零死锁升级向导、5 级后给表现、衍体字段保全 | 191 条 | [`upgrade_wizard_validator.py`](skills/game-progression/scripts/upgrade_wizard_validator.py) | [`skills/game-progression/`](skills/game-progression/) |
| **8** | **`game-world-exploration`** | 三层地图统一时钟、6 步确定性正方形场景、共享边种子无缝接边、就地遇敌与视野听觉 | 169 条 | [`map_seam_validator.py`](skills/game-world-exploration/scripts/map_seam_validator.py) | [`skills/game-world-exploration/`](skills/game-world-exploration/) |
| **9** | **`game-economy-survival`** | 口粮草料保质期队列、卖价 ≤0.9× 买价防套利、平方根供需物价、先赊账与阶梯维护水槽 | 99 条 | [`economy_arbitrage_check.py`](skills/game-economy-survival/scripts/economy_arbitrage_check.py) | [`skills/game-economy-survival/`](skills/game-economy-survival/) |
| **10** | **`game-building-domain`** | RimWorld 实地施工、世界时钟同源后台产出、离屏逐回合真打、逐格墙块、人口职能抽样 | 84 条 | 墙块与同源推演规约 | [`skills/game-building-domain/`](skills/game-building-domain/) |
| **11** | **`game-quests-narrative`** | 四阶段战役、随机事件日限 1 次/12h 冷却、选项后果 `EV_HINT`、奖励描述审计、失败改世界 | 88 条 | [`event_pacing_auditor.py`](skills/game-quests-narrative/scripts/event_pacing_auditor.py) | [`skills/game-quests-narrative/`](skills/game-quests-narrative/) |
| **12** | **`game-dev-process`** | 7 步版本流水线、热修快照、回归非零退出、两部制现行 GDD、D1–D12 方案 A 4.5 分门禁 | 243 条 | [`gamedev_audit.py`](skills/game-dev-process/scripts/gamedev_audit.py) | [`skills/game-dev-process/`](skills/game-dev-process/) |
| **13** | **`game-action-fantasy`** | 2D 像素重武一站式闭环：防光污染细锐弧光/不冻披风、MH Wilds 真蓄肉质拖刀/铁山靠/角力/相杀/伤口处决与七通道 `OFF vs ON` 自检 | 像素动作闭环 | [`action_frame_poise_auditor.py`](skills/game-action-fantasy/scripts/action_frame_poise_auditor.py) | [`skills/game-action-fantasy/`](skills/game-action-fantasy/) |
| **14** | **`game-action-wuxia`** | 2D 像素武侠一站式闭环：三兵器细锐剪影/不冻衣袂、1f 弹反衰减、绿冲、太极卸势、红振刀飞刃插地、1px 刀丝 + 13×13 朱印一闪 | 像素动作闭环 | [`wuxia_parry_duel_sim.py`](skills/game-action-wuxia/scripts/wuxia_parry_duel_sim.py) | [`skills/game-action-wuxia/`](skills/game-action-wuxia/) |
| **15** | **`game-action-xianxia`** | 2D 像素修仙一站式闭环：云海祭坛/不冻仙袂、36 剑首剑 2f 高频限流、3 道金色残影破威压、翻天印追击与本尊+2.1× 半透法相劈淡紫劫雷 | 像素动作闭环 | [`xianxia_array_hitfeel_budget.py`](skills/game-action-xianxia/scripts/xianxia_array_hitfeel_budget.py) | [`skills/game-action-xianxia/`](skills/game-action-xianxia/) |
| **16** | **`game-action-iso-arpg`** | 2:1 斜俯视魂类 ARPG 一站式闭环：《恶意不息》体力/专注/韧性三资源、三档负重闪避与肩撞、轻中重帧承诺、白光弹反返专注与红光危技七通道 | 像素动作闭环 | [`iso_arpg_moveset_auditor.py`](skills/game-action-iso-arpg/scripts/iso_arpg_moveset_auditor.py) | [`skills/game-action-iso-arpg/`](skills/game-action-iso-arpg/) |
| **17** | **`game-action-core`** | 通用动作核心动力学总纲：走/跑锁地转向、站姿握柄变架、4 武器严格 `P1..P5` 全身动力链、7 斩对角停刀与防御/偏斜/被化解/闪避 AOE/8 向无防备受击闭环 | 动作核心总纲 | [`five_stage_action_auditor.py`](skills/game-action-core/scripts/five_stage_action_auditor.py) | [`skills/game-action-core/`](skills/game-action-core/) |

### 三仓 24-Skill 全链路协同路由表

| 研发诉求 | 首选仓库与 Skill | 协同去重说明 |
|---|---|---|
| 通用游戏 UI 蓝图、8 套视觉皮肤、二阶弹簧、iOS/Deck/Poki 安全区、`U1–U10` 评测 | [`game-ui-guide`](https://github.com/chaojijunquan/game-ui-guide)（`game-ui-brief/layout/add/eval`，4 个） | 管全品类 UI 骨架、视觉 Token 与通用评测 |
| 通用七通道打击感、四档起步值、Trauma 震屏、60fps 录屏 `E1–E8` 打分 | [`game-hit-feel-guide`](https://github.com/chaojijunquan/game-hit-feel-guide)（`game-hit-feel-brief/add/eval`，3 个） | 管通用打击感导演与逐帧录屏评测 |
| 12 大核心系统全生命周期 + 五阶段动作总纲 + 剑与魔法 / 武侠 / 修仙 / 斜俯视魂类四大像素动作战斗专题 | **`game-dev-guide`**（本仓 17 个） | 与上述两仓互补去重，合计 **24 个 Skill** 无缝共存 |

### 13 个零依赖审计与模拟 CLI 快速体验

```bash
python skills/game-dev-principles/scripts/hard_ban_scanner.py --self-test
python skills/game-combat-rules/scripts/determinism_and_formula_audit.py --self-test
python skills/game-combat-ai/scripts/ai_matchup_sim.py --self-test
python skills/game-progression/scripts/upgrade_wizard_validator.py --self-test
python skills/game-economy-survival/scripts/economy_arbitrage_check.py --self-test
python skills/game-world-exploration/scripts/map_seam_validator.py --self-test
python skills/game-quests-narrative/scripts/event_pacing_auditor.py --self-test
python skills/game-dev-process/scripts/gamedev_audit.py rubric --self-test
python skills/game-dev-process/scripts/gamedev_audit.py repo-health --self-test
python skills/game-action-fantasy/scripts/action_frame_poise_auditor.py --self-test
python skills/game-action-wuxia/scripts/wuxia_parry_duel_sim.py --self-test
python skills/game-action-xianxia/scripts/xianxia_array_hitfeel_budget.py --self-test
python skills/game-action-iso-arpg/scripts/iso_arpg_moveset_auditor.py --self-test
python skills/game-action-core/scripts/five_stage_action_auditor.py --self-test
```

### 双轨一键远程安装（无需 `git clone`）

#### 方式 A：`npx skills`（适合已装 Node.js，支持 Claude Code / Codex / Antigravity）

```bash
# 查看仓库提供的全部 17 个 Skill
npx skills add chaojijunquan/game-dev-guide --list

# 全局物理复制安装全部 17 个 Skill（免交互，不建软链接）
npx skills add chaojijunquan/game-dev-guide --skill '*' -a claude-code codex antigravity -g --copy -y
```

#### 方式 B：零 Node 依赖远程一行脚本（同时覆盖 Claude Code / Codex / Antigravity / Antigravity CLI / Kimi Code 全部 6 个全局目录）

```powershell
# Windows PowerShell
irm https://raw.githubusercontent.com/chaojijunquan/game-dev-guide/main/scripts/install_skills.ps1 | iex
```

```bash
# macOS / Linux
curl -fsSL https://raw.githubusercontent.com/chaojijunquan/game-dev-guide/main/scripts/install_skills.sh | bash
```

---

## 引擎参考代码与验证边界（诚实声明）

- **100% 零外部依赖纯软件 2D 像素实验室（共 8 套 HTML + 12 份软件光栅引擎模块）**：[`demo/gamedev-lab.html`](demo/gamedev-lab.html)、动作总纲台 [`demo/action-overview-lab.html`](demo/action-overview-lab.html)、横版三联 [`demo/action-fantasy-lab.html`](demo/action-fantasy-lab.html) / [`demo/action-wuxia-lab.html`](demo/action-wuxia-lab.html) / [`demo/action-xianxia-lab.html`](demo/action-xianxia-lab.html)、斜俯视三联 [`demo/action-wicked-light.html`](demo/action-wicked-light.html) / [`demo/action-wicked-medium.html`](demo/action-wicked-medium.html) / [`demo/action-wicked-heavy.html`](demo/action-wicked-heavy.html) 以及 [`demo/engine/pixel_overview_stage.js`](demo/engine/pixel_overview_stage.js)、[`demo/engine/action_overview_sim.js`](demo/engine/action_overview_sim.js)、[`demo/engine/pixel_action_core.js`](demo/engine/pixel_action_core.js)、[`demo/engine/wicked_iso_engine.js`](demo/engine/wicked_iso_engine.js)、[`demo/engine/wicked_lab.js`](demo/engine/wicked_lab.js)、[`demo/engine/gamedev_sim.js`](demo/engine/gamedev_sim.js)：零外部 CDN、零第三方运行库，支持直接双击 `file://` 打开；已在无头 Chromium 60Hz 确定性环境与 15 张零抖动实机 GIF 录制管线中**真实运行验证**（零 `console.error`、零外部请求）。
- **Phaser 3 / HTML5 Canvas**（[`code/phaser/`](code/phaser/)）：全部 **10 份**逻辑核已通过 `node --check` 与运行时冒烟校验，并与对应 Skill 的 `examples/phaser/` 字节级同步。
- **Godot 4.x**（[`code/godot/`](code/godot/)）与 **Unity C#**（[`code/unity/`](code/unity/)）：严格按官方 API 编写并核对核心风险门控、双流 RNG、三层护甲结算、战术效用 AI、经济账本及五大动作战斗状态机算法（且与对应 Skill 的 `examples/{godot,unity}/` 字节级同步），但**未在本地真实 Godot / Unity 编辑器内打开运行**；接入生产工程前请先在空场景验证节点与脚本挂载。

## 本地离线预览、重新生成资产与门禁自检

```bash
# 克隆后无需启动服务器，直接双击 demo/gamedev-lab.html、demo/action-overview-lab.html、demo/action-{fantasy,wuxia,xianxia}-lab.html 或 demo/action-wicked-{light,medium,heavy}.html 即可畅玩

# 重新生成全部图解、实机动图并运行全仓门禁自检
pip install playwright pillow numpy imageio-ffmpeg
python source-notes/render_diagrams.py    # 渲染 17 组 × 浅/深双套图解（34 张 2× PNG）
python source-notes/record_gifs.py        # 录制 15 张纯软件 2D 像素实机动图 + 实验室截图
python source-notes/verify_repo.py        # 运行 BOM / LF / 纯 2D 零外库防回归 / 17-Skill / 1,730 条目 / 30 镜像 / 13 CLI / 8 像素实验室 / 死链 / 50 视觉资产门禁
```
