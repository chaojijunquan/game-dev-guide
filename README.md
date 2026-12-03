<div align="center">

# 游戏开发实战指南（Game Dev Guide）

**12 大核心系统 · 1,730 条版本溯源实战经验 · 7 页签全像素可玩微缩战棋·领地实验室 · 8 个零依赖审计 CLI · Godot 4 / Phaser / Unity 参考实现 · D1–D12 方案 A（4.5 分）全平台评测门禁**

[![License: MIT](https://img.shields.io/badge/License-MIT-7ef29d?style=flat-square)](LICENSE)
[![Godot 4](https://img.shields.io/badge/Godot-4.x-478cbf?style=flat-square&logo=godotengine&logoColor=white)](code/godot)
[![Phaser / Canvas](https://img.shields.io/badge/Phaser%20%2F%20Canvas-JS-8f5cf7?style=flat-square)](code/phaser)
[![Unity](https://img.shields.io/badge/Unity-C%23-222c37?style=flat-square&logo=unity&logoColor=white)](code/unity)
[![Agent Skills](https://img.shields.io/badge/Agent%20Skills-12-f3c969?style=flat-square)](skills)
[![Field Cases](https://img.shields.io/badge/Field%20Cases-1%2C730-ff7b72?style=flat-square)](游戏开发实战指南.md)

[**▶ 在线试玩**](https://chaojijunquan.github.io/game-dev-guide/) · [源码](demo/gamedev-lab.html) · [12 章完整图文指南](游戏开发实战指南.md) · [12 联 Agent Skills](#12-联-agent-skills一键安装)

<img src="images/gif00-hero-showcase.gif" alt="游戏开发实战指南全景实机演示：可玩像素战棋破甲、Z0–Z9 分层纸娃娃换装、森林篷车强行扎营风险预览、效用 AI 侧移消劣势与逐格石墙领地攻防" width="100%">

<sub>可玩像素微缩战棋破甲与 <code>Z0–Z9</code> 纸娃娃实时换装 → 森林篷车 <code>can_do + risk_of</code> 强行扎营风险放行 → 三层护甲碎甲与脚下液体血泊 → 效用 AI 绕掩体消劣势与分组并发零误差 → <code>rng_rule ⊥ rng_fx</code> 双流回放 → 跨图接边逐格筑城与 D1–D12 方案 A 4.5 分评测门禁。全部画面由本仓库单一离线程序化像素引擎确定性渲染，零商业游戏录屏。</sub>

</div>

---

一份面向独立游戏开发者与 AI 编程助手的**全系统游戏开发实战手册与 12 联 Agent Skills 工具集**（与 [`game-ui-guide`](https://github.com/chaojijunquan/game-ui-guide)、[`game-hit-feel-guide`](https://github.com/chaojijunquan/game-hit-feel-guide) 共同构成 **19-Skill 全链路游戏开发三仓协同体系**）：

- **1,730 条真实长期研发血泪 100% 零丢失沉淀**：覆盖从立项设计原则到终局攻防与发布流水线的全生命周期 12 个子系统，每条经验带 `[要求]` / `[否决]` / `[坑]` / `[做法]` / `[流程]` / `[默认]` 标签与版本出处，既可直接检索防踩坑，也已抽象为跨品类（RPG / 战棋 SRPG / 策略模拟 / 生存建造 / 肉鸽）通用工程法则
- **7 页签全像素可玩微缩战棋·领地实验室**：基于离线程序化像素渲染引擎 [`demo/engine/gamedev_sim.js`](demo/engine/gamedev_sim.js)（内建 `Z0–Z9` 分层像素精灵、地砖刀光碎甲血泊与 Web Audio 合成音效开关），首屏即可亲自上手 **12×8 像素战棋·领地微缩关卡**（点击移动、战锤破甲/重弩穿甲、实时换装、强行扎营风险预览、空地砌墙与回合制效用 AI 对弈），其余 6 个页签实机对比核心系统工程法则
- **8 个开箱即用零生僻依赖 Python 3 审计 / 模拟 CLI**：一键扫描代码中的硬禁止与隐藏缩放、验证双流 RNG 确定性与护甲拆项、跑效用 AI 蒙特卡洛对局、遍历升级向导零死锁、扫描商店防套利环、检查地图无缝接边、审计 60 天事件冷却与文案奖励一致性，并按方案 A（美术 38% / 玩法 30% / 体验技术 32%）输出五段式 P0/P1/P2 评测报告
- **15 个 Godot 4 / Phaser / Unity 多引擎参考实现**：覆盖风险代价门控、双流确定性 RNG、三层护甲结算器、战术效用 AI 与防套利经济账本，`code/` 与对应 Skill 的 `examples/` 保持字节级 100% 同步

> [!NOTE]
> 文中所有战斗命中目标（50–65%）、回合制顿帧预算（单次 `≤167ms`、1 秒 `≤300ms`）、防套利买卖钳制（`卖价 ≤ 0.90 × 买价`）与随机事件冷却（日合计 `≤1` 次、间隔 `≥12h`）均为经过长周期实机打磨的**工程起步值**。不同品类与节奏在落地后请务必结合自动化对局模拟与真人实机试玩校准。

---

## 在线 7 页签全像素可玩微缩战棋·领地实验室

点击下方截图直接进入 GitHub Pages 在线实验室：完全离线零外部 CDN，内置 **Web Audio 合成音效开关** 与 **浅/深主题实时切换**，支持快捷键 **`1–7`** 一键切换全部 **7 大全像素实机页签**：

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

## 12 章全景架构图谱（12 组浅/深双主题高清图解）

全部 **12 组浅/深双主题图解（共 24 张 2× DPR PNG）** 自动跟随 GitHub 主题切换，12 章完整图文教科书见 [**📖 游戏开发实战指南.md**](游戏开发实战指南.md)。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/diagrams/dark/fig01-ecosystem-skill-architecture.png">
  <img alt="三大指南仓协同全景：12 大研发指南 Skill × game-ui-guide × game-hit-feel-guide" src="images/diagrams/light/fig01-ecosystem-skill-architecture.png" width="100%">
</picture>

| 系统板块 | 核心工程法则速览 | 指南章节直达 |
|---|---|---|
| **设计铁律 · 战斗 · AI · 回合 VFX** | `can_do + risk_of` 替代硬禁止 · 强点不封顶 + 弱点击穿 · 正交 AC/三层护甲穿透破甲 · 效用 AI 消劣势与分组零误差 · 回合顿帧 `≤167ms/300ms` 预算与 `rng_fx` 分流 | [前言与第 1–4 章](游戏开发实战指南.md#第-1-章--核心设计原则风险代价替代硬禁止与强弱点克制) |
| **策略 UI · 纸娃娃装备 · 角色成长** | 1920 基准 / 2560 重分栏一屏放下 · 禁点写因与拆项悬停 · 全手动镜头 · 四层装备叠加不抹底 + `Z0–Z9` 分层管线 · 零死锁 BG3 式升级向导 | [第 5–7 章](游戏开发实战指南.md#第-5-章--策略高密度-ui-与全手动战术镜头) |
| **大世界 · 生存经济 · 领地 · 叙事** | 三层地图统一时钟 + 共享边种子接边 · 卖价 `≤0.9×` 买价防套利 + 阶梯水槽 · RimWorld 式逐格墙块与离屏真打 · 事件 12h 冷却 + 失败改变世界 | [第 8–11 章](游戏开发实战指南.md#第-8-章--大地图多尺度时间与无缝接边探索) |
| **研发流水线 · GDD · D1–D12 评测** | 单版本 7 步流水线 + 回归必非零退出 · 两部制现行规则 GDD · 方案 A（美术 38% / 玩法 30% / 体验技术 32%）· 美术闸门前置 · Steam 发售 4.5 分与真人校准 | [第 12 章](游戏开发实战指南.md#第-12-章--单版本研发流水线现行规则-gdd-与-d1d12-方案-a-45-分评测门禁) |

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

## 12 联 Agent Skills（一键安装）

每个 Skill 的主 `SKILL.md` 均严格精简至 **`≤ 60` 行**、YAML frontmatter 仅保留 `name` 与 `description`、**100% 自包含零跨目录引用**，将 **1,730 条**实战经验、跨品类方法论、多引擎参考代码与可执行 CLI 沉淀在各自目录内：

| # | Skill | 核心职责与施工边界 | 经验库 | 内置 CLI / 桥接 | 目录 |
|---:|---|---|---:|---|---|
| **1** | **`game-dev-principles`** | 全系 12 Skill 总纲路由；风险代价 `can_do+risk_of`、强弱点克制、数值归属、单源压小不封顶 | 107 | [`hard_ban_scanner.py`](skills/game-dev-principles/scripts/hard_ban_scanner.py) | [`skills/game-dev-principles/`](skills/game-dev-principles/) |
| **2** | **`game-combat-rules`** | 正交 AC 与三层护甲、穿透破甲、伤害分项拆解、AP/反应经济、双流 RNG 确定性 | 278 | [`determinism_and_formula_audit.py`](skills/game-combat-rules/scripts/determinism_and_formula_audit.py) | [`skills/game-combat-rules/`](skills/game-combat-rules/) |
| **3** | **`game-combat-ai`** | 效用价值函数、近战压上/待机、远程消劣势与三性格、飞行降级链、分组并发不改结果 | 83 | [`ai_matchup_sim.py`](skills/game-combat-ai/scripts/ai_matchup_sim.py) | [`skills/game-combat-ai/`](skills/game-combat-ai/) |
| **4** | **`game-turnbased-vfx`** | 回合制顿帧硬预算（167ms/300ms）、液体血迹地面层、断肢换图、`rng_fx` 分流、禁用动作技巧 | 103 | 桥接 `game-hit-feel-*` | [`skills/game-turnbased-vfx/`](skills/game-turnbased-vfx/) |
| **5** | **`game-strategy-ui`** | 策略/CRPG 高密度一屏分栏、2560 重分栏不放大、禁点写因、拆项悬停、全手动格点镜头 | 188 | 桥接 `game-ui-*` | [`skills/game-strategy-ui/`](skills/game-strategy-ui/) |
| **6** | **`game-gear-paperdoll`** | 身体/断肢同源装备位、轻中重甲克制、四层叠加不抹底、档次硬上限、`Z0–Z9` 分层美术管线 | 97 | UI 桥接 `game-ui-add` | [`skills/game-gear-paperdoll/`](skills/game-gear-paperdoll/) |
| **7** | **`game-progression`** | 多维正交成长轴、前置只看熟练防死循环、BG3 零死锁升级向导、5 级后给表现、衍体字段保全 | 191 | [`upgrade_wizard_validator.py`](skills/game-progression/scripts/upgrade_wizard_validator.py) | [`skills/game-progression/`](skills/game-progression/) |
| **8** | **`game-world-exploration`** | 三层地图统一时钟、6 步确定性正方形场景、共享边种子无缝接边、就地遇敌与视野听觉 | 169 | [`map_seam_validator.py`](skills/game-world-exploration/scripts/map_seam_validator.py) | [`skills/game-world-exploration/`](skills/game-world-exploration/) |
| **9** | **`game-economy-survival`** | 口粮草料保质期队列、卖价 ≤0.9× 买价防套利、平方根供需物价、先赊账与阶梯维护水槽 | 99 | [`economy_arbitrage_check.py`](skills/game-economy-survival/scripts/economy_arbitrage_check.py) | [`skills/game-economy-survival/`](skills/game-economy-survival/) |
| **10** | **`game-building-domain`** | RimWorld 实地施工、世界时钟同源后台产出、离屏逐回合真打、逐格墙块、人口职能抽样 | 84 | 墙块与同源推演规约 | [`skills/game-building-domain/`](skills/game-building-domain/) |
| **11** | **`game-quests-narrative`** | 四阶段战役、随机事件日限 1 次/12h 冷却、选项后果 `EV_HINT`、奖励描述审计、失败改世界 | 88 | [`event_pacing_auditor.py`](skills/game-quests-narrative/scripts/event_pacing_auditor.py) | [`skills/game-quests-narrative/`](skills/game-quests-narrative/) |
| **12** | **`game-dev-process`** | 7 步版本流水线、热修快照、回归非零退出、两部制现行 GDD、D1–D12 方案 A 4.5 分门禁 | 243 | [`gamedev_audit.py`](skills/game-dev-process/scripts/gamedev_audit.py) | [`skills/game-dev-process/`](skills/game-dev-process/) |

### 三仓 19-Skill 全链路协同路由表

| 研发诉求 | 首选仓库与 Skill | 协同去重说明 |
|---|---|---|
| 通用游戏 UI 蓝图、8 套视觉皮肤、二阶弹簧、iOS/Deck/Poki 安全区、`U1–U10` 评测 | [`game-ui-guide`](https://github.com/chaojijunquan/game-ui-guide)（`game-ui-brief/layout/add/eval`，4 个） | 管全品类 UI 骨架、视觉 Token 与通用评测 |
| 通用七通道打击感、四档起步值、Trauma 震屏、60fps 录屏 `E1–E8` 打分 | [`game-hit-feel-guide`](https://github.com/chaojijunquan/game-hit-feel-guide)（`game-hit-feel-brief/add/eval`，3 个） | 管通用打击感导演与逐帧录屏评测 |
| 规则系统、战斗数学、效用 AI、回合制 VFX 预算、策略高密度 UI 增量、装备/成长/大世界/经济/建造/叙事/4.5 分发版门禁 | **`game-dev-guide`**（本仓 12 个） | 与上述两仓互补去重，合计 **19 个 Skill** 无缝共存 |

### 8 个零依赖审计与模拟 CLI 快速体验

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
```

### 双轨一键远程安装（无需 `git clone`）

#### 方式 A：`npx skills`（适合已装 Node.js，支持 Claude Code / Codex / Antigravity）

```bash
# 查看仓库提供的全部 12 个 Skill
npx skills add chaojijunquan/game-dev-guide --list

# 全局物理复制安装全部 12 个 Skill（免交互，不建软链接）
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

- **Phaser 3 / HTML5 Canvas**（[`code/phaser/`](code/phaser/) 与 [`demo/engine/gamedev_sim.js`](demo/engine/gamedev_sim.js)）：已在无头 Chromium 60Hz 确定性环境、7 页签全像素可玩实验室与 8 张实机像素 GIF 录制管线中**真实运行验证**，并与对应 Skill 的 `examples/phaser/` 字节级同步。
- **Godot 4.x**（[`code/godot/`](code/godot/)）与 **Unity C#**（[`code/unity/`](code/unity/)）：严格按官方 API 编写并核对核心风险门控、双流 RNG、三层护甲结算、战术效用 AI 与经济账本算法（且与对应 Skill 的 `examples/{godot,unity}/` 字节级同步），但**未在本地真实 Godot / Unity 编辑器内打开运行**；接入生产工程前请先在空场景验证节点与脚本挂载。

## 本地重新生成全部图解、动图与门禁自检

```bash
pip install playwright pillow numpy imageio-ffmpeg
python source-notes/render_diagrams.py    # 渲染 12 组 × 浅/深双套图解（24 张 2× PNG）
python source-notes/record_gifs.py        # 录制 8 张全像素实机动图 + 7 页签像素实验室截图
python source-notes/verify_repo.py        # 运行 BOM / LF / 12-Skill / 1,730 条目 / 15 镜像 / 死链 / 33 视觉资产全仓门禁
```
