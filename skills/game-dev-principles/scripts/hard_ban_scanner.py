#!/usr/bin/env python3
"""Hard-Ban & Hidden-Global-Scaling Scanner for game-dev-principles.

Scans source code and configuration files for:
1. Soft restrictions disguised as hard bans ("不能/无法/禁止/cannot/forbidden") that should be
   refactored into the `can_do()` + `risk_of()` two-layer gate.
2. Suspicious hidden global numeric scaling multipliers or arbitrary total caps
   (e.g., `hp * 0.3`, `armor / 5`, `global_hp_scale`, `damage_bonus_cap`).

Zero external dependencies (Python 3.9+ stdlib only).
"""

from __future__ import annotations

import argparse
import json
import pathlib
import re
import sys
import tempfile
from dataclasses import asdict, dataclass
from typing import Iterable, List, Sequence

DEFAULT_EXTS = {
    ".py", ".gd", ".cs", ".js", ".ts", ".jsx", ".tsx",
    ".lua", ".json", ".yaml", ".yml", ".toml", ".tres", ".cfg",
}

SKIP_DIRS = {".git", "node_modules", "__pycache__", ".godot", "Library", "Temp", "dist", "build"}

HARD_BAN_PATTERNS: Sequence[tuple[str, re.Pattern[str], str]] = (
    (
        "cn_hard_ban_copy",
        re.compile(r"(附近有敌人.{0,8}(不能|无法|禁止)|不能(扎营|短休|长休|出发|上路|开背包|休息)|无法(扎营|短休|长休|出发|休息)|禁止(攻击友军|空放|施放))"),
        "拆分为 can_do() + risk_of()：允许执行但在按钮旁与确认弹窗写明几率、来源与资源代价",
    ),
    (
        "generic_ban_guard",
        re.compile(r"(['\"`][^'\"`]{0,30}(不能|无法|禁止|不允许|cannot|not allowed|forbidden)[^'\"`]{0,30}['\"`])", re.IGNORECASE),
        "核对是否属于三类合法硬限制（规则本身 / 物理不可行 / 制作人明文锁定）；否则改写为风险代价",
    ),
)

SCALING_AND_CAP_PATTERNS: Sequence[tuple[str, re.Pattern[str], str]] = (
    (
        "hidden_global_scale",
        re.compile(r"\b(global_?(hp|health|damage|armor|stat)_?(scale|mult|factor)|max_?hp\s*\*=\s*0\.\d+|hp\s*\*\s*0\.[1-8]\b)", re.IGNORECASE),
        "禁止未问询的全局缩放：先回报制作人并逐项核对坐骑/召唤物与写死固定加成",
    ),
    (
        "hidden_armor_rescaling",
        re.compile(r"\b(armor\s*/\s*5\b|armor\s*\*\s*0\.2\b|armor_scale\s*=\s*0\.2)", re.IGNORECASE),
        "护甲内部刻度必须与装备面板 1:1 一致，严禁按 1/5 隐藏缩放存储",
    ),
    (
        "arbitrary_total_cap",
        re.compile(r"\b(damage_?bonus_?cap|max_?armor_?reduction\s*=\s*0\.8|total_?bonus_?cap|same_?type_?only_?highest)\b", re.IGNORECASE),
        "用单来源压小（如 >2 压至 2、超额换降耗）替代总上限封顶",
    ),
)


@dataclass
class Finding:
    file: str
    line: int
    category: str
    rule_id: str
    snippet: str
    suggestion: str


def iter_target_files(root: pathlib.Path, exts: set[str]) -> Iterable[pathlib.Path]:
    if root.is_file():
        yield root
        return
    for p in sorted(root.rglob("*")):
        if not p.is_file():
            continue
        rel_parts = p.relative_to(root).parts
        if any(part in SKIP_DIRS for part in rel_parts):
            continue
        if p.suffix.lower() in exts:
            yield p


def scan_path(root: pathlib.Path, exts: set[str] | None = None) -> List[Finding]:
    use_exts = exts or DEFAULT_EXTS
    findings: List[Finding] = []
    for path in iter_target_files(root, use_exts):
        try:
            text = path.read_text(encoding="utf-8", errors="ignore")
        except OSError:
            continue
        rel = str(path.relative_to(root)) if root.is_dir() else path.name
        for lineno, raw_line in enumerate(text.splitlines(), start=1):
            stripped = raw_line.strip()
            if not stripped:
                continue
            matched_hard = False
            for rule_id, pat, suggestion in HARD_BAN_PATTERNS:
                if pat.search(stripped):
                    findings.append(
                        Finding(
                            file=rel.replace("\\", "/"),
                            line=lineno,
                            category="hard_ban",
                            rule_id=rule_id,
                            snippet=stripped[:140],
                            suggestion=suggestion,
                        )
                    )
                    matched_hard = True
                    break
            if matched_hard:
                pass
            for rule_id, pat, suggestion in SCALING_AND_CAP_PATTERNS:
                if pat.search(stripped):
                    findings.append(
                        Finding(
                            file=rel.replace("\\", "/"),
                            line=lineno,
                            category="scaling_or_cap",
                            rule_id=rule_id,
                            snippet=stripped[:140],
                            suggestion=suggestion,
                        )
                    )
    return findings


def render_markdown(target: str, findings: List[Finding]) -> str:
    hard_count = sum(1 for f in findings if f.category == "hard_ban")
    scale_count = sum(1 for f in findings if f.category == "scaling_or_cap")
    lines = [
        f"# 硬禁止与隐藏缩放审计报告：`{target}`",
        "",
        f"- 检出硬禁止候选：**{hard_count}** 处",
        f"- 检出隐藏缩放 / 封顶候选：**{scale_count}** 处",
        f"- 合计需人工核对并改写为 `can_do + risk_of` 或同刻度规则：**{len(findings)}** 处",
        "",
    ]
    if not findings:
        lines.append("未检出可疑硬禁止或隐藏全局缩放项。")
        return "\n".join(lines) + "\n"

    lines.extend([
        "| 文件:行号 | 类型 | 规则 | 片段 | 改造建议 |",
        "|---|---|---|---|---|",
    ])
    for f in findings:
        safe_snip = f.snippet.replace("|", "\\|")
        lines.append(f"| `{f.file}:{f.line}` | `{f.category}` | `{f.rule_id}` | `{safe_snip}` | {f.suggestion} |")
    return "\n".join(lines) + "\n"


def run_self_test() -> dict:
    with tempfile.TemporaryDirectory(prefix="hard_ban_selftest_") as tmp:
        root = pathlib.Path(tmp)
        sample_gd = root / "camp_system.gd"
        sample_gd.write_text(
            "\n".join([
                "func try_camp(nearby_enemies):",
                '    if nearby_enemies.size() > 0: return "附近有敌人不能扎营"',
                "func apply_patch(unit):",
                "    var global_hp_scale = 0.3",
                "    unit.stored_armor = unit.armor / 5",
                "    var max_armor_reduction = 0.8",
            ]) + "\n",
            encoding="utf-8",
            newline="\n",
        )
        sample_js = root / "march.js"
        sample_js.write_text(
            'export const MSG = "Cannot march without forage";\n',
            encoding="utf-8",
            newline="\n",
        )
        findings = scan_path(root)
        rule_ids = {f.rule_id for f in findings}
        expected = {"cn_hard_ban_copy", "generic_ban_guard", "hidden_global_scale", "hidden_armor_rescaling", "arbitrary_total_cap"}
        missing = sorted(expected - rule_ids)
        if missing:
            raise AssertionError(f"Self-test missed expected rules: {missing}")
        return {
            "self_test": "PASS",
            "findings_count": len(findings),
            "rules_triggered": sorted(rule_ids),
            "findings": [asdict(f) for f in findings],
        }


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Scan code/config for soft-ban hard locks and hidden global scaling multipliers."
    )
    parser.add_argument("target", nargs="?", help="Directory or file to scan.")
    parser.add_argument("--format", choices=("markdown", "json"), default="markdown", help="Output format.")
    parser.add_argument("--out", help="Optional output file path.")
    parser.add_argument("--self-test", action="store_true", help="Run built-in synthetic self-test.")
    args = parser.parse_args(argv)

    if args.self_test:
        result = run_self_test()
        if args.format == "json":
            output = json.dumps(result, ensure_ascii=False, indent=2) + "\n"
        else:
            output = (
                f"# hard_ban_scanner Self-Test: {result['self_test']}\n\n"
                f"- Findings detected: **{result['findings_count']}**\n"
                f"- Triggered rules: `{', '.join(result['rules_triggered'])}`\n"
            )
    else:
        if not args.target:
            parser.error("Provide a target path or pass --self-test.")
        target_path = pathlib.Path(args.target)
        if not target_path.exists():
            print(f"Error: path not found: {target_path}", file=sys.stderr)
            return 2
        findings = scan_path(target_path)
        if args.format == "json":
            payload = {
                "target": str(target_path),
                "total": len(findings),
                "findings": [asdict(f) for f in findings],
            }
            output = json.dumps(payload, ensure_ascii=False, indent=2) + "\n"
        else:
            output = render_markdown(str(target_path), findings)

    if args.out:
        out_path = pathlib.Path(args.out)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(output, encoding="utf-8", newline="\n")
    else:
        sys.stdout.write(output)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
