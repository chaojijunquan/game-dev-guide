---
name: game-action-xianxia
description: >-
  2D 像素修仙动作战斗与高频七通道打击感一站式指南（原生整合像素关键帧工艺、御剑大阵、法天象地、高频防 PPT 顿帧限流与 OFF vs ON E1–E8 验收）：
  覆盖纯软件像素帧缓冲与云海八卦祭坛、Verlet 5 节点顿帧不冻像素仙袂、36 柄像素飞剑三阵（莲花护体/剑雨齐射/万剑归宗）与五声音阶齐鸣、
  万剑首击 2f/余 35 剑 0f 与 1s<=300ms 顿帧限流、背景压暗 45% + 紫金侧光严守 WCAG<=3 闪/s、缩地成寸 3 道金色 Bayer 残影破境界威压、
  翻天印像素巨印碎盾 + 6 剑追击、太极图与五行八卦阵眼、法天象地 2.6× 像素法相斩开九霄天劫雷柱及 40–70Hz 低频 120ms BGM 自动闪避。
  专治万剑变 PPT、天劫全屏白闪、36 路爆音、跨境界死墙与法相失重。自带 scripts/xianxia_array_hitfeel_budget.py 预算审计与三引擎参考代码。
  西方重武像素动作归 game-action-fantasy，东方武侠拼刀归 game-action-wuxia。
---

# 2D 像素修仙动作：御剑大阵、法天象地与高频限流七通道指南

本 Skill 原生整合 2D 像素仙侠动作动画与 `game-hit-feel-guide` 七通道打击感，专治高频多段变 PPT、白屏闪瞎与法相失重，支持一站式施工与 `OFF vs ON` E1–E8 自检。

- 像素渲染工艺、36 剑三阵、OFF/ON 顿帧限流、残影破压、法相斩雷与七通道/E1–E8 细则：[`references/sword-array-artifacts-and-tribulation.md`](references/sword-array-artifacts-and-tribulation.md)
- 三引擎逻辑参考：[`examples/godot/xianxia_sword_array.gd`](examples/godot/xianxia_sword_array.gd) · [`examples/phaser/xianxia-sword-array.js`](examples/phaser/xianxia-sword-array.js) · [`examples/unity/XianxiaSwordArray.cs`](examples/unity/XianxiaSwordArray.cs)

## 施工步骤

1. **搭纯软件 2D 像素云海祭坛、动态剪影与 Verlet 不冻仙袂**
   - 用整数缩放（`imageSmoothingEnabled=false`，`3×–4×`）渲染 3 层 Bayer 抖动云海、斜视八卦祭坛与 8 根灵火玉柱；角色/妖尊采用 3 阶定向像素明暗 + 1px 外轮廓（`outline`）与大怪边缘侧光（`rimOutline`）。
   - 编排掐诀剑指（`8f` 脱手引阵）、近身剑诀三连（增厚新月像素刀光 + 收招前 `6f` 取消窗）及 **5 节点 Verlet 像素宽袖/飘带**（顿帧期间吃真实时间继续飘拂防僵硬）。
   - 完成标准：像素锐利零发糊，大怪受击无整只死白，顿帧时仙袂仍自然飘荡。

2. **实现 36 柄像素飞剑三阵型、五声音阶齐鸣与高频防 PPT 限流**
   - 固定 36 剑对象池支持三阵切换：**莲花护体阵**（双环反旋挡弹 `0f`）、**剑雨齐射阵**（`16f` 地面预警三波俯冲）、**万剑归宗阵**（螺旋收束破罡终结 `6f`）；按 `3` 组交错扫掠防穿墙。
   - **高频限流铁律（内置 `OFF` 错误示范 vs `ON` 正确实现对照）**：`ON` 下**仅首剑命中主目标停 `2f`、其余 35 剑 `0f`**，严守 `1s` 累计顿帧 `≤ 300ms`（`18f/60f`）；用**五声音阶递增剑鸣**（`40ms` 节流、并发 `≤12`）替代 36 路爆炸音；伤害数字池 `≤48`（`150ms` 合并）、粒子池 `≤240`。
   - 完成标准：36 剑齐射稳跑 60fps，`OFF` 与 `ON` 流畅度/听感/可读性差异一眼可辨。

3. **落位缩地 3 道金色残影破威压、翻天印追击与法天象地斩雷**
   - **跨境界威压**减伤封顶 `75%`；敌击前 `6f` 按闪避触发缩地成寸，析出最多 **3 道金色 Bayer 4×4 残影**（清 `35` 威压 + 叠「破境心剑」每层消 `28%` 威压，3 层触发 `8s` 剑心破压）。
   - **翻天印**（`22f` 前摇、`8f` 重顿帧碎盾）落地触发 **6 柄飞剑自动二次追击**；太极图（`6f` 反弹弹幕）、破 3 八卦阵眼与五行单灵印生克并行协作。
   - **法天象地**：弹出 `8–10px` 电影黑边、背景 `dimBg` **压暗 45%**，显化 **`2.6×` 金甲像素法相**（`1.35×` 慢前摇）斩裂九霄灭世天劫雷柱（`10f` 顿帧 + `50–55Hz` 活体微颤 + 16 射线集中线 + `40–70Hz` 低频与 **`120ms` BGM 闪避至 35%**）。
   - 完成标准：跨 2 大境 3 次缩地可破威压；天劫与法相全程满足 WCAG 全屏闪光 `≤ 3 次/s`。

4. **运行预算审计 CLI 并完成 E1–E8 实录闭环自检**
   ```bash
   python scripts/xianxia_array_hitfeel_budget.py --self-test --format md
   python scripts/xianxia_array_hitfeel_budget.py --input scenario.json --format json
   ```
   - 录 60fps 带声实录（含 `8f` 真实时间缓冲、顿帧后首帧击退、2D `trauma²` 只动相机、减震/减闪开关），对照手册第 7.2 节逐项打分 E1–E8（AI 封顶 `4.5`，`5.0` 须真人确认）。

## 硬护栏

- 严禁 36 剑逐剑触发顿帧变 PPT 或同帧叠播 36 路爆音；严禁天劫每道雷全屏白闪（超 WCAG `≤3 次/s`）；严禁顿帧冻结输入队列或 Verlet 飘带；严禁像素画布开启模糊抗锯齿或跨境界强制 `miss`。
- 交付前输出：`xianxia_array_hitfeel_budget.py` 审计表 + `OFF vs ON` 对比与七通道参数表 + E1–E8 自检结论。
