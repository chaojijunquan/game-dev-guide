#!/usr/bin/env python3
"""
Render the 17 static SVG figures (source-notes/diagrams.html) in light and dark themes.

    python source-notes/render_diagrams.py             # all 17 figures, both themes (34 PNGs)
    python source-notes/render_diagrams.py fig01 fig17 # selected figure(s)

Output: images/diagrams/{light,dark}/figNN-*.png (2x device pixel ratio)
"""
from __future__ import annotations

import glob
import os
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
HTML = ROOT / "source-notes" / "diagrams.html"
OUT = ROOT / "images" / "diagrams"

FIGS = {
    "fig01": "fig01-ecosystem-skill-architecture",
    "fig02": "fig02-risk-cost-vs-hard-ban",
    "fig03": "fig03-combat-armor-and-breakdown",
    "fig04": "fig04-tactical-utility-ai-loop",
    "fig05": "fig05-dual-stream-rng-determinism",
    "fig06": "fig06-strategy-ui-and-camera",
    "fig07": "fig07-paperdoll-gear-layers",
    "fig08": "fig08-progression-and-wizard",
    "fig09": "fig09-world-scales-and-seams",
    "fig10": "fig10-economy-faucet-sink-loop",
    "fig11": "fig11-domain-and-narrative-sim",
    "fig12": "fig12-pipeline-and-rubric-45",
    "fig13": "fig13-fantasy-frame-poise-spellblade",
    "fig14": "fig14-wuxia-deflect-taiji-counter",
    "fig15": "fig15-xianxia-sword-array-tribulation",
    "fig16": "fig16-wicked-iso-arpg-combat",
    "fig17": "fig17-five-stage-kinematics-and-deflect",
}


def find_chromium() -> str | None:
    """Locate an installed Chromium / Chrome / Edge binary for Playwright."""
    local_app = Path(os.environ.get("LOCALAPPDATA", Path.home() / ".cache"))
    hits: list[str] = []
    hits += sorted(glob.glob(str(local_app / "ms-playwright" / "chromium-*" / "chrome-win*" / "chrome.exe")))
    hits += sorted(glob.glob(str(Path.home() / ".cache" / "ms-playwright" / "chromium-*" / "chrome-linux*" / "chrome")))
    if hits:
        return hits[-1]
    for candidate in (
        Path(os.environ.get("ProgramFiles", r"C:\Program Files")) / "Google" / "Chrome" / "Application" / "chrome.exe",
        Path(os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)")) / "Microsoft" / "Edge" / "Application" / "msedge.exe",
    ):
        if candidate.exists():
            return str(candidate)
    return None


def launch_browser(p):
    try:
        return p.chromium.launch()
    except Exception:
        exe = find_chromium()
        if not exe:
            raise
        return p.chromium.launch(executable_path=exe)


def clean_stale_pngs() -> None:
    expected = {f"{stem}.png" for stem in FIGS.values()}
    for theme in ("light", "dark"):
        d = OUT / theme
        if not d.exists():
            continue
        for p in sorted(d.glob("fig*.png")):
            if p.name not in expected:
                p.unlink()
                print(f"  [CLEAN] removed stale {theme}/{p.name}")


def main(selected: list[str], clean: bool) -> None:
    if clean:
        clean_stale_pngs()
    with sync_playwright() as p:
        browser = launch_browser(p)
        page = browser.new_page(viewport={"width": 1100, "height": 960}, device_scale_factor=2)
        for theme in ("light", "dark"):
            (OUT / theme).mkdir(parents=True, exist_ok=True)
            for fig in selected:
                page.goto(HTML.as_uri() + f"?fig={fig}&theme={theme}")
                page.wait_for_function("window.FIG_READY === true")
                page.wait_for_timeout(80)
                out = OUT / theme / f"{FIGS[fig]}.png"
                page.locator("#fig").screenshot(path=str(out))
                print(f"  [OK] {theme}/{out.name} ({out.stat().st_size / 1024:.1f} KB)")
        browser.close()


if __name__ == "__main__":
    full_run = len(sys.argv) <= 1
    sel = sys.argv[1:] or list(FIGS)
    bad = [f for f in sel if f not in FIGS]
    if bad:
        raise SystemExit(f"unknown figure(s): {bad}; choose from {list(FIGS)}")
    main(sel, clean=full_run)
