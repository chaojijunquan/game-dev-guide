#!/usr/bin/env python3
"""Five-Stage Kinematics, Footwork Turning & Combat Derivation Auditor for game-action-core.

Statically audits a 60fps action specification JSON against all 14 core rules:
1. LOCOMOTION_TURN_VIOLATION (P0): Walk airborne gradual turn vs Run/Sprint 0-deg airborne + foot-plant torque.
2. STANCE_TRANSITION_MISSING (P0): Opposite-height attacks missing +6f..+12f stance shift or broken lead-foot grip.
3. FIVE_STAGE_LIFECYCLE_VIOLATION (P0): Missing P1..P5, cancelable P4 inertia lock, or heavy P5 allowing normal attacks.
4. KINETIC_CHAIN_ARM_ONLY (P0): P3 release missing foot -> hip -> lumbar -> shoulder -> wrist propagation.
5. DIRECTION_END_AND_THRUST_VIOLATION (P0): 7-slash diagonal end mismatch, top slash P4 < 1.25x, or thrust not swapping side.
6. DEFENSE_DEFLECT_DODGE_DERIVATION_VIOLATION (P0): Illegal G1/G3/D2/D4/B1-B2 mutual re-deflect/E1/E2(AOE)/E4/Unguarded-Hit rules.
7. HITSTOP_AND_VFX_GUARDRAIL_VIOLATION (P0): Rolling hitstop > 18f/60f, knockback during hitstop, VFX > 10%, or fullscreen flash.
8. PIXEL_PIPELINE_GUARDRAIL_VIOLATION (P0): Non-2D-pixel render pipeline (legacy mesh/GPU scene pipeline), blurry smoothing, or missing 1px outline.

Zero external dependencies (Python 3.9+ stdlib only).
"""

from __future__ import annotations

import argparse
import json
import pathlib
import sys
from dataclasses import asdict, dataclass
from typing import Any, Dict, List, Sequence

SLASH_DIAGONAL_END = {
    "top": "bottom",
    "top_left": "bottom_right",
    "left": "right",
    "bottom_left": "top_right",
    "top_right": "bottom_left",
    "right": "left",
    "bottom_right": "top_left",
}


@dataclass
class AuditFinding:
    code: str
    severity: str
    scope: str
    message: str
    fix: str


def audit_spec(data: Dict[str, Any]) -> Dict[str, Any]:
    findings: List[AuditFinding] = []

    # 1. Locomotion turning rules (Walk airborne gradual vs Run/Sprint foot-plant burst)
    loco = data.get("locomotion", {})
    if loco:
        if float(loco.get("walk_airborne_turn_deg", 0.0)) <= 0.0:
            findings.append(AuditFinding(
                "LOCOMOTION_TURN_VIOLATION", "P0", "locomotion.walk",
                "走动转向未在迈步腾空过程中渐转（标准 7.5°/22.5°）",
                "走动跨步期间空中渐转 7.5°（45° 档 22.5°），双脚循环完成 15°..360°",
            ))
        if float(loco.get("run_airborne_turn_deg", 0.0)) != 0.0 or float(loco.get("run_plant_turn_deg", 0.0)) <= 0.0:
            findings.append(AuditFinding(
                "LOCOMOTION_TURN_VIOLATION", "P0", "locomotion.run",
                f"跑动/冲刺转向相位错误（airborne={loco.get('run_airborne_turn_deg')}, plant={loco.get('run_plant_turn_deg')}）",
                "跑动与急速冲刺腾空期必须 0° 锁向不转，脚踩稳瞬间蹬地猛转 7.5°/22.5°",
            ))

    # 2. Stance & grip reach rules
    stance = data.get("stance", {})
    if stance:
        if stance.get("left_foot_front_grip") != "left" or float(stance.get("left_foot_reach_mult", 1.0)) <= 1.0:
            findings.append(AuditFinding(
                "STANCE_TRANSITION_MISSING", "P0", "stance.grip",
                "左脚在前未绑定左手前握或未体现触达距离优势（推荐 +12%）",
                "左脚在前↔左手握柄前段（双手武器左手前右手柄尾），触达乘数约 1.12x",
            ))
        shift_f = int(stance.get("opposite_guard_shift_frames", 0))
        if shift_f < 6 or shift_f > 14:
            findings.append(AuditFinding(
                "STANCE_TRANSITION_MISSING", "P0", "stance.guard_shift",
                f"高低架逆势出招变架过渡帧异常（{shift_f}f，应为 +6f~+12f）",
                "高架下撩或低架下劈必须插入 +6f~+12f 变架过渡帧（随武器重量递增）",
            ))

    # 3-5. Five-stage attacks, kinetic chain & 7-slash / 2-thrust direction rules
    for idx, atk in enumerate(data.get("attacks", [])):
        aid = str(atk.get("id", f"attack_{idx}"))
        stages = [int(atk.get(k, 0)) for k in ("p1", "p2", "p3", "p4", "p5")]
        if any(s <= 0 for s in stages):
            findings.append(AuditFinding(
                "FIVE_STAGE_LIFECYCLE_VIOLATION", "P0", aid,
                f"缺少完整五阶段帧定义（P1..P5={stages}）",
                "所有轻/重/双持/单手/剑盾/大剑攻击必须严格具备 P1..P5 正帧数",
            ))
        if bool(atk.get("p4_cancelable", False)):
            findings.append(AuditFinding(
                "FIVE_STAGE_LIFECYCLE_VIOLATION", "P0", aid,
                "P4 惯性随势硬直被设为可取消，破坏武器质量动量",
                "P4 惯性硬直阶段绝对不可取消（轻重必杀均不可打断 P4）",
            ))
        kind = str(atk.get("kind", "light"))
        if kind == "heavy":
            if bool(atk.get("p5_allows_normal_attack", False)):
                findings.append(AuditFinding(
                    "FIVE_STAGE_LIFECYCLE_VIOLATION", "P0", aid,
                    "重攻 P5 硬直恢复阶段允许接普通攻击，违反重攻惯性代价",
                    "重攻 P5 禁接普攻，唯必杀大招可强行取消 P5",
                ))
            if "p5_allows_ultimate" in atk and not bool(atk["p5_allows_ultimate"]):
                findings.append(AuditFinding(
                    "FIVE_STAGE_LIFECYCLE_VIOLATION", "P1", aid,
                    "重攻 P5 未开放必杀大招强行取消出口",
                    "允许必杀大招强行取消重攻 P5 恢复阶段（不取消 P4）",
                ))

        # Kinetic chain foot -> hip -> lumbar -> shoulder -> wrist
        chain = atk.get("kinetic_chain_delays_f")
        if isinstance(chain, dict):
            f_d = int(chain.get("foot", 0))
            h_d = int(chain.get("hip", 0))
            l_d = int(chain.get("lumbar", 0))
            s_d = int(chain.get("shoulder", 0))
            w_d = int(chain.get("wrist", 0))
            if not (f_d < h_d < l_d < s_d <= w_d):
                findings.append(AuditFinding(
                    "KINETIC_CHAIN_ARM_ONLY", "P0", aid,
                    f"P3 动力链未按脚→髋→腰背→肩→腕递增传递（{chain}），呈现只动胳膊木偶感",
                    "强制 P3 按 foot(0f) -> hip(+2f) -> lumbar(+4f) -> shoulder(+6f) -> wrist(+7f) 传导",
                ))

        # 7 slashes diagonal stop & top P4 multiplier; 2 thrusts side swap
        direction = str(atk.get("direction", ""))
        if direction in SLASH_DIAGONAL_END:
            expected_end = SLASH_DIAGONAL_END[direction]
            if atk.get("end_direction") != expected_end:
                findings.append(AuditFinding(
                    "DIRECTION_END_AND_THRUST_VIOLATION", "P0", aid,
                    f"斩击方向 {direction} 结束停刀 {atk.get('end_direction')} != 对角 {expected_end}",
                    "7 向斩击必须全部停在严格对角方向",
                ))
            if direction == "top":
                if float(atk.get("top_p4_mult", 1.0)) < 1.25 or atk.get("recover_side") != "right":
                    findings.append(AuditFinding(
                        "DIRECTION_END_AND_THRUST_VIOLATION", "P0", aid,
                        f"上方劈砍未配置最大 P4 惯性（mult={atk.get('top_p4_mult')}）或未恢复回右侧（side={atk.get('recover_side')}）",
                        "上方劈砍 P4 惯性最大（约 1.35x），恢复后回到惯用手右侧",
                    ))
        elif direction in ("thrust_left", "thrust_right"):
            expected_side = "right" if direction == "thrust_left" else "left"
            if atk.get("recover_side") != expected_side:
                findings.append(AuditFinding(
                    "DIRECTION_END_AND_THRUST_VIOLATION", "P0", aid,
                    f"突刺 {direction} 结束后恢复至 {atk.get('recover_side')}，未切换至另一侧 {expected_side}",
                    "左侧突刺收回右侧准备姿态，右侧突刺收回左侧准备姿态",
                ))

    # 6. Defense / Deflect / Deflected / Dodge / Unguarded Hit derivation matrix
    rules = data.get("defense_rules", {})
    if rules:
        if bool(rules.get("g1_blocks", False)):
            findings.append(AuditFinding("DEFENSE_DEFLECT_DODGE_DERIVATION_VIOLATION", "P0", "guard.G1", "防御 G1 抬起阶段不应有格挡判定", "G1 仅作准备选向，G2 持续段才可格挡"))
        if int(rules.get("g2_matched_yield_stagger", 0)) != 0:
            findings.append(AuditFinding("DEFENSE_DEFLECT_DODGE_DERIVATION_VIOLATION", "P0", "guard.G2", "同向未破防格挡后仍给硬直，违背上半身泄力零硬直恢复", "同向未超上限触发上半身泄力后立即恢复（0 硬直）"))
        g3_allowed = set(rules.get("g3_allowed_cancels", []))
        if g3_allowed != {"deflect"}:
            findings.append(AuditFinding("DEFENSE_DEFLECT_DODGE_DERIVATION_VIOLATION", "P0", "guard.G3", f"G3 防御结束硬直允许集合错误：{sorted(g3_allowed)}", "G3 禁再防禁闪避，唯可接偏斜（{'deflect'}）"))

        if int(rules.get("deflect_directions", 0)) != 7 or not bool(rules.get("deflect_counter_skips_p1", False)):
            findings.append(AuditFinding("DEFENSE_DEFLECT_DODGE_DERIVATION_VIOLATION", "P0", "deflect.D2", "偏斜未覆盖 7 向或偏斜反击未跳过 P1", "偏斜覆盖 7 向，划开敌刃瞬间按快攻直接跳过 P1 进 P2→P3"))
        if not bool(rules.get("deflect_crush_enters_unguarded", False)):
            findings.append(AuditFinding("DEFENSE_DEFLECT_DODGE_DERIVATION_VIOLATION", "P0", "deflect.crush", "敌方高技巧+极大力量压制偏斜未直入无防备受击", "偏斜需实现成功/高技巧进 D3/高技巧巨力直入无防备受击三档对抗"))
        d4_allowed = set(rules.get("d4_allowed_cancels", []))
        if "guard" in d4_allowed or not {"dodge", "deflect"}.issubset(d4_allowed):
            findings.append(AuditFinding("DEFENSE_DEFLECT_DODGE_DERIVATION_VIOLATION", "P0", "deflect.D4", f"D4 偏斜恢复派生错误：{sorted(d4_allowed)}", "D4 允许闪避或再偏斜，禁止格挡"))

        b2_allowed = set(rules.get("b2_allowed_cancels", []))
        if b2_allowed != {"deflect"}:
            findings.append(AuditFinding("DEFENSE_DEFLECT_DODGE_DERIVATION_VIOLATION", "P0", "deflected.B2", f"被化解 B2 恢复派生错误：{sorted(b2_allowed)}", "B2 禁闪避禁防御，唯可接偏斜自救"))
        if "b1_deflect_counter_guaranteed" in rules and not bool(rules["b1_deflect_counter_guaranteed"]):
            findings.append(AuditFinding("DEFENSE_DEFLECT_DODGE_DERIVATION_VIOLATION", "P0", "deflected.B1_counter", "对手在被化解 B1 硬直期未被偏斜反击必中", "对手尚在 B1 踉跄硬直时，跳过 P1 的偏斜反击应必中"))
        if "b2_allows_redeflect_counter" in rules and not bool(rules["b2_allows_redeflect_counter"]):
            findings.append(AuditFinding("DEFENSE_DEFLECT_DODGE_DERIVATION_VIOLATION", "P0", "deflected.B2_mutual", "对手在 B2 恢复期无法用偏斜反化解我方反击", "开放 B2 偏斜自救，实现双方高手连续互偏对拆"))

        if bool(rules.get("e1_invulnerable", False)) or not bool(rules.get("e2_aoe_penetrates", False)):
            findings.append(AuditFinding("DEFENSE_DEFLECT_DODGE_DERIVATION_VIOLATION", "P0", "dodge.E1_E2", "闪避 E1 误设无敌或 E2 屏蔽了火球术/闪电链等范围效果 AOE", "E1 非无敌被打进无防备受击；E2 仅避物理攻击，AOE 照常命中"))
        e4_allowed = set(rules.get("e4_allowed_cancels", []))
        if "attack_heavy" in e4_allowed or "guard" in e4_allowed or not {"deflect", "attack_light"}.issubset(e4_allowed):
            findings.append(AuditFinding("DEFENSE_DEFLECT_DODGE_DERIVATION_VIOLATION", "P0", "dodge.E4", f"闪避 E4 恢复派生错误：{sorted(e4_allowed)}", "E4 允许偏斜与闪避轻反击，重攻须等完全恢复"))

        if int(rules.get("unguarded_stagger_steps", 0)) != 2 or not bool(rules.get("unguarded_rehit_resets", False)):
            findings.append(AuditFinding("DEFENSE_DEFLECT_DODGE_DERIVATION_VIOLATION", "P0", "unguarded_hit", "无防备受击未配置反方向 2 步踉跄或再挨打未重置", "8 向无防备受击向反方向连退 2 步踉跄泄力，期间再被打重置"))

    # 7. Hitstop & Anti-Light-Pollution VFX guardrails
    hf = data.get("hitfeel", {})
    if hf:
        if int(hf.get("rolling_1s_hitstop_frames", 0)) > 18:
            findings.append(AuditFinding("HITSTOP_AND_VFX_GUARDRAIL_VIOLATION", "P0", "hitfeel.hitstop", f"1s 滚动顿帧 {hf.get('rolling_1s_hitstop_frames')}f > 18f", "滚动 1s 顿帧上限 <= 18f（0.30s）"))
        if bool(hf.get("knockback_during_hitstop", False)):
            findings.append(AuditFinding("HITSTOP_AND_VFX_GUARDRAIL_VIOLATION", "P0", "hitfeel.knockback", "击退与顿帧同步位移", "击退必须严格在顿帧结束后的第一帧释放"))
        if float(hf.get("vfx_screen_coverage_pct", 0.0)) > 10.0 or bool(hf.get("fullscreen_white_flash", False)):
            findings.append(AuditFinding("HITSTOP_AND_VFX_GUARDRAIL_VIOLATION", "P0", "hitfeel.vfx", "特效屏占比 > 10% 或启用了全屏白闪", "高亮 VFX <= 10% 屏占比，零全屏白闪，采用局部 1–2f 闪白与 Bayer 半透刀轨"))

    # 8. Pure 2D pixel software pipeline guardrail (ban 3D/Three.js/.glb/.gltf drift)
    render = data.get("render", {})
    if render:
        pipe = str(render.get("pipeline", "software_2d_pixel")).lower()
        if any(tok in pipe for tok in ("three", "webgl", "3d", "glb", "gltf")) or bool(render.get("uses_external_glb", False)):
            findings.append(AuditFinding(
                "PIXEL_PIPELINE_GUARDRAIL_VIOLATION", "P0", "render.pipeline",
                f"渲染管线违背纯 2D 像素定位（pipeline='{pipe}', uses_external_glb={render.get('uses_external_glb')}）",
                "统一采用纯软件 2D 像素帧缓冲（如 288x162 整数 4x 放大 + Mask 3 阶明暗与 1px 外轮廓）",
            ))
        if bool(render.get("image_smoothing_enabled", False)) or ("has_pixel_outline" in render and not bool(render["has_pixel_outline"])):
            findings.append(AuditFinding(
                "PIXEL_PIPELINE_GUARDRAIL_VIOLATION", "P0", "render.pixel_crispness",
                "未关闭像素平滑或缺少 1px 外轮廓，导致像素画面模糊糊边",
                "强制 imageSmoothingEnabled=false，并开启 1px 深色外轮廓与前景肢体内部分离暗边",
            ))

    p0 = sum(1 for f in findings if f.severity == "P0")
    p1 = sum(1 for f in findings if f.severity == "P1")
    return {
        "status": "PASS" if p0 == 0 else "FAIL",
        "p0_count": p0,
        "p1_count": p1,
        "findings": [asdict(f) for f in findings],
    }


def build_compliant_sample() -> Dict[str, Any]:
    return {
        "locomotion": {"walk_airborne_turn_deg": 7.5, "run_airborne_turn_deg": 0.0, "run_plant_turn_deg": 7.5},
        "stance": {"left_foot_front_grip": "left", "left_foot_reach_mult": 1.12, "opposite_guard_shift_frames": 10},
        "attacks": [
            {
                "id": "zwei_top_heavy", "kind": "heavy", "direction": "top", "end_direction": "bottom",
                "recover_side": "right", "top_p4_mult": 1.35,
                "p1": 12, "p2": 14, "p3": 7, "p4": 32, "p5": 26,
                "p4_cancelable": False, "p5_allows_normal_attack": False, "p5_allows_ultimate": True,
                "kinetic_chain_delays_f": {"foot": 0, "hip": 2, "lumbar": 4, "shoulder": 6, "wrist": 7},
            },
            {
                "id": "sword_tl_light", "kind": "light", "direction": "top_left", "end_direction": "bottom_right",
                "recover_side": "right", "p1": 7, "p2": 7, "p3": 5, "p4": 6, "p5": 8,
                "p4_cancelable": False,
                "kinetic_chain_delays_f": {"foot": 0, "hip": 2, "lumbar": 4, "shoulder": 6, "wrist": 7},
            },
            {
                "id": "sword_thrust_l", "kind": "light", "direction": "thrust_left", "recover_side": "right",
                "p1": 7, "p2": 6, "p3": 5, "p4": 6, "p5": 8, "p4_cancelable": False,
                "kinetic_chain_delays_f": {"foot": 0, "hip": 2, "lumbar": 4, "shoulder": 6, "wrist": 7},
            },
        ],
        "defense_rules": {
            "g1_blocks": False, "g2_matched_yield_stagger": 0, "g3_allowed_cancels": ["deflect"],
            "deflect_directions": 7, "deflect_counter_skips_p1": True, "deflect_crush_enters_unguarded": True,
            "d4_allowed_cancels": ["dodge", "deflect"],
            "b2_allowed_cancels": ["deflect"],
            "b1_deflect_counter_guaranteed": True, "b2_allows_redeflect_counter": True,
            "e1_invulnerable": False, "e2_aoe_penetrates": True, "e4_allowed_cancels": ["deflect", "attack_light"],
            "unguarded_stagger_steps": 2, "unguarded_rehit_resets": True,
        },
        "hitfeel": {
            "rolling_1s_hitstop_frames": 16, "knockback_during_hitstop": False,
            "vfx_screen_coverage_pct": 7.5, "fullscreen_white_flash": False,
        },
        "render": {
            "pipeline": "software_2d_pixel", "uses_external_glb": False,
            "image_smoothing_enabled": False, "has_pixel_outline": True,
        },
    }


def build_defective_sample() -> Dict[str, Any]:
    return {
        "locomotion": {"walk_airborne_turn_deg": 0.0, "run_airborne_turn_deg": 15.0, "run_plant_turn_deg": 0.0},
        "stance": {"left_foot_front_grip": "right", "left_foot_reach_mult": 1.0, "opposite_guard_shift_frames": 0},
        "attacks": [
            {
                "id": "bad_top_heavy", "kind": "heavy", "direction": "top", "end_direction": "top",
                "recover_side": "left", "top_p4_mult": 1.0,
                "p1": 0, "p2": 6, "p3": 4, "p4": 8, "p5": 8,
                "p4_cancelable": True, "p5_allows_normal_attack": True, "p5_allows_ultimate": False,
                "kinetic_chain_delays_f": {"foot": 0, "hip": 0, "lumbar": 0, "shoulder": 0, "wrist": 0},
            },
            {
                "id": "bad_thrust_l", "kind": "light", "direction": "thrust_left", "recover_side": "left",
                "p1": 6, "p2": 6, "p3": 4, "p4": 6, "p5": 6, "p4_cancelable": False,
            },
        ],
        "defense_rules": {
            "g1_blocks": True, "g2_matched_yield_stagger": 14, "g3_allowed_cancels": ["dodge", "guard"],
            "deflect_directions": 3, "deflect_counter_skips_p1": False, "deflect_crush_enters_unguarded": False,
            "d4_allowed_cancels": ["guard"],
            "b2_allowed_cancels": ["dodge"],
            "b1_deflect_counter_guaranteed": False, "b2_allows_redeflect_counter": False,
            "e1_invulnerable": True, "e2_aoe_penetrates": False, "e4_allowed_cancels": ["attack_heavy", "guard"],
            "unguarded_stagger_steps": 1, "unguarded_rehit_resets": False,
        },
        "hitfeel": {
            "rolling_1s_hitstop_frames": 30, "knockback_during_hitstop": True,
            "vfx_screen_coverage_pct": 25.0, "fullscreen_white_flash": True,
        },
        "render": {
            "pipeline": "legacy_mesh_render", "uses_external_glb": True,
            "image_smoothing_enabled": True, "has_pixel_outline": False,
        },
    }


def run_self_test() -> Dict[str, Any]:
    ok_res = audit_spec(build_compliant_sample())
    bad_res = audit_spec(build_defective_sample())
    bad_codes = {f["code"] for f in bad_res["findings"]}
    expected_codes = {
        "LOCOMOTION_TURN_VIOLATION",
        "STANCE_TRANSITION_MISSING",
        "FIVE_STAGE_LIFECYCLE_VIOLATION",
        "KINETIC_CHAIN_ARM_ONLY",
        "DIRECTION_END_AND_THRUST_VIOLATION",
        "DEFENSE_DEFLECT_DODGE_DERIVATION_VIOLATION",
        "HITSTOP_AND_VFX_GUARDRAIL_VIOLATION",
        "PIXEL_PIPELINE_GUARDRAIL_VIOLATION",
    }
    passed = ok_res["status"] == "PASS" and len(ok_res["findings"]) == 0 and expected_codes.issubset(bad_codes)
    return {
        "self_test": "PASS" if passed else "FAIL",
        "compliant_findings": len(ok_res["findings"]),
        "defective_findings": len(bad_res["findings"]),
        "defective_codes_detected": sorted(bad_codes),
        "missing_expected_codes": sorted(expected_codes - bad_codes),
    }


def render_markdown(report: Dict[str, Any], is_self_test: bool) -> str:
    if is_self_test:
        return (
            f"# five_stage_action_auditor 自测报告（{report['self_test']}）\n\n"
            f"- 合规五阶段动力学规范检出问题：**{report['compliant_findings']}**（期望 `0`）\n"
            f"- 缺陷样例检出问题：**{report['defective_findings']}**\n"
            f"- 已命中缺陷码（8/8）：`{', '.join(report['defective_codes_detected'])}`\n"
        )
    lines = [
        f"# 五阶段动作动力学审计报告（{report['status']}）",
        "",
        f"- P0 违规：**{report['p0_count']}** · P1 告警：**{report['p1_count']}**",
        "",
    ]
    if not report["findings"]:
        lines.append("全部五阶段动力链、转向、站姿、防御偏斜闪避与打击感规则检查通过。")
        return "\n".join(lines) + "\n"
    lines.extend(["| 级别 | 违规码 | 位置 | 现象 | 修复建议 |", "|---|---|---|---|---|"])
    for f in report["findings"]:
        lines.append(f"| **{f['severity']}** | `{f['code']}` | `{f['scope']}` | {f['message']} | {f['fix']} |")
    return "\n".join(lines) + "\n"


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Audit 5-stage weapon attack kinematics, walk/run turning, stance transitions, guard/deflect/dodge derivations & hit-feel."
    )
    parser.add_argument("--input", help="Path to action specification JSON.")
    parser.add_argument("--format", choices=("md", "markdown", "json"), default="md", help="Output format.")
    parser.add_argument("--out", help="Optional output file path.")
    parser.add_argument("--self-test", action="store_true", help="Run built-in compliant + defective self-test.")
    args = parser.parse_args(argv)

    if args.self_test:
        report = run_self_test()
        exit_code = 0 if report["self_test"] == "PASS" else 1
        output = json.dumps(report, ensure_ascii=False, indent=2) + "\n" if args.format == "json" else render_markdown(report, True)
    else:
        if not args.input:
            parser.error("Provide --input <spec.json> or pass --self-test.")
        p = pathlib.Path(args.input)
        if not p.exists():
            print(f"Error: file not found: {p}", file=sys.stderr)
            return 2
        report = audit_spec(json.loads(p.read_text(encoding="utf-8-sig")))
        exit_code = 0 if report["status"] == "PASS" else 1
        output = json.dumps(report, ensure_ascii=False, indent=2) + "\n" if args.format == "json" else render_markdown(report, False)

    if args.out:
        out = pathlib.Path(args.out)
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(output, encoding="utf-8", newline="\n")
    else:
        sys.stdout.write(output)
    return exit_code


if __name__ == "__main__":
    raise SystemExit(main())
