---
name: game-economy-survival
description: >-
  设计或调优生存经营与佣兵团经济循环：仅主角免薪与全员口粮/草料每日总账、防规则叠加放大、保质期 FIFO 与季节腐坏、
  库存平方根弹性定价、防套利硬护栏（卖价<=买价90%、关系系数1/1000、雇人拆装10%回收、合成/拆解零印钞环）、
  后期金币回收池（设施升级/每日维护/星辉粉/训练/酒馆分档）与低现金（<100金）赊账防软锁。用户提「钱花不完」「口粮掉太快」
  「商店能套利」「草料不够」「后期太简单」「破产卡死」时触发。自带 scripts/economy_arbitrage_check.py 与三引擎
  EconomyLedger 参考代码。大地图赶路夜袭归 game-world-exploration；领地建造归 game-building-domain；装备本体归 game-gear-paperdoll。
---

# 生存补给、防套利约束与 60 天经济循环

交付「零漏网消耗、零无风险套利环、后期有花钱去处、低现金赊账不死局」的可模拟经济系统。

参考、脚本与三引擎参考代码：
- 水龙头/回收池、防套利约束与模拟方法论：[`references/faucets-sinks-and-anti-arbitrage.md`](references/faucets-sinks-and-anti-arbitrage.md)
- 99 条项目实战经验库（含 TOC 与 grep 词）：[`references/field-cases-09-survival-economy.md`](references/field-cases-09-survival-economy.md)
- 零依赖套利环扫描 + 60 天现金流模拟 CLI：[`scripts/economy_arbitrage_check.py`](scripts/economy_arbitrage_check.py)
- 可复制 `EconomyLedger` 参考实现（按官方 API 编写，JS 已跑 Node 逻辑实测，Godot/Unity 接入请先空场景验证）：[`examples/godot/economy_ledger.gd`](examples/godot/economy_ledger.gd) · [`examples/phaser/economy-ledger.js`](examples/phaser/economy-ledger.js) · [`examples/unity/EconomyLedger.cs`](examples/unity/EconomyLedger.cs)

## 施工步骤

1. **建立单一 `EconomyLedger` 每日消耗总账（防特例漏压力与叠加放大）**
   - 仅主角免日薪，其余全员（含衍体、不死者、动物）均计入日常消耗；雇员每升 `1` 级日薪 `+10%`，合同报酬随人数缩放（`12` 人约为 `3` 人的 `2.3×`）。
   - 实测单日总消耗并写回归断言（口粮 `~1.2` 份/人/天，扎营餐计入当日不双重扣；草料按牲口/人数/总重计）；口粮严格 FIFO 消耗并按季节（春/秋 `1%`、夏 `2%`、冬 `0.5%`，室内/冷库减半）腐坏；断粮/断草/欠费必须在顶栏常驻标红并可悬停看惩罚。
   - **完成标准**：5 人/12 人单日消耗断言通过，无任何未登记理由的免消耗特例。

2. **落地四条防套利硬约束与跑商运力匹配**
   - 关系定价系数收口至 `1/1000` 并强制硬上限 **`sell_price <= 0.90 × buy_price`**；库存弹性按平方根夹紧 `[0.55, 1.90]`；高档佣兵初始装备打标按 **`10%`** 回收防扒装刷钱；任意合成/拆解满足 `sell(outputs) <= buy(inputs) + craft_fee`。
   - 合约单批重量 `<=` 开局马车运力；回购每店限 `12` 件（未离店原价/离店售价）；治疗扣寿命且营地禁放药毒/延寿法术。
   - **完成标准**：运行套利扫描零违规。

3. **铺设后期回收池与低现金赊账缓冲**
   - 并行铺设大额一次性回收（6 类营地设施升至 Ⅲ 级、`+3` 星辉粉、训练洗点）与每日底部维护费（设施按级 + `+1/+2/+3` 附魔每日 `1/3/8` 金）；酒馆提供 5–7 人招募与三档住宿增益；平均 `10` 级后普通战仍维持 `6%–11%` 战损。
   - 资金 `< 100` 金时当日刚性支出转入 `debt_balance` 赊账缓冲，资金回升 `> 100` 金每日自动偿还至保留 `100` 金，杜绝一次团灭锁死战役。
   - **完成标准**：模拟机器人覆盖全部花钱渠道，通关余额可控且前期无硬破产死局。

4. **改数值前必跑 60 天模拟并附改前/改后曲线**
   ```bash
   python scripts/economy_arbitrage_check.py --self-test
   python scripts/economy_arbitrage_check.py --config economy.json --days 60 --format markdown
   ```
   - **完成标准**：脚本退出码 `0`（0 套利环 + 静默不接单破产天数与 60 天接单现金曲线双指标健康）。
