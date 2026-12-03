---
name: game-action-fantasy
description: >-
  剑与魔法 3D 动作战斗系统设计、落地与审计指南：60fps 三段帧承诺（Startup/Active/Recovery/Cancel）、13f 翻滚无敌帧、
  隐性/显性韧性与 4.5s 断连回韧、小圆盾弹反（6f+12f）与防御反击处决、三阶咏唱与魔武元素附魔连携，深度衔接 game-hit-feel-brief/add/eval。
  做魂系/怪猎/龙之信条风 3D 动作战斗或排查「招式没重量/零前摇帧杀/无限真连/吞键/Boss 满屏白闪/3D 震屏晕」时触发。
  通用七通道导演落地看 game-hit-feel-add，60fps 录屏打分看 game-hit-feel-eval，东方武侠与修仙动作分别归 game-action-wuxia / game-action-xianxia。
---

# 剑与魔法 3D 动作战斗指南

目标：用**60fps 帧承诺 + 120ms 真实时间输入缓冲 + 4.5s 韧性破防 + 魔武附魔连携 + 3D 旋转震屏护栏**，打造有重量、可博弈、零吞键的奇幻动作战斗。

参考与工具（按需读）：
- 60fps 帧表、韧性数学、魔武连携与七通道配方：[`references/frame-data-poise-and-spellblade.md`](references/frame-data-poise-and-spellblade.md)
- 招式表与打击感静态审计 CLI：[`scripts/action_frame_poise_auditor.py`](scripts/action_frame_poise_auditor.py)
- 状态机参考代码：[`examples/godot/`](examples/godot/)、[`examples/phaser/`](examples/phaser/)、[`examples/unity/`](examples/unity/)

## 施工步骤

1. **定招式帧表与 120ms 真实时间缓冲**
   按 [`references/frame-data-poise-and-spellblade.md`](references/frame-data-poise-and-spellblade.md) 配置匕首/直剑/大剑/战锤/长弓/法杖的 `Startup / Active / Recovery / CancelWindow`，接入 `ActionCombatFSM`；翻滚设为第 `4f` 起效的 `13f` 无敌帧；输入队列全程走 `unscaledDeltaTime`（`120ms` 缓冲），顿帧绝不冻输入。
   完成标准：任意招式 `Startup >= 4f`，快慢刀下劈加速前兆 `>= 3–5f`，顿帧内按翻滚/连击不吞键。

2. **落地韧性破防、盾反与防御反击闭环**
   接入显性挥砍霸体与隐性韧性池（断连 `>= 4.5s` 开始回韧，清空触发失衡处决）；小圆盾弹反设 `6f` 前摇 + `12f` 有效帧；举盾成功 `18f` 内按重击触发高削韧防御反击；连续受击加硬直递减（`×0.85`）或击退脱离，杜绝无限真连。
   完成标准：重武器与防反能稳定破韧处决，轻武器无法无限硬直锁死精英怪。

3. **接入三阶咏唱与魔武元素附魔连携**
   实现速咏（`10–14f`，可续韧防 4.5s 回韧）、标准咏唱（`24–32f`，武器附魔）与蓄力大术（`48–72f`）；按冰碎、火爆、雷感电、圣净蚀表结算附魔与武器连携。
   完成标准：法术与近战形成「附魔/续韧 → 破韧 → 处决/大术」闭环，非两套孤立系统。

4. **对接 `game-hit-feel-*` 七通道护栏并跑 CLI 审计**
   - 统一经 `FeedbackDirector.hit(tier, event)` 触发：轻剑 `2f` / 重锤 `7f` / 弹反处决 `10f` 顿帧，击退严格在顿帧结束后首帧启动。
   - 3D 相机只做 Pitch/Yaw `trauma²` 旋转震屏（禁平移防晕）；大体型 Boss 改边缘侧光提亮禁全白闪屏；滚动 `1s` 累计顿帧 `<= 300ms`、闪光 `<= 3/s`。
   - 运行 `python scripts/action_frame_poise_auditor.py --self-test` 与 `--input <moveset.json>`；改完录 60fps 视频交 `game-hit-feel-eval` 评 E1–E8。
   完成标准：审计 CLI 退出码 `0` 且 0 项 P0 违规；60fps 录屏确认无吞键、无满屏白闪、轻重处决三档分明。

## 动作战斗硬护栏速查

```markdown
- 帧承诺与前兆：Startup >= 4f；快慢刀下劈前兆 >= 3–5f；翻滚 i-frames = f4..f16 (13f)
- 韧性与防反：断连 4.5s 回韧；小圆盾弹反 6f 前摇 + 12f 有效；防反窗 18f；连击硬直防死锁
- 3D 打击感：轻 2f / 重 7f / 处决 10f；1s 顿帧 <=300ms；闪光 <=3/s；3D 只转 Pitch/Yaw；Boss 侧光提亮
- 审计命令：`python scripts/action_frame_poise_auditor.py --input moveset.json --format md`
```
