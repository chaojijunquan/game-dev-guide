---
name: game-dev-principles
description: >-
  游戏开发 17 技能全系总纲与设计护栏：在新增「不能/禁止」限制、改动全局数值或加成上限、调整敌人成长与区域定级、
  落地 DND/参考规则、设计动作或策略玩法、写玩家可见说明、排序玩法与美术优先级前触发。输出风险代价 can_do+risk_of 改造方案、
  强弱点克制、数值归属清单与全仓硬禁止扫描（hard_ban_scanner.py）。子系统落地路由至本仓其余 16 个兄弟 skill 及姊妹仓 game-ui-* / game-hit-feel-*。
---

# 游戏核心设计原则与全系路由（17 Skill）

目标：用**风险代价替代硬禁止、强弱点可击穿、数值同刻度、敌我同规则**守住玩法底线，并将子系统精准路由到对应 Skill。

参考与工具（按需读）：
- 跨品类方法论与翻译表：[`references/universal-design-laws.md`](references/universal-design-laws.md)
- 实战原样经验库（107 条）：[`references/field-cases-01-design-principles.md`](references/field-cases-01-design-principles.md)
- 硬禁止与全局缩放扫描器：[`scripts/hard_ban_scanner.py`](scripts/hard_ban_scanner.py)
- 风险门禁参考代码：[`examples/godot/`](examples/godot/)、[`examples/phaser/`](examples/phaser/)、[`examples/unity/`](examples/unity/)

## 全系 17 Skill 与姊妹仓路由

| 领域 | Skill | 领域 | Skill |
|---|---|---|---|
| 战斗结算/护甲/双流 RNG | `game-combat-rules` | 经济/生存/补给/士气 | `game-economy-survival` |
| 战术效用 AI/分组并发 | `game-combat-ai` | 城建/领地/攻防破坏 | `game-building-domain` |
| 回合制打击感与读图层级 | `game-turnbased-vfx` | 任务/叙事/多线危机 | `game-quests-narrative` |
| 策略战棋信息 UI 与面板 | `game-strategy-ui` | 研发流程/模拟/D1-D12 门禁 | `game-dev-process` |
| 纸娃娃/装备槽/武器档次 | `game-gear-paperdoll` | **纯 2D 像素五阶段惯性/步法偏斜总纲** | `game-action-core` |
| 成长/属性/专长/生命曲线 | `game-progression` | **剑与魔法 2D 像素动作/韧性** | `game-action-fantasy` |
| 世界探索/区域定级/扎营 | `game-world-exploration` | **东方武侠弹反/太极振刀** | `game-action-wuxia` |
| **斜俯视魂类 ARPG 动作/负重** | `game-action-iso-arpg` | **修仙御剑剑阵/渡劫神通** | `game-action-xianxia` |
| 通用 UI / 七通道打击感 | 姊妹仓 `game-ui-*` / `game-hit-feel-*` | — | — |

## 施工步骤

1. **查数值归属与既有定案**
   对照 [`references/universal-design-laws.md`](references/universal-design-laws.md) 核清每个数属于「制作人定案 / 规则书 / 竞品参考 / 开发默认」哪一类；改规则书前先搜本作定案，禁止擅自软化或未问询全局缩放。
   完成标准：变动清单标明来源归属，自定值全部标「默认（待确认）」。

2. **清查硬禁止并改写为 `can_do + risk_of`**
   运行 `python scripts/hard_ban_scanner.py <目标目录>` 一次性扫出全部硬禁止与可疑全局乘数。只保留「规则本身 / 物理不可行 / 制作人明文锁定」三类，其余拆为 `can_do()`（硬限制）与 `risk_of()`（几率、资源代价与按钮旁显式文案）。
   完成标准：同类硬禁止零漏网；每项风险代价在 UI 写明威胁来源、概率与扣减量。

3. **校核强弱点克制与反膨胀结构**
   确保强项不靠总封顶削平，且配齐前期可买、侦察可见的克制手段；单个非属性伤害加值来源 `>2` 压至 `2` 并折算降耗（最多省原价一半），不设总和封顶。
   完成标准：跑「有克制 vs 无克制」自动对打，无克制变慢但可赢，有克制显著提速。

4. **核对红线护栏并按路由转交**
   - 敌我共用同一套 AC/成长/反应规则；敌人按区域定级，精英靠等级/专长/装备变强。
   - 界面显示、文本说明、内部计算严格同刻度，零隐藏缩放，玩家可见文本零参考作品名。
   - 失败改变世界状态不直接终结；先做好玩法品质，再批量做美术与提示词。
   完成标准：上述护栏全绿后，按上方 17-Skill 路由表移交对应子系统 Skill 执行落地。
