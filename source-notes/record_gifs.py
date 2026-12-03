#!/usr/bin/env python3
"""
Record deterministic 60Hz 2D pixel scenes (source-notes/scenes.html) and Three.js 3D action demos
(demo/action-{fantasy,wuxia,xianxia}-3d.html?autoscene=1 over local ThreadingHTTPServer to avoid
file:// CORS blocks on ES Modules & GLB fetches) into sharp zero-dither GIFs, and capture
images/lab-screenshot.png from demo/gamedev-lab.html (default Tab 1).

Usage:
    python source-notes/record_gifs.py                            # all 11 GIFs + lab-screenshot.png
    python source-notes/record_gifs.py fantasy3d wuxia3d xianxia3d  # 3D action GIFs only
    python source-notes/record_gifs.py hero lab                   # selected scene(s)
"""
from __future__ import annotations

import functools
import glob
import http.server
import os
import shutil
import subprocess
import sys
import tempfile
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
SCENES_HTML = ROOT / "source-notes" / "scenes.html"
LAB_HTML = ROOT / "demo" / "gamedev-lab.html"
OUT = ROOT / "images"

TARGETS_2D = {
    "hero": "gif00-hero-showcase.gif",
    "risk": "gif01-risk-vs-hardban.gif",
    "armor": "gif02-armor-layers-breakdown.gif",
    "ai": "gif03-tactical-ai-batch.gif",
    "rng": "gif04-dual-rng-determinism.gif",
    "economy": "gif05-economy-sink-faucet.gif",
    "world": "gif06-world-seam-and-domain.gif",
    "rubric": "gif07-release-rubric-gate.gif",
}

TARGETS_3D = {
    "fantasy3d": {
        "rel_url": "/demo/action-fantasy-3d.html",
        "html": ROOT / "demo" / "action-fantasy-3d.html",
        "out": "gif08-action-fantasy-3d.gif",
        "frames": 144,
        "fps": 24,
        "dt": 1.0 / 24.0,
        "scale_w": 520,
        "max_colors": 112,
    },
    "wuxia3d": {
        "rel_url": "/demo/action-wuxia-3d.html",
        "html": ROOT / "demo" / "action-wuxia-3d.html",
        "out": "gif09-action-wuxia-3d.gif",
        "frames": 132,
        "fps": 24,
        "dt": 1.0 / 24.0,
        "scale_w": 580,
        "max_colors": 144,
    },
    "xianxia3d": {
        "rel_url": "/demo/action-xianxia-3d.html",
        "html": ROOT / "demo" / "action-xianxia-3d.html",
        "out": "gif10-action-xianxia-3d.gif",
        "frames": 132,
        "fps": 24,
        "dt": 1.0 / 24.0,
        "scale_w": 540,
        "max_colors": 112,
    },
}

TARGETS = {**TARGETS_2D, **{k: v["out"] for k, v in TARGETS_3D.items()}}


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format: str, *args) -> None:  # noqa: A002
        pass


def start_local_http_server(directory: Path) -> tuple[http.server.ThreadingHTTPServer, int]:
    handler = functools.partial(QuietHandler, directory=str(directory))
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    port = server.server_address[1]
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server, port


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


def launch_browser(p, enable_webgl: bool = False):
    args = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] if enable_webgl else []
    try:
        return p.chromium.launch(args=args)
    except Exception:
        exe = find_chromium()
        if not exe:
            raise
        return p.chromium.launch(executable_path=exe, args=args)


def encode_gif(ffmpeg: str, frames_dir: Path, fps: int, out: Path, scale_w: int | None = None, is_3d: bool = False, max_colors: int = 192) -> None:
    prefix = f"scale={scale_w}:-1:flags=lanczos," if scale_w else ""
    if is_3d:
        graph = f"{prefix}split[a][b];[a]palettegen=max_colors={max_colors}:stats_mode=diff:reserve_transparent=1[p];[b][p]paletteuse=dither=none:diff_mode=rectangle"
    else:
        graph = f"{prefix}split[a][b];[a]palettegen=max_colors=128:stats_mode=full:reserve_transparent=0[p];[b][p]paletteuse=dither=none"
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


def record_3d_scene(browser, ffmpeg: str, base_url: str, key: str) -> None:
    cfg = TARGETS_3D[key]
    html_path: Path = cfg["html"]
    if not html_path.exists():
        raise SystemExit(f"3D demo HTML not found: {html_path}")
    page = browser.new_page(viewport={"width": 960, "height": 540}, device_scale_factor=1)
    errors: list[str] = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.goto(f"{base_url}{cfg['rel_url']}?autoscene=1", wait_until="domcontentloaded")
    page.wait_for_function("window.ACTION_DEMO && window.ACTION_DEMO.ready === true", timeout=30000)

    target_loc = None
    for sel in ("#stage", "#viewport", ".stage-wrap", ".viewport-wrap", ".canvas-wrap", "canvas"):
        loc = page.locator(sel)
        if loc.count() > 0:
            box = loc.first.bounding_box()
            if box and box["width"] >= 480 and box["height"] >= 300:
                target_loc = loc.first
                break

    fps = int(cfg["fps"])
    dt = float(cfg["dt"])
    loop_sec = page.evaluate("Number(window.ACTION_DEMO && window.ACTION_DEMO.loopSec) || 0")
    frames = max(60, int(round(loop_sec * fps))) if loop_sec and loop_sec > 0 else int(cfg["frames"])
    scale_w = int(cfg.get("scale_w", 720))
    max_colors = int(cfg.get("max_colors", 192))
    out = OUT / cfg["out"]
    with tempfile.TemporaryDirectory() as tmp:
        tmpd = Path(tmp)
        for i in range(frames):
            page.evaluate(f"window.ACTION_DEMO.step({dt!r})")
            if target_loc is not None:
                target_loc.screenshot(path=str(tmpd / f"f{i:04d}.png"))
            else:
                page.screenshot(path=str(tmpd / f"f{i:04d}.png"))
        encode_gif(ffmpeg, tmpd, fps, out, scale_w=scale_w, is_3d=True, max_colors=max_colors)
        if os.environ.get("KEEP_FRAMES"):
            keep = ROOT / "source-notes" / "_frames" / key
            keep.mkdir(parents=True, exist_ok=True)
            for f in tmpd.glob("*.png"):
                shutil.copy(f, keep / f.name)
    page.close()
    if errors:
        print(f"  [WARN] {key} browser errors: {errors}")
    print(f"  [OK] {out.name}: {frames} frames @ {fps}fps, {out.stat().st_size / 1024:.1f} KB")


def record(names: list[str], with_lab: bool = True) -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    if with_lab:
        cleanup_stale_gifs()
    ffmpeg = find_ffmpeg()
    names_2d = [n for n in names if n in TARGETS_2D]
    names_3d = [n for n in names if n in TARGETS_3D]

    server = None
    base_url = ""
    if names_3d:
        server, port = start_local_http_server(ROOT)
        base_url = f"http://127.0.0.1:{port}"

    try:
        with sync_playwright() as p:
            browser = launch_browser(p, enable_webgl=bool(names_3d))
            if names_2d:
                page = browser.new_page(viewport={"width": 1100, "height": 720}, device_scale_factor=1)
                for name in names_2d:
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
                        out = OUT / TARGETS_2D[name]
                        encode_gif(ffmpeg, tmpd, fps, out)
                        if os.environ.get("KEEP_FRAMES"):
                            keep = ROOT / "source-notes" / "_frames" / name
                            keep.mkdir(parents=True, exist_ok=True)
                            for f in tmpd.glob("*.png"):
                                shutil.copy(f, keep / f.name)
                    print(f"  [OK] {out.name}: {frames} frames @ {fps}fps, {out.stat().st_size / 1024:.1f} KB")
                page.close()

            for key in names_3d:
                record_3d_scene(browser, ffmpeg, base_url, key)

            if with_lab:
                capture_lab_screenshot(browser)
            browser.close()
    finally:
        if server is not None:
            server.shutdown()
            server.server_close()


if __name__ == "__main__":
    raw_args = sys.argv[1:]
    want_lab = len(raw_args) == 0 or "lab" in raw_args
    selected = [a for a in raw_args if a != "lab"] if raw_args else list(TARGETS)
    unknown = [n for n in selected if n not in TARGETS]
    if unknown:
        raise SystemExit(f"unknown scene(s): {unknown}; choose from {list(TARGETS)} or 'lab'")
    record(selected, with_lab=want_lab)
