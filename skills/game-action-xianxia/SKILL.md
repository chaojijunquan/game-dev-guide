---
name: game-action-xianxia
description: >-
  2D 像素修仙动作战斗与克制防光污染七通道打击感一站式指南（原生整合纯软件像素帧缓冲工艺、36 飞剑大阵、半透法天象地、高频防 PPT 顿帧限流与 OFF vs ON E1–E8 验收）：
  覆盖云海八卦祭坛整数像素渲染、5 节点顿帧不冻 Verlet 仙袂、36 柄 6px 细锐银青剑针 + 2px 淡 Bayer 尾迹与 2–3px 点状接触闪三阵（莲花护体/剑雨齐射/万剑归宗）及五声音阶齐鸣、
  万剑首击 2f/余 35 剑 0f 与 1s<=300ms 顿帧限流、高亮 VFX 屏占比<=10% 且严禁全屏白闪与满屏 16 射线集中线、缩地成寸 3 道金色 Bayer 残影破境界威压、
  翻天印碎盾 + 6 剑追击、太极图与五行八卦阵眼、法天象地本尊前景 + 2.1× Bayer 半透鎏金法相虚影（ditherAlpha 0.48 单细环）劈开 2–3px 细锐紫电劫雷及 40–70Hz 120ms BGM 闪避。
  专治万剑变 PPT、光污染糊屏、频闪伤眼与跨境界死墙。自带 scripts/xianxia_array_hitfeel_budget.py 预算与光污染门禁脚本及三引擎参考代码。
  西方重武像素动作归 game-action-fantasy，东方武侠拼刀归 game-action-wuxia。
---

# 2D 像素修仙动作：36 细锐飞剑、半透法相与防光污染七通道指南

本 Skill 原生整合 2D 像素仙侠动作与 `game-hit-feel-guide` 克制七通道打击感，严守 **高亮 VFX 屏占比 `≤ 10%`、零全屏白闪、1s 顿帧 `≤ 300ms`**，支持一站式施工与 `OFF vs ON` E1–E8 自检。

- 像素工艺、36 剑三阵、防光污染 `OFF/ON` 限流、残影破压、半透法相与 E1–E8 细则：[`references/sword-array-artifacts-and-tribulation.md`](references/sword-array-artifacts-and-tribulation.md)
- 三引擎逻辑参考：[`examples/godot/xianxia_sword_array.gd`](examples/godot/xianxia_sword_array.gd) · [`examples/phaser/xianxia-sword-array.js`](examples/phaser/xianxia-sword-array.js) · [`examples/unity/XianxiaSwordArray.cs`](examples/unity/XianxiaSwordArray.cs)

## 施工步骤

1. **搭纯软件 2D 像素云海祭坛、五阶段剑诀动力链与 Verlet 不冻仙袂**
   - 用整数缩放（`imageSmoothingEnabled=false`）渲染 Bayer 抖动云海、低对比八卦祭坛与 8 玉柱；角色/妖尊用 3 阶定向明暗 + `1px` 外轮廓（`outline`）与 `1–2f` 受击侧光（`rimOutline`）；近身剑诀与掐诀挥斩遵循 `game-action-core` 五阶段（`P1 准备/变架 → P2 反拉蓄力 → P3 脚-腰-手释放 → P4 不可取消惯性硬直 → P5 恢复`）与足部锁地转向（闪避仅避物理、劫雷/剑阵等范围 AOE 照常判定）。
   - 刀光用 `4–10px` 细锐新月（仅领航 `1–2px` 实色高光、中尾部 Bayer 半透不遮剪影，`3–5f`），接触处 `4–7px` 四向细十字星芒（`rays=4`）+ 局部 `4–6` 条 `8–14px` 短切风线；5 节点 Verlet 仙袂在顿帧期间按真实时间继续飘拂。
   - 完成标准：人物与妖尊剪影 100% 清晰，高亮 VFX 屏占比 `≤ 10%`，零全屏白闪与满屏 16 射线。

2. **实现 36 柄细锐飞剑三阵、五声音阶齐鸣与高频防 PPT 限流**
   - 36 剑固定池采用 **`6px` 细锐银青剑针 + `2px` 淡 Bayer 尾迹 + `2–3px` 点状接触闪**，支持三阵切换：莲花护体（挡弹 `0f`）/ 剑雨齐射（`16f` 预警三波俯冲）/ 万剑归宗（螺旋收束终结 `6f`）。
   - **高频限流铁律（`OFF` 反例 vs `ON` 正确对照）**：`ON` 下**仅首剑命中主目标停 `2f`、余 35 剑 `0f`**，1s 累计顿帧 `≤ 300ms`（`18f/60f`）；五声音阶递增剑鸣（`40ms` 节流、并发 `≤12`）替代爆音；每波合批 `1` 组 `5×7px` 小跳字（`150ms` 合并，禁巨字挡脸）；`OFF` 反例仅演示未限流 PPT 卡顿与乱飘字，**同样严禁全屏白闪伤眼**。
   - 完成标准：36 剑齐射稳跑 60fps，`OFF` 与 `ON` 流畅度/听感/画面清爽度差距一眼可辨。

3. **落位缩地 3 残影破压、翻天印追击与 2.1× 半透法天象地斩雷**
   - **跨境界威压**减伤封顶 `75%`；敌击前 `6f` 按闪避触发缩地成寸，析出最多 **3 道金色 Bayer 半透残影**（每道清 `35` 威压、叠「破境心剑」消 `28%` 威压，3 层触发 `8s` 剑心破压）。
   - **翻天印**（`22f` 前摇、`8f` 顿帧碎盾，仅显式破盾迸 `4–6` 颗 `1px` 碎屑）落地触发 **6 柄飞剑二次追击**；太极图（`0.28` 低透阴阳阵反弹弹幕）、破 3 八卦阵眼与五行单灵印并行。
   - **法天象地**：**本尊保持前景清晰 + 身后 `2.1×` Bayer 半透鎏金法相虚影（`ditherAlpha ≈ 0.48`、单细环光轮）** + `5px` 细黑边 + `15–20%` 温和压暗（`bgDimFactor ≈ 0.80`），劈开 **`2–3px` 细锐紫电劫雷**（`10f` 顿帧 + `50–55Hz` 活体微颤 + `40–70Hz` 低频与 **`120ms` BGM 闪避至 `35%`**）。
   - 完成标准：前景本尊与妖尊全程不被法相遮死，跨 2 大境 3 次缩地可击穿威压。

4. **运行预算与光污染门禁 CLI 并完成 E1–E8 实录自检**
   ```bash
   python scripts/xianxia_array_hitfeel_budget.py --self-test --format md
   python scripts/xianxia_array_hitfeel_budget.py --input scenario.json --format json
   ```
   - 录 60fps 带声实录（含 `8f` 缓冲、顿帧后首帧击退、`maxPx ≤ 3.5` 平滑震屏、减震/减闪开关），按手册第 7.2 节逐项打分 E1–E8（AI 封顶 `4.5`，`5.0` 须真人确认）。

## 硬护栏

- 严禁高亮 VFX 屏占比 `> 10%`；严禁全屏白闪（连反例对比屏亦禁用）与满屏 16 射线集中线；严禁 36 剑逐剑顿帧变 PPT 或同帧 36 路爆音；严禁顿帧冻结输入队列/Verlet 仙袂或跨境界强制 `miss`。
- 交付前输出：`xianxia_array_hitfeel_budget.py` 审计表 + `OFF vs ON` 与克制七通道参数表 + E1–E8 自检结论。
