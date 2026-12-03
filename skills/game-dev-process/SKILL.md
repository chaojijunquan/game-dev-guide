---
name: game-dev-process
description: >-
  治理游戏长期迭代的开发流水线、确定性回归质量与全平台试玩评测（深度融合试玩评测评分规则包 v1.2）：
  单版本标准流水线、需求排队与热修插队、先复现再修与回归非零退出码铁律、规则随机与画面随机分流、多分辨率截图验收、两部制现行 GDD 与跨引擎移植包、
  独立快照发布与私有仓库推送；以及方案 A（美术 38% / 玩法 30% / 体验技术 32%）D1–D12（含 D11A/D11B）试玩打分、美术先行闸门、
  Poki/iOS/微信/Steam Demo(S1)/Steam 正式(S2) 过线与 ST1–ST12 验收、AI 主观封顶 4.0 与综合代评封顶 4.5、五段式 P0/P1/P2 报告。
  当用户询问「每版怎么发」「测试假绿/时好时坏」「GDD 跟不上代码」「新需求怎么排」「准备移植引擎」「给游戏做试玩评分/冲 4.5/过 Steam 或 Poki 线」时触发。
  自带 scripts/gamedev_audit.py（rubric 评分报告 + repo-health 退出码与随机流扫描）。各玩法系统设计归对应兄弟 skill。
---

# 游戏开发流水线、工程质量与试玩评测指南（v1.2 · 方案 A）

先定规矩与证据，再改代码与打分。任何版本交付与平台放行都以**可复现脚本、截图实证、非零退出码与客观锚点**为唯一依据。

- 版本流水线、排期、确定性回归与活文档 GDD：[`references/release-pipeline-and-living-gdd.md`](references/release-pipeline-and-living-gdd.md)
- 试玩评测统一标准 v1.2（方案 A / D1–D12 / 全平台过线 / ST1–ST12）：[`references/playtest-rubric-d1-d12.md`](references/playtest-rubric-d1-d12.md)
- 实战决策、踩坑与跨版本待确认冲突范本（243 条）：[`references/field-cases-12-dev-process-quality.md`](references/field-cases-12-dev-process-quality.md)

## 施工步骤

1. **排期定界与活文档先行**
   - 按铁律排队：制作人报 Bug 热修插队 → 明说「马上做」进当前版 → 其余新需求一律排队尾；未问制作人的默认数显式标「默认（待确认）」。
   - 本版规则先写进「第二部：现行规则总册 GDD」（标代码位置与取代旧节），并同步更新跨引擎移植文档与导出数值表。
   - 完成标准：GDD 现行章节、变更索引与本版任务清单落盘，无新旧口径冲突。

2. **先复现再修、随机分流与工程健康扫描**
   - 修 Bug 先补「旧版失败、新版通过」的固定种子回归（换 `5` 粒种子连跑 `5` 次全过）；平衡结论每关跑 `50–110` 局。
   - 严格隔离规则确定性随机流与画面专用随机流（`visualRng`），运行健康度扫描清零吞错与裸随机：
   ```bash
   python scripts/gamedev_audit.py repo-health --root <project_dir> --format md
   ```
   - 完成标准：全量回归通过且任何断言失败必返非零退出码，`repo-health` 退出码 `0`。

3. **多分辨率截图验收与独立快照发版**
   - UI/表现改动实拍多分辨率截图（`1280×720` / `1600×900` / `1920×1080` 等）逐张核查无重叠截断，表现改附改前/改后对比。
   - 从独立快照目录打包（剔除未完模块与 `exports/`），硬断言 `GAME_VERSION` == 包名，推送私有仓库报 commit hash 并发中文发版简报。
   - 完成标准：测过即发出、版本号一致、GDD（含 PDF 中文字体）与数值表齐全、已发版报并自动衔接下一项。

4. **执行试玩评测（方案 A · D1–D12）与平台闸门判定**
   - 立项先过**美术先行闸门**（概念 `A1/A2/A3/A6` 均 `≥4.0` + 负责人批准；实机掉分 `≥0.5` 自动登记 P1「实现掉色」）。
   - 按 L0/L1/L2 分级采样、独立复评（先文字后分数、逐维取低）与一票否决核验，运行脚本产出五段式报告：
   ```bash
   python scripts/gamedev_audit.py rubric --self-test --format md
   python scripts/gamedev_audit.py rubric --input eval.json --platform steam_release --format md --out report.md
   ```
   - 严格执行平台过线：内部 `4.0` / Poki `4.2` / iOS `4.3` / 微信 `4.0–4.2` / Steam Demo `4.2` / Steam 正式 `4.5`（须真人校准与 ST5 5h 证据）。
   - 完成标准：输出含「总览与门槛 → 美术闸门/否决/ST1–ST12 → 发现台账 → 排序 P0/P1/P2 改进清单 → 红线与 Delta」的五段式报告。

## 硬护栏

- **严禁虚高与无证打分**：缺证据记「未测」不给分（必填未测直接 `untested` 阻断）；AI 主观维（`D3/D10/D11A/D11B`）硬封顶 `4.0`，未校准综合代评硬封顶 `4.5`（纯 Bot 理论上限 `4.51`）。
- **严禁测试吞非零退出码**、严禁画面特效消费规则种子、严禁未获逐次人工批准直接执行对外上架/付费/发布操作。
