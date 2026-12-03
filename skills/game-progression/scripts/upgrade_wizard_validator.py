#!/usr/bin/env python3
"""
upgrade_wizard_validator.py —— 升级向导、专长前置与形态转化快照合规校验器（零外部依赖）

检测五类高频成长系统缺陷：
1. 空选池死锁（EMPTY_POOL_SOFTLOCK）：职业 × 等级 × 兼职状态下，向导步骤可选数为 0 却禁止跳过。
2. 推荐项前置不满足（INVALID_RECOMMENDATION）：向导高亮推荐的专长/法术/流派在当前等级不可学习。
3. 装备循环前置（CIRCULAR_EQUIP_PREREQ）：专长前置依赖「当前穿戴装备」而非「已学/已熟练」。
4. 重复熟练/风格叠加（DUPLICATE_GRANT）：已拥有熟练或战斗风格未从候选池剔除，或进阶职业超等级上限。
5. 形态转化丢字段/非法篡改（TRANSFORM_DRIFT）：角色转化（如衍体）前后非白名单字段丢失或被覆盖。

用法：
  python upgrade_wizard_validator.py --self-test
  python upgrade_wizard_validator.py --config progression_config.json --format markdown
  python upgrade_wizard_validator.py --config progression_config.json --format json --out report.json
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any, Dict, List, Set, Tuple


def evaluate_prereq(char: Dict[str, Any], option: Dict[str, Any]) -> Tuple[bool, List[str]]:
    """单一真源：判断角色当前是否满足某专长/法术/流派的前置条件。"""
    reasons: List[str] = []
    prereq = option.get("prereq", {}) or {}

    min_level = int(prereq.get("min_level", 1))
    if int(char.get("level", 1)) < min_level:
        reasons.append(f"总等级不足（需 {min_level}，当前 {char.get('level', 1)}）")

    class_levels: Dict[str, int] = char.get("class_levels", {}) or {}
    for cls_name, req_lv in (prereq.get("min_class_levels", {}) or {}).items():
        cur_lv = int(class_levels.get(cls_name, 0))
        if cur_lv < int(req_lv):
            reasons.append(f"{cls_name} 等级不足（需 {req_lv}，当前 {cur_lv}）")

    any_cls = prereq.get("any_class_min_level", {}) or {}
    if any_cls:
        if not any(int(class_levels.get(c, 0)) >= int(lv) for c, lv in any_cls.items()):
            need = " 或 ".join(f"{c}>={lv}" for c, lv in any_cls.items())
            reasons.append(f"未满足任一前置职业（{need}）")

    known_profs: Set[str] = set(char.get("proficiencies", []) or [])
    for req_prof in prereq.get("required_proficiencies", []) or []:
        if req_prof not in known_profs:
            reasons.append(f"缺少熟练度：{req_prof}")

    known_feats: Set[str] = set(char.get("feats", []) or [])
    for req_feat in prereq.get("required_feats", []) or []:
        if req_feat not in known_feats:
            reasons.append(f"缺少前置专长：{req_feat}")

    known_styles: Set[str] = set(char.get("fighting_styles", []) or [])
    opt_id = str(option.get("id", ""))
    if opt_id in known_feats or opt_id in known_styles or opt_id in set(char.get("spells", []) or []):
        reasons.append("已学会，禁止重复选择")

    grants_prof = option.get("grants_proficiency")
    if grants_prof and grants_prof in known_profs:
        reasons.append(f"已经熟练：{grants_prof}")

    if option.get("origin_only", False) and not char.get("is_char_creation", False):
        reasons.append("仅限建角阶段选取（起源专长）")

    return (len(reasons) == 0, reasons)


def validate_config(cfg: Dict[str, Any]) -> Dict[str, Any]:
    """执行五类全量审计，返回结构化报告。"""
    findings: List[Dict[str, Any]] = []
    max_level = int(cfg.get("max_level", 12))

    # 1. 静态检查：装备循环前置 & 进阶职业满级越界
    options_by_id: Dict[str, Dict[str, Any]] = {}
    for opt in cfg.get("options", []) or []:
        opt_id = str(opt.get("id", ""))
        options_by_id[opt_id] = opt
        prereq = opt.get("prereq", {}) or {}
        if prereq.get("requires_equipped_item") or prereq.get("requires_equipped_armor"):
            findings.append(
                {
                    "code": "CIRCULAR_EQUIP_PREREQ",
                    "severity": "ERROR",
                    "target": opt_id,
                    "message": (
                        f"选项 `{opt_id}` 的前置依赖当前身上穿戴装备，违背「前置只看已学/已熟练」原则，易致死循环。"
                    ),
                }
            )

    for cls_def in cfg.get("classes", []) or []:
        cls_name = str(cls_def.get("id", "unknown"))
        is_prestige = bool(cls_def.get("is_prestige", False))
        table_max = int(cls_def.get("max_class_level", max_level))
        if is_prestige and table_max >= max_level:
            findings.append(
                {
                    "code": "PRESTIGE_LEVEL_OVERFLOW",
                    "severity": "ERROR",
                    "target": cls_name,
                    "message": (
                        f"进阶职业 `{cls_name}` 成长表写到 {table_max} 级，超过前置占 1 级后的实际可达上限 {max_level - 1}。"
                    ),
                }
            )

    # 2. 升级向导遍历检查：空选池死锁 + 推荐项前置不满足 + 重复熟练未过滤
    checked_cases = 0
    for case in cfg.get("wizard_cases", []) or []:
        checked_cases += 1
        case_id = str(case.get("case_id", f"case_{checked_cases}"))
        char = case.get("character", {}) or {}
        for step in case.get("steps", []) or []:
            step_id = str(step.get("step_id", "unknown_step"))
            required_picks = int(step.get("required_picks", 1))
            allow_skip = bool(step.get("allow_skip_when_empty", False))
            pool_ids = list(step.get("candidate_ids", []) or [])
            recommended_ids = list(step.get("recommended_ids", []) or [])

            learnable: List[str] = []
            for oid in pool_ids:
                opt = options_by_id.get(oid)
                if opt is None:
                    findings.append(
                        {
                            "code": "DANGLING_OPTION_REF",
                            "severity": "ERROR",
                            "target": f"{case_id}:{step_id}:{oid}",
                            "message": f"步骤 `{step_id}` 引用了不存在的选项 ID `{oid}`（疑似删内容未清引用）。",
                        }
                    )
                    continue

                ok, reasons = evaluate_prereq(char, opt)
                if ok:
                    learnable.append(oid)
                elif step.get("exposed_unfiltered", False):
                    # 明确标记未过滤展示时记录重复/违规暴露
                    findings.append(
                        {
                            "code": "DUPLICATE_OR_ILLEGAL_EXPOSED",
                            "severity": "ERROR",
                            "target": f"{case_id}:{step_id}:{oid}",
                            "message": f"步骤 `{step_id}` 未过滤不可学选项 `{oid}`：{'; '.join(reasons)}",
                        }
                    )

            # 空选池死锁检测
            if required_picks > 0 and len(learnable) < required_picks and not allow_skip:
                findings.append(
                    {
                        "code": "EMPTY_POOL_SOFTLOCK",
                        "severity": "ERROR",
                        "target": f"{case_id}:{step_id}",
                        "message": (
                            f"场景 `{case_id}` 步骤 `{step_id}` 要求选择 {required_picks} 项，但当前可学仅 "
                            f"{len(learnable)} 项且 `allow_skip_when_empty=false`，升级向导卡死！"
                        ),
                    }
                )

            # 推荐项前置校验
            for rec_id in recommended_ids:
                opt = options_by_id.get(rec_id)
                if opt is None:
                    findings.append(
                        {
                            "code": "INVALID_RECOMMENDATION",
                            "severity": "ERROR",
                            "target": f"{case_id}:{step_id}:{rec_id}",
                            "message": f"推荐项 `{rec_id}` 不存在于选项表中。",
                        }
                    )
                    continue
                ok, reasons = evaluate_prereq(char, opt)
                if not ok:
                    findings.append(
                        {
                            "code": "INVALID_RECOMMENDATION",
                            "severity": "ERROR",
                            "target": f"{case_id}:{step_id}:{rec_id}",
                            "message": (
                                f"场景 `{case_id}` 步骤 `{step_id}` 推荐了当前不可学习的 `{rec_id}`："
                                f"{'; '.join(reasons)}"
                            ),
                        }
                    )

    # 3. 形态转化快照一致性检查（如吸血鬼衍体转化）
    checked_transforms = 0
    for tr in cfg.get("transform_snapshots", []) or []:
        checked_transforms += 1
        tr_id = str(tr.get("transform_id", f"transform_{checked_transforms}"))
        before = tr.get("before", {}) or {}
        after = tr.get("after", {}) or {}
        allowed = set(tr.get("allowed_changed_fields", []) or [])

        all_keys = set(before.keys()) | set(after.keys())
        for key in sorted(all_keys):
            if key in allowed:
                continue
            if key not in after:
                findings.append(
                    {
                        "code": "TRANSFORM_MISSING_FIELD",
                        "severity": "ERROR",
                        "target": f"{tr_id}.{key}",
                        "message": f"形态转化 `{tr_id}` 丢失了非白名单字段 `{key}`（原值={before[key]!r}）。",
                    }
                )
            elif key not in before:
                findings.append(
                    {
                        "code": "TRANSFORM_UNEXPECTED_FIELD",
                        "severity": "WARNING",
                        "target": f"{tr_id}.{key}",
                        "message": f"形态转化 `{tr_id}` 新增了未声明白名单字段 `{key}`。",
                    }
                )
            elif before[key] != after[key]:
                findings.append(
                    {
                        "code": "TRANSFORM_DRIFT",
                        "severity": "ERROR",
                        "target": f"{tr_id}.{key}",
                        "message": (
                            f"形态转化 `{tr_id}` 篡改了禁止变动的字段 `{key}`："
                            f"{before[key]!r} -> {after[key]!r}。"
                        ),
                    }
                )

    errors = [f for f in findings if f["severity"] == "ERROR"]
    warnings = [f for f in findings if f["severity"] == "WARNING"]
    return {
        "passed": len(errors) == 0,
        "summary": {
            "options_count": len(options_by_id),
            "wizard_cases_checked": checked_cases,
            "transforms_checked": checked_transforms,
            "error_count": len(errors),
            "warning_count": len(warnings),
        },
        "findings": findings,
    }


def build_clean_sample() -> Dict[str, Any]:
    """内置合规样例：零死锁、推荐合法、转化快照严格守恒。"""
    return {
        "max_level": 12,
        "classes": [
            {"id": "fighter", "is_prestige": False, "max_class_level": 12},
            {"id": "spellsword", "is_prestige": True, "max_class_level": 11},
        ],
        "options": [
            {
                "id": "feat_great_weapon_master",
                "type": "feat",
                "prereq": {"min_level": 4, "required_proficiencies": ["martial_weapons"]},
            },
            {
                "id": "feat_heavy_armor_master",
                "type": "feat",
                "prereq": {"min_level": 4, "required_proficiencies": ["heavy_armor"]},
            },
            {
                "id": "feat_alert_origin",
                "type": "feat",
                "origin_only": True,
                "prereq": {"min_level": 1},
            },
            {
                "id": "style_defense",
                "type": "fighting_style",
                "prereq": {"min_level": 1},
            },
            {
                "id": "style_dueling",
                "type": "fighting_style",
                "prereq": {"min_level": 1},
            },
            {
                "id": "school_sword_t4",
                "type": "school",
                "prereq": {"min_class_levels": {"fighter": 9}},
            },
        ],
        "wizard_cases": [
            {
                "case_id": "fighter_lv4_greatsword",
                "character": {
                    "level": 4,
                    "class_levels": {"fighter": 4},
                    "proficiencies": ["martial_weapons", "heavy_armor"],
                    "feats": [],
                    "fighting_styles": ["style_defense"],
                    "spells": [],
                },
                "steps": [
                    {
                        "step_id": "pick_feat",
                        "required_picks": 1,
                        "allow_skip_when_empty": True,
                        "candidate_ids": ["feat_great_weapon_master", "feat_heavy_armor_master"],
                        "recommended_ids": ["feat_great_weapon_master"],
                    },
                    {
                        "step_id": "pick_school_high_tier",
                        "required_picks": 1,
                        "allow_skip_when_empty": True,
                        "candidate_ids": ["school_sword_t4"],
                        "recommended_ids": [],
                    },
                ],
            }
        ],
        "transform_snapshots": [
            {
                "transform_id": "bandit_captain_to_vampire_spawn",
                "allowed_changed_fields": ["race", "display_name", "regen_rate"],
                "before": {
                    "display_name": "铁腕队长",
                    "race": "human",
                    "level": 6,
                    "classes": {"fighter": 6},
                    "equipment": {"mainhand": "longsword_plus1", "armor": "chainmail"},
                    "feats": ["feat_great_weapon_master"],
                    "regen_rate": 0.0,
                },
                "after": {
                    "display_name": "铁腕队长（衍体）",
                    "race": "vampire_spawn",
                    "level": 6,
                    "classes": {"fighter": 6},
                    "equipment": {"mainhand": "longsword_plus1", "armor": "chainmail"},
                    "feats": ["feat_great_weapon_master"],
                    "regen_rate": 0.25,
                },
            }
        ],
    }


def build_buggy_sample() -> Dict[str, Any]:
    """内置缺陷样例：用于验证校验器能精准抓出全部 5 类漏洞。"""
    return {
        "max_level": 12,
        "classes": [{"id": "paladin_prestige", "is_prestige": True, "max_class_level": 12}],
        "options": [
            {
                "id": "feat_heavy_armor_bug",
                "type": "feat",
                "prereq": {"min_level": 4, "requires_equipped_armor": "heavy"},
            },
            {
                "id": "school_sword_t4",
                "type": "school",
                "prereq": {"min_class_levels": {"fighter": 9}},
            },
            {
                "id": "feat_prof_medium",
                "type": "feat",
                "grants_proficiency": "medium_armor",
                "prereq": {"min_level": 2},
            },
        ],
        "wizard_cases": [
            {
                "case_id": "multiclass_lv4_softlock",
                "character": {
                    "level": 4,
                    "class_levels": {"fighter": 3, "wizard": 1},
                    "proficiencies": ["medium_armor"],
                    "feats": [],
                    "fighting_styles": [],
                    "spells": [],
                },
                "steps": [
                    {
                        "step_id": "pick_school_deadlock",
                        "required_picks": 1,
                        "allow_skip_when_empty": False,
                        "candidate_ids": ["school_sword_t4", "feat_prof_medium"],
                        "recommended_ids": ["school_sword_t4"],
                        "exposed_unfiltered": True,
                    }
                ],
            }
        ],
        "transform_snapshots": [
            {
                "transform_id": "spawn_gear_wiped",
                "allowed_changed_fields": ["race", "display_name"],
                "before": {
                    "display_name": "游侠斥候",
                    "race": "human",
                    "level": 5,
                    "equipment": {"mainhand": "longbow_plus1", "quiver": "steel_arrows"},
                    "feats": ["sharpshooter"],
                },
                "after": {
                    "display_name": "游侠斥候（衍体）",
                    "race": "vampire_spawn",
                    "level": 5,
                    "equipment": {"mainhand": "rusty_sword"},
                },
            }
        ],
    }


def format_markdown(title: str, report: Dict[str, Any]) -> str:
    s = report["summary"]
    status = "PASS（0 阻断错误）" if report["passed"] else f"FAIL（{s['error_count']} 项错误）"
    lines = [
        f"## {title}",
        "",
        f"- 结论：**{status}**",
        f"- 覆盖规模：选项 `{s['options_count']}` · 向导场景 `{s['wizard_cases_checked']}` · 转化快照 `{s['transforms_checked']}` · 告警 `{s['warning_count']}`",
        "",
    ]
    if report["findings"]:
        lines.append("| 级别 | 缺陷码 | 定位 | 说明 |")
        lines.append("|---|---|---|---|")
        for f in report["findings"]:
            lines.append(f"| `{f['severity']}` | `{f['code']}` | `{f['target']}` | {f['message']} |")
    else:
        lines.append("> 未发现死锁、无效推荐、循环前置或转化字段漂移。")
    return "\n".join(lines)


def run_self_test(fmt: str) -> int:
    clean_rep = validate_config(build_clean_sample())
    buggy_rep = validate_config(build_buggy_sample())

    buggy_codes = {f["code"] for f in buggy_rep["findings"]}
    expected_codes = {
        "CIRCULAR_EQUIP_PREREQ",
        "PRESTIGE_LEVEL_OVERFLOW",
        "EMPTY_POOL_SOFTLOCK",
        "INVALID_RECOMMENDATION",
        "TRANSFORM_DRIFT",
        "TRANSFORM_MISSING_FIELD",
    }
    missing = expected_codes - buggy_codes
    ok = clean_rep["passed"] and (not buggy_rep["passed"]) and (len(missing) == 0)

    payload = {
        "self_test_passed": ok,
        "missing_expected_codes": sorted(missing),
        "clean_sample": clean_rep,
        "buggy_sample": buggy_rep,
    }
    if fmt == "json":
        print(json.dumps(payload, ensure_ascii=False, indent=2))
    else:
        print("# upgrade_wizard_validator.py 自测报告\n")
        print(f"- 自测总结果：**{'PASS' if ok else 'FAIL'}**")
        print(f"- 合规样例：{'PASS' if clean_rep['passed'] else 'FAIL'}（错误数={clean_rep['summary']['error_count']}）")
        print(f"- 缺陷样例检出率：{len(expected_codes - missing)}/{len(expected_codes)} 预期缺陷码\n")
        print(format_markdown("1. 合规样例验证", clean_rep))
        print("")
        print(format_markdown("2. 缺陷样例回归验证（预期检出全部漏洞）", buggy_rep))
    return 0 if ok else 1


def main() -> int:
    parser = argparse.ArgumentParser(
        description="校验升级向导、专长/法术前置、推荐项一致性与形态转化快照（零依赖 Python 3 CLI）。"
    )
    parser.add_argument("--config", type=Path, help="待审计的 JSON 配置文件路径。")
    parser.add_argument(
        "--self-test",
        action="store_true",
        help="运行内置合规样例与缺陷样例自测（无 --config 时默认执行）。",
    )
    parser.add_argument(
        "--format",
        choices=["markdown", "json"],
        default="markdown",
        help="输出格式（默认 markdown）。",
    )
    parser.add_argument("--out", type=Path, help="可选：将输出同步写入指定文件路径（UTF-8 无 BOM + LF）。")
    args = parser.parse_args()

    if args.self_test or args.config is None:
        return run_self_test(args.format)

    raw = json.loads(args.config.read_text(encoding="utf-8"))
    report = validate_config(raw)
    text = (
        json.dumps(report, ensure_ascii=False, indent=2)
        if args.format == "json"
        else format_markdown(f"升级向导配置审计：{args.config.name}", report)
    )
    print(text)
    if args.out:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(text + "\n", encoding="utf-8", newline="\n")
    return 0 if report["passed"] else 1


if __name__ == "__main__":
    sys.exit(main())
