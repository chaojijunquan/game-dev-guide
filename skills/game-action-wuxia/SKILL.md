---
name: game-action-wuxia
description: >-
  一站式设计、落地并验收 2D 像素东方武侠动作与克制水墨七通道打击感（继承 game-hit-feel-guide 纯软件像素帧缓冲 + OFF vs ON 对比，
  严守防光污染红线：高亮 VFX 屏占比 <= 10%、零全屏白闪与满屏放射线）：2D 像素侠客剪影与顿帧不冻 Verlet 像素衣袂、三兵器形态差异
  （唐横刀 3–6px 细锐冷钢半透弧光/红缨长枪枪花/太极剑低透地面阴阳阵）、1f 瞬发弹反与 0.4s 衰减（12f→6f→3f）+ 连弹泛音（+40 cents）、
  完美格挡慢放与绿冲淡残影（<=2道）、26f 浓墨霸体、看破 Bayer 残影、红光振刀武器脱手旋转插地、一闪 1px 冷白细线+13×13px 朱红篆印与鲤鱼打挺（KipUp）。
  提「2D像素武侠」「拼刀弹反」「太极卸势」「看破识破」「振刀夺刃」「一闪」「克制水墨特效」「防光污染」时触发。西方重武归 game-action-fantasy；修仙飞剑归 game-action-xianxia。
---

# 2D 像素东方武侠动作：侠客剪影、拼刀振刀与克制水墨七通道打击感

90% 的打击感来自关键帧剪影、重量曲线、顿帧微颤、延迟击退与 Verlet 衣袂惯性；本 Skill 原生整合纯软件 2D 像素武侠动作与防光污染七通道水墨打击感（`OFF vs ON` + E1–E8 自检）。

参考文档、模拟脚本与参考逻辑代码：
- 2D 像素剪影、三兵器、帧级博弈、克制七通道参数与 `OFF vs ON` / E1–E8 口径：[`references/deflect-taiji-and-weapon-counter.md`](references/deflect-taiji-and-weapon-counter.md)
- 零依赖快慢刀决斗模拟与顿帧预算审计 CLI：[`scripts/wuxia_parry_duel_sim.py`](scripts/wuxia_parry_duel_sim.py)
- 可复制 `WuxiaDeflectPosture` 逻辑实现（JS 已跑 Node 冒烟，Godot/Unity 接入先空场景验证）：[`examples/godot/wuxia_deflect_posture.gd`](examples/godot/wuxia_deflect_posture.gd) · [`examples/phaser/wuxia-deflect-posture.js`](examples/phaser/wuxia-deflect-posture.js) · [`examples/unity/WuxiaDeflectPosture.cs`](examples/unity/WuxiaDeflectPosture.cs)

## 一站式施工步骤

1. **构建纯软件 2D 像素侠客剪影、五阶段动力链与克制三兵器签章**
   - 低分辨率逻辑帧缓冲整数 `3×–4×` 缩放（`imageSmoothingEnabled = false`），部位三阶明暗 + 1px 外轮廓；全招式遵循 `game-action-core` 五阶段（`P1 准备/变架 → P2 反拉蓄力 → P3 脚-腰-手动力链释放 → P4 不可取消惯性硬直 → P5 恢复`）与足部锁地转向（跑冲踩稳蹬转），5 节点 **Verlet 像素衣袂/枪缨**在顿帧期间按真实时间步进飘动。
   - 三兵器克制刀光（不遮剪影）：**唐横刀**用 **`3–6px` 细锐冷钢/青玉 Bayer 半透弧光（`3–5f`）**、**红缨长枪**用贴尖 `5–6px` 穿刺枪花与红缨、**太极剑**用细弧与**低透明（`0.25–0.35`）地面 Bayer 阴阳阵**；落地沉肩坠肘、拧腰突刺、太极引手、错锋振刀与**鲤鱼打挺受身（KipUp）**剪影。
   - **完成标准**：高亮 VFX 屏占比 `<= 8%–10%`，人物与三兵器 1px 轮廓全程锐利，`P4` 惯性与攻防派生严格受控。

2. **落地 1f 弹反衰减、完美格挡、绿冲、太极卸势、看破与振刀闭环**
   - **`1f` 瞬发弹反 & 完美格挡**：首 `2f` 核心窗触 `0.22×` 短慢放与零硬直反打；常规 `12f` 窗在 `0.4s` 滚动空按内衰减 **`12f → 6f → 3f`**（仅撤回命中当次），连弹顿帧收敛 `2–3f`；气血联动架势回速（**半血 `<=50%` 减半 `0.5×`**）。
   - **克制博弈特效**：命中确认**绿冲（Drive Rush，`+4f`）**与轻连切手**看破（前 `8f`）**最多仅留 **`2` 道淡 Bayer 残影**；**`26f` 浓墨霸体**扛 2 段致敌震跪；**太极卸势**展开低透地面阴阳阵切向偏转 `65°–85°`（自损 `0`、返还 `60%–75%` 反震）。
   - **三角克制与一闪朱印**：闭环 **`白光普攻 > 红光振刀 > 蓝霸体蓄力 > 白光普攻`**，红光振刀令敌方**像素武器脱手旋转插地**；红危接「看破踩剑/踏刃跳踩/踏步跃斩」；一闪处决用 **`15–20%` 温和微压暗 + `5px` 细黑边 + `1px` 冷白细线 + `13×13px` 精致朱红篆印**。
   - **完成标准**：3×3 三角零支配解，精准节拍 vs 乱按连拍弹反率显著分层。

3. **深度整合防光污染七通道水墨金铁打击感（单一 `FeedbackDirector`）**
   - **时间/物理**：拼刀 `2–3f`、卸势 `4f`、看破/振刀/一闪 `8–10f`，真实时间 **1s 滚动 `<= 300ms`（`18f/60f`）**；顿帧后首帧顺向击退 + `55Hz` 活体微颤（碰撞体不动）。
   - **视听/镜头/输入**：**彻底禁用全屏白闪洗屏、满屏放射线与巨字弹幕**（受击闪白仅限受击 `Mask` 轮廓内 `1–2f`、交锋处 `5–6px` 四向金铁点芒 + `3–4` 颗 `1px` 火星、飘字锁 `scale: 1`）；2D 稳重震屏 `maxPx <= 3.5px`（HUD 不动）；金铁泛音连弹 **`+40 cents/次`** + 爆发 `120ms` BGM 闪避至 `35%`；**`120ms / 8f`** 真实时间输入缓冲防吞键。
   - **完成标准**：切场景自动复原 `timeScale`，高频连弹丝滑、洁净不刺眼且零吞键。

4. **执行 CLI 决斗模拟与 `OFF vs ON` / E1–E8 对比验收**
   ```bash
   python scripts/wuxia_parry_duel_sim.py --self-test --format md
   python scripts/wuxia_parry_duel_sim.py --self-test --format json
   ```
   - 对照 `references/deflect-taiji-and-weapon-counter.md` 第 7.2 节逐项核验 `OFF vs ON` 与 E1–E8（AI 封顶 `4.5`，`5.0` 留真人实机确认），脚本退出码必须为 `0`。
