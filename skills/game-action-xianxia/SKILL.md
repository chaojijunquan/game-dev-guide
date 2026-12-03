---
name: game-action-xianxia
description: >-
  设计与实现修仙动作战斗系统并深度衔接 game-hit-feel-brief/add/eval 高频打击感护栏：近身剑诀与离手御剑双模态、1→36 柄 InstancedMesh/MultiMesh
  飞剑三形态（两仪护体阵/诛仙剑雨阵/锁妖绞杀阵）、主动本命法宝（番天印破罡/太极图反制）与词条联动、地面八卦阵纹与破阵眼、五行灵力异常生克、
  跨境界威压场（完美闪避留金色残影分身越级破威压）、九重天劫渡劫斩雷与法天象地巨神镜头缩放（2.6–3.0×）。
  专治万剑归宗掉帧卡顿、高频顿帧变 PPT、天劫白屏闪瞎、跨境界纯数值墙无解与法相失重问题。
  自带 scripts/xianxia_array_hitfeel_budget.py 预算审计脚本与 Godot/Phaser/Unity 三引擎参考代码。
  通用七通道接入与 60fps 录屏 E1–E8 评分委托 game-hit-feel-add/eval；西方剑与魔法动作归 game-action-fantasy，武侠拼刀归 game-action-wuxia。
---

# 修仙动作战斗：御剑阵列、法宝渡劫与高频打击感指南

在保证 36 剑齐射、本命法宝、九重天劫与法天象地高燃表现的同时，用硬限流守住 60fps 流畅度与 WCAG 安全红线。

- 轨道状态机、法宝词条、五行生克、威压公式与法相参数：[`references/sword-array-artifacts-and-tribulation.md`](references/sword-array-artifacts-and-tribulation.md)
- 三引擎参考实现：[`examples/godot/xianxia_sword_array.gd`](examples/godot/xianxia_sword_array.gd) · [`examples/phaser/xianxia-sword-array.js`](examples/phaser/xianxia-sword-array.js) · [`examples/unity/XianxiaSwordArray.cs`](examples/unity/XianxiaSwordArray.cs)

## 施工步骤

1. **构建双模态御剑与 1→36 柄 InstancedMesh 飞剑三阵**
   - 近身剑诀（手执主剑攒剑意）与离手御剑（掐诀 `8f` 脱手控阵、本体自由走位）无缝切换。
   - 用单批次 `InstancedMesh`/`MultiMesh` 驱动最多 `36` 剑并实现三形态切换：**两仪护体阵**（双环反旋挡弹）、**诛仙剑雨阵**（升空 `16f` 落点预警→三波俯冲）、**锁妖绞杀阵**（螺旋收束破罡）；按 `3` 组交错扫掠碰撞防穿模与掉帧。
   - 完成标准：36 剑同屏单 Draw Call 稳跑 60fps，目标死亡后在途飞剑立即改道或归鞘无抽搐。

2. **接入主动本命法宝、八卦阵眼与五行异常反应**
   - 接入番天印（`22f` 前摇砸地破罡 `8f` 顿帧）、太极图（`6f` 展开反弹弹幕）及词条联动（镇岳重压/剑随印落/阴阳倒转）。
   - 地面八卦阵纹放贴花层不遮红圈，破 3 处阵眼触发 Boss 灵力反噬虚弱；单目标仅存 1 枚主导五行灵印，按相生/相克触发燎原/锁灵/断脉/蒸爆/熔甲。
   - 完成标准：法宝与剑阵可并行施放且无无限刷新循环，五行反应视觉/音效可一眼分辨。

3. **落位跨境界威压破局、九重天劫与法天象地**
   - 跨境界威压减伤封顶 `75%`；敌击命中前 `6f` 完美闪避留 `1.2s` 金色残影分身并清 `35` 点威压、叠「破境心剑」（最多 `3` 层每层消 `28%` 威压，满 `3` 层触发 `8s` 剑心破压）。
   - 九重天劫采用地面 `45f` 卦纹预警 + 紫金边缘辉光 + 天空压暗，终重需御剑逆天斩雷破柱；**法天象地**将法相缩放至 `2.6–3.0×`、3D 相机拉远 `2.4×`（只转 Pitch/Yaw 禁平移）、招式前摇 `1.35×`、巨掌配 `40–70Hz` 低频与 BGM 瞬压 `35%`。
   - 完成标准：跨 2 大境靠 3 次完美闪避可有效击穿威压；法天象地视角不穿墙不晕镜。

4. **接入高频防崩七通道护栏并跑预算审计**
   - **万剑归宗仅首剑命中主目标停 `2f`，其余 35 剑 `0f`**；1s 累计顿帧 `≤300ms`；五声音阶递增剑鸣加 `40ms` 节流替代噪杂爆炸；全屏闪光硬限 `≤3 次/s`；伤害数字池 `≤48`（`150ms` 合并）、粒子池 `≤240`、`120ms` 真实时间输入缓冲。
   ```bash
   python scripts/xianxia_array_hitfeel_budget.py --self-test --format md
   python scripts/xianxia_array_hitfeel_budget.py --input scenario.json --format json
   ```
   - 完成标准：脚本退出码 `0`，再录 60fps 带声实录交 `game-hit-feel-eval` 复核 E1–E8。

## 硬护栏

- 严禁 36 剑逐剑触发顿帧或同帧叠播 36 路爆炸音；严禁天劫每道雷全屏纯白闪烁（违反 WCAG `≤3 次/s`）；严禁跨境界强制 `miss` 剥夺操作破局。
- 交付前输出：`xianxia_array_hitfeel_budget.py` 审计表 + 三阵/法宝/渡劫/法相实录参数表 + `game-hit-feel-eval` 前后对比。
