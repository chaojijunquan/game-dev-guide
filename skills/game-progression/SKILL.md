---
name: game-progression
description: >-
  设计或重构角色建角、多成长树（特质/起源专长/天赋/专长/武器流派）、升级向导（BG3 范式）、兼职与进阶职业、
  子职业与满级大招对齐、生命骰与全局缩放守恒、长休换法、坐骑与动物队伍、按部位伤病、特殊种族（如吸血鬼）与形态转化快照。
  用户提「升级卡死」「推荐了却学不了」「专长前置死循环」「生命偏高」「衍体装备被换」「坐骑打不死」「术语分不清」时触发。
  自带零依赖 scripts/upgrade_wizard_validator.py 扫描死锁与转化漂移。战斗结算归 game-combat-rules；
  装备与纸娃娃归 game-gear-paperdoll；补给与养成花钱回收归 game-economy-survival；向导排版归 game-strategy-ui。
---

# 角色构建、多成长树正交架构与升级向导零死锁

交付「术语不撞车、升级全路径零死锁、全局缩放零漏项、形态转化零丢字段」的角色成长系统。

参考、经验与校验脚本：
- 多成长树分层、向导约束与转化快照方法论：[`references/progression-trees-and-wizard.md`](references/progression-trees-and-wizard.md)
- 191 条项目实战经验库（含 TOC 与 grep 词）：[`references/field-cases-07-character-progression.md`](references/field-cases-07-character-progression.md)
- 零依赖升级向导与转化快照校验 CLI：[`scripts/upgrade_wizard_validator.py`](scripts/upgrade_wizard_validator.py)

## 施工步骤

1. **正交化术语与职业/兼职/子职业规则**
   - 明确隔离五层术语并写入手册：建角「特质」/「起源专长」（仅建角）/战棋「天赋」（`2–11` 级）/规则「专长」（偶数级）/「武器训练与流派」（`1–5` 级解招式，`6–10` 级**只给表现不给数值**，流派中段改强被动不堆新招式）。
   - 主职业给熟练、兼职不白给（显式白名单例外）；进阶职业前置满足任一 `1` 级且成长表封顶 `max_level - 1`；满级大招跑 `200` 次模拟对齐期望（彼此偏差 `<= 20%`）。
   - **完成标准**：全局零重复术语、零未进游戏的幽灵子职业。

2. **落地 BG3 范式升级向导并跑脚本清零死锁**
   - 专长前置**只看已学/已熟练，严禁依赖身上穿戴装备**；过滤已学/已熟练项；空选池步骤强制 `allow_skip_when_empty = true`；向导推荐直接调用与 `can_learn` 同源的校验函数并附推荐理由。
   - 运行自动化校验器遍历全部职业/等级/兼职配置：
     ```bash
     python scripts/upgrade_wizard_validator.py --self-test
     python scripts/upgrade_wizard_validator.py --config progression_config.json --format markdown
     ```
   - **完成标准**：校验脚本退出码 `0`（零 `EMPTY_POOL_SOFTLOCK`、`INVALID_RECOMMENDATION`、`CIRCULAR_EQUIP_PREREQ`）。

3. **校准生命骰、全局缩放清单、坐骑与按部位伤病**
   - 生命值 `1` 级满骰 + 体质调整值，后续每级 `50%–100%` 向上取整 + 体质调整值（体质变动全级回溯重算）；输出 `1/7/12` 级基线对照表。
   - 任何全局缩放必须覆盖所有实体（玩家/敌兵/坐骑/动物/召唤物）与写死数值；部位与器官血量按最大生命比例派生（严禁脑/心写死固定低血）；伤病按部位逐条记录；坐骑保持 `100%` 模板生命且赶路/战斗合一槽。
   - **完成标准**：试玩节奏达标（主线完 `7–8` 级、通关 `10–11` 级），满级角色不被固定器官血一击秒杀。

4. **锁死形态转化与模板生成快照（防衍体换装/丢技）**
   - 转化（如吸血鬼衍体）发生瞬间深拷贝整张角色卡快照，仅应用显式白名单差分字段（种族/名称后缀/再生倍率），按现持武器重建基础招式；酒馆与事件 NPC 一律走模板并自检职业/装备/年龄/不兼职。
   - 用 `scripts/upgrade_wizard_validator.py` 校验 `transform_snapshots` 断言转化前 == 转化后 == 存读档后。
   - **完成标准**：零 `TRANSFORM_DRIFT` / `TRANSFORM_MISSING_FIELD`，制作人硬数值零擅自软化。
