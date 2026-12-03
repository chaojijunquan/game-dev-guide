---
name: game-action-fantasy
description: >-
  剑与魔法 3D 动作战斗与中世纪双手大剑（Zweihänder）全栈指南：开箱整合 60fps 五态骨骼姿态状态机（大剑 Zornhau/Unterhau 斩击、
  11f 垫步/13f 团身翻滚、半剑托剑脊格挡、4f+11f 45° 斜剑偏斜、360° 防御反击与两段贯胸拔剑致命反击）、4.5s 断连回韧、三阶魔武咏唱，
  以及完整七通道 3D 打击感闭环（分级真实时间顿帧、Pitch/Yaw 旋转震屏、Boss 侧光、材质分层音效、120ms 缓冲、池化飘字与 E1–E8 验收）。
  做魂系/怪猎/龙之信条风 3D 动作战斗或排查「招式没重量/木板翻滚/零前摇帧杀/无限真连/吞键/Boss 白闪/3D 震屏晕」时触发。
  东方武侠与修仙动作分别归 game-action-wuxia / game-action-xianxia；需 60fps 自动化视频逐帧取证时可复用 frame_probe.py。
---

# 剑与魔法 3D 动作与双手大剑七通道打击感指南

目标：开箱整合**中世纪双手大剑五态骨骼曲线 + 60fps 帧承诺 + 120ms 真实时间缓冲 + 4.5s 韧性破防 + 七通道 3D 打击感闭环**，做到重兵有势、格挡偏斜分明、零吞键零眩晕。

参考与工具（按需读）：
- 五态骨骼、3D 蒙皮 `.glb`、Capcom 流畅度范式与七通道 E1–E8：[`references/frame-data-poise-and-spellblade.md`](references/frame-data-poise-and-spellblade.md)
- 招式表、五态骨骼与 Capcom 流畅度审计 CLI：[`scripts/action_frame_poise_auditor.py`](scripts/action_frame_poise_auditor.py)
- 五态状态机与七通道事件代码：[`examples/godot/`](examples/godot/)、[`examples/phaser/`](examples/phaser/)、[`examples/unity/`](examples/unity/)

## 施工步骤

1. **落地真 3D 蒙皮管线、Capcom 流畅度范式与大剑五态状态机**
   严禁用 `BoxGeometry`/`CylinderGeometry` 拼凑积木火柴人；加载标准蒙皮 `.glb`（67 骨骨架 + `SkeletonUtils.clone` + `PMREMGenerator`/`ACESFilmicToneMapping`），采用 **C2 五次惯性混合**（禁硬切与线性 `crossFadeTo`，设 `clampWhenFinished=true`）、**`Strike → _Rec` 卸力收势**（禁 `clip_speed > 1.8×`）、**非线性重量曲线（`0.68× → 1.68× → 0.76×`）**、**Root Motion + Focus 四向步**与 **Pommel/Ricasso 二骨 IK** 驱动五态：
   - **大剑攻击与派生**：斜劈 Zornhau（腰胯领先 `3–4f`）→ 逆撩 Unterhau → 横扫 + 过顶霸体砸地；支持相杀上捞斩与角力派生真蓄力斩；`Startup >= 4f`，快慢刀下劈前兆 `>= 3–5f`。
   - **闪避**：`11f` 压重心垫步侧滑（Quickstep，`f3..f13`）与 `13f` 收颚曲膝斜肩团身翻滚（Tucked Roll，`f4..f16`，禁木板直立空翻）。
   - **格挡（Block）**：持续半剑横架（右手握柄 + 左手铁手甲托剑脊 Ricasso），减伤 `85%`、耗耐力、受击双肘缓冲后缩 + 擦火星滑退 `0.45m`、开 `18f` 防反窗。
   - **偏斜（Deflect）**：`4f` 起手 + `11f` 精准 45° 斜剑窗，荡开敌剑令敌旋身露胸失衡，零耐力损耗 + 巨额削韧。
   - **反击（Counter）**：格挡防御反击（蹬地 360° 回旋满月斩 `7f` 顿帧）与偏斜/破防两段式致命反击（半剑贯胸定格 `4f` → 拔剑横甩爆血 `10f` 顿帧）。
   完成标准：五态轮廓与 `_Rec` 卸力清晰；连击硬直带 `×0.85` 衰减或击退脱离，零无限真连与滑冰感。

2. **接通 4.5s 韧性破防与三阶魔武元素连携**
   配置显性挥砍霸体（`×1.5` 抗削韧）与隐性韧性池（断连 `>= 4.5s` 开始回韧，清零触发失衡处决）；接入速咏（`10–14f` 续韧）、标准附魔（`24–32f`）与蓄力大术（`48–72f`），按冰碎/火爆/雷感电/圣净蚀结算魔武反应。
   完成标准：重斩、偏斜与防反均能稳定破韧进处决；速咏可续断连回韧计时。

3. **内聚落地七通道 3D 打击感闭环（活体顿帧与次级物理不冻结）**
   - **时间与活体顿帧**：真实时间分级顿帧（轻 `2–3f` / 格挡 `4f` / 偏斜 `6f` / 蓄力与防反 `7f` / 处决 `10f`），`mixer.timeScale = 0.02` 配 `45–60Hz` 活体微颤且披风弹簧链走 `unscaledDeltaTime` 不冻结；滚动 `1s <= 300ms`，AOE 仅主目标停顿。
   - **视觉与物理**：1–2f 闪白（大 Boss 改边缘侧光提亮，禁全白闪屏；闪光 `<= 3/s`）+ `hand_r` Catmull-Rom 刀光与火花；击退严格在顿帧后首帧释放，格挡滑退 `0.45m`。
   - **镜头、音频与输入 UI**：3D 相机仅 Pitch/Yaw `trauma²` 旋转（禁平移）；分层音效（斩肉/架挡/龙吟/拔剑）+ 压 BGM `35%`；`120ms` 真实时间缓冲（顿帧不冻输入）；池化飘字与减震减闪开关。
   完成标准：五档阶梯分明；重击顿帧按闪避/连招零吞键；切场景 `time_scale` 强制复位。

4. **静态审计与 E1–E8 闭环验收**
   运行 `python scripts/action_frame_poise_auditor.py --self-test` 及 `--input <moveset.json>` 清零 P0 违规；60fps 带声录屏按文档内 E1–E8 表核查（如需自动化抽帧取证可复用 `frame_probe.py`）。
   完成标准：审计 CLI 退出码 `0` 且 E1–E8 无红线项（零吞键、零满屏白闪、顿帧 `<= 300ms/s`）。
