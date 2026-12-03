<div align="center">

# 游戏开发实战指南（Game Dev Guide）

**15 大核心与动作系统 · 1,730 条版本溯源实战经验 · 2D 全像素战棋领地 + Three.js 3D 三大动作可玩实验室 · 11 个零依赖审计 CLI · 24 份 Godot 4 / Phaser / Unity 参考实现 · D1–D12 方案 A（4.5 分）全平台评测门禁**

[![License: MIT](https://img.shields.io/badge/License-MIT-7ef29d?style=flat-square)](LICENSE)
[![Godot 4](https://img.shields.io/badge/Godot-4.x-478cbf?style=flat-square&logo=godotengine&logoColor=white)](code/godot)
[![Phaser / Canvas](https://img.shields.io/badge/Phaser%20%2F%20Canvas-JS-8f5cf7?style=flat-square)](code/phaser)
[![Unity](https://img.shields.io/badge/Unity-C%23-222c37?style=flat-square&logo=unity&logoColor=white)](code/unity)
[![Agent Skills](https://img.shields.io/badge/Agent%20Skills-15-f3c969?style=flat-square)](skills)
[![3D Demos](https://img.shields.io/badge/3D%20Demos-Three.js%20%C3%97%203-38bdf8?style=flat-square)](#动作游戏专题篇threejs-3d-可玩三联实验室--七通道打击感)
[![Field Cases](https://img.shields.io/badge/Field%20Cases-1%2C730-ff7b72?style=flat-square)](游戏开发实战指南.md)

[**▶ 在线试玩（2D 战棋）**](https://chaojijunquan.github.io/game-dev-guide/) · [**⚔️ 三大 3D 动作实验室**](#动作游戏专题篇threejs-3d-可玩三联实验室--七通道打击感) · [15 章完整图文指南](游戏开发实战指南.md) · [15 联 Agent Skills](#15-联-agent-skills一键安装)

<img src="images/gif00-hero-showcase.gif" alt="游戏开发实战指南全景实机演示：可玩像素战棋破甲、Z0–Z9 分层纸娃娃换装、森林篷车强行扎营风险预览、效用 AI 侧移消劣势与逐格石墙领地攻防" width="100%">

<sub>第一部 2D 全像素可玩微缩战棋·领地实验室 + 第二部 Three.js 3D 三大动作战斗实验室（剑与魔法 / 东方武侠 / 修仙御剑）× 七通道打击感底座。全部画面由本仓库离线程序化 2D/3D 引擎确定性渲染，零商业游戏录屏。</sub>

</div>

---

一份面向独立游戏开发者与 AI 编程助手的**全系统与 3D 动作游戏开发实战手册 + 15 联 Agent Skills 工具集**（与 [`game-ui-guide`](https://github.com/chaojijunquan/game-ui-guide)、[`game-hit-feel-guide`](https://github.com/chaojijunquan/game-hit-feel-guide) 共同构成 **22-Skill 全链路游戏开发三仓协同体系**）：

- **1,730 条真实长期研发血泪 100% 零丢失沉淀（第一部 · 12 大系统）**：覆盖从立项设计原则到终局攻防与发布流水线的全生命周期，每条经验带 `[要求]` / `[否决]` / `[坑]` / `[做法]` / `[流程]` / `[默认]` 标签与版本出处，抽象为跨品类（RPG / 战棋 SRPG / 策略模拟 / 生存建造 / 肉鸽）通用工程法则
- **Three.js 3D 三大动作战斗可玩实验室（第二部 · 对标 Capcom 三大标杆八大流畅度支柱 · 85 条完整动捕 + 24fps 零瞬移一镜到底）**：完全离线内置 [`demo/vendor/three.module.min.js`](demo/vendor/three.module.min.js)（`GLTFLoader` / `SkeletonUtils` / `BufferGeometryUtils` + [`demo/engine/rig_loader.js`](demo/engine/rig_loader.js)）、65 骨真蒙皮 [`ual_combat_rig.glb`](demo/assets/models/ual_combat_rig.glb)（**85 条实拍动捕剪辑** + [`ual_root_motion.json`](demo/assets/models/ual_root_motion.json) 步幅曲线）与 15 份 Quaternius CC0 模型（总计 `3.39 MB`，零外部 CDN），全面落地对标《街霸 6》《龙之信条 2》《怪物猎人：荒野》的 **C2 五次惯性混合、`Strike ➔ _Rec ➔ Idle` 三段卸力、`heavy_arc`/`snappy_whip`/`celestial_flow` 非线性重量曲线、Pommel/Ricasso 双手二骨 IK、活体顿帧 `55Hz` 微颤 + 不冻弹簧披风、相杀/角力/SF6 斗气系统**；三大动作指南 Skill（`game-action-fantasy` / `game-action-wuxia` / `game-action-xianxia`）均原生内聚骨骼动作与七通道打击感，可独立一站式落地
- **7 页签全像素可玩微缩战棋·领地实验室**：基于离线程序化像素渲染引擎 [`demo/engine/gamedev_sim.js`](demo/engine/gamedev_sim.js)（内建 `Z0–Z9` 分层像素精灵与 Web Audio 合成音效），首屏即玩 12×8 像素战棋·领地微缩关卡，其余 6 页签实机对比核心系统工程法则
- **11 个零外部依赖 Python 3 审计 / 模拟 CLI + 24 份 Godot 4 / Phaser / Unity 多引擎代码镜像**：一键扫描硬禁止与隐藏缩放、验证双流 RNG、跑 AI 蒙特卡洛、校验升级向导、查防套利环、验地图无缝接边、审事件节奏、按方案 A（4.5 分）判平台闸门，并覆盖三大动作流派的帧表/弹反博弈/万剑高频预算机检

> [!NOTE]
> 文中所有战斗命中目标（50–65%）、动作帧窗（翻滚 `4f+13f`、小圆盾 `6f+12f`、武侠 `1f` 弹反 `12f→6f→3f`）、顿帧预算（单次 `≤167ms`、1 秒 `≤300ms`、万剑仅首剑 `2f`）与防套利买卖钳制（`卖价 ≤ 0.90 × 买价`）均为**工程起步值**。落地后请结合自动化模拟与真人实机试玩校准。

---

## 动作游戏专题篇：Three.js 3D 可玩三联实验室 × 七通道打击感

> 第二部（[八大流畅度支柱总纲](游戏开发实战指南.md#动作流畅度总纲--对标-capcom-三大标杆的八大工程支柱) + [第 13–15 章](游戏开发实战指南.md#第-13-章--剑与魔法动作系统60fps-帧承诺韧性削韧盾反处决与魔武咏唱)）全面对标 Capcom 三大动作标杆（**《街头霸王 6》《龙之信条 2》《怪物猎人：荒野》**），采用 **65 骨真 3D 蒙皮模型（[`ual_combat_rig.glb`](demo/assets/models/ual_combat_rig.glb)，85 条实拍动捕剪辑 + [`ual_root_motion.json`](demo/assets/models/ual_root_motion.json) Root Motion 步幅）+ 15 份 Quaternius CC0 场景兵刃 `.glb` + C2 五次惯性混合 + `Strike ➔ _Rec ➔ Idle` 三段卸力 + Pommel/Ricasso 双手二骨 IK + 活体顿帧 `55Hz` 微颤与不冻披风弹簧链**，以下 3 张动图均为 **24fps 零瞬移一镜到底实录（`maxFrameStep < 0.40m`）**。点击任意实机动图直达对应 GitHub Pages 离线 3D 实验室！

<table>
  <tr>
    <td width="33.3%" valign="top">
      <b>🗡️ 剑与魔法 3D 圣殿大剑台（85 剪辑 · 24fps 一镜到底）</b><br>
      <sub>heavy_arc 重剑三段卸力 · Pommel/Ricasso 二骨 IK · 半剑角力滑退 · 8f 相杀上捞 · 两段贯穿</sub><br><br>
      <a href="https://chaojijunquan.github.io/game-dev-guide/demo/action-fantasy-3d.html"><img src="images/gif08-action-fantasy-3d.gif" alt="Three.js 3D 中世纪哥特圣殿双骑士 65 骨真蒙皮 24fps 一镜到底双手大剑实机演示" width="100%"></a><br>
      <sub><a href="https://chaojijunquan.github.io/game-dev-guide/demo/action-fantasy-3d.html">▶ 在线试玩</a> · <a href="demo/action-fantasy-3d.html">源码</a> · <a href="游戏开发实战指南.md#第-13-章--剑与魔法动作系统60fps-帧承诺韧性削韧盾反处决与魔武咏唱">第 13 章</a></sub>
    </td>
    <td width="33.3%" valign="top">
      <b>🎋 东方武侠 3D 竹林拼刀台（85 剪辑 · 24fps 一镜到底）</b><br>
      <sub>snappy_whip 鞭梢发力 · 1f 弹反衰减 · SF6 完美招架生冲 · 太极卸势 · 红振刀与鲤鱼打挺</sub><br><br>
      <a href="https://chaojijunquan.github.io/game-dev-guide/demo/action-wuxia-3d.html"><img src="images/gif09-action-wuxia-3d.gif" alt="Three.js 3D 月夜竹林 65 骨真蒙皮 24fps 一镜到底东方武侠拼刀实机演示" width="100%"></a><br>
      <sub><a href="https://chaojijunquan.github.io/game-dev-guide/demo/action-wuxia-3d.html">▶ 在线试玩</a> · <a href="demo/action-wuxia-3d.html">源码</a> · <a href="游戏开发实战指南.md#第-14-章--东方武侠动作系统1f-弹反衰减太极卸势蓝霸体振刀三角克制与破绽一闪">第 14 章</a></sub>
    </td>
    <td width="33.3%" valign="top">
      <b>☯️ 修仙御剑 3D 仙台神通台（85 剪辑 · 24fps 一镜到底）</b><br>
      <sub>celestial_flow 行云御剑 · 36 剑三阵 · 番天印破罡 · 真蒙皮残影破威压 · 法相变身劈雷</sub><br><br>
      <a href="https://chaojijunquan.github.io/game-dev-guide/demo/action-xianxia-3d.html"><img src="images/gif10-action-xianxia-3d.gif" alt="Three.js 3D 云海八卦仙台 65 骨真蒙皮 24fps 一镜到底修仙御剑神通实机演示" width="100%"></a><br>
      <sub><a href="https://chaojijunquan.github.io/game-dev-guide/demo/action-xianxia-3d.html">▶ 在线试玩</a> · <a href="demo/action-xianxia-3d.html">源码</a> · <a href="游戏开发实战指南.md#第-15-章--修仙御剑神通动作系统36-剑阵列本命法宝破境界威压九重渡劫与法天象地高频打击感护栏">第 15 章</a></sub>
    </td>
  </tr>
</table>

### 中世纪双手大剑（Zweihänder + 左手实时二骨 IK）5 大类 / 7 套动作动画对照表

> [`demo/action-fantasy-3d.html`](demo/action-fantasy-3d.html) 内置 **7 动作一键单播检视栏、`0.35×` 慢放开关、360° 环绕镜头** 与自由对决按键（`J`/`K`/`Shift`/`Space`/`L`/`F`/`R`），可逐帧检视银钢骑士 vs 黑铁骑士的屈膝弓步、双手 IK 持剑与格挡/偏斜差异化物理反馈：

| # | 动作动画 | 姿态与关键帧核心（@60fps） | 顿帧 / 物理 / 音效反馈 |
|---:|---|---|---|
| **1** | **大剑斜劈三连击**（`Zornhau` / `Unterhau` / `Wechselhau`） | 腰胯先于双肩拧转 `3–4f`，双手 IK 斜劈 → 逆撩 → 横扫 | 轻 **`2–3f`** 顿帧 · 剑风与斩肉脆响 |
| **2** | **蓄力霸体过顶重劈** | 高举过顶蓄力霸体抗轻击，砸地重劈 | **`7f`** 顿帧 · 顿后首帧击退 · `50Hz` 重低频 + 压 BGM 35% |
| **3** | **垫步侧滑（`11f`）与团身翻滚（`13f`）** | 压重心 Quickstep / 收颚曲膝斜肩 Tucked Roll（`4f` 起效，禁木板空翻） | `0f` 顿帧 · 脚步错地与披风扬尘 |
| **4** | **持续半剑横架格挡（Block）** | 右手握柄 + 左手铁手甲托剑脊 Ricasso 横架胸前 | **`4f`** 闷响顿帧 · 双肘后缩 + **擦火星滑退 `0.45m`** · 减伤 85% / 开 `18f` 防反窗 |
| **5** | **45° 斜剑精准偏斜（Deflect）** | `4f` 起手 + `11f` 精准窗；迎刃 45° 荡开敌剑令敌旋身露胸失衡 | **`6f`** 顿帧 · 高亢**龙吟金属滑擦音** · **零耐力损耗** + 巨额削韧 |
| **6** | **360° 格挡防御反击（Guard Counter）** | `18f` 防反窗内蹬地 360° 回旋满月大斩 | **`7f`** 重顿帧 · 宽弧斩轨 + 压 BGM 35% |
| **7** | **两段式半剑贯穿拔剑反击（Riposte）** | 偏斜/破韧致命反击：半剑贯胸定格 → 抽剑横甩爆血 | 两段 **`4f + 10f`** 顿帧 · 贯胸闷刺 + 拔剑轰鸣留白 |

### 三大动作流派 × 原生内聚七通道打击感参数速查表

| 动作流派（独立闭环 Skill） | 核心骨骼动作与战斗机制 | 顿帧节奏（`≤300ms/s`） | 视觉与镜头护栏 | 音频与输入通道 |
|---|---|---|---|---|
| **剑与魔法**（[`game-action-fantasy`](skills/game-action-fantasy/)） | 双手大剑 Zweihänder 二骨 IK 7 套动作 · `11f` 垫步 / `13f` 团身翻滚 · 半剑格挡滑退 · `4f+11f` 45° 偏斜 · 360° 防反 / 两段贯穿 | 轻 `2–3f` · 格挡 `4f` · 偏斜 `6f` · 重劈/防反 `7f` · 贯穿 `4f+10f`（**顿后首帧击退/滑退**） | 3D 仅 Pitch/Yaw `trauma²` 旋转震屏；大怪用侧光提亮禁整只死白 | 斩肉/架挡闷响/偏斜龙吟/拔剑轰鸣 + 压 BGM 35% + `120ms` 缓冲 |
| **东方武侠**（[`game-action-wuxia`](skills/game-action-wuxia/)） | 沉肩拧腰身法关键帧 · `1f` 弹反 `0.4s` 衰减 `12f→6f→3f` · 太极卸势引偏 · 白/蓝/红振刀三角 · `8f` 识破 · 血量耦合架势 | 高频拼刀严控 **`2–3f`** 保丝滑；破架势/振刀/识破爆发 **`8–10f`** | 水墨飞白刀轨 + 切线金铁火花 + 3D 仅 Pitch/Yaw 旋转微震 | 连弹金铁泛音递增 **`+40 cents/次`** + 破防留白 + `120ms` 缓冲 |
| **修仙御剑**（[`game-action-xianxia`](skills/game-action-xianxia/)） | 掐诀剑指/宽袖动势 · `1→36` 剑 `InstancedMesh` 三阵 · 番天印/八卦阵眼 · 完美闪避残影破威压 · 九重天劫 · `2.6–3.0×` 法天象地 | 万剑齐射**仅首剑主目标 `2f`、余 35 剑 `0f`**；番天印 `6–7f`；法相巨掌 `8f` | 天劫采用天空压暗 + 紫金边缘光，严守 WCAG 全屏闪光 **`≤3 次/s`** | **五声音阶**递增剑鸣防爆音；法相巨掌配 `40–70Hz` 低频与 BGM 瞬压 35% |

<table>
  <tr>
    <td width="33.3%" valign="top">
      <a href="游戏开发实战指南.md#第-13-章--剑与魔法动作系统60fps-帧承诺韧性削韧盾反处决与魔武咏唱">
        <picture>
          <source media="(prefers-color-scheme: dark)" srcset="images/diagrams/dark/fig13-fantasy-frame-poise-spellblade.png">
          <img alt="剑与魔法 60fps 帧承诺、韧性削韧、盾反处决与魔武咏唱架构图" src="images/diagrams/light/fig13-fantasy-frame-poise-spellblade.png" width="100%">
        </picture>
      </a>
    </td>
    <td width="33.3%" valign="top">
      <a href="游戏开发实战指南.md#第-14-章--东方武侠动作系统1f-弹反衰减太极卸势蓝霸体振刀三角克制与破绽一闪">
        <picture>
          <source media="(prefers-color-scheme: dark)" srcset="images/diagrams/dark/fig14-wuxia-deflect-taiji-counter.png">
          <img alt="武侠 1f 弹反衰减、太极卸势与蓝霸体红振刀三角克制架构图" src="images/diagrams/light/fig14-wuxia-deflect-taiji-counter.png" width="100%">
        </picture>
      </a>
    </td>
    <td width="33.3%" valign="top">
      <a href="游戏开发实战指南.md#第-15-章--修仙御剑神通动作系统36-剑阵列本命法宝破境界威压九重渡劫与法天象地高频打击感护栏">
        <picture>
          <source media="(prefers-color-scheme: dark)" srcset="images/diagrams/dark/fig15-xianxia-sword-array-tribulation.png">
          <img alt="修仙 36 剑阵列、本命法宝、破威压、渡劫与法天象地高频护栏架构图" src="images/diagrams/light/fig15-xianxia-sword-array-tribulation.png" width="100%">
        </picture>
      </a>
    </td>
  </tr>
</table>

---

## 在线 7 页签全像素可玩微缩战棋·领地实验室（第一部）

点击下方截图直接进入 GitHub Pages 在线实验室（顶部已集成三大 3D 动作台直达入口）：完全离线零外部 CDN，内置 **Web Audio 合成音效开关** 与 **浅/深主题实时切换**，支持快捷键 **`1–7`** 一键切换全部 **7 大全像素实机页签**：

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

## 15 章全景架构图谱（15 组浅/深双主题高清图解）

全部 **15 组浅/深双主题图解（共 30 张 2× DPR PNG）** 自动跟随 GitHub 主题切换，15 章完整图文教科书见 [**📖 游戏开发实战指南.md**](游戏开发实战指南.md)。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/diagrams/dark/fig01-ecosystem-skill-architecture.png">
  <img alt="三大指南仓协同全景：15 大研发与动作指南 Skill × game-ui-guide × game-hit-feel-guide" src="images/diagrams/light/fig01-ecosystem-skill-architecture.png" width="100%">
</picture>

| 系统板块 | 核心工程法则速览 | 指南章节直达 |
|---|---|---|
| **设计铁律 · 战斗 · AI · 回合 VFX** | `can_do + risk_of` 替代硬禁止 · 强点不封顶 + 弱点击穿 · 正交 AC/三层护甲穿透破甲 · 效用 AI 消劣势与分组零误差 · 回合顿帧 `≤167ms/300ms` 预算与 `rng_fx` 分流 | [第 1–4 章](游戏开发实战指南.md#第-1-章--核心设计原则风险代价替代硬禁止与强弱点克制) |
| **策略 UI · 纸娃娃装备 · 角色成长** | 1920 基准 / 2560 重分栏一屏放下 · 禁点写因与拆项悬停 · 全手动镜头 · 四层装备叠加不抹底 + `Z0–Z9` 分层管线 · 零死锁 BG3 式升级向导 | [第 5–7 章](游戏开发实战指南.md#第-5-章--策略高密度-ui-与全手动战术镜头) |
| **大世界 · 生存经济 · 领地 · 叙事** | 三层地图统一时钟 + 共享边种子接边 · 卖价 `≤0.9×` 买价防套利 + 阶梯水槽 · RimWorld 式逐格墙块与离屏真打 · 事件 12h 冷却 + 失败改变世界 | [第 8–11 章](游戏开发实战指南.md#第-8-章--大地图多尺度时间与无缝接边探索) |
| **研发流水线 · GDD · D1–D12 评测** | 单版本 7 步流水线 + 回归必非零退出 · 两部制现行规则 GDD · 方案 A（美术 38% / 玩法 30% / 体验技术 32%）· 美术闸门前置 · Steam 发售 4.5 分与真人校准 | [第 12 章](游戏开发实战指南.md#第-12-章--单版本研发流水线现行规则-gdd-与-d1d12-方案-a-45-分评测门禁) |
| **第二部 · 三大 3D 动作战斗流派** | 剑与魔法 60fps 帧承诺/韧性/盾反 · 武侠 `1f` 弹反衰减/太极卸势/红振刀 · 修仙 36 剑阵列/破威压/九重渡劫/法天象地 × 七通道打击感 | [第 13–15 章](游戏开发实战指南.md#第-13-章--剑与魔法动作系统60fps-帧承诺韧性削韧盾反处决与魔武咏唱) |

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

## 15 联 Agent Skills（一键安装）

每个 Skill 的主 `SKILL.md` 均严格精简至 **`≤ 60` 行**、YAML frontmatter 仅保留 `name` 与 `description`、**100% 自包含零跨目录引用**，将 **1,730 条**实战经验、三大 3D 动作流派帧级手册、24 份多引擎参考代码与 11 个可执行 CLI 沉淀在各自目录内：

| # | Skill | 核心职责与施工边界 | 经验 / 专题 | 内置 CLI / 桥接 | 目录 |
|---:|---|---|---|---|---|
| **1** | **`game-dev-principles`** | 全系 15 Skill 总纲路由；风险代价 `can_do+risk_of`、强弱点克制、数值归属、单源压小不封顶 | 107 条 | [`hard_ban_scanner.py`](skills/game-dev-principles/scripts/hard_ban_scanner.py) | [`skills/game-dev-principles/`](skills/game-dev-principles/) |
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
| **13** | **`game-action-fantasy`** | 西幻动作一站式闭环：中世纪双手大剑 7 动作骨骼 IK、垫步/团身翻滚、半剑格挡滑退、45° 偏斜、360° 防反/贯穿与原生七通道打击感及 E1–E8 自检 | 动作内聚闭环 | [`action_frame_poise_auditor.py`](skills/game-action-fantasy/scripts/action_frame_poise_auditor.py) | [`skills/game-action-fantasy/`](skills/game-action-fantasy/) |
| **14** | **`game-action-wuxia`** | 武侠动作一站式闭环：沉肩拧腰身法关键帧、1f 弹反衰减、太极卸势、蓝霸体/红振刀、8f 识破与原生水墨金铁七通道打击感及 E1–E8 自检 | 动作内聚闭环 | [`wuxia_parry_duel_sim.py`](skills/game-action-wuxia/scripts/wuxia_parry_duel_sim.py) | [`skills/game-action-wuxia/`](skills/game-action-wuxia/) |
| **15** | **`game-action-xianxia`** | 修仙动作一站式闭环：御剑掐诀姿态、36 剑三阵、番天印/八卦阵眼、破威压残影、九重渡劫、法天象地与原生万剑高频七通道打击感及 E1–E8 自检 | 动作内聚闭环 | [`xianxia_array_hitfeel_budget.py`](skills/game-action-xianxia/scripts/xianxia_array_hitfeel_budget.py) | [`skills/game-action-xianxia/`](skills/game-action-xianxia/) |

### 三仓 22-Skill 全链路协同路由表

| 研发诉求 | 首选仓库与 Skill | 协同去重说明 |
|---|---|---|
| 通用游戏 UI 蓝图、8 套视觉皮肤、二阶弹簧、iOS/Deck/Poki 安全区、`U1–U10` 评测 | [`game-ui-guide`](https://github.com/chaojijunquan/game-ui-guide)（`game-ui-brief/layout/add/eval`，4 个） | 管全品类 UI 骨架、视觉 Token 与通用评测 |
| 通用七通道打击感、四档起步值、Trauma 震屏、60fps 录屏 `E1–E8` 打分 | [`game-hit-feel-guide`](https://github.com/chaojijunquan/game-hit-feel-guide)（`game-hit-feel-brief/add/eval`，3 个） | 管通用打击感导演与逐帧录屏评测 |
| 12 大核心系统全生命周期 + 剑与魔法 / 武侠 / 修仙三大 3D 动作战斗专题 | **`game-dev-guide`**（本仓 15 个） | 与上述两仓互补去重，合计 **22 个 Skill** 无缝共存 |

### 11 个零依赖审计与模拟 CLI 快速体验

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
```

### 双轨一键远程安装（无需 `git clone`）

#### 方式 A：`npx skills`（适合已装 Node.js，支持 Claude Code / Codex / Antigravity）

```bash
# 查看仓库提供的全部 15 个 Skill
npx skills add chaojijunquan/game-dev-guide --list

# 全局物理复制安装全部 15 个 Skill（免交互，不建软链接）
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

## 引擎参考代码、3D 资产致谢与验证边界（诚实声明）

- **离线 Three.js WebGL 3D 实验室（真 3D 蒙皮骨骼 × Capcom 八大流畅度支柱）**：[`demo/action-fantasy-3d.html`](demo/action-fantasy-3d.html)、[`demo/action-wuxia-3d.html`](demo/action-wuxia-3d.html)、[`demo/action-xianxia-3d.html`](demo/action-xianxia-3d.html) 均基于离线 ES 模块 [`demo/vendor/three.module.min.js`](demo/vendor/three.module.min.js)（含 `GLTFLoader`、`SkeletonUtils`、`BufferGeometryUtils`，MIT 许可见 [`LICENSE-three.txt`](demo/vendor/LICENSE-three.txt)）与 [`demo/engine/rig_loader.js`](demo/engine/rig_loader.js) 加载 16 份 `.glb` 资产（含 85 条动捕剪辑 + [`ual_root_motion.json`](demo/assets/models/ual_root_motion.json)，合计 `3.39 MB < 8 MB`），零外部 CDN 依赖，已在无头 Chromium WebGL 环境与 24fps 一镜到底实机 GIF 录制管线中**真实运行验证**（零 `console.error`、零外部请求、`maxFrameStep < 0.40m`）。
- **CC0 3D 资产来源与致谢**：[`demo/assets/models/`](demo/assets/models/ATTRIBUTION.md) 中全部 65 骨标准人形战斗骨架与 **85 条** 完整动捕剪辑 + Root Motion 步幅曲线（`ual_combat_rig.glb` + `ual_root_motion.json`）及 15 份武器/盔甲/圣殿/自然道具 `.glb` 均源自 **Quaternius（CC0 1.0 Public Domain）**，详单与来源包见 [**`demo/assets/models/ATTRIBUTION.md`**](demo/assets/models/ATTRIBUTION.md)。
- **Phaser 3 / HTML5 Canvas**（[`code/phaser/`](code/phaser/) 与 [`demo/engine/gamedev_sim.js`](demo/engine/gamedev_sim.js)）：已在无头 Chromium 60Hz 确定性环境、7 页签全像素可玩实验室、8 张 2D 实机 GIF 录制管线及 Node.js 语法校验中**真实运行验证**，并与对应 Skill 的 `examples/phaser/` 字节级同步。
- **Godot 4.x**（[`code/godot/`](code/godot/)）与 **Unity C#**（[`code/unity/`](code/unity/)）：严格按官方 API 编写并核对核心风险门控、双流 RNG、三层护甲结算、战术效用 AI、经济账本及三大动作战斗状态机算法（且与对应 Skill 的 `examples/{godot,unity}/` 字节级同步），但**未在本地真实 Godot / Unity 编辑器内打开运行**；接入生产工程前请先在空场景验证节点与脚本挂载。

## 本地 HTTP 预览、重新生成资产与门禁自检

> [!TIP]
> 三大 3D 实验室使用原生 ES Modules + `fetch()` 加载本地 `.glb` 蒙皮模型；浏览器的 CORS 安全策略禁止直接双击 `file://` 打开，请在仓库根目录启动任意本地静态 HTTP 服务后访问（GitHub Pages 线上链接可免配置直接打开）。

```bash
# 本地启动静态 HTTP 服务预览 2D 与三大 3D 实验室
python -m http.server 8000
# 浏览器打开 http://localhost:8000/demo/action-fantasy-3d.html（或 action-wuxia-3d.html / action-xianxia-3d.html / gamedev-lab.html）

# 重新生成全部图解、实机动图并运行全仓门禁自检
pip install playwright pillow numpy imageio-ffmpeg
python source-notes/render_diagrams.py    # 渲染 15 组 × 浅/深双套图解（30 张 2× PNG）
python source-notes/record_gifs.py        # 录制 11 张实机动图（含 3 张 Three.js 3D 动作动图）+ 7 页签实验室截图
python source-notes/verify_repo.py        # 运行 BOM / LF / 15-Skill / 1,730 条目 / 24 镜像 / 11 CLI / 16 GLB (85 剪辑 <8MB) / 死链 / 42 视觉资产门禁
```
