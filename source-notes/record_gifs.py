#!/usr/bin/env python3
"""
Record deterministic 60Hz pixel Game Dev Guide scenes (source-notes/scenes.html) into sharp zero-dither GIFs,
and capture images/lab-screenshot.png from demo/gamedev-lab.html (default Tab 1 playable pixel tactics).

Usage:
    python source-notes/record_gifs.py              # all 8 GIFs + lab-screenshot.png
    python source-notes/record_gifs.py hero lab     # selected scene(s)
"""
from __future__ import annotations

import glob
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
SCENES_HTML = ROOT / "source-notes" / "scenes.html"
LAB_HTML = ROOT / "demo" / "gamedev-lab.html"
OUT = ROOT / "images"

TARGETS = {
    "hero": "gif00-hero-showcase.gif",
    "risk": "gif01-risk-vs-hardban.gif",
    "armor": "gif02-armor-layers-breakdown.gif",
    "ai": "gif03-tactical-ai-batch.gif",
    "rng": "gif04-dual-rng-determinism.gif",
    "economy": "gif05-economy-sink-faucet.gif",
    "world": "gif06-world-seam-and-domain.gif",
    "rubric": "gif07-release-rubric-gate.gif",
}


def find_ffmpeg() -> str:
    exe = shutil.which("ffmpeg")
    if exe:
        return exe
    try:
        import imageio_ffmpeg  # type: ignore
        return imageio_ffmpeg.get_ffmpeg_exe()
    except Exception as exc:
        raise SystemExit("ffmpeg not found: install ffmpeg or `pip install imageio-ffmpeg`") from exc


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


def encode_gif(ffmpeg: str, frames_dir: Path, fps: int, out: Path) -> None:
    graph = "split[a][b];[a]palettegen=max_colors=128:stats_mode=full:reserve_transparent=0[p];[b][p]paletteuse=dither=none"
    cmd = [
        ffmpeg, "-y", "-loglevel", "error",
        "-framerate", str(fps),
        "-i", str(frames_dir / "f%04d.png"),
        "-filter_complex", graph,
        "-loop", "0",
        str(out),
    ]
    subprocess.run(cmd, check=True)


def capture_lab_screenshot(browser) -> None:
    page = browser.new_page(viewport={"width": 1360, "height": 900}, device_scale_factor=1)
    page.add_init_script("window.requestAnimationFrame = function() { return 1; };")
    page.goto(LAB_HTML.as_uri())
    page.wait_for_function("window.GAMEDEV_LAB && window.GAMEDEV_LAB.modules")
    page.evaluate("""() => {
      const lab = window.GAMEDEV_LAB;
      lab.setTheme('dark');
      lab.setTab('playable');
      const m = lab.modules.playable;
      // Stage a lively mid-battle pixel tactics moment on Tab 1:
      // 1) Built a stone fortification wall, 2) Lit campfire, 3) Hero steps forward and warhammer-smashes Orc Brute
      m.placeWall(5, 2);
      m.state.campfire = { x: 2, y: 4 };
      m.state.hero.x = 5;
      m.state.hero.y = 3;
      m.setWeapon('mace');
      for (let i = 0; i < 18; i++) lab.stepFixed(1 / 60);
      m.attackEnemy(m.state.enemies[0]);
      for (let i = 0; i < 4; i++) lab.stepFixed(1 / 60);
      lab.updateMetrics();
      lab.renderNow();
    }""")
    page.wait_for_timeout(120)
    out = OUT / "lab-screenshot.png"
    page.screenshot(path=str(out), full_page=True)
    print(f"  [OK] {out.name}: {out.stat().st_size / 1024:.1f} KB")
    page.close()


def cleanup_stale_gifs() -> None:
    valid_names = set(TARGETS.values())
    for p in OUT.glob("gif*.gif"):
        if p.name not in valid_names:
            p.unlink()
            print(f"  [CLEAN] Removed stale GIF: {p.name}")


def record(names: list[str], with_lab: bool = True) -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    if with_lab:
        cleanup_stale_gifs()
    ffmpeg = find_ffmpeg()
    with sync_playwright() as p:
        browser = launch_browser(p)
        page = browser.new_page(viewport={"width": 1100, "height": 720}, device_scale_factor=1)
        for name in names:
            page.goto(SCENES_HTML.as_uri() + f"?scene={name}&record=1")
            page.wait_for_function("window.SCENE && window.SCENE.ready")
            frames = int(page.evaluate("SCENE.frames"))
            fps = int(page.evaluate("SCENE.fps"))
            stage = page.locator("#stage")
            with tempfile.TemporaryDirectory() as tmp:
                tmpd = Path(tmp)
                for i in range(frames):
                    page.evaluate("SCENE.step()")
                    stage.screenshot(path=str(tmpd / f"f{i:04d}.png"))
                out = OUT / TARGETS[name]
                encode_gif(ffmpeg, tmpd, fps, out)
                if os.environ.get("KEEP_FRAMES"):
                    keep = ROOT / "source-notes" / "_frames" / name
                    keep.mkdir(parents=True, exist_ok=True)
                    for f in tmpd.glob("*.png"):
                        shutil.copy(f, keep / f.name)
            print(f"  [OK] {out.name}: {frames} frames @ {fps}fps, {out.stat().st_size / 1024:.1f} KB")
        page.close()
        if with_lab:
            capture_lab_screenshot(browser)
        browser.close()


if __name__ == "__main__":
    raw_args = sys.argv[1:]
    want_lab = len(raw_args) == 0 or "lab" in raw_args
    selected = [a for a in raw_args if a != "lab"] if raw_args else list(TARGETS)
    unknown = [n for n in selected if n not in TARGETS]
    if unknown:
        raise SystemExit(f"unknown scene(s): {unknown}; choose from {list(TARGETS)} or 'lab'")
    record(selected, with_lab=want_lab)
