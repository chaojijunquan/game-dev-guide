#!/usr/bin/env python3
"""
iso_arpg_moveset_auditor.py - 斜俯视 ARPG（《恶意不息》式）招式表静态审计。

检查一份 JSON 招式表是否符合 references/wicked-combat-design.md 的设计口径：
  - 出招承诺：起手帧下限、收招 >= 起手（重量感）
  - 体力经济：完整轻攻击连招 <= 体力上限 70%，打完仍留得出一次闪避
  - 闪避形态：无敌帧占比、按负重档位的总帧与体力
  - 防御：弹反窗口区间、落空硬直
  - 敌人读招：普通起手 >= 16f，红光不可挡 >= 24f，收招反击空档 >= 20f
  - 打击感：单招顿帧上限、1 秒滚动顿帧 <= 18f、特效屏占比 <= 10%、缓冲 6–14f

用法：
  python iso_arpg_moveset_auditor.py --self-test [--format md|json]
  python iso_arpg_moveset_auditor.py --input moveset.json [--format md|json]

退出码：0 = 无 P0 问题（或自测通过）；1 = 存在 P0 问题；2 = 输入错误。
"""
from __future__ import annotations

import argparse
import json
import sys
from typing import Any

WEIGHT_RULES: dict[str, dict[str, Any]] = {
    "light":  {"min_startup": 6,  "max_hitstop": 5,  "dodge_frames": (12, 20), "dodge_stamina": (10, 18), "parry": (4, 8)},
    "medium": {"min_startup": 9,  "max_hitstop": 8,  "dodge_frames": (20, 30), "dodge_stamina": (16, 24), "parry": (6, 12)},
    "heavy":  {"min_startup": 16, "max_hitstop": 10, "dodge_frames": (30, 42), "dodge_stamina": (22, 34), "parry": (4, 8)},
}

ENEMY_MIN_STARTUP = 16
ENEMY_MIN_RED_STARTUP = 24
ENEMY_MIN_PUNISH_GAP = 20
COMBO_STAMINA_RATIO = 0.70
HITSTOP_BUDGET_PER_SEC = 18
VFX_COVERAGE_MAX = 10.0
BUFFER_RANGE = (6, 14)


def _issue(sev: str, code: str, where: str, msg: str) -> dict[str, str]:
    return {"severity": sev, "code": code, "where": where, "message": msg}


def audit(data: dict[str, Any]) -> list[dict[str, str]]:
    issues: list[dict[str, str]] = []
    weight = data.get("weight", "medium")
    if weight not in WEIGHT_RULES:
        return [_issue("P0", "BAD_WEIGHT", "weight", f"未知负重档位 '{weight}'，应为 light/medium/heavy")]
    rule = WEIGHT_RULES[weight]
    stamina_max = float(data.get("stamina_max", 100))

    # 1. 出招承诺 + 2. 打击感单招上限
    for mv in data.get("moves", []):
        name = mv.get("name", "?")
        s, a, r = int(mv.get("startup", 0)), int(mv.get("active", 0)), int(mv.get("recovery", 0))
        if s < rule["min_startup"]:
            issues.append(_issue("P0", "STARTUP_TOO_FAST", name,
                                 f"起手 {s}f < {weight} 档下限 {rule['min_startup']}f，失去出招承诺"))
        if r < s:
            issues.append(_issue("P1", "RECOVERY_SHORTER_THAN_STARTUP", name,
                                 f"收招 {r}f < 起手 {s}f，挥完立刻能动，重量感不足"))
        if a <= 0:
            issues.append(_issue("P0", "NO_ACTIVE_FRAMES", name, "判定帧必须 >= 1f"))
        hs = int(mv.get("hitstop", 0))
        if hs > rule["max_hitstop"]:
            issues.append(_issue("P0", "HITSTOP_TOO_LONG", name,
                                 f"单次顿帧 {hs}f > {weight} 档上限 {rule['max_hitstop']}f"))
        if mv.get("cancel_into_dodge_from", 0) and int(mv["cancel_into_dodge_from"]) <= s:
            issues.append(_issue("P0", "CANCEL_DURING_STARTUP", name, "起手阶段允许翻滚取消，破坏出招承诺"))

    # 3. 体力经济
    combo = [m for m in data.get("moves", []) if m.get("in_light_combo")]
    if combo:
        total = sum(float(m.get("stamina", 0)) for m in combo)
        dodge_cost = float(data.get("dodge", {}).get("stamina", 0))
        if total > stamina_max * COMBO_STAMINA_RATIO:
            issues.append(_issue("P0", "COMBO_STAMINA_OVERFLOW", "light_combo",
                                 f"整套轻连招体力 {total:.0f} > 上限 {stamina_max:.0f} 的 70%（{stamina_max*COMBO_STAMINA_RATIO:.0f}）"))
        if total + dodge_cost > stamina_max:
            issues.append(_issue("P0", "NO_ESCAPE_AFTER_COMBO", "light_combo",
                                 f"连招 {total:.0f} + 闪避 {dodge_cost:.0f} > {stamina_max:.0f}，打完无法脱身"))
        if total < stamina_max * 0.25:
            issues.append(_issue("P1", "COMBO_TOO_CHEAP", "light_combo",
                                 f"整套轻连招只用 {total:.0f} 体力，体力几乎不构成取舍"))

    # 4. 闪避
    dodge = data.get("dodge")
    if dodge:
        tf = int(dodge.get("total", 0))
        lo, hi = rule["dodge_frames"]
        if not lo <= tf <= hi:
            issues.append(_issue("P1", "DODGE_FRAMES_OFF_TIER", "dodge", f"闪避总帧 {tf}f 不在 {weight} 档 {lo}–{hi}f"))
        sc = float(dodge.get("stamina", 0))
        slo, shi = rule["dodge_stamina"]
        if not slo <= sc <= shi:
            issues.append(_issue("P1", "DODGE_STAMINA_OFF_TIER", "dodge", f"闪避体力 {sc:.0f} 不在 {weight} 档 {slo}–{shi}"))
        iframes = int(dodge.get("iframes", 0))
        if tf and iframes / tf > 0.55:
            issues.append(_issue("P0", "IFRAMES_TOO_GENEROUS", "dodge",
                                 f"无敌帧 {iframes}/{tf}f 占比 {iframes/tf:.0%} > 55%，闪避变成无脑无敌"))
        if iframes < 8:
            issues.append(_issue("P1", "IFRAMES_TOO_STINGY", "dodge", f"无敌帧 {iframes}f < 8f，正常反应很难闪过"))

    # 5. 防御
    guard = data.get("guard")
    if guard:
        pw = int(guard.get("parry_window", 0))
        plo, phi = rule["parry"]
        if not plo <= pw <= phi:
            issues.append(_issue("P0", "PARRY_WINDOW_OFF_TIER", "guard", f"弹反窗口 {pw}f 不在 {weight} 档 {plo}–{phi}f"))
        if int(guard.get("parry_whiff_recovery", 0)) < 14:
            issues.append(_issue("P0", "PARRY_SPAM_SAFE", "guard", "弹反落空硬直 < 14f，玩家可以无脑狂按弹反"))

    # 6. 敌人读招
    for em in data.get("enemy_moves", []):
        name = em.get("name", "?")
        s = int(em.get("startup", 0))
        if em.get("unblockable") and s < ENEMY_MIN_RED_STARTUP:
            issues.append(_issue("P0", "RED_TELEGRAPH_TOO_SHORT", name,
                                 f"红光不可挡起手 {s}f < {ENEMY_MIN_RED_STARTUP}f，玩家来不及反应"))
        elif s < ENEMY_MIN_STARTUP:
            issues.append(_issue("P0", "ENEMY_STARTUP_UNREADABLE", name,
                                 f"敌招起手 {s}f < {ENEMY_MIN_STARTUP}f，读不出来"))
        if int(em.get("recovery", 0)) < ENEMY_MIN_PUNISH_GAP:
            issues.append(_issue("P1", "NO_PUNISH_GAP", name,
                                 f"敌招收招 {em.get('recovery')}f < {ENEMY_MIN_PUNISH_GAP}f，读招后无法惩罚"))

    # 7. 打击感护栏
    hf = data.get("hitfeel", {})
    if hf:
        peak = int(hf.get("peak_hitstop_per_sec", 0))
        if peak > HITSTOP_BUDGET_PER_SEC:
            issues.append(_issue("P0", "HITSTOP_BUDGET_OVERFLOW", "hitfeel",
                                 f"1 秒滚动顿帧 {peak}f > {HITSTOP_BUDGET_PER_SEC}f"))
        cov = float(hf.get("vfx_screen_coverage_pct", 0))
        if cov > VFX_COVERAGE_MAX:
            issues.append(_issue("P0", "VFX_LIGHT_POLLUTION", "hitfeel",
                                 f"特效屏占比 {cov:.1f}% > {VFX_COVERAGE_MAX:.0f}%"))
        if hf.get("fullscreen_flash"):
            issues.append(_issue("P0", "FULLSCREEN_FLASH", "hitfeel", "禁止全屏闪白，闪白只落在受击者身上"))
        if hf.get("freeze_input_during_hitstop"):
            issues.append(_issue("P0", "INPUT_FROZEN_IN_HITSTOP", "hitfeel", "顿帧期间输入必须继续进缓冲"))
        buf = int(hf.get("buffer_frames", 0))
        if not BUFFER_RANGE[0] <= buf <= BUFFER_RANGE[1]:
            issues.append(_issue("P1", "BUFFER_OFF_RANGE", "hitfeel",
                                 f"输入缓冲 {buf}f 不在 {BUFFER_RANGE[0]}–{BUFFER_RANGE[1]}f"))
        if hf.get("knockback_during_hitstop"):
            issues.append(_issue("P1", "KNOCKBACK_BEFORE_HITSTOP_END", "hitfeel", "击退应在顿帧结束后才开始"))
    return issues


GOOD_SAMPLE: dict[str, Any] = {
    "weight": "medium",
    "stamina_max": 100,
    "moves": [
        {"name": "light1", "startup": 11, "active": 4, "recovery": 15, "stamina": 12, "hitstop": 3, "in_light_combo": True, "cancel_into_dodge_from": 22},
        {"name": "light2", "startup": 10, "active": 4, "recovery": 15, "stamina": 12, "hitstop": 3, "in_light_combo": True},
        {"name": "light3", "startup": 14, "active": 5, "recovery": 21, "stamina": 14, "hitstop": 4, "in_light_combo": True},
        {"name": "charged", "startup": 10, "active": 5, "recovery": 26, "stamina": 26, "hitstop": 8},
    ],
    "dodge": {"total": 26, "iframes": 12, "stamina": 20},
    "guard": {"parry_window": 10, "parry_whiff_recovery": 18},
    "enemy_moves": [
        {"name": "sweep", "startup": 18, "recovery": 24},
        {"name": "delayed_smash", "startup": 32, "recovery": 30},
        {"name": "red_lunge", "startup": 26, "recovery": 34, "unblockable": True},
    ],
    "hitfeel": {"peak_hitstop_per_sec": 14, "vfx_screen_coverage_pct": 4.5, "fullscreen_flash": False,
                "freeze_input_during_hitstop": False, "buffer_frames": 10, "knockback_during_hitstop": False},
}

BAD_SAMPLE: dict[str, Any] = {
    "weight": "heavy",
    "stamina_max": 100,
    "moves": [
        {"name": "light1", "startup": 6, "active": 6, "recovery": 4, "stamina": 40, "hitstop": 14, "in_light_combo": True, "cancel_into_dodge_from": 3},
        {"name": "light2", "startup": 8, "active": 0, "recovery": 10, "stamina": 56, "hitstop": 6, "in_light_combo": True},
    ],
    "dodge": {"total": 20, "iframes": 16, "stamina": 10},
    "guard": {"parry_window": 14, "parry_whiff_recovery": 6},
    "enemy_moves": [
        {"name": "jab", "startup": 8, "recovery": 10},
        {"name": "red_grab", "startup": 14, "recovery": 40, "unblockable": True},
    ],
    "hitfeel": {"peak_hitstop_per_sec": 30, "vfx_screen_coverage_pct": 28, "fullscreen_flash": True,
                "freeze_input_during_hitstop": True, "buffer_frames": 2, "knockback_during_hitstop": True},
}

EXPECTED_BAD_CODES = {
    "STARTUP_TOO_FAST", "RECOVERY_SHORTER_THAN_STARTUP", "NO_ACTIVE_FRAMES", "HITSTOP_TOO_LONG",
    "CANCEL_DURING_STARTUP", "COMBO_STAMINA_OVERFLOW", "NO_ESCAPE_AFTER_COMBO", "DODGE_FRAMES_OFF_TIER",
    "DODGE_STAMINA_OFF_TIER", "IFRAMES_TOO_GENEROUS", "PARRY_WINDOW_OFF_TIER", "PARRY_SPAM_SAFE",
    "RED_TELEGRAPH_TOO_SHORT", "ENEMY_STARTUP_UNREADABLE", "NO_PUNISH_GAP", "HITSTOP_BUDGET_OVERFLOW",
    "VFX_LIGHT_POLLUTION", "FULLSCREEN_FLASH", "INPUT_FROZEN_IN_HITSTOP", "BUFFER_OFF_RANGE",
    "KNOCKBACK_BEFORE_HITSTOP_END",
}


def render(issues: list[dict[str, str]], fmt: str, title: str) -> str:
    if fmt == "json":
        return json.dumps({"title": title, "issues": issues,
                           "p0": sum(1 for i in issues if i["severity"] == "P0")}, ensure_ascii=False, indent=2)
    lines = [f"### {title}", ""]
    if not issues:
        lines.append("无问题。")
        return "\n".join(lines)
    lines += ["| 级别 | 代码 | 位置 | 说明 |", "|---|---|---|---|"]
    for i in issues:
        lines.append(f"| {i['severity']} | `{i['code']}` | {i['where']} | {i['message']} |")
    return "\n".join(lines)


def self_test(fmt: str) -> int:
    good = audit(GOOD_SAMPLE)
    bad = audit(BAD_SAMPLE)
    bad_codes = {i["code"] for i in bad}
    missing = sorted(EXPECTED_BAD_CODES - bad_codes)
    ok = not good and not missing
    if fmt == "json":
        print(json.dumps({"self_test": "PASS" if ok else "FAIL", "good_issues": len(good),
                          "bad_issues": len(bad), "bad_codes_hit": len(EXPECTED_BAD_CODES) - len(missing),
                          "bad_codes_expected": len(EXPECTED_BAD_CODES), "missing": missing},
                         ensure_ascii=False, indent=2))
    else:
        print(render(good, "md", "合规样例（期望 0 个问题）"))
        print()
        print(render(bad, "md", "缺陷样例"))
        print()
        print(f"自测：{'PASS' if ok else 'FAIL'} · 合规样例 {len(good)} 个问题 · "
              f"缺陷代码命中 {len(EXPECTED_BAD_CODES) - len(missing)}/{len(EXPECTED_BAD_CODES)}"
              + (f" · 漏检 {missing}" if missing else ""))
    return 0 if ok else 1


def main(argv: list[str] | None = None) -> int:
    if hasattr(sys.stdout, "reconfigure"):
        try:
            sys.stdout.reconfigure(encoding="utf-8")
        except (AttributeError, ValueError):
            pass
    p = argparse.ArgumentParser(description="斜俯视 ARPG（《恶意不息》式）招式表静态审计")
    p.add_argument("--input", help="招式表 JSON 路径")
    p.add_argument("--self-test", action="store_true", help="用内置合规 / 缺陷样例自测")
    p.add_argument("--format", choices=["md", "json"], default="md")
    args = p.parse_args(argv)
    if args.self_test:
        return self_test(args.format)
    if not args.input:
        p.print_help()
        return 2
    try:
        with open(args.input, encoding="utf-8") as fh:
            data = json.load(fh)
    except (OSError, json.JSONDecodeError) as exc:
        print(f"读取失败：{exc}", file=sys.stderr)
        return 2
    issues = audit(data)
    print(render(issues, args.format, f"审计结果：{args.input}"))
    return 1 if any(i["severity"] == "P0" for i in issues) else 0


if __name__ == "__main__":
    sys.exit(main())
