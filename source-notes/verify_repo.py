#!/usr/bin/env python3
"""
verify_repo.py —— game-dev-guide 全仓自动化门禁自检脚本（17-Skill · 纯 2D + Three.js 斜 45° 像素管线版）：
  1. UTF-8 无 BOM 检查（全仓文本文件）+ .ps1/.sh 纯 LF 换行检查
  2. 17 个标准 Skill 检查：SKILL.md <= 60 行、frontmatter 仅含 name & description、
     name 与目录名一致、零 ../../ 跨目录引用、无多余 README.md / CHANGELOG.md
  3. 12 份 field-cases-*.md 实战经验零丢失检查（总计 >= 1730 条，支持 --source-zip 逐类核验）
  4. 30 个多引擎参考代码镜像（code/ <-> skills/*/examples/）字节级一致检查
  5. 13 个可执行 CLI 脚本存在性与语法检查
  6. 8 个零依赖离线可玩像素 HTML 实验室（7 套纯 2D + 1 套 Three.js 斜 45° 像素总纲台）与 12 份引擎脚本 + 本地 three.min.js 存在性检查
  7. 防外部 GLB / 废弃 3D 回归硬门禁：允许离线 Three.js 实时像素化渲染管线，但全仓严禁 .glb/.gltf/废弃 action-*-3d.html/action_*_3d.js/gif08..10-action-*-3d.gif/rig_loader.js/ual_root_motion.json
  8. 全仓 Markdown 相对路径链接与章节锚点零断链检查（自动忽略代码块）
  9. 15 张多帧 GIF + 1 张实验室截图 + 34 张浅/深双套高清图解 PNG（共 50 个视觉资产）存在性与尺寸检查
"""
from __future__ import annotations

import argparse
import fnmatch
import re
import sys
import zipfile
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent

TEXT_EXTS = {
    ".ps1", ".sh", ".md", ".py", ".js", ".html", ".gd", ".cs", ".json", ".css", ".yaml", ".yml",
}

# 01-12 skills with field-cases archives:
# (skill_name, field_cases_filename, source_zip_dir, min_tagged_entries)
FIELD_CASE_SKILL_SPECS: list[tuple[str, str, str, int]] = [
    ("game-dev-principles",    "field-cases-01-design-principles.md",     "01-design-principles",     107),
    ("game-combat-rules",      "field-cases-02-combat-rules.md",          "02-combat-rules",          278),
    ("game-combat-ai",         "field-cases-03-combat-ai.md",             "03-combat-ai",             83),
    ("game-turnbased-vfx",     "field-cases-04-hit-feel-vfx.md",          "04-hit-feel-vfx",          103),
    ("game-strategy-ui",       "field-cases-05-ui-layout.md",             "05-ui-layout",             188),
    ("game-gear-paperdoll",    "field-cases-06-paperdoll-gear.md",        "06-paperdoll-gear",        97),
    ("game-progression",       "field-cases-07-character-progression.md", "07-character-progression", 191),
    ("game-world-exploration", "field-cases-08-world-map-exploration.md", "08-world-map-exploration", 169),
    ("game-economy-survival",  "field-cases-09-survival-economy.md",      "09-survival-economy",      99),
    ("game-building-domain",   "field-cases-10-building-domain.md",       "10-building-domain",       84),
    ("game-quests-narrative",  "field-cases-11-quests-events-story.md",   "11-quests-events-story",   88),
    ("game-dev-process",       "field-cases-12-dev-process-quality.md",   "12-dev-process-quality",   243),
]

# 13-17 specialized pixel action-combat skills (4 genre labs + 1 five-stage core overview)
ACTION_SKILLS: list[str] = [
    "game-action-fantasy",
    "game-action-wuxia",
    "game-action-xianxia",
    "game-action-iso-arpg",
    "game-action-core",
]

ALL_SKILLS: list[str] = [s[0] for s in FIELD_CASE_SKILL_SPECS] + ACTION_SKILLS

CODE_MIRRORS: list[tuple[str, str]] = [
    ("godot/action_risk_gate.gd",      "game-dev-principles"),
    ("phaser/action-risk-gate.js",     "game-dev-principles"),
    ("unity/ActionRiskGate.cs",        "game-dev-principles"),
    ("godot/dual_stream_rng.gd",       "game-combat-rules"),
    ("phaser/dual-stream-rng.js",      "game-combat-rules"),
    ("unity/DualStreamRng.cs",         "game-combat-rules"),
    ("godot/combat_resolver.gd",       "game-combat-rules"),
    ("phaser/combat-resolver.js",      "game-combat-rules"),
    ("unity/CombatResolver.cs",        "game-combat-rules"),
    ("godot/tactical_utility_ai.gd",   "game-combat-ai"),
    ("phaser/tactical-utility-ai.js",  "game-combat-ai"),
    ("unity/TacticalUtilityAI.cs",     "game-combat-ai"),
    ("godot/economy_ledger.gd",        "game-economy-survival"),
    ("phaser/economy-ledger.js",       "game-economy-survival"),
    ("unity/EconomyLedger.cs",         "game-economy-survival"),
    ("godot/action_combat_fsm.gd",     "game-action-fantasy"),
    ("phaser/action-combat-fsm.js",    "game-action-fantasy"),
    ("unity/ActionCombatFSM.cs",       "game-action-fantasy"),
    ("godot/wuxia_deflect_posture.gd", "game-action-wuxia"),
    ("phaser/wuxia-deflect-posture.js","game-action-wuxia"),
    ("unity/WuxiaDeflectPosture.cs",   "game-action-wuxia"),
    ("godot/xianxia_sword_array.gd",   "game-action-xianxia"),
    ("phaser/xianxia-sword-array.js",  "game-action-xianxia"),
    ("unity/XianxiaSwordArray.cs",     "game-action-xianxia"),
    ("godot/iso_arpg_combat.gd",       "game-action-iso-arpg"),
    ("phaser/iso-arpg-combat.js",      "game-action-iso-arpg"),
    ("unity/IsoArpgCombat.cs",         "game-action-iso-arpg"),
    ("godot/five_stage_combat_fsm.gd", "game-action-core"),
    ("phaser/five-stage-combat-fsm.js","game-action-core"),
    ("unity/FiveStageCombatFSM.cs",    "game-action-core"),
]

CLI_SCRIPTS: list[str] = [
    "skills/game-dev-principles/scripts/hard_ban_scanner.py",
    "skills/game-combat-rules/scripts/determinism_and_formula_audit.py",
    "skills/game-combat-ai/scripts/ai_matchup_sim.py",
    "skills/game-progression/scripts/upgrade_wizard_validator.py",
    "skills/game-economy-survival/scripts/economy_arbitrage_check.py",
    "skills/game-world-exploration/scripts/map_seam_validator.py",
    "skills/game-quests-narrative/scripts/event_pacing_auditor.py",
    "skills/game-dev-process/scripts/gamedev_audit.py",
    "skills/game-action-fantasy/scripts/action_frame_poise_auditor.py",
    "skills/game-action-wuxia/scripts/wuxia_parry_duel_sim.py",
    "skills/game-action-xianxia/scripts/xianxia_array_hitfeel_budget.py",
    "skills/game-action-iso-arpg/scripts/iso_arpg_moveset_auditor.py",
    "skills/game-action-core/scripts/five_stage_action_auditor.py",
]

DIAGRAM_FILES: list[str] = [
    "fig01-ecosystem-skill-architecture.png",
    "fig02-risk-cost-vs-hard-ban.png",
    "fig03-combat-armor-and-breakdown.png",
    "fig04-tactical-utility-ai-loop.png",
    "fig05-dual-stream-rng-determinism.png",
    "fig06-strategy-ui-and-camera.png",
    "fig07-paperdoll-gear-layers.png",
    "fig08-progression-and-wizard.png",
    "fig09-world-scales-and-seams.png",
    "fig10-economy-faucet-sink-loop.png",
    "fig11-domain-and-narrative-sim.png",
    "fig12-pipeline-and-rubric-45.png",
    "fig13-fantasy-frame-poise-spellblade.png",
    "fig14-wuxia-deflect-taiji-counter.png",
    "fig15-xianxia-sword-array-tribulation.png",
    "fig16-wicked-iso-arpg-combat.png",
    "fig17-five-stage-kinematics-and-deflect.png",
]

GIF_FILES: list[str] = [
    "gif00-hero-showcase.gif",
    "gif01-risk-vs-hardban.gif",
    "gif02-armor-layers-breakdown.gif",
    "gif03-tactical-ai-batch.gif",
    "gif04-dual-rng-determinism.gif",
    "gif05-economy-sink-faucet.gif",
    "gif06-world-seam-and-domain.gif",
    "gif07-release-rubric-gate.gif",
    "gif08-action-fantasy.gif",
    "gif09-action-wuxia.gif",
    "gif10-action-xianxia.gif",
    "gif11-action-wicked-light.gif",
    "gif12-action-wicked-medium.gif",
    "gif13-action-wicked-heavy.gif",
    "gif14-action-overview-3d-pixel.gif",
]

REQUIRED_LAB_FILES: list[str] = [
    "README.md",
    "游戏开发实战指南.md",
    "index.html",
    ".nojekyll",
    "demo/index.html",
    "demo/gamedev-lab.html",
    "demo/action-fantasy-lab.html",
    "demo/action-wuxia-lab.html",
    "demo/action-xianxia-lab.html",
    "demo/action-wicked-light.html",
    "demo/action-wicked-medium.html",
    "demo/action-wicked-heavy.html",
    "demo/action-overview-lab.html",
    "demo/vendor/three.min.js",
    "demo/vendor/LICENSE-three.txt",
    "demo/engine/gamedev_sim.js",
    "demo/engine/pixel_action_core.js",
    "demo/engine/action_fantasy_pixel.js",
    "demo/engine/action_wuxia_pixel.js",
    "demo/engine/action_xianxia_pixel.js",
    "demo/engine/wicked_iso_engine.js",
    "demo/engine/wicked_weapon_light.js",
    "demo/engine/wicked_weapon_medium.js",
    "demo/engine/wicked_weapon_heavy.js",
    "demo/engine/wicked_lab.js",
    "demo/engine/three_pixel_rig.js",
    "demo/engine/action_overview_sim.js",
]

FORBIDDEN_GLB_FILE_PATTERNS: tuple[str, ...] = (
    "*.glb",
    "*.gltf",
    "action-*-3d.html",
    "action_*_3d.js",
    "gif08-action-fantasy-3d.gif",
    "gif09-action-wuxia-3d.gif",
    "gif10-action-xianxia-3d.gif",
    "rig_loader.js",
    "ual_root_motion.json",
)

ANTI_GLB_TEXT_TARGETS: list[str] = [
    "index.html",
    "README.md",
    "游戏开发实战指南.md",
    "skills/game-action-fantasy/SKILL.md",
    "skills/game-action-wuxia/SKILL.md",
    "skills/game-action-xianxia/SKILL.md",
    "skills/game-action-iso-arpg/SKILL.md",
    "skills/game-action-core/SKILL.md",
]

FORBIDDEN_GLB_TOKENS: list[tuple[str, re.Pattern[str]]] = [
    ("action-fantasy-3d",        re.compile(r"action-fantasy-3d", re.IGNORECASE)),
    ("action-wuxia-3d",          re.compile(r"action-wuxia-3d", re.IGNORECASE)),
    ("action-xianxia-3d",        re.compile(r"action-xianxia-3d", re.IGNORECASE)),
    ("gif08-action-fantasy-3d",  re.compile(r"gif08-action-fantasy-3d", re.IGNORECASE)),
    ("gif09-action-wuxia-3d",    re.compile(r"gif09-action-wuxia-3d", re.IGNORECASE)),
    ("gif10-action-xianxia-3d",  re.compile(r"gif10-action-xianxia-3d", re.IGNORECASE)),
    (".glb",                     re.compile(r"\.glb\b", re.IGNORECASE)),
    (".gltf",                    re.compile(r"\.gltf\b", re.IGNORECASE)),
]

TAGGED_BULLET_RE = re.compile(r"^\s*- \[(?:要求|否决|坑|做法|流程|默认)\]", re.MULTILINE)
FENCE_RE = re.compile(r"```[\s\S]*?```", re.MULTILINE)
RAW_LINK_RE = re.compile(
    r'(?:!\[[^\]]*\]\(|\[[^\]]*\]\(|(?:src|href|srcset)=")([^)"\s]+)'
)
HEADING_RE = re.compile(r"^#{1,6}\s+(.+)$", re.MULTILINE)

errors: list[str] = []


def is_ignored(p: Path) -> bool:
    return any(part in {".git", "__pycache__", "node_modules"} for part in p.parts)


def check_encoding() -> None:
    for p in sorted(ROOT.rglob("*")):
        if not p.is_file() or is_ignored(p):
            continue
        ext = p.suffix.lower()
        if ext not in TEXT_EXTS:
            continue
        raw = p.read_bytes()
        rel = p.relative_to(ROOT).as_posix()
        if raw.startswith(b"\xef\xbb\xbf"):
            errors.append(f"[BOM] UTF-8 BOM detected: {rel}")
        try:
            raw.decode("utf-8")
        except UnicodeDecodeError as exc:
            errors.append(f"[ENCODING] Invalid UTF-8 in {rel}: {exc}")
        if ext in {".sh", ".ps1"} and b"\r\n" in raw:
            errors.append(f"[CRLF] Non-LF line endings in {rel}")


def check_no_glb_regression() -> None:
    for p in sorted(ROOT.rglob("*")):
        if not p.is_file() or is_ignored(p):
            continue
        fname = p.name.lower()
        rel = p.relative_to(ROOT).as_posix()
        for pat in FORBIDDEN_GLB_FILE_PATTERNS:
            if fnmatch.fnmatch(fname, pat):
                errors.append(f"[ANTI-GLB] Forbidden external GLB/legacy-3D artifact detected: {rel} (matched '{pat}')")
                break

    for rel in ANTI_GLB_TEXT_TARGETS:
        p = ROOT / rel
        if not p.is_file():
            continue
        txt = p.read_text(encoding="utf-8")
        for label, pat in FORBIDDEN_GLB_TOKENS:
            if pat.search(txt):
                errors.append(f"[ANTI-GLB] Forbidden external GLB/legacy-3D token '{label}' found in {rel}")


def parse_frontmatter(text: str) -> tuple[dict[str, str], str | None]:
    if not text.startswith("---\n"):
        return {}, "Missing opening '---' on line 1"
    end_idx = text.find("\n---\n", 4)
    if end_idx == -1:
        end_idx = text.find("\n---", 4)
        if end_idx == -1:
            return {}, "Missing closing '---' for YAML frontmatter"
    block = text[4:end_idx]
    fields: dict[str, str] = {}
    current_key: str | None = None
    for ln in block.splitlines():
        if not ln.strip() or ln.lstrip().startswith("#"):
            continue
        if not ln[0].isspace() and ":" in ln:
            k, v = ln.split(":", 1)
            key = k.strip()
            current_key = key
            fields[key] = v.strip().strip('"').strip("'")
        elif current_key is not None:
            fields[current_key] = (fields[current_key] + " " + ln.strip()).strip()
    return fields, None


def check_skills() -> None:
    skills_root = ROOT / "skills"
    if not skills_root.is_dir():
        errors.append("[SKILL] Missing skills/ directory")
        return

    expected_names = set(ALL_SKILLS)
    actual_dirs = {p.name for p in skills_root.iterdir() if p.is_dir() and not p.name.startswith(".")}
    extra_dirs = sorted(actual_dirs - expected_names)
    if extra_dirs:
        errors.append(f"[SKILL] Unexpected extra skill directories: {extra_dirs}")

    for name in ALL_SKILLS:
        sdir = skills_root / name
        sfile = sdir / "SKILL.md"
        if not sfile.is_file():
            errors.append(f"[SKILL] Missing skills/{name}/SKILL.md")
            continue

        text = sfile.read_text(encoding="utf-8")
        lines = text.splitlines()
        if len(lines) > 60:
            errors.append(f"[SKILL] skills/{name}/SKILL.md exceeds 60 lines ({len(lines)})")

        fields, fm_err = parse_frontmatter(text)
        if fm_err:
            errors.append(f"[SKILL] skills/{name}/SKILL.md frontmatter error: {fm_err}")
        else:
            if set(fields.keys()) != {"name", "description"}:
                errors.append(
                    f"[SKILL] skills/{name}/SKILL.md frontmatter keys must be strictly "
                    f"{{'name', 'description'}}, got {sorted(fields.keys())}"
                )
            if fields.get("name") != name:
                errors.append(
                    f"[SKILL] skills/{name}/SKILL.md frontmatter name='{fields.get('name')}' != '{name}'"
                )
            if not fields.get("description"):
                errors.append(f"[SKILL] skills/{name}/SKILL.md has empty description")

        if name in ACTION_SKILLS:
            ref_mds = list((sdir / "references").glob("*.md")) if (sdir / "references").is_dir() else []
            if not ref_mds:
                errors.append(f"[SKILL] Action skill skills/{name}/references/ missing reference .md")

        for f in sdir.rglob("*"):
            if not f.is_file() or is_ignored(f):
                continue
            rel = f.relative_to(ROOT).as_posix()
            if f.name.lower() in {"readme.md", "changelog.md"}:
                errors.append(f"[SKILL] Forbidden file inside skill directory: {rel}")
            if f.suffix.lower() == ".md":
                ftxt = f.read_text(encoding="utf-8")
                if "../../" in ftxt:
                    errors.append(f"[SELF-CONTAINED] Cross-dir '../../' link in {rel}")


def _decode_zip_name(info: zipfile.ZipInfo) -> str:
    name = info.filename
    if not (info.flag_bits & 0x800):
        try:
            raw = name.encode("cp437")
            try:
                return raw.decode("utf-8")
            except UnicodeDecodeError:
                return raw.decode("gbk", errors="replace")
        except Exception:
            return name
    return name


def load_source_zip_counts(zip_path: Path) -> dict[str, int]:
    counts: dict[str, int] = {}
    if not zip_path.is_file():
        errors.append(f"[SOURCE-ZIP] File not found: {zip_path}")
        return counts
    with zipfile.ZipFile(zip_path, "r") as zf:
        for info in zf.infolist():
            decoded = _decode_zip_name(info)
            if not decoded.endswith("经验.md"):
                continue
            parts = decoded.replace("\\", "/").split("/")
            if len(parts) >= 2:
                src_dir = parts[-2]
                txt = zf.read(info.filename).decode("utf-8")
                counts[src_dir] = len(TAGGED_BULLET_RE.findall(txt))
    return counts


def check_field_cases(source_zip: Path | None) -> int:
    src_counts: dict[str, int] = load_source_zip_counts(source_zip) if source_zip else {}
    total_entries = 0

    for skill_name, fc_name, src_dir, baseline in FIELD_CASE_SKILL_SPECS:
        fc_path = ROOT / "skills" / skill_name / "references" / fc_name
        rel = f"skills/{skill_name}/references/{fc_name}"
        if not fc_path.is_file():
            errors.append(f"[CASES] Missing field-cases file: {rel}")
            continue
        txt = fc_path.read_text(encoding="utf-8")
        count = len(TAGGED_BULLET_RE.findall(txt))
        total_entries += count

        expected = src_counts.get(src_dir, baseline)
        if source_zip and src_dir not in src_counts:
            errors.append(f"[CASES] Source zip missing category '{src_dir}/经验.md'")
        if count < expected:
            errors.append(
                f"[CASES] Entry loss in {rel}: found {count} tagged entries, expected >= {expected}"
            )

        head = "\n".join(txt.splitlines()[:80])
        if "目录" not in head and "TOC" not in head.upper() and "](#" not in head:
            errors.append(f"[CASES] Missing TOC header in top 80 lines of {rel}")

    if total_entries < 1730:
        errors.append(f"[CASES] Total field-cases entries {total_entries} < 1730")
    return total_entries


def check_code_sync() -> None:
    code_root = ROOT / "code"
    if not code_root.is_dir():
        errors.append("[SYNC] Missing code/ directory")
        return

    mapped_rel_paths: set[str] = set()
    for rel_str, skill_name in CODE_MIRRORS:
        mapped_rel_paths.add(rel_str)
        code_file = code_root / rel_str
        mirror_file = ROOT / "skills" / skill_name / "examples" / rel_str
        if not code_file.is_file():
            errors.append(f"[SYNC] Missing code file: code/{rel_str}")
            continue
        if not mirror_file.is_file():
            errors.append(
                f"[SYNC] Missing example mirror: skills/{skill_name}/examples/{rel_str}"
            )
            continue
        b1 = code_file.read_bytes()
        b2 = mirror_file.read_bytes()
        if len(b1) == 0:
            errors.append(f"[SYNC] Empty code file: code/{rel_str}")
        if b1 != b2:
            errors.append(
                f"[SYNC] Byte mismatch between code/{rel_str} and "
                f"skills/{skill_name}/examples/{rel_str}"
            )

    for f in sorted(code_root.rglob("*")):
        if not f.is_file() or is_ignored(f):
            continue
        rel = f.relative_to(code_root).as_posix()
        if rel not in mapped_rel_paths:
            errors.append(f"[SYNC] Unmapped file in code/: code/{rel}")


def check_cli_scripts() -> None:
    for rel in CLI_SCRIPTS:
        p = ROOT / rel
        if not p.is_file():
            errors.append(f"[SCRIPT] Missing CLI script: {rel}")
            continue
        src = p.read_text(encoding="utf-8")
        try:
            compile(src, rel, "exec")
        except SyntaxError as exc:
            errors.append(f"[SCRIPT] Syntax error in {rel}: {exc}")


def _gh_slug(heading: str) -> str:
    s = re.sub(r"[`*_~]", "", heading.strip().lower())
    out: list[str] = []
    for ch in s:
        if ch in (" ", "-"):
            out.append("-")
        elif ch.isalnum() or ("\u4e00" <= ch <= "\u9fff"):
            out.append(ch)
    return "".join(out)


def _collect_anchors(md_path: Path, cache: dict[Path, set[str]]) -> set[str]:
    key = md_path.resolve()
    if key in cache:
        return cache[key]
    anchors: set[str] = set()
    counts: dict[str, int] = {}
    cleaned = FENCE_RE.sub("", md_path.read_text(encoding="utf-8"))
    for m in HEADING_RE.finditer(cleaned):
        base = _gh_slug(m.group(1))
        n = counts.get(base, 0)
        counts[base] = n + 1
        anchors.add(base if n == 0 else f"{base}-{n}")
    cache[key] = anchors
    return anchors


def check_markdown_links() -> None:
    anchor_cache: dict[Path, set[str]] = {}
    strict_anchor_files = {
        (ROOT / "README.md").resolve(),
        (ROOT / "游戏开发实战指南.md").resolve(),
    }

    for md in sorted(ROOT.rglob("*.md")):
        if is_ignored(md):
            continue
        txt = md.read_text(encoding="utf-8")
        cleaned = FENCE_RE.sub("", txt)
        rel_md = md.relative_to(ROOT).as_posix()
        for raw_target in RAW_LINK_RE.findall(cleaned):
            raw_target = raw_target.strip()
            if not raw_target or raw_target.startswith(("http://", "https://", "mailto:", "data:")):
                continue

            if "#" in raw_target:
                path_part, frag = raw_target.split("#", 1)
            else:
                path_part, frag = raw_target, ""

            if path_part:
                resolved = (md.parent / path_part).resolve()
                if not resolved.exists():
                    errors.append(f"[LINK] Broken relative link '{raw_target}' in {rel_md}")
                    continue
            else:
                resolved = md.resolve()

            if frag and resolved.is_file() and resolved.suffix.lower() == ".md":
                if md.resolve() in strict_anchor_files or resolved in strict_anchor_files:
                    anchors = _collect_anchors(resolved, anchor_cache)
                    if frag not in anchors:
                        errors.append(f"[ANCHOR] Broken anchor '{raw_target}' in {rel_md}")


def check_images_and_pages() -> None:
    for required in REQUIRED_LAB_FILES:
        p = ROOT / required
        if not p.is_file() or (p.stat().st_size < 16 and required != ".nojekyll"):
            errors.append(f"[CORE] Missing or empty required file: {required}")

    for gif in GIF_FILES:
        p = ROOT / "images" / gif
        if not p.is_file() or p.stat().st_size < 2048:
            errors.append(f"[IMG] Missing or tiny GIF: images/{gif}")
            continue
        try:
            with Image.open(p) as im:
                if im.size[0] < 100 or im.size[1] < 100:
                    errors.append(f"[IMG] Invalid GIF dimensions {im.size}: images/{gif}")
                if getattr(im, "n_frames", 1) < 2:
                    errors.append(f"[IMG] Static (single-frame) GIF detected: images/{gif}")
        except Exception as exc:
            errors.append(f"[IMG] Cannot open images/{gif}: {exc}")

    lab_shot = ROOT / "images" / "lab-screenshot.png"
    if not lab_shot.is_file() or lab_shot.stat().st_size < 2048:
        errors.append("[IMG] Missing or tiny images/lab-screenshot.png")
    else:
        try:
            with Image.open(lab_shot) as im:
                if im.size[0] < 200 or im.size[1] < 200:
                    errors.append(f"[IMG] Invalid dimensions {im.size}: images/lab-screenshot.png")
        except Exception as exc:
            errors.append(f"[IMG] Cannot open images/lab-screenshot.png: {exc}")

    for theme in ("light", "dark"):
        tdir = ROOT / "images" / "diagrams" / theme
        for fname in DIAGRAM_FILES:
            p = tdir / fname
            if not p.is_file() or p.stat().st_size < 2048:
                errors.append(f"[DIAGRAM] Missing or tiny diagram: images/diagrams/{theme}/{fname}")
                continue
            try:
                with Image.open(p) as im:
                    if im.size[0] < 200 or im.size[1] < 200:
                        errors.append(
                            f"[DIAGRAM] Invalid dimensions {im.size}: images/diagrams/{theme}/{fname}"
                        )
            except Exception as exc:
                errors.append(f"[DIAGRAM] Cannot open images/diagrams/{theme}/{fname}: {exc}")


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Automated quality gate for game-dev-guide repository (17-skill pixel + Three.js pixelized edition)."
    )
    parser.add_argument(
        "--source-zip",
        type=Path,
        default=None,
        help="Optional path to original experience zip to verify 100%% zero-loss per category.",
    )
    args = parser.parse_args()

    check_encoding()
    check_no_glb_regression()
    check_skills()
    total_entries = check_field_cases(args.source_zip)
    check_code_sync()
    check_cli_scripts()
    check_markdown_links()
    check_images_and_pages()

    if errors:
        print(f"[FAIL] Repository gate failed with {len(errors)} error(s):")
        for e in errors:
            print("  -", e)
        sys.exit(1)

    zip_note = " (source-zip 100% matched)" if args.source_zip else ""
    print(
        "[PASS] All repository gates passed: 0 BOM, pure LF scripts, 0 GLB/legacy-3D regressions, "
        f"17 self-contained skills (<=60 lines, strict frontmatter), "
        f"{total_entries} field-case entries{zip_note}, "
        "30 byte-synced engine examples, 13 valid CLI scripts, "
        "8 offline pixel HTML labs + 12 engine modules + local three.min.js, "
        "0 broken Markdown links/anchors, 50 valid visual assets (34 PNG diagrams + 15 multi-frame GIFs + 1 lab screenshot)."
    )


if __name__ == "__main__":
    main()
