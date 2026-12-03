---
name: game-action-wuxia
description: >-
  一站式设计、落地并验收 2D 像素东方武侠动作与七通道打击感（继承 game-hit-feel-guide 纯软件像素帧缓冲 + OFF vs ON 对比架构）：
  2D 像素侠客动态剪影与顿帧不冻 Verlet 像素衣袂、三兵器形态差异（唐横刀细长弧光/红缨长枪枪花/太极剑阴阳气环）、1f 瞬发弹反与 0.4s
  衰减（12f→6f→3f）+ 连弹泛音递升（+40 cents）、完美格挡慢放与绿冲青芒残影、26f 浓墨霸体、太极卸势旋转阴阳阵、看破 Bayer 半透残影、
  红光振刀敌方像素武器脱手旋转插地、踏步跃斩与一闪朱印处决、鲤鱼打挺受身（KipUp），以及完整七通道水墨打击感与 E1–E8 验收。
  提「2D像素武侠」「拼刀弹反」「太极卸势」「看破识破」「振刀夺刃」「一闪」「水墨打击感」时触发。西方重武归 game-action-fantasy；修仙飞剑归 game-action-xianxia。
---

# 2D 像素东方武侠动作：侠客剪影、拼刀卸势振刀与七通道水墨打击感

原生整合纯软件 2D 像素武侠动作工艺、冷兵器帧级博弈与完整七通道水墨金铁打击感（`OFF vs ON` 双屏对比 + E1–E8 自检），开箱一站式施工。

参考文档、模拟脚本与参考逻辑代码：
- 2D 像素剪影、三兵器、帧级博弈、七通道参数与 `OFF vs ON` / E1–E8 口径：[`references/deflect-taiji-and-weapon-counter.md`](references/deflect-taiji-and-weapon-counter.md)
- 零依赖快慢刀决斗模拟与顿帧预算审计 CLI：[`scripts/wuxia_parry_duel_sim.py`](scripts/wuxia_parry_duel_sim.py)
- 可复制 `WuxiaDeflectPosture` 逻辑实现（JS 已跑 Node 冒烟，Godot/Unity 接入先空场景验证）：[`examples/godot/wuxia_deflect_posture.gd`](examples/godot/wuxia_deflect_posture.gd) · [`examples/phaser/wuxia-deflect-posture.js`](examples/phaser/wuxia-deflect-posture.js) · [`examples/unity/WuxiaDeflectPosture.cs`](examples/unity/WuxiaDeflectPosture.cs)

## 一站式施工步骤

1. **构建纯软件 2D 像素侠客剪影、Verlet 衣袂与三兵器刀光**
   - 低分辨率逻辑帧缓冲整数 `3×–4×` 缩放（`imageSmoothingEnabled = false`），部位三阶定向明暗 + 单次扫描 1px 外轮廓与高光侧缘；5 节点 **Verlet 像素衣袂/飘带/枪缨**在顿帧期间仍按真实时间步进飘动（活体顿帧）。
   - 区分三兵器像素签章：**唐横刀**（细长增厚新月弧光）、**红缨长枪**（直线穿刺枪花与摇曳红缨）、**太极剑**（圆融黑白阴阳气环）；落地沉肩坠肘、拧腰突刺、太极虚实步、错锋振刀与**鲤鱼打挺受身（KipUp）**关键剪影。
   - **完成标准**：三兵器形态与刀光 1 帧可辨，零模糊亚像素，顿帧期间人定衣动。

2. **落地 1f 弹反衰减、完美格挡、绿冲、太极卸势、看破与振刀闭环**
   - **`1f` 瞬发弹反 & 完美格挡**：首 `2f` 极窄核心窗触发 `0.22×` 短慢放与零硬直反打；常规 `12f` 宽容窗在 `0.4s` 滚动空按内衰减 **`12f → 6f → 3f`**（仅撤回命中当次按键），连续格挡顿帧收敛在 `2–3f`；气血联动架势回速（**半血 `<=50%` 减半 `0.5×`**）。
   - **高阶博弈**：命中确认触发**绿冲（Drive Rush）**拖出 Bayer 青芒残影（`+4f` 帧优）；**`26f` 浓墨霸体**扛 2 段致敌震跪；**太极卸势**展开旋转阴阳像素阵，切向偏转 `65°–85°`（自损 `0`、返还 `60%–75%` 反震）；轻连取消窗派生**看破（前 `8f`）**留 Bayer 4×4 青玉半透残影反斩。
   - **三角克制与终结**：闭环 **`白光普攻 > 红光振刀 > 蓝霸体蓄力 > 白光普攻`**，红光振刀令敌方**像素武器脱手旋转插地**；红危 `22–30f` 前兆接「看破踩剑 / 踏刃跳踩 / 踏步跃斩」；架势满触**一闪朱印处决**（压暗 `35%` + 黑边 + 16 射线集中线 + 朱红像素篆印）。
   - **完成标准**：3×3 三角零支配解，精准节拍 vs 乱按连拍弹反率显著分层。

3. **深度整合七通道水墨金铁打击感（单一 `FeedbackDirector`）**
   - **时间/物理**：拼刀 `2–3f`、卸势 `4f`、看破/振刀/一闪 `8–10f`，真实时间计时且 **1s 滚动 `<= 300ms`（`18f/60f`）**；顿帧后首帧顺向击退 + `55Hz` 活体微颤（碰撞体不动）。
   - **镜头/视听/输入**：2D 平移+微旋 `trauma²` 震屏（HUD 不动）；金铁泛音连弹 **`+40 cents/次`**（封顶 `+240`）+ 爆发 `120ms` BGM 闪避至 `35%`；**`120ms / 8f`** 真实时间输入缓冲防吞键；**WCAG 全屏闪白 `<= 3 次/s`**；池化像素标签与屏边警戒 `hurtEdge` + 减少震屏/闪光开关。
   - **完成标准**：切场景自动复原 `timeScale`，高频连弹丝滑不卡顿且零吞键。

4. **执行 CLI 决斗模拟与 `OFF vs ON` / E1–E8 对比验收**
   ```bash
   python scripts/wuxia_parry_duel_sim.py --self-test --format md
   python scripts/wuxia_parry_duel_sim.py --self-test --format json
   ```
   - 对照 `references/deflect-taiji-and-weapon-counter.md` 第 7.2 节逐项核验 `OFF vs ON` 差异与 E1–E8（AI 封顶 `4.5`，`5.0` 留真人实机确认），脚本退出码必须为 `0`。
