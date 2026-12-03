#!/usr/bin/env python3
"""Game dev quality & playtest rubric auditor (v1.2 Scheme A + repo-health).

Zero external dependencies (Python 3 standard library only).
Subcommands:
  rubric       Evaluate D1-D12 (incl. D11A/D11B & A1-A6) using Scheme A weights
               (Art 38% / Gameplay 30% / Exp&Tech 32%), art-gate drop check,
               AI subjective cap (4.0) & proxy cap (4.5), platform thresholds
               (internal/poki/ios/wechat/wechat_ua/steam_demo/steam_release),
               veto rules, ST1-ST12 checks, and emit a 5-section P0/P1/P2 report.
  repo-health  Scan a project tree for test scripts swallowing non-zero exit codes
               and unrouted Math.random()/random.random() calls.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
import re
import statistics
import sys
import tempfile
from typing import Any

# Scheme A weights (Art 38% / Gameplay 30% / Exp&Tech 32%)
SCHEME_A_WEIGHTS: dict[str, int] = {
    "D11A": 30,
    "D3": 8,
    "D1": 6,
    "D5": 6,
    "D6": 6,
    "D7": 5,
    "D8": 4,
    "D9": 3,
    "D12": 10,
    "D2": 6,
    "D10": 6,
    "D4": 5,
    "D11B": 5,
}
GROUPS = {
    "art": ("D11A", "D3"),
    "gameplay": ("D1", "D5", "D6", "D7", "D8", "D9"),
    "experience_tech": ("D12", "D2", "D10", "D4", "D11B"),
}
SUBANCHOR_WEIGHTS = {"A1": 20, "A2": 20, "A3": 20, "A4": 15, "A5": 10, "A6": 15}
CONCEPT_WEIGHTS = {"A1": 20, "A2": 20, "A3": 20, "A6": 15}
SUBJECTIVE_DIMS = {"D3", "D10", "D11A", "D11B"}
EVIDENCE_CAPS = {"E3": 5.0, "E2": 4.5, "E1": 3.5, "E0": None}

PLATFORM_GATES: dict[str, dict[str, Any]] = {
    "internal": {
        "weighted_min": 4.0,
        "d11a_min": 3.5,
        "a_sub_min": {"all": 3.0},
        "d3_min": 3.5,
        "gameplay_min": 3.8,
        "all_dims_min": 3.0,
        "d12_d2_min": 4.0,
        "dim_targets": {},
    },
    "poki": {
        "weighted_min": 4.2,
        "d11a_min": 4.0,
        "a_sub_min": {"all": 3.5, "A6": 4.0},
        "d3_min": 4.0,
        "gameplay_min": 4.0,
        "all_dims_min": 3.5,
        "d12_d2_min": 4.5,
        "dim_targets": {
            "D11A": 4.0, "D3": 4.0, "D1": 4.5, "D5": 4.0, "D6": 3.5,
            "D7": 4.0, "D8": 3.5, "D9": 4.0, "D12": 4.5, "D2": 4.5,
            "D10": 4.0, "D4": 4.0, "D11B": 3.5,
        },
    },
    "ios": {
        "weighted_min": 4.3,
        "d11a_min": 4.0,
        "a_sub_min": {"all": 3.5},
        "d3_min": 4.0,
        "gameplay_min": 4.0,
        "all_dims_min": 3.5,
        "d12_d2_min": 4.5,
        "dim_targets": {
            "D11A": 4.0, "D3": 4.0, "D1": 4.0, "D5": 4.0, "D6": 4.0,
            "D7": 4.0, "D8": 4.0, "D9": 4.0, "D12": 4.5, "D2": 4.5,
            "D10": 4.0, "D4": 4.0, "D11B": 3.5,
        },
    },
    "wechat": {
        "weighted_min": 4.0,
        "d11a_min": 3.5,
        "a_sub_min": {"all": 3.5},
        "d3_min": 3.5,
        "gameplay_min": None,
        "all_dims_min": 3.0,
        "d12_d2_min": 4.5,
        "dim_targets": {
            "D11A": 3.5, "D3": 3.5, "D1": 4.5, "D5": 4.0, "D6": 3.5,
            "D7": 3.5, "D8": 3.0, "D9": 4.0, "D12": 4.5, "D2": 4.5,
            "D10": 3.5, "D4": 3.5, "D11B": 3.5,
        },
    },
    "wechat_ua": {
        "weighted_min": 4.2,
        "d11a_min": 4.0,
        "a_sub_min": {"all": 3.5},
        "d3_min": 4.0,
        "gameplay_min": None,
        "all_dims_min": 3.5,
        "d12_d2_min": 4.5,
        "dim_targets": {
            "D11A": 4.0, "D3": 4.0, "D1": 4.5, "D5": 4.0, "D6": 3.5,
            "D7": 4.0, "D8": 3.5, "D9": 4.0, "D12": 4.5, "D2": 4.5,
            "D10": 4.0, "D4": 4.0, "D11B": 3.5,
        },
    },
    "steam_demo": {
        "weighted_min": 4.2,
        "d11a_min": 4.0,
        "a_sub_min": {"all": 3.5, "A6": 4.0},
        "d3_min": 4.0,
        "gameplay_min": 4.0,
        "all_dims_min": 3.5,
        "d12_d2_min": 4.5,
        "dim_targets": {
            "D11A": 4.0, "D3": 4.0, "D1": 4.0, "D5": 4.0, "D6": 3.5,
            "D7": 4.0, "D8": 3.5, "D9": 4.0, "D12": 4.5, "D2": 4.5,
            "D10": 3.5, "D4": 4.0, "D11B": 3.5,
        },
    },
    "steam_release": {
        "weighted_min": 4.5,
        "d11a_min": 4.2,
        "a_sub_min": {"all": 3.5, "A3": 4.0, "A6": 4.0},
        "d3_min": 4.0,
        "gameplay_min": 4.4,
        "all_dims_min": 4.0,
        "d12_d2_min": 4.5,
        "dim_targets": {
            "D11A": 4.2, "D3": 4.0, "D1": 4.5, "D5": 4.5, "D6": 4.0,
            "D7": 4.5, "D8": 4.0, "D9": 4.5, "D12": 4.5, "D2": 4.5,
            "D10": 4.0, "D4": 4.0, "D11B": 4.0,
        },
    },
}

CONFIDENCE_FACTOR = {"高": 1.0, "high": 1.0, "中": 0.6, "medium": 0.6, "低": 0.3, "low": 0.3}
EFFORT_FACTOR = {"S": 1.0, "M": 3.0, "L": 8.0}


def _human_calibration_valid(cal: dict[str, Any] | None, target_round: str | None) -> bool:
    if not isinstance(cal, dict):
        return False
    records = cal.get("records", [])
    if not isinstance(records, list):
        return False
    humans: set[str] = set()
    for rec in records:
        if target_round and rec.get("round") and rec.get("round") != target_round:
            continue
        rtype = rec.get("reviewer_type")
        if rtype == "owner":
            return True
        if rtype == "human" and rec.get("reviewer"):
            humans.add(str(rec["reviewer"]))
    return len(humans) >= 3


def _eval_steam_checks(stage: str, steam: dict[str, Any], human_cal_ok: bool) -> list[dict[str, str]]:
    checks: list[dict[str, str]] = []
    build = steam.get("build", {})
    inp = steam.get("input", {})
    demo = steam.get("demo", {})
    p5 = steam.get("playtest_5h", {})
    r2 = steam.get("retention_2h", {})
    assets = steam.get("store_assets", {})
    survey = steam.get("content_survey", {})
    ai_d = steam.get("ai_disclosure", {})

    # ST1: Clean install + Steam overlay
    win64_ok = build.get("clean_install_win64_ok")
    runs_ok = build.get("clean_install_runs")
    crashes = build.get("crash_count")
    overlay_ok = build.get("steam_overlay_ok")
    overlay_note = str(build.get("steam_overlay_note") or "").strip()
    if win64_ok is None or runs_ok is None or crashes is None or overlay_ok is None:
        checks.append({"id": "ST1", "status": "untested", "detail": "ST1 干净安装/崩溃/覆盖层存在未填项"})
    elif (not win64_ok) or runs_ok < 10 or crashes > 0 or (build.get("menu_exit_ok") is False):
        checks.append({"id": "ST1", "status": "fail", "detail": f"ST1 未达标(win64={win64_ok}, runs={runs_ok}, crash={crashes})"})
    elif overlay_ok is False:
        if stage == "S1" and overlay_note:
            checks.append({"id": "ST1", "status": "warning", "detail": f"S1 覆盖层不可用但已附说明：{overlay_note}"})
        else:
            checks.append({"id": "ST1", "status": "fail", "detail": "Steam 覆盖层不可用（S2 拦截 / S1 缺说明）"})
    else:
        checks.append({"id": "ST1", "status": "pass", "detail": f"干净安装 {runs_ok} 次 0 崩溃，覆盖层正常"})

    # ST2: Performance
    fps = build.get("min_spec_fps_avg_1080p")
    p95 = build.get("min_spec_p95_frame_ms")
    if fps is None or p95 is None:
        checks.append({"id": "ST2", "status": "untested", "detail": "缺少最低配置 1080p 帧率或 P95 帧时间"})
    elif fps < 60 or p95 > 20:
        checks.append({"id": "ST2", "status": "fail", "detail": f"性能未达标(fps={fps}<60 或 p95={p95}ms>20ms)"})
    else:
        checks.append({"id": "ST2", "status": "pass", "detail": f"1080p {fps} FPS / P95 {p95}ms"})

    # ST3: Text legibility
    min_px = inp.get("deck", {}).get("min_text_px_1280x800") if isinstance(inp.get("deck"), dict) else None
    if min_px is None:
        checks.append({"id": "ST3", "status": "untested", "detail": "缺少 1280x800 最小字高测量"})
    elif min_px < 12:
        checks.append({"id": "ST3", "status": "fail", "detail": f"1280x800 最小字高 {min_px}px < 12px"})
    else:
        checks.append({"id": "ST3", "status": "pass", "detail": f"1280x800 最小字高 {min_px}px >= 12px"})

    # ST4: Input
    kbm = inp.get("kbm_full")
    ctrl = inp.get("controller_full")
    gtext = inp.get("gamepad_text_input_ok")
    if kbm is None or (stage == "S2" and (ctrl is None or gtext is None)):
        checks.append({"id": "ST4", "status": "untested", "detail": "输入检查存在未测项"})
    elif (not kbm) or (stage == "S2" and ((not ctrl) or (gtext is False))):
        checks.append({"id": "ST4", "status": "fail", "detail": f"输入不完整(kbm={kbm}, ctrl={ctrl}, gamepad_text={gtext})"})
    else:
        checks.append({"id": "ST4", "status": "pass", "detail": f"键鼠/手柄输入达标({stage})"})

    # ST5: 5h human playtest (S2 only)
    if stage == "S1":
        checks.append({"id": "ST5", "status": "not_applicable", "detail": "S1 不查 ST5"})
    else:
        testers = p5.get("testers") if isinstance(p5, dict) else None
        if not isinstance(testers, list) or len(testers) < 3:
            checks.append({"id": "ST5", "status": "untested", "detail": "S2 缺真人 5 小时试玩证据（需 >=3 人）"})
        else:
            valid = [t for t in testers if (t.get("hours_played", 0) >= 5 or t.get("finished"))]
            med = statistics.median([t.get("last_new_content_at_h", 0) for t in valid]) if valid else 0
            if len(valid) < 3:
                checks.append({"id": "ST5", "status": "fail", "detail": f"玩满 5h 或通关仅 {len(valid)} 人（需 >=3）"})
            elif med < 4.5:
                checks.append({"id": "ST5", "status": "fail", "detail": f"最后新内容中位 {med:.1f}h < 4.5h"})
            else:
                checks.append({"id": "ST5", "status": "pass", "detail": f"{len(valid)} 人达标，最后新内容中位 {med:.1f}h"})

    # ST6: First 2h retention (S2 only)
    if stage == "S1":
        checks.append({"id": "ST6", "status": "not_applicable", "detail": "S1 不查 ST6"})
    else:
        testers = r2.get("testers") if isinstance(r2, dict) else None
        if not isinstance(testers, list) or len(testers) < 4:
            checks.append({"id": "ST6", "status": "untested", "detail": "S2 缺前 2 小时留存证据（需 >=4 人）"})
        else:
            any_bad = any(t.get("softlock") or t.get("save_loss") for t in testers)
            rate = sum(1 for t in testers if t.get("continue_at_2h")) / len(testers)
            if any_bad or rate < 0.70:
                checks.append({"id": "ST6", "status": "fail", "detail": f"前 2h 留存未达标(愿继续={rate:.0%}, 卡关/丢档={any_bad})"})
            else:
                checks.append({"id": "ST6", "status": "pass", "detail": f"{len(testers)} 人愿继续率 {rate:.0%}"})

    # ST7: Demo playtime (S1 only)
    if stage == "S2":
        checks.append({"id": "ST7", "status": "not_applicable", "detail": "S2 不查 ST7"})
    else:
        cnt = demo.get("tester_count")
        med_min = demo.get("median_playtime_min")
        if cnt is None or med_min is None or demo.get("is_free") is None:
            checks.append({"id": "ST7", "status": "untested", "detail": "S1 缺 Demo 真人时长或合规字段"})
        elif cnt < 3 or not (30 <= med_min <= 60) or (not demo.get("is_free")) or demo.get("has_iap") or demo.get("has_ads"):
            checks.append({"id": "ST7", "status": "fail", "detail": f"Demo 不达标(人数={cnt}, 中位={med_min}min)"})
        else:
            checks.append({"id": "ST7", "status": "pass", "detail": f"Demo {cnt} 人中位 {med_min}min，合规免费"})

    # ST8: Store assets
    hero_ok = assets.get("library_hero", {}).get("safe_area_ok") if isinstance(assets.get("library_hero"), dict) else None
    shots_cnt = assets.get("screenshots", {}).get("count") if isinstance(assets.get("screenshots"), dict) else None
    if hero_ok is None or shots_cnt is None:
        checks.append({"id": "ST8", "status": "untested", "detail": "商店素材(Hero安全区/截图数)未测"})
    elif (not hero_ok) or shots_cnt < 5:
        checks.append({"id": "ST8", "status": "fail", "detail": f"商店素材不达标(hero_safe={hero_ok}, shots={shots_cnt})"})
    else:
        checks.append({"id": "ST8", "status": "pass", "detail": f"实机截图 {shots_cnt} 张，Hero 安全区通过"})

    # ST9: Languages
    langs = set(build.get("languages_in_build") or [])
    if not langs:
        checks.append({"id": "ST9", "status": "untested", "detail": "未填写构建内语言列表"})
    elif not {"english", "schinese"}.issubset(langs):
        checks.append({"id": "ST9", "status": "fail", "detail": f"缺少首发必备语言 english+schinese，当前={sorted(langs)}"})
    else:
        checks.append({"id": "ST9", "status": "pass", "detail": f"支持语言：{', '.join(sorted(langs))}"})

    # ST10: Content survey & AI disclosure
    gen_ok = survey.get("general_done")
    has_mat = survey.get("has_mature_content")
    mat_done = survey.get("mature_done")
    rev_path = str(survey.get("reviewer_access_path") or "").strip()
    ai_match = ai_d.get("ledger_matches_survey")
    if gen_ok is None or has_mat is None or ai_match is None:
        checks.append({"id": "ST10", "status": "untested", "detail": "内容调查或 AI 披露台账存在未测项"})
    elif (not gen_ok) or (mat_done is False) or (not ai_match) or (has_mat is True and (mat_done is not True or not rev_path)):
        checks.append({"id": "ST10", "status": "fail", "detail": "内容调查/成人路径或 AI 披露不完整"})
    else:
        checks.append({"id": "ST10", "status": "pass", "detail": "内容调查三部分与 AI 台账一致"})

    # ST11: System reqs
    if not build.get("min_spec"):
        checks.append({"id": "ST11", "status": "untested", "detail": "未填最低配置声明"})
    else:
        checks.append({"id": "ST11", "status": "pass", "detail": f"最低配置：{build['min_spec']}"})

    # ST12: Saves (S2 only)
    if stage == "S1":
        checks.append({"id": "ST12", "status": "not_applicable", "detail": "S1 不查 ST12"})
    else:
        ls = build.get("local_save_ok")
        if ls is None:
            checks.append({"id": "ST12", "status": "untested", "detail": "S2 本地存档未测"})
        elif not ls:
            checks.append({"id": "ST12", "status": "fail", "detail": "本地存档强退丢进度"})
        else:
            checks.append({"id": "ST12", "status": "pass", "detail": "本地存档可靠"})

    if stage == "S2" and not human_cal_ok:
        checks.append({"id": "HUMAN_CAL", "status": "fail", "detail": "S2 缺少有效真人校准（需 owner 或 >=3 位不同真人）"})
    return checks


def evaluate_rubric(payload: dict[str, Any], platform_override: str | None = None) -> dict[str, Any]:
    platform = platform_override or payload.get("platform", "internal")
    if platform not in PLATFORM_GATES:
        raise ValueError(f"Unsupported platform '{platform}'. Choose from {sorted(PLATFORM_GATES)}")
    gate_cfg = PLATFORM_GATES[platform]
    round_id = payload.get("round", "r1")
    dims_in: dict[str, Any] = payload.get("dimensions", {})
    human_cal_ok = _human_calibration_valid(payload.get("human_calibration"), round_id)
    normal_errors = int(payload.get("normal_load_errors", 0))

    # Process D11A subanchors if provided
    d11a_in = dims_in.get("D11A", {})
    sub_in = d11a_in.get("subanchors", {}) if isinstance(d11a_in, dict) else {}
    sub_results: dict[str, float | None] = {}
    sub_notes: list[str] = []
    if sub_in:
        w_sum = 0.0
        s_sum = 0.0
        missing_any = False
        for ak, aw in SUBANCHOR_WEIGHTS.items():
            entry = sub_in.get(ak)
            sc = entry.get("score") if isinstance(entry, dict) else entry
            if sc is None:
                sub_results[ak] = None
                missing_any = True
            else:
                val = float(sc)
                if not human_cal_ok and ak == "A6" and val > 4.0:
                    val = 4.0
                    sub_notes.append("A6 Bot 初筛封顶 4.0")
                sub_results[ak] = round(val, 2)
                s_sum += val * aw
                w_sum += aw
        if w_sum > 0:
            computed_d11a = s_sum / w_sum
            if missing_any and computed_d11a > 3.5:
                computed_d11a = 3.5
                sub_notes.append("D11A 缺子锚点封顶 3.5（样本不足）")
        else:
            computed_d11a = None
    else:
        computed_d11a = d11a_in.get("score") if isinstance(d11a_in, dict) else None

    # Compute effective scores for all 13 dims
    eff_dims: dict[str, dict[str, Any]] = {}
    for d in SCHEME_A_WEIGHTS:
        entry = dims_in.get(d, {})
        if not isinstance(entry, dict):
            entry = {"score": entry}
        na = bool(entry.get("not_applicable", False))
        ev_lvl = str(entry.get("evidence_level", "E3" if entry.get("score") is not None else "E0"))
        rater = str(entry.get("rater", "bot"))
        raw_score = computed_d11a if d == "D11A" and computed_d11a is not None else entry.get("score")
        caps_applied: list[str] = []

        if na:
            eff_score = None
        elif raw_score is None or ev_lvl == "E0":
            eff_score = None
        else:
            eff_score = float(raw_score)
            ev_cap = EVIDENCE_CAPS.get(ev_lvl, 5.0)
            if ev_cap is not None and eff_score > ev_cap:
                eff_score = ev_cap
                caps_applied.append(f"{ev_lvl}封顶{ev_cap}")
            if d in SUBJECTIVE_DIMS and rater == "bot" and not human_cal_ok and eff_score > 4.0:
                eff_score = 4.0
                caps_applied.append("AI主观封顶4.0")
            if d == "D12" and normal_errors > 0 and eff_score >= 2.0:
                eff_score = 1.5
                caps_applied.append(f"正常负载报错({normal_errors})压分<2.0")
            eff_score = round(eff_score, 2)

        eff_dims[d] = {
            "weight": SCHEME_A_WEIGHTS[d],
            "raw_score": raw_score,
            "score": eff_score,
            "evidence_level": ev_lvl,
            "rater": rater,
            "not_applicable": na,
            "reference": entry.get("reference", ""),
            "reason": entry.get("reason", ""),
            "caps_applied": caps_applied,
        }

    # Weighted total & group scores (renormalized over applicable tested weights)
    def calc_weighted(keys: tuple[str, ...] | list[str]) -> tuple[float | None, int, list[str]]:
        total_w = 0
        weighted_sum = 0.0
        missing = []
        for k in keys:
            info = eff_dims[k]
            if info["not_applicable"]:
                continue
            if info["score"] is None:
                missing.append(k)
            else:
                total_w += info["weight"]
                weighted_sum += info["score"] * info["weight"]
        if total_w == 0:
            return None, 0, missing
        return round(weighted_sum / total_w, 2), total_w, missing

    raw_weighted, tested_w, missing_dims = calc_weighted(list(SCHEME_A_WEIGHTS.keys()))
    # Overall AI proxy cap 4.5 when uncalibrated
    proxy_capped = False
    final_weighted = raw_weighted
    if final_weighted is not None and not human_cal_ok and final_weighted > 4.5:
        final_weighted = 4.5
        proxy_capped = True

    group_scores = {}
    for gname, gkeys in GROUPS.items():
        gval, _, _ = calc_weighted(gkeys)
        group_scores[gname] = gval

    # Legacy 12-dim simple average (combine D11A & D11B as mean into D11)
    legacy_vals = []
    for k in ("D1", "D2", "D3", "D4", "D5", "D6", "D7", "D8", "D9", "D10", "D12"):
        if eff_dims[k]["score"] is not None:
            legacy_vals.append(eff_dims[k]["score"])
    d11_parts = [eff_dims[k]["score"] for k in ("D11A", "D11B") if eff_dims[k]["score"] is not None]
    if d11_parts:
        legacy_vals.append(sum(d11_parts) / len(d11_parts))
    legacy_avg = round(sum(legacy_vals) / len(legacy_vals), 2) if legacy_vals else None

    # Gate checks
    checks: list[dict[str, str]] = []
    auto_p1_findings: list[dict[str, Any]] = []

    # 1. Missing dimensions
    if missing_dims:
        checks.append({"id": "DIMS_COMPLETE", "status": "untested", "detail": f"存在未测维度：{', '.join(missing_dims)}"})
    else:
        checks.append({"id": "DIMS_COMPLETE", "status": "pass", "detail": "全部适用维度已取证"})

    # 2. Weighted threshold
    w_min = gate_cfg["weighted_min"]
    if final_weighted is None:
        checks.append({"id": "WEIGHTED_TOTAL", "status": "untested", "detail": "无法计算加权总分"})
    elif final_weighted < w_min:
        checks.append({"id": "WEIGHTED_TOTAL", "status": "fail", "detail": f"加权总分 {final_weighted:.2f} < 平台线 {w_min:.2f}"})
    else:
        checks.append({"id": "WEIGHTED_TOTAL", "status": "pass", "detail": f"加权总分 {final_weighted:.2f} >= {w_min:.2f}"})

    # 3. D11A & subanchors
    d11a_sc = eff_dims["D11A"]["score"]
    if d11a_sc is None:
        checks.append({"id": "D11A_FLOOR", "status": "untested", "detail": "D11A 美术品质未测"})
    elif d11a_sc < gate_cfg["d11a_min"]:
        checks.append({"id": "D11A_FLOOR", "status": "fail", "detail": f"D11A={d11a_sc:.2f} < 底线 {gate_cfg['d11a_min']}"})
    else:
        checks.append({"id": "D11A_FLOOR", "status": "pass", "detail": f"D11A={d11a_sc:.2f} >= {gate_cfg['d11a_min']}"})

    if sub_results:
        sub_fails = []
        a_min_all = gate_cfg["a_sub_min"]["all"]
        for ak, val in sub_results.items():
            req = max(a_min_all, gate_cfg["a_sub_min"].get(ak, 0.0))
            if val is None:
                sub_fails.append(f"{ak}=未测")
            elif val < req:
                sub_fails.append(f"{ak}={val}<{req}")
        if sub_fails:
            checks.append({"id": "ART_SUBANCHORS", "status": "fail", "detail": "子锚点未达标：" + ", ".join(sub_fails)})
        else:
            checks.append({"id": "ART_SUBANCHORS", "status": "pass", "detail": "A1-A6 子锚点全部达标"})

    # 4. Art-gate concept vs live drop check (>=0.5 -> P1 实现掉色)
    art_concept = payload.get("art_gate_concept")
    if isinstance(art_concept, dict):
        concept_fails = [k for k in ("A1", "A2", "A3", "A6") if float(art_concept.get(k, 0)) < 4.0]
        approved = bool(art_concept.get("approved_by"))
        if concept_fails or not approved:
            checks.append({
                "id": "ART_GATE_CONCEPT",
                "status": "fail",
                "detail": f"美术先行闸门未过(不足4分:{concept_fails}, approved={approved})",
            })
        else:
            checks.append({"id": "ART_GATE_CONCEPT", "status": "pass", "detail": f"美术概念闸门已由 {art_concept['approved_by']} 批准"})
        # Live drop check
        drops = []
        for k in ("A1", "A2", "A3", "A6"):
            if k in art_concept and sub_results.get(k) is not None:
                delta = round(sub_results[k] - float(art_concept[k]), 2)
                if delta <= -0.5:
                    drops.append(f"{k}({art_concept[k]}->{sub_results[k]}, {delta})")
        if all(k in art_concept for k in CONCEPT_WEIGHTS) and d11a_sc is not None:
            c_norm = sum(float(art_concept[k]) * w for k, w in CONCEPT_WEIGHTS.items()) / sum(CONCEPT_WEIGHTS.values())
            if (d11a_sc - c_norm) <= -0.5:
                drops.append(f"D11A({c_norm:.2f}->{d11a_sc:.2f})")
        if drops:
            msg = "实机较概念掉分 >=0.5（实现掉色）：" + "; ".join(drops)
            checks.append({"id": "ART_LIVE_DROP", "status": "warning", "detail": msg})
            auto_p1_findings.append({"id": "F-ART-DROP", "type": "P1", "title": msg, "dimensions": ["D11A"]})

    # 5. Gameplay group, D3, D12/D2, all dims floor, per-dim targets
    gp_min = gate_cfg["gameplay_min"]
    if gp_min is not None:
        gp = group_scores["gameplay"]
        if gp is None:
            checks.append({"id": "GAMEPLAY_GROUP", "status": "untested", "detail": "玩法组未测"})
        elif gp < gp_min:
            checks.append({"id": "GAMEPLAY_GROUP", "status": "fail", "detail": f"玩法组 {gp:.2f} < {gp_min}"})
        else:
            checks.append({"id": "GAMEPLAY_GROUP", "status": "pass", "detail": f"玩法组 {gp:.2f} >= {gp_min}"})

    dim_failures = []
    for d, info in eff_dims.items():
        if info["not_applicable"] or info["score"] is None:
            continue
        req = gate_cfg["all_dims_min"]
        if d in ("D12", "D2"):
            req = max(req, gate_cfg["d12_d2_min"])
        if d == "D3":
            req = max(req, gate_cfg["d3_min"])
        if d in gate_cfg["dim_targets"]:
            req = max(req, gate_cfg["dim_targets"][d])
        if info["score"] < req:
            dim_failures.append(f"{d}={info['score']:.1f}<{req:.1f}")
    if dim_failures:
        checks.append({"id": "DIM_TARGETS", "status": "fail", "detail": "维度未过线：" + ", ".join(dim_failures)})
    else:
        checks.append({"id": "DIM_TARGETS", "status": "pass", "detail": "全维底线与平台逐维目标达标"})

    # 6. Normal load errors & active P0 / blocking B
    if normal_errors > 0:
        checks.append({"id": "ZERO_ERRORS", "status": "fail", "detail": f"正常负载报错 {normal_errors} 条（须为 0）"})
    else:
        checks.append({"id": "ZERO_ERRORS", "status": "pass", "detail": "正常负载 0 报错"})

    findings = list(payload.get("findings", [])) + auto_p1_findings
    blockers = [
        f for f in findings
        if f.get("status", "active") == "active"
        and f.get("confidence", "confirmed") == "confirmed"
        and (f.get("type") == "P0" or (f.get("type") == "B" and f.get("blocking")))
    ]
    if blockers:
        checks.append({"id": "ACTIVE_BLOCKERS", "status": "fail", "detail": f"存在 {len(blockers)} 条活跃确认 P0/阻断 B"})
    else:
        checks.append({"id": "ACTIVE_BLOCKERS", "status": "pass", "detail": "无活跃阻断 P0/B"})

    # 7. Veto checklist
    veto = payload.get("veto", {})
    veto_hits = [k for k, v in veto.items() if v is True]
    veto_untested = [k for k, v in veto.items() if v is None]
    if veto_hits:
        checks.append({"id": "VETO", "status": "fail", "detail": f"命中一票否决：{', '.join(veto_hits)}"})
    elif veto_untested and platform != "internal":
        checks.append({"id": "VETO", "status": "untested", "detail": f"否决项未测：{', '.join(veto_untested)}"})
    elif veto_untested:
        checks.append({"id": "VETO", "status": "warning", "detail": f"内部档缺否决记录：{', '.join(veto_untested)}"})
    else:
        checks.append({"id": "VETO", "status": "pass", "detail": "适用否决项清零"})

    # 8. Platform-specific checks (WeChat / Steam)
    if platform in ("wechat", "wechat_ua"):
        wc = payload.get("wechat", {})
        ps = wc.get("perf_score")
        mb = wc.get("main_package_mb")
        if ps is None or mb is None:
            checks.append({"id": "WECHAT_TECH", "status": "untested", "detail": "微信缺 perf_score 或 main_package_mb"})
        elif ps < 80 or mb > 4.0:
            checks.append({"id": "WECHAT_TECH", "status": "fail", "detail": f"微信指标未过(perf={ps}<80 或 主包={mb}MB>4MB)"})
        else:
            checks.append({"id": "WECHAT_TECH", "status": "pass", "detail": f"微信性能分 {ps}，主包 {mb}MB"})

    if platform in ("steam_demo", "steam_release"):
        stage = "S1" if platform == "steam_demo" else "S2"
        checks.extend(_eval_steam_checks(stage, payload.get("steam", {}), human_cal_ok))

    # Rank improvements by gate_blocking -> priority_score
    ranked_imps = []
    for imp in payload.get("improvements", []):
        gain = float(imp.get("expected_weighted_gain", 0.0))
        conf = CONFIDENCE_FACTOR.get(str(imp.get("confidence", "中")).lower(), 0.6)
        eff = EFFORT_FACTOR.get(str(imp.get("effort", "M")).upper(), 3.0)
        prio = round(gain * conf / eff, 4)
        ranked_imps.append({**imp, "priority_score": prio})
    ranked_imps.sort(key=lambda x: (not bool(x.get("gate_blocking")), -x["priority_score"]))

    # Final status
    has_fail = any(c["status"] == "fail" for c in checks)
    has_untested = any(c["status"] == "untested" for c in checks)
    overall_status = "fail" if has_fail else ("untested" if has_untested else "pass")
    blocking_reasons = [f"[{c['id']}] {c['detail']}" for c in checks if c["status"] in ("fail", "untested")]

    # Round delta
    prev_scores = payload.get("previous_scores", {})
    deltas = {}
    for d, info in eff_dims.items():
        if d in prev_scores and info["score"] is not None:
            diff = round(info["score"] - float(prev_scores[d]), 2)
            deltas[d] = {"prev": float(prev_scores[d]), "curr": info["score"], "delta": diff, "regression_alert": diff <= -0.5}

    return {
        "game": payload.get("game", "未命名项目"),
        "round": round_id,
        "platform": platform,
        "scoring_version": "v2.1-art-first (方案A: 美术38/玩法30/体验技术32)",
        "human_calibrated": human_cal_ok,
        "bot_only_ceiling": 4.51,
        "proxy_capped_at_4_5": proxy_capped,
        "weighted_score": final_weighted,
        "raw_weighted_score": raw_weighted,
        "legacy_12dim_simple_avg": legacy_avg,
        "group_scores": group_scores,
        "subanchors": sub_results,
        "subanchor_notes": sub_notes,
        "dimensions": eff_dims,
        "checks": checks,
        "status": overall_status,
        "blocking_reasons": blocking_reasons,
        "findings": findings,
        "improvements": ranked_imps,
        "deltas": deltas,
    }


def render_rubric_markdown(res: dict[str, Any]) -> str:
    lines = [
        f"# {res['game']} · {res['round']} 试玩评测报告（`{res['platform']}` · 方案 A）",
        "",
        "## 1. 总览结论与门槛表",
        "",
        f"- **放行判定**：`{res['status'].upper()}` | **方案 A 加权总分**：`{res['weighted_score']}`（旧 12 维简单平均参考：`{res['legacy_12dim_simple_avg']}`）",
        f"- **三组小计**：美术 `{res['group_scores']['art']}`（38%） / 玩法 `{res['group_scores']['gameplay']}`（30%） / 体验技术 `{res['group_scores']['experience_tech']}`（32%）",
        f"- **真人校准**：`{'已校准' if res['human_calibrated'] else '未校准（AI 主观维封顶 4.0，综合代评封顶 4.5，纯 Bot 理论上限 4.51）'}`",
    ]
    if res["blocking_reasons"]:
        lines.append("- **阻断原因**：" + "；".join(res["blocking_reasons"]))
    lines.extend([
        "",
        "| 维度 | 权重 | 最终分 | 证据等级 | 评分者 | 封顶/说明 | 引用证据 |",
        "| --- | ---: | ---: | :---: | :---: | --- | --- |",
    ])
    for d, info in res["dimensions"].items():
        sc_str = "不适用" if info["not_applicable"] else ("未测" if info["score"] is None else f"{info['score']:.1f}")
        cap_str = ", ".join(info["caps_applied"]) if info["caps_applied"] else "-"
        lines.append(
            f"| {d} | {info['weight']}% | {sc_str} | {info['evidence_level']} | {info['rater']} | {cap_str} | {info['reference'] or '-'} |"
        )

    lines.extend(["", "## 2. 美术闸门、一票否决与平台专项检查", ""])
    if res["subanchors"]:
        sub_str = " · ".join(f"{k}={v if v is not None else '未测'}" for k, v in res["subanchors"].items())
        lines.append(f"- **D11A 子锚点**：{sub_str}")
    for note in res["subanchor_notes"]:
        lines.append(f"- 注：{note}")
    lines.extend(["", "| 检查项 | 状态 | 详情 |", "| --- | :---: | --- |"])
    for c in res["checks"]:
        lines.append(f"| `{c['id']}` | `{c['status']}` | {c['detail']} |")

    lines.extend(["", "## 3. 关键会话发现台账（P0 → 阻断 B → P1 → P2 → 亮点 L）", ""])
    if res["findings"]:
        for f in res["findings"]:
            lines.append(
                f"- **[{f.get('type', 'P1')}] `{f.get('id', '-')}`**（{f.get('confidence', 'confirmed')}）"
                f"：{f.get('title')}（维度 `{f.get('dimensions', [])}`，证据 `{f.get('evidence', '-')}`）"
            )
    else:
        lines.append("- 本轮无登记发现项。")

    lines.extend(["", "## 4. 可派活 P0/P1/P2 改进清单（按门槛阻塞与性价比排序）", ""])
    if res["improvements"]:
        for idx, imp in enumerate(res["improvements"], 1):
            blk = "【卡门槛】" if imp.get("gate_blocking") else ""
            lines.append(
                f"{idx}. {blk}**`{imp.get('id', f'I{idx:02d}')}` {imp.get('title', '')}** "
                f"— 预计加权提分 `+{imp.get('expected_weighted_gain', 0)}` | 工作量 `{imp.get('effort', 'M')}` "
                f"| 置信度 `{imp.get('confidence', '中')}` | 排序分 `{imp['priority_score']}`"
            )
            if imp.get("change"):
                lines.append(f"   - 改法：{imp['change']} | 验收：{imp.get('acceptance', '复测达标')}")
    else:
        lines.append("- 暂无待派活改进项。")

    lines.extend(["", "## 5. 红线声明与轮次 Delta", ""])
    if res["deltas"]:
        for d, dl in res["deltas"].items():
            warn = " ⚠️ 退步>=0.5" if dl["regression_alert"] else ""
            lines.append(f"- `{d}`：{dl['prev']:.1f} → {dl['curr']:.1f}（`{dl['delta']:+.2f}`）{warn}")
    else:
        lines.append("- 首次评测或未提供上轮基准分。")
    lines.append(
        "- **对外动作红线**：通过内部门槛不等于对外批准；上传平台、付费、公开商店页或正式发售须由项目负责人逐次批准。"
    )
    return "\n".join(lines) + "\n"


# --- Subcommand 2: repo-health ---

SKIP_DIRS = {".git", "node_modules", "__pycache__", ".venv", "venv", "dist", "build", "exports"}
CODE_EXTS = {".js", ".ts", ".mjs", ".cjs", ".py", ".gd", ".cs", ".sh", ".ps1"}

SWALLOW_PATTERNS = [
    ("TEST_SWALLOW_OR_TRUE", "P0", re.compile(r"\|\|\s*(?:true|exit\s+0)\b")),
    ("TEST_SET_PLUS_E", "P1", re.compile(r"\bset\s+\+e\b")),
    ("TEST_EXIT_ZERO_AFTER_FAIL", "P0", re.compile(r"(?:fail|error|assert).{0,60}(?:exit\s*\(\s*0\s*\)|exit\s+0\b)", re.IGNORECASE)),
]
RNG_PATTERN = re.compile(
    r"\b(?:Math\.random|random\.(?:random|randint|choice|choices|uniform|shuffle|randrange)|randf|randi|Random\.Range)\s*\("
)
TEST_FILE_HINT = re.compile(r"(?:test|spec|regress|ci|check|verify)", re.IGNORECASE)
VISUAL_FILE_HINT = re.compile(r"(?:vfx|fx|particle|render|draw|anim|shader|screen_shake|blood|visual)", re.IGNORECASE)
ALLOW_COMMENT = re.compile(r"(?:visualRng|visual_rng|rng-ok|allow-random|seed)", re.IGNORECASE)


def scan_repo_health(root: Path) -> dict[str, Any]:
    findings: list[dict[str, Any]] = []
    scanned_files = 0

    for p in sorted(root.rglob("*")):
        if not p.is_file():
            continue
        if any(part in SKIP_DIRS for part in p.parts):
            continue
        if p.suffix.lower() not in CODE_EXTS:
            continue
        scanned_files += 1
        rel = p.relative_to(root).as_posix()
        try:
            lines = p.read_text(encoding="utf-8-sig", errors="replace").splitlines()
        except OSError:
            continue

        is_test = bool(TEST_FILE_HINT.search(rel))
        is_visual = bool(VISUAL_FILE_HINT.search(rel))

        for lineno, line in enumerate(lines, 1):
            stripped = line.strip()
            if not stripped or stripped.startswith(("//", "#", "*")):
                continue

            if is_test:
                for rule_id, sev, pat in SWALLOW_PATTERNS:
                    if pat.search(line):
                        findings.append({
                            "severity": sev,
                            "rule": rule_id,
                            "file": rel,
                            "line": lineno,
                            "snippet": stripped[:120],
                            "advice": "测试脚本断言或子命令失败必须返回非零退出码（exit 1），严禁吞错返回 0。",
                        })

            if RNG_PATTERN.search(line) and not ALLOW_COMMENT.search(line):
                if is_visual:
                    findings.append({
                        "severity": "P1",
                        "rule": "VISUAL_UNROUTED_RNG",
                        "file": rel,
                        "line": lineno,
                        "snippet": stripped[:120],
                        "advice": "画面/特效随机应显式走专用 visualRng，避免误消耗或污染全局/战斗确定性随机流。",
                    })
                elif not is_test:
                    findings.append({
                        "severity": "P0",
                        "rule": "LOGIC_UNSEEDED_RNG",
                        "file": rel,
                        "line": lineno,
                        "snippet": stripped[:120],
                        "advice": "玩法/规则层禁止裸调全局随机，请改用按战斗/世界种子派生的确定性 PRNG。",
                    })

    p0 = sum(1 for f in findings if f["severity"] == "P0")
    p1 = sum(1 for f in findings if f["severity"] == "P1")
    return {
        "root": root.as_posix(),
        "scanned_files": scanned_files,
        "status": "PASS" if not findings else "FAIL",
        "summary": {"total": len(findings), "P0": p0, "P1": p1},
        "findings": findings,
    }


def render_repo_markdown(res: dict[str, Any]) -> str:
    lines = [
        "# 工程健康度审计报告（退出码铁律 & 随机流分流）",
        "",
        f"- **扫描目录**：`{res['root']}`（扫描文件数：`{res['scanned_files']}`）",
        f"- **总判定**：`{res['status']}`（P0: `{res['summary']['P0']}` / P1: `{res['summary']['P1']}`）",
        "",
    ]
    if res["findings"]:
        lines.extend(["| 级别 | 规则 | 文件:行号 | 代码片段 | 建议 |", "| :---: | --- | --- | --- | --- |"])
        for f in res["findings"]:
            snip = f["snippet"].replace("|", "\\|")
            lines.append(f"| `{f['severity']}` | `{f['rule']}` | `{f['file']}:{f['line']}` | `{snip}` | {f['advice']} |")
    else:
        lines.append("未发现测试吞非零退出码或未分流裸随机调用。")
    return "\n".join(lines) + "\n"


def _sample_rubric_payload() -> dict[str, Any]:
    return {
        "game": "示例战术RPG",
        "round": "r12",
        "platform": "steam_release",
        "normal_load_errors": 0,
        "art_gate_concept": {"A1": 4.2, "A2": 4.2, "A3": 4.2, "A6": 4.2, "approved_by": "制作人"},
        "human_calibration": {
            "records": [
                {"round": "r12", "reviewer": "h1", "reviewer_type": "human"},
                {"round": "r12", "reviewer": "h2", "reviewer_type": "human"},
                {"round": "r12", "reviewer": "h3", "reviewer_type": "human"},
            ]
        },
        "dimensions": {
            "D11A": {
                "evidence_level": "E3",
                "rater": "human",
                "reference": "shots/art_sheet.png",
                "subanchors": {
                    "A1": {"score": 4.5},
                    "A2": {"score": 4.5},
                    "A3": {"score": 4.5},
                    "A4": {"score": 4.5},
                    "A5": {"score": 4.5},
                    "A6": {"score": 4.5},
                },
            },
            "D3": {"score": 4.5, "evidence_level": "E3", "rater": "human", "reference": "rec/combat_60fps.mp4"},
            "D1": {"score": 4.6, "evidence_level": "E3", "rater": "bot", "reference": "metrics.json"},
            "D5": {"score": 4.6, "evidence_level": "E3", "rater": "bot", "reference": "metrics.json"},
            "D6": {"score": 4.5, "evidence_level": "E3", "rater": "bot", "reference": "metrics.json"},
            "D7": {"score": 4.6, "evidence_level": "E3", "rater": "bot", "reference": "metrics.json"},
            "D8": {"score": 4.5, "evidence_level": "E3", "rater": "bot", "reference": "metrics.json"},
            "D9": {"score": 4.6, "evidence_level": "E3", "rater": "bot", "reference": "metrics.json"},
            "D12": {"score": 4.8, "evidence_level": "E3", "rater": "bot", "reference": "platform.json"},
            "D2": {"score": 4.8, "evidence_level": "E3", "rater": "bot", "reference": "rec/input.mp4"},
            "D10": {"score": 4.3, "evidence_level": "E2", "rater": "human", "reference": "shots/result.png"},
            "D4": {"score": 4.5, "evidence_level": "E3", "rater": "bot", "reference": "metrics.json"},
            "D11B": {"score": 4.4, "evidence_level": "E2", "rater": "human", "reference": "audio/lufs.json"},
        },
        "veto": {"v01_error_or_crash": False, "v02_lookalike_majority": False, "v07_ai_disclosure_missing_or_false": False},
        "steam": {
            "build": {
                "clean_install_win64_ok": True,
                "clean_install_runs": 10,
                "crash_count": 0,
                "menu_exit_ok": True,
                "steam_overlay_ok": True,
                "min_spec": "i5-8400 / 8GB / GTX 1050",
                "min_spec_fps_avg_1080p": 60,
                "min_spec_p95_frame_ms": 16,
                "languages_in_build": ["english", "schinese"],
                "local_save_ok": True,
            },
            "input": {
                "kbm_full": True,
                "controller_full": True,
                "gamepad_text_input_ok": "n/a",
                "deck": {"min_text_px_1280x800": 14},
            },
            "playtest_5h": {
                "testers": [
                    {"tester_id": "t1", "hours_played": 5.5, "last_new_content_at_h": 5.0},
                    {"tester_id": "t2", "hours_played": 5.2, "last_new_content_at_h": 4.8},
                    {"tester_id": "t3", "hours_played": 6.0, "last_new_content_at_h": 5.2},
                ]
            },
            "retention_2h": {
                "testers": [
                    {"tester_id": "r1", "continue_at_2h": True, "softlock": False, "save_loss": False},
                    {"tester_id": "r2", "continue_at_2h": True, "softlock": False, "save_loss": False},
                    {"tester_id": "r3", "continue_at_2h": True, "softlock": False, "save_loss": False},
                    {"tester_id": "r4", "continue_at_2h": False, "softlock": False, "save_loss": False},
                ]
            },
            "store_assets": {"library_hero": {"safe_area_ok": True}, "screenshots": {"count": 6}},
            "content_survey": {"general_done": True, "has_mature_content": False, "mature_done": True},
            "ai_disclosure": {"ledger_matches_survey": True},
        },
        "previous_scores": {"D11A": 4.2, "D1": 4.4, "D12": 4.8},
        "improvements": [
            {
                "id": "I001",
                "title": "强化终局结算页下一目标提示",
                "gate_blocking": False,
                "expected_weighted_gain": 0.04,
                "effort": "S",
                "confidence": "高",
                "change": "结算页展示下一解锁进度条与一键重开",
                "acceptance": "结算页可见进度且 1 键重开",
            }
        ],
    }


def run_rubric_self_test(fmt: str) -> int:
    # 1. Calibrated Steam S2 passing case
    s2_pass = evaluate_rubric(_sample_rubric_payload(), platform_override="steam_release")
    # 2. Uncalibrated Bot case: subjective dims capped at 4.0, proxy <= 4.5, S2 fails
    bot_payload = _sample_rubric_payload()
    bot_payload["human_calibration"] = {"records": []}
    bot_payload["dimensions"]["D11A"]["rater"] = "bot"
    bot_payload["dimensions"]["D3"]["rater"] = "bot"
    bot_payload["dimensions"]["D10"]["rater"] = "bot"
    bot_payload["dimensions"]["D11B"]["rater"] = "bot"
    bot_payload["dimensions"]["D11A"]["subanchors"]["A3"]["score"] = 3.5  # drop >=0.5 vs 4.2 concept
    s2_bot_fail = evaluate_rubric(bot_payload, platform_override="steam_release")

    ok = (
        s2_pass["status"] == "pass"
        and s2_pass["weighted_score"] >= 4.5
        and s2_bot_fail["status"] == "fail"
        and s2_bot_fail["dimensions"]["D3"]["score"] == 4.0
        and any(c["id"] == "ART_LIVE_DROP" for c in s2_bot_fail["checks"])
    )
    if fmt == "json":
        print(json.dumps({"self_test": "PASS" if ok else "FAIL", "s2_pass": s2_pass, "s2_bot_fail": s2_bot_fail}, ensure_ascii=False, indent=2))
    else:
        print(render_rubric_markdown(s2_pass))
        print(f"---\n### 自检结论：`{'PASS' if ok else 'FAIL'}`（未校准 Bot 场景正确触发主观封顶 4.0、实现掉色告警与 S2 拦截）")
    return 0 if ok else 1


def run_repo_self_test(fmt: str) -> int:
    with tempfile.TemporaryDirectory() as td:
        root = Path(td)
        (root / "src").mkdir()
        (root / "tests").mkdir()
        (root / "src" / "combat.js").write_text("function rollHit() { return Math.random() * 20; }\n", encoding="utf-8")
        (root / "src" / "vfx_blood.js").write_text("function splatter() { return Math.random() * 360; }\n", encoding="utf-8")
        (root / "src" / "good_rng.js").write_text("function rollOk(rng) { return rng.next(); }\n", encoding="utf-8")
        (root / "tests" / "run_regress.sh").write_text("#!/bin/bash\nnode tests/smoke.js || true\n", encoding="utf-8")
        res = scan_repo_health(root)
    rules = {f["rule"] for f in res["findings"]}
    expected = {"LOGIC_UNSEEDED_RNG", "VISUAL_UNROUTED_RNG", "TEST_SWALLOW_OR_TRUE"}
    ok = res["status"] == "FAIL" and expected.issubset(rules)
    if fmt == "json":
        print(json.dumps({"self_test": "PASS" if ok else "FAIL", "scan": res}, ensure_ascii=False, indent=2))
    else:
        print(render_repo_markdown(res))
        print(f"### 自检结论：`{'PASS' if ok else 'FAIL'}`（成功捕获规则：{', '.join(sorted(expected & rules))}）")
    return 0 if ok else 1


def main() -> int:
    parser = argparse.ArgumentParser(description="游戏开发质量与试玩评测综合审计脚本（rubric / repo-health）。")
    sub = parser.add_subparsers(dest="cmd", required=True)

    p_rub = sub.add_parser("rubric", help="按方案 A 权重、美术闸门、AI 封顶与平台线计算 D1-D12 并输出五段式报告")
    p_rub.add_argument("--input", type=str, help="评测数据 JSON 文件路径")
    p_rub.add_argument("--platform", choices=sorted(PLATFORM_GATES.keys()), help="覆盖目标平台档")
    p_rub.add_argument("--format", choices=["md", "json"], default="md", help="输出格式")
    p_rub.add_argument("--out", type=str, help="可选输出文件路径")
    p_rub.add_argument("--self-test", action="store_true", help="运行内置 Steam S2 与 Bot 封顶自检")

    p_rep = sub.add_parser("repo-health", help="扫描测试脚本吞非零退出码隐患与未分流随机调用")
    p_rep.add_argument("--root", type=str, help="待扫描项目根目录")
    p_rep.add_argument("--format", choices=["md", "json"], default="md", help="输出格式")
    p_rep.add_argument("--out", type=str, help="可选输出文件路径")
    p_rep.add_argument("--self-test", action="store_true", help="运行内置临时仓库缺陷检测自检")

    args = parser.parse_args()
    if args.cmd == "rubric":
        if args.self_test:
            return run_rubric_self_test(args.format)
        if not args.input:
            p_rub.error("请提供 --input <eval.json> 或 --self-test")
        payload = json.loads(Path(args.input).read_text(encoding="utf-8-sig"))
        res = evaluate_rubric(payload, platform_override=args.platform)
        text = json.dumps(res, ensure_ascii=False, indent=2) + "\n" if args.format == "json" else render_rubric_markdown(res)
        if args.out:
            Path(args.out).write_text(text, encoding="utf-8", newline="\n")
        else:
            sys.stdout.write(text)
        return 0 if res["status"] == "pass" else 1

    if args.cmd == "repo-health":
        if args.self_test:
            return run_repo_self_test(args.format)
        if not args.root:
            p_rep.error("请提供 --root <project_dir> 或 --self-test")
        res = scan_repo_health(Path(args.root))
        text = json.dumps(res, ensure_ascii=False, indent=2) + "\n" if args.format == "json" else render_repo_markdown(res)
        if args.out:
            Path(args.out).write_text(text, encoding="utf-8", newline="\n")
        else:
            sys.stdout.write(text)
        return 0 if res["status"] == "PASS" else 1

    return 2


if __name__ == "__main__":
    raise SystemExit(main())
