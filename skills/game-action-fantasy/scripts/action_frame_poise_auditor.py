#!/usr/bin/env python3
"""60fps Frame Data, Poise Balance & 3D Hit-Feel Guardrail Auditor for game-action-fantasy.

Statically audits a moveset JSON file to catch:
1. ZERO_STARTUP_HIT (P0): Startup < 4f or delayed downswing telegraph < 3f.
2. INFINITE_TRUE_COMBO (P0): Hitstun >= next startup with no hitstun decay or knockback escape.
3. DPS_POISE_IMBALANCE (P1): Fast low-commitment weapon exceeding heavy poise/sec or extreme DPS outlier.
4. BOSS_FULL_WHITE_FLASH (P0): Large boss using full-white flash instead of rim/side-light, or flashes > 3/s.
5. HITSTOP_BUDGET_OVERFLOW (P0): Single hitstop > 10f (167ms), rolling 1s combo hitstop > 300ms,
   knockback during hitstop, or 3D camera translation shake.

Zero external dependencies (Python 3.9+ stdlib only).
"""

from __future__ import annotations

import argparse
import json
import pathlib
import statistics
import sys
from dataclasses import asdict, dataclass
from typing import Any, Dict, List, Sequence

FPS = 60.0
FRAME_MS = 1000.0 / FPS
MAX_SINGLE_HITSTOP_FRAMES = 10
MAX_HITSTOP_MS_PER_SEC = 300.0
MAX_FLASHES_PER_SEC = 3.0


@dataclass
class AuditFinding:
    code: str
    severity: str  # "P0" | "P1"
    move_id: str
    message: str
    fix: str


def audit_moveset(data: Dict[str, Any]) -> Dict[str, Any]:
    moves: List[Dict[str, Any]] = list(data.get("moves", []))
    moves_by_id = {str(m.get("id", f"move_{i}")): m for i, m in enumerate(moves)}
    findings: List[AuditFinding] = []

    dps_values: List[float] = []
    move_metrics: List[Dict[str, Any]] = []

    for idx, m in enumerate(moves):
        mid = str(m.get("id", f"move_{idx}"))
        startup = int(m.get("startup_frames", 0))
        active = int(m.get("active_frames", 1))
        recovery = int(m.get("recovery_frames", 0))
        cancel_start = int(m.get("cancel_start_frames", recovery))
        hitstun = int(m.get("hitstun_frames", 0))
        damage = float(m.get("damage", 0.0))
        poise_dmg = float(m.get("poise_damage", 0.0))
        hitstop_f = int(m.get("hitstop_frames", 0))
        flash_mode = str(m.get("boss_flash_mode", "rim_light"))
        target_is_large_boss = bool(m.get("target_is_large_boss", False))
        flashes_per_sec = float(m.get("max_flashes_per_sec", 0.0))

        # 1. Zero-startup / fast-slow downswing telegraph check
        if startup < 4:
            findings.append(AuditFinding(
                code="ZERO_STARTUP_HIT",
                severity="P0",
                move_id=mid,
                message=f"startup_frames={startup} (< 4f)，存在零前摇瞬发帧杀风险",
                fix="将起手前摇提高至 >= 4f（轻武器 >= 6f，重武器 >= 16f）",
            ))
        if m.get("is_delayed_attack", False):
            telegraph = int(m.get("downswing_telegraph_frames", 0))
            if telegraph < 3:
                findings.append(AuditFinding(
                    code="ZERO_STARTUP_HIT",
                    severity="P0",
                    move_id=mid,
                    message=f"快慢刀下劈加速前兆仅 {telegraph}f (< 3f)",
                    fix="蓄力可长，但真正下劈加速段须保留 >= 3–5f 清晰前兆与音效提示",
                ))

        # 2. Infinite true-combo stunlock check
        next_id = m.get("chains_into")
        next_startup = None
        if next_id and str(next_id) in moves_by_id:
            next_startup = int(moves_by_id[str(next_id)].get("startup_frames", 999))
        elif "next_startup_frames" in m:
            next_startup = int(m["next_startup_frames"])

        has_decay = bool(m.get("has_hitstun_decay", False))
        knockback_escape = bool(m.get("knockback_escapes_combo", False))
        if next_startup is not None and hitstun >= next_startup and not (has_decay or knockback_escape):
            findings.append(AuditFinding(
                code="INFINITE_TRUE_COMBO",
                severity="P0",
                move_id=mid,
                message=f"hitstun={hitstun}f >= next_startup={next_startup}f 且无硬直递减或击退脱离，构成无限真连死锁",
                fix="开启受击硬直衰减（×0.85/段）或在连段第 3–4 击强制施加顺向击退/翻滚逃生窗",
            ))

        # 3. Compute DPS & Poise/sec metrics
        cycle_frames = max(1, startup + active + min(recovery, cancel_start))
        cycle_sec = cycle_frames / FPS
        dps = damage / cycle_sec
        poise_ps = poise_dmg / cycle_sec
        dps_values.append(dps) if not bool(m.get("is_finisher", False)) else None
        move_metrics.append({
            "id": mid,
            "dps": round(dps, 2),
            "poise_ps": round(poise_ps, 2),
            "cycle_frames": cycle_frames,
            "is_finisher": bool(m.get("is_finisher", False)),
        })

        if startup <= 10 and poise_ps > 45.0:
            findings.append(AuditFinding(
                code="DPS_POISE_IMBALANCE",
                severity="P1",
                move_id=mid,
                message=f"轻快招式（startup={startup}f）削韧速率高达 {poise_ps:.1f}/s (> 45/s)，侵占重武器破韧生态",
                fix="下调轻招单次削韧或延长收招硬直，将高削韧留给大剑/战锤/防御反击",
            ))
        if recovery < 4:
            findings.append(AuditFinding(
                code="DPS_POISE_IMBALANCE",
                severity="P1",
                move_id=mid,
                message=f"recovery_frames={recovery} (< 4f)，缺乏动作承诺与博弈惩罚窗口",
                fix="保证至少 6–10f 收招硬直并用 CancelWindow 衔接连段",
            ))

        # 4. Large boss full-white flash & WCAG 2.3.1 flash cap
        if target_is_large_boss and flash_mode == "full_white":
            findings.append(AuditFinding(
                code="BOSS_FULL_WHITE_FLASH",
                severity="P0",
                move_id=mid,
                message="大体型 Boss 使用整模型全白闪屏（full_white），易导致满屏白闪眩晕",
                fix="改用边缘侧光提亮（rim_light / side_light）并限制 1–2f",
            ))
        if flashes_per_sec > MAX_FLASHES_PER_SEC:
            findings.append(AuditFinding(
                code="BOSS_FULL_WHITE_FLASH",
                severity="P0",
                move_id=mid,
                message=f"闪光频率 {flashes_per_sec:.1f}/s 超过 WCAG 2.3.1 上限（<= 3/s）",
                fix="接入全屏与单目标 1s <= 3 次闪光计数预算，并提供减闪设置开关",
            ))

        # 5. Hitstop single/rolling budget + knockback timing + 3D camera shake check
        if hitstop_f > MAX_SINGLE_HITSTOP_FRAMES:
            findings.append(AuditFinding(
                code="HITSTOP_BUDGET_OVERFLOW",
                severity="P0",
                move_id=mid,
                message=f"单次顿帧 {hitstop_f}f ({hitstop_f * FRAME_MS:.0f}ms) 超过 10f（167ms）上限",
                fix="单次顿帧封顶 10f（处决档），普通重击控制在 6–7f",
            ))
        hits_per_sec = min(10.0, 1.0 / max(0.05, cycle_sec))
        est_hitstop_ms_per_sec = hitstop_f * FRAME_MS * hits_per_sec
        if not bool(m.get("has_hitstop_budget_cap", False)) and est_hitstop_ms_per_sec > MAX_HITSTOP_MS_PER_SEC:
            findings.append(AuditFinding(
                code="HITSTOP_BUDGET_OVERFLOW",
                severity="P0",
                move_id=mid,
                message=f"连续命中估算 1s 累计顿帧 {est_hitstop_ms_per_sec:.0f}ms (> 300ms/s) 且未启用滚动预算封顶",
                fix="接入 1s 累计 <= 300ms 顿帧总预算，AOE 仅主目标停顿",
            ))
        if bool(m.get("knockback_during_hitstop", False)):
            findings.append(AuditFinding(
                code="HITSTOP_BUDGET_OVERFLOW",
                severity="P0",
                move_id=mid,
                message="击退在顿帧期间同步位移，破坏嵌肉再弹飞的重量感",
                fix="将击退严格延迟至顿帧结束后的第一帧释放",
            ))
        if bool(m.get("camera_shake_3d_uses_translation", False)):
            findings.append(AuditFinding(
                code="HITSTOP_BUDGET_OVERFLOW",
                severity="P0",
                move_id=mid,
                message="3D 相机震屏使用了平移偏移，易诱发 3D 眩晕",
                fix="3D 视角仅做 Pitch/Yaw trauma² 平滑旋转震屏，禁止平移",
            ))

    # Cross-move DPS outlier check (neutral spammable moves only; ripostes/finishers are gated)
    if len(dps_values) >= 3:
        med_dps = statistics.median(dps_values)
        if med_dps > 0:
            for mm in move_metrics:
                if not mm["is_finisher"] and mm["dps"] > med_dps * 2.2:
                    findings.append(AuditFinding(
                        code="DPS_POISE_IMBALANCE",
                        severity="P1",
                        move_id=mm["id"],
                        message=f"DPS={mm['dps']} 超过同招式表中位数({med_dps:.1f})的 2.2 倍",
                        fix="核对伤害倍率、前摇与取消帧，确保高伤招式有匹配的时间承诺",
                    ))

    p0_count = sum(1 for f in findings if f.severity == "P0")
    p1_count = sum(1 for f in findings if f.severity == "P1")
    return {
        "status": "PASS" if p0_count == 0 else "FAIL",
        "moves_audited": len(moves),
        "p0_count": p0_count,
        "p1_count": p1_count,
        "metrics": move_metrics,
        "findings": [asdict(f) for f in findings],
    }


def build_compliant_sample() -> Dict[str, Any]:
    return {
        "moves": [
            {
                "id": "straight_sword_r1",
                "startup_frames": 10, "active_frames": 4, "recovery_frames": 14, "cancel_start_frames": 10,
                "damage": 18, "poise_damage": 8, "hitstun_frames": 12, "next_startup_frames": 10,
                "has_hitstun_decay": True, "hitstop_frames": 2, "has_hitstop_budget_cap": True,
                "target_is_large_boss": True, "boss_flash_mode": "rim_light", "max_flashes_per_sec": 2.0,
            },
            {
                "id": "warhammer_r2",
                "startup_frames": 38, "active_frames": 8, "recovery_frames": 38, "cancel_start_frames": 28,
                "damage": 58, "poise_damage": 48, "hitstun_frames": 24, "knockback_escapes_combo": True,
                "is_delayed_attack": True, "downswing_telegraph_frames": 5,
                "hitstop_frames": 7, "has_hitstop_budget_cap": True,
                "target_is_large_boss": True, "boss_flash_mode": "rim_light", "max_flashes_per_sec": 1.0,
            },
            {
                "id": "greatsword_r1",
                "startup_frames": 16, "active_frames": 5, "recovery_frames": 22, "cancel_start_frames": 16,
                "damage": 30, "poise_damage": 16, "hitstun_frames": 16, "next_startup_frames": 16,
                "has_hitstun_decay": True, "hitstop_frames": 4, "has_hitstop_budget_cap": True,
                "target_is_large_boss": True, "boss_flash_mode": "rim_light", "max_flashes_per_sec": 1.5,
            },
            {
                "id": "buckler_parry_riposte",
                "is_finisher": True,
                "startup_frames": 12, "active_frames": 5, "recovery_frames": 24, "cancel_start_frames": 20,
                "damage": 75, "poise_damage": 35, "hitstun_frames": 30, "knockback_escapes_combo": True,
                "hitstop_frames": 10, "has_hitstop_budget_cap": True,
                "target_is_large_boss": True, "boss_flash_mode": "rim_light", "max_flashes_per_sec": 1.0,
            },
        ]
    }


def build_defective_sample() -> Dict[str, Any]:
    return {
        "moves": [
            {
                "id": "instant_jab",
                "startup_frames": 2, "active_frames": 3, "recovery_frames": 3, "cancel_start_frames": 2,
                "damage": 35, "poise_damage": 20, "hitstun_frames": 14, "next_startup_frames": 8,
                "has_hitstun_decay": False, "knockback_escapes_combo": False,
                "hitstop_frames": 6, "has_hitstop_budget_cap": False,
                "target_is_large_boss": True, "boss_flash_mode": "full_white", "max_flashes_per_sec": 6.0,
                "knockback_during_hitstop": True, "camera_shake_3d_uses_translation": True,
            },
            {
                "id": "unfair_delayed_slam",
                "startup_frames": 28, "active_frames": 6, "recovery_frames": 20, "cancel_start_frames": 16,
                "is_delayed_attack": True, "downswing_telegraph_frames": 1,
                "damage": 40, "poise_damage": 30, "hitstun_frames": 10,
                "hitstop_frames": 14, "has_hitstop_budget_cap": True,
            },
        ]
    }


def run_self_test() -> Dict[str, Any]:
    ok_res = audit_moveset(build_compliant_sample())
    bad_res = audit_moveset(build_defective_sample())
    bad_codes = {f["code"] for f in bad_res["findings"]}
    expected_codes = {
        "ZERO_STARTUP_HIT",
        "INFINITE_TRUE_COMBO",
        "DPS_POISE_IMBALANCE",
        "BOSS_FULL_WHITE_FLASH",
        "HITSTOP_BUDGET_OVERFLOW",
    }
    passed = (
        ok_res["status"] == "PASS"
        and len(ok_res["findings"]) == 0
        and expected_codes.issubset(bad_codes)
    )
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
            f"# action_frame_poise_auditor 自测报告（{report['self_test']}）\n\n"
            f"- 合规招式表检出问题：**{report['compliant_findings']}**（期望 `0`）\n"
            f"- 缺陷招式表检出问题：**{report['defective_findings']}**\n"
            f"- 已命中缺陷码：`{', '.join(report['defective_codes_detected'])}`\n"
        )
    lines = [
        f"# 剑与魔法动作招式表审计报告（{report['status']}）",
        "",
        f"- 审计招式数：**{report['moves_audited']}** · P0 违规：**{report['p0_count']}** · P1 告警：**{report['p1_count']}**",
        "",
    ]
    if not report["findings"]:
        lines.append("全部招式通过 60fps 帧承诺、韧性平衡与 3D 七通道打击感护栏检查。")
        return "\n".join(lines) + "\n"
    lines.extend([
        "| 级别 | 违规码 | 招式 | 现象 | 修复建议 |",
        "|---|---|---|---|---|",
    ])
    for f in report["findings"]:
        lines.append(f"| **{f['severity']}** | `{f['code']}` | `{f['move_id']}` | {f['message']} | {f['fix']} |")
    return "\n".join(lines) + "\n"


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Audit 60fps action-fantasy moveset JSON for zero-startup hits, infinite true combos, poise/DPS outliers, and 3D hit-feel violations."
    )
    parser.add_argument("--input", help="Path to moveset JSON file.")
    parser.add_argument("--format", choices=("md", "markdown", "json"), default="md", help="Output format.")
    parser.add_argument("--out", help="Optional output file path.")
    parser.add_argument("--self-test", action="store_true", help="Run built-in compliant + defective moveset self-test.")
    args = parser.parse_args(argv)

    if args.self_test:
        report = run_self_test()
        exit_code = 0 if report["self_test"] == "PASS" else 1
        output = (
            json.dumps(report, ensure_ascii=False, indent=2) + "\n"
            if args.format == "json"
            else render_markdown(report, is_self_test=True)
        )
    else:
        if not args.input:
            parser.error("Provide --input <moveset.json> or pass --self-test.")
        in_path = pathlib.Path(args.input)
        if not in_path.exists():
            print(f"Error: input file not found: {in_path}", file=sys.stderr)
            return 2
        data = json.loads(in_path.read_text(encoding="utf-8-sig"))
        report = audit_moveset(data)
        exit_code = 0 if report["status"] == "PASS" else 1
        output = (
            json.dumps(report, ensure_ascii=False, indent=2) + "\n"
            if args.format == "json"
            else render_markdown(report, is_self_test=False)
        )

    if args.out:
        out_path = pathlib.Path(args.out)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(output, encoding="utf-8", newline="\n")
    else:
        sys.stdout.write(output)
    return exit_code


if __name__ == "__main__":
    raise SystemExit(main())
