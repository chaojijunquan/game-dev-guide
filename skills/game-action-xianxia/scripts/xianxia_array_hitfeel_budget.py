#!/usr/bin/env python3
"""Xianxia 36-sword array, artifact & 9-tier tribulation hit-feel budget auditor.

Zero external dependencies (Python 3 standard library only).
Simulates concurrent 36-sword volley + signature artifact suppression (Fantian Seal)
+ 9-tier Heavenly Tribulation thunder + Avatar Giant Form (Fa Tian Xiang Di) and audits:
  1. 1s sliding-window cumulative hitstop <= 300ms (18f @ 60fps).
  2. 1s sliding-window fullscreen flash count <= 3 (WCAG 2.3.1).
  3. Object pool caps (instanced swords <= 36, particles <= 240, dmg numbers <= 48,
     concurrent audio voices <= 12 with pentatonic pitch ladder).
  4. Cross-realm oppression field & perfect-dodge golden-afterimage defiance curve.
"""

from __future__ import annotations

import argparse
from collections import deque
import json
from pathlib import Path
import sys
from typing import Any

FRAME_MS = 1000.0 / 60.0
PENTATONIC_RATIOS = (1.0, 9.0 / 8.0, 5.0 / 4.0, 3.0 / 2.0, 5.0 / 3.0, 2.0)

DEFAULT_LIMITS = {
    "max_hitstop_ms_per_sec": 300.0,
    "max_flashes_per_sec": 3,
    "max_instanced_swords": 36,
    "max_particles": 240,
    "max_damage_numbers": 48,
    "max_audio_voices": 12,
    "max_oppression_dr": 0.75,
    "min_3stack_damage_ratio_at_2realm": 0.85,
}


def compute_oppression_curve(
    realm_delta: float,
    dr_per_realm: float = 0.22,
    max_dr: float = 0.75,
    defiance_cancel_per_stack: float = 0.28,
    crit_bonus_at_3stack: float = 1.25,
) -> dict[str, Any]:
    raw_dr = min(max_dr, max(0.0, realm_delta * dr_per_realm))
    stages = []
    for stacks in range(0, 4):
        eff_dr = max(0.0, raw_dr * (1.0 - min(1.0, stacks * defiance_cancel_per_stack)))
        base_mult = 1.0 - eff_dr
        final_mult = base_mult * (crit_bonus_at_3stack if stacks >= 3 else 1.0)
        stages.append({
            "perfect_dodge_stacks": stacks,
            "afterimages_spawned": stacks,
            "oppression_cleared": min(100, stacks * 35),
            "effective_damage_reduction": round(eff_dr, 4),
            "damage_multiplier": round(final_mult, 4),
            "shatter_triggered": stacks >= 3,
        })
    return {
        "realm_delta": realm_delta,
        "raw_damage_reduction": round(raw_dr, 4),
        "stages": stages,
    }


def _generate_timeline(cfg: dict[str, Any]) -> list[dict[str, Any]]:
    """Build deterministic concurrent combat events over a 4.0s stress window."""
    events: list[dict[str, Any]] = []
    sword_count = int(cfg.get("sword_count", 36))
    first_sword_only = bool(cfg.get("first_sword_only_hitstop", True))
    per_sword_hitstop_f = int(cfg.get("sword_hitstop_frames", 2))
    sword_particles = int(cfg.get("particles_per_sword", 4))
    coalesce_dmg_ms = int(cfg.get("damage_number_coalesce_ms", 150))
    audio_throttle_ms = int(cfg.get("audio_throttle_ms", 40))

    # 1. 36-sword Zhuxian Rain volley across waves
    sword_interval_ms = float(cfg.get("sword_interval_ms", 30.0))
    for i in range(sword_count):
        t_ms = 200.0 + i * sword_interval_ms
        is_first = i == 0
        hs_f = per_sword_hitstop_f if (is_first or not first_sword_only) else 0
        events.append({
            "t_ms": round(t_ms, 1),
            "kind": "sword_hit",
            "source": f"sword_{i + 1:02d}",
            "hitstop_frames": hs_f,
            "fullscreen_flash": False,
            "particles": sword_particles,
            "damage_number": True,
            "audio_pitch": PENTATONIC_RATIOS[i % len(PENTATONIC_RATIOS)],
        })

    # 2. Fantian Seal artifact drop at t=900ms (8f hitstop, rim/localized shockwave)
    events.append({
        "t_ms": 900.0,
        "kind": "artifact_fantian_seal",
        "source": "fantian_seal",
        "hitstop_frames": int(cfg.get("artifact_hitstop_frames", 8)),
        "fullscreen_flash": bool(cfg.get("artifact_fullscreen_flash", True)),
        "particles": int(cfg.get("artifact_particles", 36)),
        "damage_number": True,
        "audio_pitch": 0.72,
    })

    # 3. 9-tier Heavenly Tribulation strikes across 1.15s .. 2.75s (6 bolts in burst)
    bolt_times = [1150.0, 1400.0, 1650.0, 1950.0, 2300.0, 2700.0]
    trib_flash_all = bool(cfg.get("tribulation_fullscreen_flash_every_bolt", False))
    for idx, t_ms in enumerate(bolt_times, 1):
        # Compliant design: purple-gold rim glow + sky dimming; only major finale bolt flashes
        use_flash = trib_flash_all or (idx in (1, 6))
        events.append({
            "t_ms": t_ms,
            "kind": "tribulation_bolt",
            "source": f"bolt_{idx}",
            "hitstop_frames": 0 if idx < 6 else 10,
            "fullscreen_flash": use_flash,
            "particles": int(cfg.get("bolt_particles", 28)),
            "damage_number": True,
            "audio_pitch": 0.85,
        })

    # 4. Fa Tian Xiang Di giant palm finisher at t=3150ms (8f hitstop, 40-70Hz bass + 35% BGM duck)
    events.append({
        "t_ms": 3150.0,
        "kind": "giant_avatar_palm",
        "source": "fatian_xiangdi",
        "hitstop_frames": int(cfg.get("avatar_hitstop_frames", 8)),
        "fullscreen_flash": True,
        "particles": int(cfg.get("avatar_particles", 44)),
        "damage_number": True,
        "audio_pitch": 0.55,
    })

    events.sort(key=lambda e: e["t_ms"])
    # Attach config metadata for pool simulation
    return [
        {**ev, "_coalesce_ms": coalesce_dmg_ms, "_audio_throttle_ms": audio_throttle_ms}
        for ev in events
    ]


def audit_scenario(cfg: dict[str, Any]) -> dict[str, Any]:
    limits = {**DEFAULT_LIMITS, **cfg.get("limits", {})}
    enforce_budget_limiter = bool(cfg.get("enforce_runtime_limiter", True))
    events = _generate_timeline(cfg)

    # Sliding-window trackers (1000ms)
    hs_win: deque[tuple[float, float]] = deque()
    flash_win: deque[float] = deque()
    particle_win: deque[tuple[float, int]] = deque()
    dmg_win: deque[float] = deque()
    audio_win: deque[float] = deque()

    peak_hitstop_ms_1s = 0.0
    peak_flashes_1s = 0
    peak_particles = 0
    peak_dmg_numbers = 0
    peak_audio_voices = 0

    suppressed_hitstops = 0
    suppressed_flashes = 0
    last_dmg_spawn_t = -9999.0
    last_sword_audio_t = -9999.0

    for ev in events:
        t = float(ev["t_ms"])
        # Expire old items outside respective lifetimes
        while hs_win and (t - hs_win[0][0]) > 1000.0:
            hs_win.popleft()
        while flash_win and (t - flash_win[0]) > 1000.0:
            flash_win.popleft()
        while particle_win and (t - particle_win[0][0]) > 450.0:
            particle_win.popleft()
        while dmg_win and (t - dmg_win[0]) > 800.0:
            dmg_win.popleft()
        while audio_win and (t - audio_win[0]) > 220.0:
            audio_win.popleft()

        # 1. Hitstop accounting
        req_hs_ms = float(ev["hitstop_frames"]) * FRAME_MS
        curr_hs_1s = sum(x[1] for x in hs_win)
        if req_hs_ms > 0:
            if enforce_budget_limiter and (curr_hs_1s + req_hs_ms) > limits["max_hitstop_ms_per_sec"]:
                suppressed_hitstops += 1
            else:
                hs_win.append((t, req_hs_ms))
                curr_hs_1s += req_hs_ms
        peak_hitstop_ms_1s = max(peak_hitstop_ms_1s, curr_hs_1s)

        # 2. Flash accounting (WCAG 2.3.1 <= 3/s)
        if ev["fullscreen_flash"]:
            if enforce_budget_limiter and len(flash_win) >= int(limits["max_flashes_per_sec"]):
                suppressed_flashes += 1
            else:
                flash_win.append(t)
        peak_flashes_1s = max(peak_flashes_1s, len(flash_win))

        # 3. Particle pool accounting
        p_cnt = int(ev["particles"])
        if enforce_budget_limiter:
            curr_p = sum(x[1] for x in particle_win)
            p_cnt = min(p_cnt, max(0, int(limits["max_particles"]) - curr_p))
        if p_cnt > 0:
            particle_win.append((t, p_cnt))
        peak_particles = max(peak_particles, sum(x[1] for x in particle_win))

        # 4. Damage number pool accounting (with 150ms coalescing for rapid hits)
        coalesce_ms = int(ev["_coalesce_ms"])
        if ev["damage_number"]:
            if ev["kind"] != "sword_hit" or coalesce_ms <= 0 or (t - last_dmg_spawn_t) >= coalesce_ms:
                dmg_win.append(t)
                if ev["kind"] == "sword_hit":
                    last_dmg_spawn_t = t
        peak_dmg_numbers = max(peak_dmg_numbers, len(dmg_win))

        # 5. Audio voice concurrency (with 40ms pentatonic sword-chime throttle)
        a_thr = int(ev["_audio_throttle_ms"])
        if ev["kind"] != "sword_hit" or a_thr <= 0 or (t - last_sword_audio_t) >= a_thr:
            audio_win.append(t)
            if ev["kind"] == "sword_hit":
                last_sword_audio_t = t
        peak_audio_voices = max(peak_audio_voices, len(audio_win))

    # 6. Cross-realm oppression curve check (at 2.0 major realm gap)
    oppression = compute_oppression_curve(
        realm_delta=float(cfg.get("realm_delta", 2.0)),
        dr_per_realm=float(cfg.get("dr_per_realm", 0.22)),
        max_dr=float(cfg.get("max_oppression_dr_cfg", 0.75)),
        defiance_cancel_per_stack=float(cfg.get("defiance_cancel_per_stack", 0.28)),
    )

    issues: list[dict[str, Any]] = []
    sword_count = int(cfg.get("sword_count", 36))

    if peak_hitstop_ms_1s > limits["max_hitstop_ms_per_sec"]:
        issues.append({
            "severity": "P0",
            "rule": "HITSTOP_BUDGET_EXCEEDED",
            "detail": f"Peak 1s cumulative hitstop {peak_hitstop_ms_1s:.1f}ms > {limits['max_hitstop_ms_per_sec']:.1f}ms.",
        })
    if peak_flashes_1s > limits["max_flashes_per_sec"]:
        issues.append({
            "severity": "P0",
            "rule": "FLASH_RATE_EXCEEDED",
            "detail": f"Peak 1s fullscreen flashes {peak_flashes_1s} > WCAG cap {limits['max_flashes_per_sec']}/s.",
        })
    if sword_count > limits["max_instanced_swords"]:
        issues.append({
            "severity": "P1",
            "rule": "SWORD_POOL_OVERFLOW",
            "detail": f"Active instanced swords {sword_count} > cap {limits['max_instanced_swords']}.",
        })
    if peak_particles > limits["max_particles"]:
        issues.append({
            "severity": "P1",
            "rule": "PARTICLE_POOL_OVERFLOW",
            "detail": f"Peak live particles {peak_particles} > cap {limits['max_particles']}.",
        })
    if peak_dmg_numbers > limits["max_damage_numbers"]:
        issues.append({
            "severity": "P1",
            "rule": "DAMAGE_NUMBER_POOL_OVERFLOW",
            "detail": f"Peak live damage numbers {peak_dmg_numbers} > cap {limits['max_damage_numbers']}.",
        })
    if peak_audio_voices > limits["max_audio_voices"]:
        issues.append({
            "severity": "P1",
            "rule": "AUDIO_VOICE_OVERFLOW",
            "detail": f"Peak concurrent audio voices {peak_audio_voices} > cap {limits['max_audio_voices']}.",
        })
    if oppression["raw_damage_reduction"] > limits["max_oppression_dr"]:
        issues.append({
            "severity": "P0",
            "rule": "OPPRESSION_WALL_TOO_HIGH",
            "detail": f"Raw oppression DR {oppression['raw_damage_reduction']:.0%} > cap {limits['max_oppression_dr']:.0%}.",
        })
    stage3_mult = oppression["stages"][3]["damage_multiplier"]
    if stage3_mult < limits["min_3stack_damage_ratio_at_2realm"]:
        issues.append({
            "severity": "P0",
            "rule": "OPPRESSION_UNBREAKABLE",
            "detail": f"3-stack perfect dodge multiplier {stage3_mult:.2f}x < required {limits['min_3stack_damage_ratio_at_2realm']:.2f}x.",
        })

    return {
        "scenario": cfg.get("name", "xianxia_stress_default"),
        "status": "PASS" if not issues else "FAIL",
        "metrics": {
            "sword_count": sword_count,
            "total_events": len(events),
            "peak_hitstop_ms_1s": round(peak_hitstop_ms_1s, 2),
            "peak_flashes_1s": peak_flashes_1s,
            "peak_particles": peak_particles,
            "peak_damage_numbers": peak_dmg_numbers,
            "peak_audio_voices": peak_audio_voices,
            "suppressed_hitstops": suppressed_hitstops,
            "suppressed_flashes": suppressed_flashes,
        },
        "limits": limits,
        "oppression_curve": oppression,
        "summary": {
            "total_issues": len(issues),
            "P0": sum(1 for i in issues if i["severity"] == "P0"),
            "P1": sum(1 for i in issues if i["severity"] == "P1"),
        },
        "issues": issues,
    }


def render_markdown(res: dict[str, Any]) -> str:
    m = res["metrics"]
    lim = res["limits"]
    opp = res["oppression_curve"]
    lines = [
        f"# 修仙动作高频打击感与境界威压审计报告（`{res['scenario']}`）",
        "",
        f"- **总判定**：`{res['status']}`（P0: `{res['summary']['P0']}` / P1: `{res['summary']['P1']}`）",
        "",
        "## 1. 36 剑齐射 + 法宝镇压 + 九重天劫预算峰值",
        "",
        "| 审计指标 | 实测峰值 | 硬性上限 | 限流拦截数 |",
        "| --- | ---: | ---: | ---: |",
        f"| 1s 滑动窗累计顿帧 | {m['peak_hitstop_ms_1s']:.1f} ms | <= {lim['max_hitstop_ms_per_sec']:.0f} ms | {m['suppressed_hitstops']} |",
        f"| 1s 全屏闪光次数（WCAG 2.3.1） | {m['peak_flashes_1s']} 次/s | <= {lim['max_flashes_per_sec']} 次/s | {m['suppressed_flashes']} |",
        f"| Instanced 飞剑数量 | {m['sword_count']} 柄 | <= {lim['max_instanced_swords']} 柄 | - |",
        f"| 活跃粒子峰值 | {m['peak_particles']} | <= {lim['max_particles']} | - |",
        f"| 活跃伤害数字峰值 | {m['peak_damage_numbers']} | <= {lim['max_damage_numbers']} | - |",
        f"| 并发音效通道（五声音阶） | {m['peak_audio_voices']} | <= {lim['max_audio_voices']} | - |",
        "",
        f"## 2. 跨境界威压与完美闪避残影破局曲线（Δ境界 = `{opp['realm_delta']}`，原始减伤 `{opp['raw_damage_reduction']:.0%}`）",
        "",
        "| 完美闪避层数（破境心剑） | 金色残影 | 清除威压 | 剩余威压减伤 | 最终伤害倍率 | 剑心破压 |",
        "| ---: | ---: | ---: | ---: | ---: | :---: |",
    ]
    for st in opp["stages"]:
        lines.append(
            f"| {st['perfect_dodge_stacks']} 层 | {st['afterimages_spawned']} 尊 | -{st['oppression_cleared']} | "
            f"{st['effective_damage_reduction']:.1%} | {st['damage_multiplier']:.2f}× | "
            f"{'触发' if st['shatter_triggered'] else '-'} |"
        )
    if res["issues"]:
        lines.extend(["", "## 3. 违规明细", ""])
        for iss in res["issues"]:
            lines.append(f"- **[{iss['severity']}] `{iss['rule']}`**：{iss['detail']}")
    else:
        lines.extend(["", "## 3. 审计结论", "", "- 全部高频顿帧、闪光、对象池与跨境界操作破局指标均达标。"])
    return "\n".join(lines) + "\n"


def run_self_test(fmt: str) -> int:
    clean_cfg = {
        "name": "guarded_36swords_tribulation",
        "sword_count": 36,
        "first_sword_only_hitstop": True,
        "sword_hitstop_frames": 2,
        "particles_per_sword": 4,
        "damage_number_coalesce_ms": 150,
        "audio_throttle_ms": 40,
        "artifact_hitstop_frames": 8,
        "artifact_fullscreen_flash": True,
        "tribulation_fullscreen_flash_every_bolt": False,
        "enforce_runtime_limiter": True,
        "realm_delta": 2.0,
    }
    broken_cfg = {
        "name": "naive_unguarded_explosion",
        "sword_count": 48,
        "sword_interval_ms": 12.0,
        "first_sword_only_hitstop": False,
        "sword_hitstop_frames": 2,
        "particles_per_sword": 20,
        "damage_number_coalesce_ms": 0,
        "audio_throttle_ms": 0,
        "artifact_hitstop_frames": 10,
        "artifact_fullscreen_flash": True,
        "tribulation_fullscreen_flash_every_bolt": True,
        "enforce_runtime_limiter": False,
        "realm_delta": 2.0,
        "dr_per_realm": 0.48,
        "max_oppression_dr_cfg": 0.95,
        "defiance_cancel_per_stack": 0.05,
    }

    clean_res = audit_scenario(clean_cfg)
    broken_res = audit_scenario(broken_cfg)
    detected = {i["rule"] for i in broken_res["issues"]}
    expected = {
        "HITSTOP_BUDGET_EXCEEDED",
        "FLASH_RATE_EXCEEDED",
        "SWORD_POOL_OVERFLOW",
        "PARTICLE_POOL_OVERFLOW",
        "AUDIO_VOICE_OVERFLOW",
        "OPPRESSION_WALL_TOO_HIGH",
        "OPPRESSION_UNBREAKABLE",
    }
    ok = (
        clean_res["status"] == "PASS"
        and broken_res["status"] == "FAIL"
        and expected.issubset(detected)
    )
    payload = {
        "self_test": "PASS" if ok else "FAIL",
        "guarded_scenario": clean_res,
        "naive_defect_scenario": broken_res,
        "detected_expected_rules": sorted(expected & detected),
    }
    if fmt == "json":
        print(json.dumps(payload, ensure_ascii=False, indent=2))
    else:
        print(render_markdown(clean_res))
        print(
            f"---\n### 自检结论：`{'PASS' if ok else 'FAIL'}`"
            f"（反例场景成功捕获 `{len(expected & detected)}/{len(expected)}` 项违规规则：`{', '.join(sorted(expected & detected))}`）"
        )
    return 0 if ok else 1


def main() -> int:
    parser = argparse.ArgumentParser(
        description="修仙 36 剑齐射、本命法宝与九重天劫高频打击感预算（顿帧/闪光/对象池）与跨境界破威压审计脚本。"
    )
    parser.add_argument("--input", type=str, help="自定义场景配置 JSON 路径")
    parser.add_argument("--format", choices=["md", "json"], default="md", help="输出格式（md 或 json）")
    parser.add_argument("--out", type=str, help="可选输出文件路径（UTF-8 无 BOM + LF）")
    parser.add_argument("--self-test", action="store_true", help="运行内置合规场景 + 违规反例双组自检")
    args = parser.parse_args()

    if args.self_test:
        return run_self_test(args.format)

    cfg = json.loads(Path(args.input).read_text(encoding="utf-8-sig")) if args.input else {}
    res = audit_scenario(cfg)
    rendered = json.dumps(res, ensure_ascii=False, indent=2) + "\n" if args.format == "json" else render_markdown(res)
    if args.out:
        Path(args.out).write_text(rendered, encoding="utf-8", newline="\n")
    else:
        sys.stdout.write(rendered)
    return 0 if res["status"] == "PASS" else 1


if __name__ == "__main__":
    raise SystemExit(main())
