#!/usr/bin/env python3
"""Event pacing simulator (60/100 days) & text-reward consistency auditor.

Zero external dependencies (Python 3 standard library only).
Subcommands:
  simulate  Run multi-seed 60/100-day event cooldown & starvation-weight simulation.
  audit     Audit event/quest JSON for EV_HINT coverage, origin protagonist-alive
            checks, gear tier caps, companion class/weapon/race-age consistency,
            and description-vs-reward mismatches.
  --self-test  Run both clean and defect-injected built-in test suites.
"""

from __future__ import annotations

import argparse
from collections import Counter
import json
from pathlib import Path
import random
import re
import sys
from typing import Any

CATEGORY_PROBS = (("good", 0.35), ("dilemma", 0.40), ("bad", 0.25))

WEAPON_KEYWORDS = {
    "sword": ("剑", "长剑", "短剑", "重剑", "剑客", "sword"),
    "axe": ("斧", "战斧", "手斧", "axe"),
    "bow": ("弓", "长弓", "短弓", "弩", "弓手", "bow", "crossbow"),
    "spear": ("枪", "长矛", "矛", "spear", "lance"),
    "mace": ("锤", "战锤", "连枷", "钉头锤", "mace", "hammer", "flail"),
    "staff": ("法杖", "魔杖", "法师", "staff", "wand"),
    "dagger": ("匕首", "短刀", "刺客", "dagger"),
}

CLASS_COMPATIBLE_WEAPONS = {
    "warrior": {"sword", "axe", "spear", "mace"},
    "swordsman": {"sword"},
    "archer": {"bow", "dagger"},
    "rogue": {"dagger", "sword", "bow"},
    "priest": {"mace", "staff"},
    "mage": {"staff", "dagger"},
    "paladin": {"sword", "mace", "spear"},
}

RACE_AGE_LIMITS = {
    "human": (16, 75),
    "elf": (20, 700),
    "dwarf": (20, 350),
    "halfling": (16, 140),
    "orc": (14, 60),
    "vampire": (18, 999),
}


def _pick_category(rng: random.Random, consecutive_bad_days: int) -> str:
    if consecutive_bad_days >= 2:
        # Anti-streak: forbid bad event after 2 consecutive bad days
        r = rng.random() * (0.35 + 0.40)
        return "good" if r < 0.35 else "dilemma"
    r = rng.random()
    acc = 0.0
    for cat, prob in CATEGORY_PROBS:
        acc += prob
        if r <= acc:
            return cat
    return "bad"


def simulate_pacing(
    events: list[dict[str, Any]],
    days: int = 60,
    runs: int = 20,
    seed: int = 42,
    max_per_day: int = 1,
    min_cooldown_hours: int = 12,
    max_hog_share: float = 0.12,
) -> dict[str, Any]:
    pool = [e for e in events if not e.get("exempt_cooldown", False)]
    if not pool:
        return {
            "status": "FAIL",
            "issues": [{"severity": "P0", "rule": "EMPTY_POOL", "detail": "No non-exempt random events in pool."}],
        }

    total_triggers_per_run: list[int] = []
    event_counts: Counter[str] = Counter()
    category_counts: Counter[str] = Counter()
    max_bad_streak_overall = 0
    cooldown_violations = 0

    for run_idx in range(runs):
        rng = random.Random(seed + run_idx * 997)
        last_event_hour = -999
        last_seen_day: dict[str, int] = {}
        ever_seen: set[str] = set()
        consecutive_bad_days = 0
        run_triggers = 0

        for day in range(1, days + 1):
            day_triggers = 0
            day_had_bad = False
            # 4h travel draw ticks (assume 16 active travel hours/day = 4 draws)
            for tick in range(4):
                now_hour = (day - 1) * 24 + tick * 4 + 4
                if day_triggers >= max_per_day:
                    continue
                if (now_hour - last_event_hour) < min_cooldown_hours:
                    continue
                days_since_last = max(0.0, (now_hour - last_event_hour) / 24.0) if last_event_hour >= 0 else float(day)
                trigger_prob = min(0.50, 0.03 + 0.055 * days_since_last)
                if rng.random() >= trigger_prob:
                    continue

                cat = _pick_category(rng, consecutive_bad_days)
                candidates = [
                    e for e in pool
                    if e.get("category") == cat
                    and (day - last_seen_day.get(e["id"], -999)) >= int(e.get("cooldown_days", 5))
                ]
                if not candidates:
                    candidates = [
                        e for e in pool
                        if (day - last_seen_day.get(e["id"], -999)) >= int(e.get("cooldown_days", 5))
                    ]
                if not candidates:
                    continue

                weights = []
                for e in candidates:
                    eid = e["id"]
                    base_w = float(e.get("base_weight", 5.0))
                    if eid not in ever_seen:
                        w = base_w + 15.0
                    else:
                        w = base_w + min(day - last_seen_day[eid], 30)
                    weights.append(max(0.1, w))

                chosen = rng.choices(candidates, weights=weights, k=1)[0]
                if last_event_hour >= 0 and (now_hour - last_event_hour) < min_cooldown_hours:
                    cooldown_violations += 1
                last_event_hour = now_hour
                last_seen_day[chosen["id"]] = day
                ever_seen.add(chosen["id"])
                event_counts[chosen["id"]] += 1
                category_counts[chosen["category"]] += 1
                day_triggers += 1
                run_triggers += 1
                if chosen["category"] == "bad":
                    day_had_bad = True

            if day_had_bad:
                consecutive_bad_days += 1
                max_bad_streak_overall = max(max_bad_streak_overall, consecutive_bad_days)
            elif day_triggers > 0:
                consecutive_bad_days = 0

        total_triggers_per_run.append(run_triggers)

    grand_total = sum(event_counts.values())
    avg_total = grand_total / runs if runs else 0.0
    target_low = round(20.0 * (days / 60.0), 1)
    target_high = round(30.0 * (days / 60.0), 1)

    issues: list[dict[str, Any]] = []
    if avg_total < target_low or avg_total > target_high:
        issues.append({
            "severity": "P1",
            "rule": "TOTAL_COUNT_OUT_OF_BAND",
            "detail": f"{days}-day avg triggers={avg_total:.1f}, outside target band [{target_low}, {target_high}].",
        })

    if max_bad_streak_overall >= 3:
        issues.append({
            "severity": "P0",
            "rule": "BAD_STREAK_EXCEEDED",
            "detail": f"Detected {max_bad_streak_overall} consecutive bad-event days (limit <=2).",
        })

    hog_events = []
    dead_events = []
    for e in pool:
        eid = e["id"]
        cnt = event_counts.get(eid, 0)
        share = (cnt / grand_total) if grand_total else 0.0
        if share > max_hog_share:
            hog_events.append({"id": eid, "count": cnt, "share": round(share, 4)})
        if cnt == 0:
            dead_events.append(eid)

    if hog_events:
        issues.append({
            "severity": "P1",
            "rule": "HOGGING_EVENT",
            "detail": f"{len(hog_events)} event(s) exceed {max_hog_share:.0%} share: {hog_events[:5]}.",
        })
    if dead_events:
        issues.append({
            "severity": "P1",
            "rule": "DEAD_EVENTS",
            "detail": f"{len(dead_events)} event(s) had 0 triggers across {runs} runs: {dead_events[:8]}.",
        })

    cat_shares = {
        k: round(category_counts.get(k, 0) / grand_total, 4) if grand_total else 0.0
        for k in ("good", "dilemma", "bad")
    }

    return {
        "mode": "simulate",
        "days": days,
        "runs": runs,
        "seed": seed,
        "pool_size": len(pool),
        "avg_triggers_per_run": round(avg_total, 2),
        "min_triggers": min(total_triggers_per_run),
        "max_triggers": max(total_triggers_per_run),
        "target_band": [target_low, target_high],
        "category_shares": cat_shares,
        "max_consecutive_bad_days": max_bad_streak_overall,
        "cooldown_violations": cooldown_violations,
        "hog_events": hog_events,
        "dead_events": dead_events,
        "top_events": [
            {"id": eid, "count": cnt, "share": round(cnt / grand_total, 4)}
            for eid, cnt in event_counts.most_common(5)
        ],
        "status": "PASS" if not issues else "FAIL",
        "issues": issues,
    }


def _detect_weapon_mentions(text: str) -> set[str]:
    low = text.lower()
    found: set[str] = set()
    for wtype, kws in WEAPON_KEYWORDS.items():
        if any(kw in low for kw in kws):
            found.add(wtype)
    return found


def audit_events(events: list[dict[str, Any]], max_gear_tier: int = 2) -> dict[str, Any]:
    issues: list[dict[str, Any]] = []
    for ev in events:
        eid = ev.get("id", "<unknown>")
        ev_text = f"{ev.get('title', '')} {ev.get('description', '')}"

        # 1. Origin protagonist-alive guard
        if ev.get("origin") and not ev.get("requires_protagonist_alive", False):
            issues.append({
                "severity": "P0",
                "event_id": eid,
                "rule": "ORIGIN_MISSING_ALIVE_CHECK",
                "detail": f"Origin event '{eid}' (origin={ev['origin']}) must check requires_protagonist_alive=true.",
            })

        # 2. Choices EV_HINT & reward checks
        for idx, ch in enumerate(ev.get("choices", [])):
            cid = ch.get("id", f"choice_{idx}")
            hint = str(ch.get("ev_hint", "")).strip()
            if not hint:
                issues.append({
                    "severity": "P1",
                    "event_id": eid,
                    "choice_id": cid,
                    "rule": "MISSING_EV_HINT",
                    "detail": f"Choice '{cid}' lacks EV_HINT consequence summary.",
                })

            combined_text = f"{ev_text} {ch.get('label', '')} {hint}"
            rewards = ch.get("rewards", {})
            if not isinstance(rewards, dict):
                rewards = {}

            # 2a. Equipment tier cap
            source_type = ev.get("source_type", "random")
            for item in rewards.get("items", []):
                tier = int(item.get("tier", 0))
                if source_type in ("random", "side", "encounter") and tier > max_gear_tier:
                    issues.append({
                        "severity": "P0",
                        "event_id": eid,
                        "choice_id": cid,
                        "rule": "GEAR_TIER_EXCEEDS_CAP",
                        "detail": (
                            f"Item '{item.get('name')}' has tier +{tier} > cap +{max_gear_tier} "
                            f"for source_type='{source_type}'."
                        ),
                    })

            # 2b. Promised weapon vs actual item weapon_type
            item_weapons = {item.get("weapon_type") for item in rewards.get("items", []) if item.get("weapon_type")}
            if item_weapons:
                mentioned = _detect_weapon_mentions(f"{ch.get('label', '')} {hint}")
                if mentioned and not (mentioned & item_weapons):
                    issues.append({
                        "severity": "P0",
                        "event_id": eid,
                        "choice_id": cid,
                        "rule": "ITEM_TEXT_MISMATCH",
                        "detail": f"Text promises weapon {sorted(mentioned)}, but reward gives {sorted(item_weapons)}.",
                    })

            # 2c. Explicit gold amount in text vs rewards.gold
            m_gold = re.search(r"([+\-]?\d+)\s*(?:金|金币|gold)", f"{ch.get('label', '')} {hint}", re.IGNORECASE)
            if m_gold and "gold" in rewards:
                stated = int(m_gold.group(1))
                actual = int(rewards["gold"])
                if abs(stated) != abs(actual) or (stated < 0 and actual > 0):
                    issues.append({
                        "severity": "P0",
                        "event_id": eid,
                        "choice_id": cid,
                        "rule": "GOLD_TEXT_MISMATCH",
                        "detail": f"Text states {stated} gold, actual reward is {actual}.",
                    })

            # 2d. Hidden negative penalty not mentioned in EV_HINT
            for res_key, label_kws in (
                ("morale", ("士气", "morale")),
                ("renown", ("名望", "renown")),
                ("honor", ("荣誉", "honor")),
                ("rations", ("口粮", "食物", "ration")),
            ):
                val = rewards.get(res_key, 0)
                if isinstance(val, (int, float)) and val < 0:
                    if not any(kw in hint.lower() for kw in label_kws):
                        issues.append({
                            "severity": "P1",
                            "event_id": eid,
                            "choice_id": cid,
                            "rule": "UNDISCLOSED_PENALTY",
                            "detail": f"Actual effect has {res_key}={val}, but EV_HINT omits it.",
                        })

            # 2e. Companion template consistency
            comp = rewards.get("companion")
            if isinstance(comp, dict):
                comp_name = f"{comp.get('name', '')} {comp.get('title', '')} {combined_text}"
                comp_class = str(comp.get("class", "")).lower()
                comp_weapon = str(comp.get("weapon_type", "")).lower()
                comp_race = str(comp.get("race", "")).lower()
                comp_age = comp.get("age")

                if not comp.get("creature_type"):
                    issues.append({
                        "severity": "P0",
                        "event_id": eid,
                        "choice_id": cid,
                        "rule": "MISSING_CREATURE_TYPE",
                        "detail": f"Companion '{comp.get('name')}' lacks creature_type registration.",
                    })

                allowed_weapons = CLASS_COMPATIBLE_WEAPONS.get(comp_class)
                if allowed_weapons and comp_weapon and comp_weapon not in allowed_weapons:
                    issues.append({
                        "severity": "P0",
                        "event_id": eid,
                        "choice_id": cid,
                        "rule": "COMPANION_CLASS_WEAPON_MISMATCH",
                        "detail": (
                            f"Companion '{comp.get('name')}' class='{comp_class}' has incompatible "
                            f"weapon_type='{comp_weapon}' (allowed: {sorted(allowed_weapons)})."
                        ),
                    })

                name_weapons = _detect_weapon_mentions(f"{comp.get('name', '')} {comp.get('title', '')}")
                if name_weapons and comp_weapon and comp_weapon not in name_weapons:
                    issues.append({
                        "severity": "P0",
                        "event_id": eid,
                        "choice_id": cid,
                        "rule": "COMPANION_TITLE_WEAPON_MISMATCH",
                        "detail": (
                            f"Companion title/name '{comp.get('name')} {comp.get('title', '')}' implies "
                            f"{sorted(name_weapons)}, but weapon_type='{comp_weapon}'."
                        ),
                    })

                if comp_race in RACE_AGE_LIMITS and comp_age is not None:
                    lo, hi = RACE_AGE_LIMITS[comp_race]
                    if not (lo <= int(comp_age) <= hi):
                        issues.append({
                            "severity": "P0",
                            "event_id": eid,
                            "choice_id": cid,
                            "rule": "COMPANION_RACE_AGE_INVALID",
                            "detail": (
                                f"Companion '{comp.get('name')}' race='{comp_race}' has age={comp_age} "
                                f"outside valid bounds [{lo}, {hi}]."
                            ),
                        })

    p0 = sum(1 for i in issues if i["severity"] == "P0")
    p1 = sum(1 for i in issues if i["severity"] == "P1")
    return {
        "mode": "audit",
        "event_count": len(events),
        "status": "PASS" if not issues else "FAIL",
        "summary": {"total_issues": len(issues), "P0": p0, "P1": p1},
        "issues": issues,
    }


def build_sample_events(inject_defects: bool = False) -> list[dict[str, Any]]:
    categories = (["good"] * 10) + (["dilemma"] * 12) + (["bad"] * 8)
    events: list[dict[str, Any]] = []
    for idx, cat in enumerate(categories, 1):
        events.append({
            "id": f"ev_{cat}_{idx:02d}",
            "title": f"旅途事件 {idx}",
            "description": "行军途中的常规遭遇。",
            "category": cat,
            "source_type": "random",
            "cooldown_days": 6,
            "base_weight": 5,
            "choices": [
                {
                    "id": "c1",
                    "label": "接受赠剑并付 20 金币",
                    "ev_hint": "获得精钢长剑（+1），消耗 -20 金币",
                    "rewards": {
                        "gold": -20,
                        "items": [{"name": "精钢长剑", "weapon_type": "sword", "tier": 1}],
                    },
                },
                {
                    "id": "c2",
                    "label": "谨慎绕行",
                    "ev_hint": "安全通过，无额外消耗",
                    "rewards": {},
                },
            ],
        })

    # Add a valid companion event & valid origin event
    events.append({
        "id": "ev_comp_ok",
        "title": "落魄剑客求助",
        "description": "一名手持长剑的流浪剑客请求同行。",
        "category": "good",
        "source_type": "side",
        "exempt_cooldown": True,
        "choices": [
            {
                "id": "recruit",
                "label": "同意入队",
                "ev_hint": "流浪剑客加入队伍（人类战士，长剑）",
                "rewards": {
                    "companion": {
                        "name": "艾伦",
                        "title": "流浪剑客",
                        "class": "swordsman",
                        "weapon_type": "sword",
                        "race": "human",
                        "age": 29,
                        "creature_type": "humanoid",
                    }
                },
            }
        ],
    })
    events.append({
        "id": "ev_origin_ok",
        "title": "旧日誓言",
        "description": "起源专属主线。",
        "origin": "exiled_knight",
        "requires_protagonist_alive": True,
        "exempt_cooldown": True,
        "category": "dilemma",
        "source_type": "story",
        "choices": [
            {"id": "accept", "label": "应战", "ev_hint": "进入决斗，胜后名望 +10", "rewards": {"renown": 10}}
        ],
    })

    if inject_defects:
        events.append({
            "id": "ev_broken_reward",
            "title": "神秘商人的剑客与神器",
            "description": "路边摊位号称赠送传世长剑。",
            "origin": "vampire_lord",
            "requires_protagonist_alive": False,
            "category": "good",
            "source_type": "random",
            "cooldown_days": 5,
            "base_weight": 5,
            "choices": [
                {
                    "id": "bad_choice",
                    "label": "收下长剑并领取 50 金币",
                    "ev_hint": "获得长剑与 50 金币",
                    "rewards": {
                        "gold": 15,
                        "morale": -5,
                        "items": [{"name": "神圣战斧", "weapon_type": "axe", "tier": 4}],
                        "companion": {
                            "name": "老约翰",
                            "title": "流浪剑客",
                            "class": "priest",
                            "weapon_type": "mace",
                            "race": "human",
                            "age": 189,
                        },
                    },
                },
                {"id": "no_hint", "label": "拒绝", "ev_hint": "", "rewards": {}},
            ],
        })
    return events


def render_markdown(sim_res: dict[str, Any] | None, aud_res: dict[str, Any] | None) -> str:
    lines = ["# 事件节奏模拟与奖励一致性审计报告", ""]
    if sim_res:
        lines.extend([
            "## 1. 随机事件冷却与频率模拟",
            "",
            f"- **判定**：`{sim_res['status']}`（{sim_res.get('days')} 天 × {sim_res.get('runs')} 次，事件池 {sim_res.get('pool_size')} 个）",
            f"- **均次触发量**：`{sim_res.get('avg_triggers_per_run')}`（目标区间 `{sim_res.get('target_band')}`，最小/最大 `{sim_res.get('min_triggers')}/{sim_res.get('max_triggers')}`）",
            f"- **好 / 两难 / 坏实测占比**：`{sim_res.get('category_shares')}`；最长连续坏事件天数：`{sim_res.get('max_consecutive_bad_days')}`",
            f"- **霸屏事件数**：`{len(sim_res.get('hog_events', []))}`；**零曝光死事件数**：`{len(sim_res.get('dead_events', []))}`",
            "",
        ])
        for iss in sim_res.get("issues", []):
            lines.append(f"- **[{iss['severity']}] `{iss['rule']}`**：{iss['detail']}")
        lines.append("")
    if aud_res:
        lines.extend([
            "## 2. 描述-奖励与同伴模板一致性审计",
            "",
            f"- **判定**：`{aud_res['status']}`（审计事件数 `{aud_res['event_count']}`，P0: `{aud_res['summary']['P0']}` / P1: `{aud_res['summary']['P1']}`）",
            "",
        ])
        if aud_res["issues"]:
            for iss in aud_res["issues"]:
                lines.append(
                    f"- **[{iss['severity']}] `{iss['rule']}`** (`{iss.get('event_id')}/{iss.get('choice_id', '-')}`)：{iss['detail']}"
                )
        else:
            lines.append("- 全部事件 EV_HINT、起源存活检查、装备档次、描述-奖励与同伴模板审计通过。")
        lines.append("")
    return "\n".join(lines)


def run_self_test(fmt: str) -> int:
    clean_events = build_sample_events(inject_defects=False)
    broken_events = build_sample_events(inject_defects=True)

    sim_60 = simulate_pacing(clean_events, days=60, runs=25, seed=42)
    sim_100 = simulate_pacing(clean_events, days=100, runs=20, seed=99)
    aud_clean = audit_events(clean_events)
    aud_broken = audit_events(broken_events)

    detected_rules = {i["rule"] for i in aud_broken["issues"]}
    expected_rules = {
        "ORIGIN_MISSING_ALIVE_CHECK",
        "MISSING_EV_HINT",
        "GEAR_TIER_EXCEEDS_CAP",
        "ITEM_TEXT_MISMATCH",
        "GOLD_TEXT_MISMATCH",
        "UNDISCLOSED_PENALTY",
        "MISSING_CREATURE_TYPE",
        "COMPANION_TITLE_WEAPON_MISMATCH",
        "COMPANION_RACE_AGE_INVALID",
    }
    ok = (
        sim_60["status"] == "PASS"
        and sim_100["status"] == "PASS"
        and aud_clean["status"] == "PASS"
        and aud_broken["status"] == "FAIL"
        and expected_rules.issubset(detected_rules)
    )
    payload = {
        "self_test": "PASS" if ok else "FAIL",
        "simulate_60d": sim_60,
        "simulate_100d": sim_100,
        "audit_clean": aud_clean,
        "audit_defect_injection": aud_broken,
        "detected_expected_rules": sorted(expected_rules & detected_rules),
    }
    if fmt == "json":
        print(json.dumps(payload, ensure_ascii=False, indent=2))
    else:
        print(render_markdown(sim_60, aud_clean))
        print(f"### 自检结论：`{'PASS' if ok else 'FAIL'}`（100 天模拟 `{sim_100['status']}`，缺陷注入捕获 `{len(expected_rules & detected_rules)}/{len(expected_rules)}` 项规则）")
    return 0 if ok else 1


def main() -> int:
    parser = argparse.ArgumentParser(
        description="60/100 天随机事件冷却与权重频率模拟器 + 描述-奖励/同伴模板一致性审计器。"
    )
    parser.add_argument("--mode", choices=["both", "simulate", "audit"], default="both", help="运行模式")
    parser.add_argument("--input", type=str, help="事件池 JSON 文件路径（列表或含 events 键的对象）")
    parser.add_argument("--days", type=int, default=60, help="模拟天数（默认 60，可选 100）")
    parser.add_argument("--runs", type=int, default=20, help="多粒种子模拟局数（默认 20）")
    parser.add_argument("--seed", type=int, default=42, help="起始随机种子")
    parser.add_argument("--max-gear-tier", type=int, default=2, help="普通事件/支线/遭遇装备最高强化档次（默认 2）")
    parser.add_argument("--format", choices=["md", "json"], default="md", help="输出格式")
    parser.add_argument("--out", type=str, help="可选输出文件路径")
    parser.add_argument("--self-test", action="store_true", help="运行内置 60/100 天模拟与缺陷注入自检")
    args = parser.parse_args()

    if args.self_test:
        return run_self_test(args.format)

    if not args.input:
        parser.error("请提供 --input <events.json> 或使用 --self-test")

    raw = json.loads(Path(args.input).read_text(encoding="utf-8-sig"))
    events = raw["events"] if isinstance(raw, dict) else raw

    sim_res = simulate_pacing(events, days=args.days, runs=args.runs, seed=args.seed) if args.mode in ("both", "simulate") else None
    aud_res = audit_events(events, max_gear_tier=args.max_gear_tier) if args.mode in ("both", "audit") else None

    overall_ok = (sim_res is None or sim_res["status"] == "PASS") and (aud_res is None or aud_res["status"] == "PASS")
    if args.format == "json":
        out_text = json.dumps({"status": "PASS" if overall_ok else "FAIL", "simulate": sim_res, "audit": aud_res}, ensure_ascii=False, indent=2) + "\n"
    else:
        out_text = render_markdown(sim_res, aud_res)

    if args.out:
        Path(args.out).write_text(out_text, encoding="utf-8", newline="\n")
    else:
        sys.stdout.write(out_text)
    return 0 if overall_ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
