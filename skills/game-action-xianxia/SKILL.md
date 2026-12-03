---
name: game-action-xianxia
description: >-
  原生整合修仙动作编排与高频防崩七通道打击感（含骨骼关键帧规范、状态机落地与 E1–E8 实录自检，一站式施工无需跳转外部指南）：
  覆盖掐诀剑指/宽袖飘带/缩地折身/法相蓄力骨骼关键帧、近身剑诀与离手御剑双模态、1→36 柄 InstancedMesh/MultiMesh 飞剑三阵
  （两仪护体/诛仙剑雨/锁妖绞杀）、本命法宝（番天印/太极图）词条联动、地面八卦阵眼、五行生克、跨境界威压场（6f 完美闪避留金色残影破威压）、
  九重天劫斩雷与法天象地巨神缩放（2.6–3.0×），以及万剑首击 2f/余剑 0f、1s<=300ms 顿帧、五声音阶剑鸣、WCAG<=3/s 紫金侧光、
  3D 仅 Pitch/Yaw 震屏与法相 40–70Hz 压 BGM 35%。专治万剑变 PPT、天劫白屏、跨境界死墙与法相失重。
  自带 scripts/xianxia_array_hitfeel_budget.py 预算审计与 Godot/Phaser/Unity 参考代码。西方剑与魔法归 game-action-fantasy，武侠拼刀归 game-action-wuxia。
---

# 修仙动作战斗：骨骼身法、御剑阵列与原生七通道打击感指南

本 Skill 原生整合修仙骨骼姿态编排、36 剑/法宝/渡劫攻防系统与高频防崩七通道打击感，可直接一站式完成施工与 E1–E8 自检。

- 骨骼关键帧、36 剑轨道、法宝五行、威压法相、七通道与 E1–E8 细则：[`references/sword-array-artifacts-and-tribulation.md`](references/sword-array-artifacts-and-tribulation.md)
- 三引擎参考实现：[`examples/godot/xianxia_sword_array.gd`](examples/godot/xianxia_sword_array.gd) · [`examples/phaser/xianxia-sword-array.js`](examples/phaser/xianxia-sword-array.js) · [`examples/unity/XianxiaSwordArray.cs`](examples/unity/XianxiaSwordArray.cs)

## 施工步骤

1. **落地修仙骨骼关键帧与双模态 36 剑阵列**
   - 编排四大姿态关键帧：**掐诀剑指**（`f0–f4` 合诀 → `f5–f8` 脊柱反弓并指引阵、`12f` 复移）、**宽袖飘带**（滞后躯干 `3–5f` 二段惯性跟随）、**缩地成寸**（`2f` 塌腰 → `6f` 完美窗折身留 `1.2s` 静态金色菲涅尔残影）、**法相挥斩**（大开大合 `1.35×` 慢前摇）。
   - 用单批次 `InstancedMesh`/`MultiMesh` 驱动 `1→36` 剑三阵切换（两仪护体挡弹 / 诛仙剑雨 `16f` 落点预警三波俯冲 / 锁妖绞杀螺旋破罡），按 `3` 组交错扫掠碰撞；近身剑诀命中回灵且收招前 `6f` 可无缝取消切阵。
   - 完成标准：36 剑单 Draw Call 稳跑 60fps，宽袖无穿模，目标死亡后在途飞剑立即改道或归鞘。

2. **接入本命法宝、八卦阵眼与五行异常反应**
   - 番天印（`22f` 前摇破罡 `8f` 顿帧）、太极图（`6f` 瞬展反弹弹幕）与词条联动（镇岳重压/剑随印落/阴阳倒转/五灵归元）与剑阵解耦并行。
   - 地面八卦贴花不遮红圈预警，破 3 处阵眼触发 `4.5s` Boss 反噬虚弱；单目标仅持 1 枚主导五行灵印，按相生/相克触发燎原/锁灵/断脉/蒸爆/熔甲。
   - 完成标准：法宝与剑阵可并发无无限刷新死循环，五行反应声画一眼可辨。

3. **实现跨境界威压破局、九重天劫与法天象地**
   - 跨境界威压减伤封顶 `75%`；`6f` 完美闪避留金色残影吸火反斩、清 `35` 点威压并叠「破境心剑」（最多 `3` 层每层消 `28%` 威压，满 3 层触发 `8s` 剑心破压）。
   - 九重天劫采用地面 `45f` 卦纹预警 + 紫金边缘辉光 + 天空压暗 `20%`，终重需御剑逆天斩雷；**法天象地**缩放 `2.6–3.0×`、相机臂长拉远 `2.4×`（FOV `+6°`）、前摇 `1.35×`、巨掌 `8–10f` 顿帧。
   - 完成标准：跨 2 大境靠 3 次完美闪避可击穿威压；法天象地视角不穿墙不晕镜。

4. **内置七通道高频防崩限流与 E1–E8 闭环自检**
   - 统一 `FeedbackDirector` 调度七通道：**万剑归宗仅首剑命中主目标停 `2f`、其余 35 剑 `0f`**，1s 累计顿帧 `≤300ms`（真实时间恢复，`time_scale ≥ 0.02`）；全屏闪光硬限 WCAG `≤3 次/s`；五声音阶剑鸣 `40ms` 节流（并发 `≤12`）；法相/番天印配 `40–70Hz` 低频与 BGM 瞬压 `35%`；3D 仅 Pitch/Yaw `trauma²` 旋转震屏禁平移；顿帧后首帧再击退；`120ms` 真实时间缓冲；粒子池 `≤240`、伤害数字池 `≤48`（`150ms` 合并）。
   ```bash
   python scripts/xianxia_array_hitfeel_budget.py --self-test --format md
   python scripts/xianxia_array_hitfeel_budget.py --input scenario.json --format json
   ```
   - 完成标准：预算脚本退出码 `0`，并对照参考手册第 7.2 节逐项核验 60fps 带声录屏 E1–E8（AI 封顶 `4.5`，`5.0` 须真人确认）。

## 硬护栏

- 严禁 36 剑逐剑顿帧或同帧叠播 36 路爆炸音；严禁天劫每道雷全屏白闪（超 `≤3 次/s`）；严禁 3D 平移震屏或顿帧冻结输入队列；严禁跨境界强制 `miss`。
- 交付前输出：`xianxia_array_hitfeel_budget.py` 审计表 + 骨骼关键帧与七通道实测参数表 + E1–E8 自检打分与改前/改后对比。
