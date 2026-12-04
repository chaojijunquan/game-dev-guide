#!/usr/bin/env python3
"""
Record deterministic 60Hz 2D pixel scenes (source-notes/scenes.html) and pure-software 2D pixel
action & 7-channel hit-feel labs (demo/action-{fantasy,wuxia,xianxia}-lab.html over file://
using window.ACTION_DEMO.step()) into sharp zero-dither GIFs, and capture images/lab-screenshot.png
from demo/gamedev-lab.html (default Tab 1).

Usage:
    python source-notes/record_gifs.py                        # all 11 GIFs + lab-screenshot.png
    python source-notes/record_gifs.py fantasy wuxia xianxia  # 3 action pixel GIFs only
    python source-notes/record_gifs.py fantasy wuxia xianxia lab
"""
from __future__ import annotations

import base64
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

TARGETS_ACTION = {
    "fantasy": {
        "html": ROOT / "demo" / "action-fantasy-lab.html",
        "out": "gif08-action-fantasy.gif",
        "selector": "#viewports",
        "warmup_steps": 208,   # Starts right before TCS LV3 -> Power Clash -> Offset -> Focus Wound
        "gif_frames": 214,     # 214 * 2 = 428 logic frames (7.13s @ 30fps)
        "step_per_frame": 2,
        "fps": 30,
        "scale_w": 760,
        "max_colors": 128,
    },
    "wuxia": {
        "html": ROOT / "demo" / "action-wuxia-lab.html",
        "out": "gif09-action-wuxia.gif",
        "selector": "#dualStage",
        "warmup_steps": 0,     # Full 360f (6.0s) loop: Combo+Buffer -> 3x Parry -> Taiji -> Mikiri -> Disarm -> Isshin
        "gif_frames": 180,     # 180 * 2 = 360 logic frames (6.0s @ 30fps)
        "step_per_frame": 2,
        "fps": 30,
        "scale_w": 760,
        "max_colors": 128,
    },
    "xianxia": {
        "html": ROOT / "demo" / "action-xianxia-lab.html",
        "out": "gif10-action-xianxia.gif",
        "selector": "#screensGrid",
        "warmup_steps": 0,     # Full 360f (6.0s) loop: Bagua -> 36-Sword PPT vs Throttled -> Seal -> Suodi -> 2.1x Avatar
        "gif_frames": 180,     # 180 * 2 = 360 logic frames (6.0s @ 30fps)
        "step_per_frame": 2,
        "fps": 30,
        "scale_w": 640,
        "max_colors": 92,
    },
    "wicked_light": {
        "html": ROOT / "demo" / "action-wicked-light.html",
        "out": "gif11-action-wicked-light.gif",
        "selector": "#stageWrap",
        "native_fb": True,
        "compare": False,
        "view": "iso",
        "warmup_steps": 286,   # Dual-dagger 4-hit combo + BREAK -> Shadow Strike -> Parry -> Red lunge + Quick Dash
        "gif_frames": 102,     # 102 * 3 = 306 logic frames (5.1s @ 20fps, exact 512x288, < 2 MB)
        "step_per_frame": 3,
        "fps": 20,
        "scale_w": 512,        # Exact 2x integer multiple of 256x144 (512x288)
        "max_colors": 48,
    },
    "wicked_medium": {
        "html": ROOT / "demo" / "action-wicked-medium.html",
        "out": "gif12-action-wicked-medium.gif",
        "selector": "#stageWrap",
        "native_fb": True,
        "compare": False,
        "view": "iso",
        "warmup_steps": 212,   # Buckler Parry + BREAK -> Shield Bash -> 3-hit sword combo -> Parry -> Roll vs red
        "gif_frames": 100,     # 100 * 3 = 300 logic frames (5.0s @ 20fps, exact 512x288, < 2 MB)
        "step_per_frame": 3,
        "fps": 20,
        "scale_w": 512,        # Exact 2x integer multiple of 256x144 (512x288)
        "max_colors": 48,
    },
    "wicked_heavy": {
        "html": ROOT / "demo" / "action-wicked-heavy.html",
        "out": "gif13-action-wicked-heavy.gif",
        "selector": "#stageWrap",
        "native_fb": True,
        "compare": False,
        "view": "iso",
        "warmup_steps": 584,   # Greathammer hyper-armor cleave -> Heavy roll shoulder tackle -> Parry -> Groundbreaker kill
        "gif_frames": 134,     # 134 * 3 = 402 logic frames (6.7s @ 20fps, exact 512x288, < 2 MB)
        "step_per_frame": 3,
        "fps": 20,
        "scale_w": 512,        # Exact 2x integer multiple of 256x144 (512x288)
        "max_colors": 48,
    },
    "overview": {
        "html": ROOT / "demo" / "action-overview-lab.html",
        "query": "?autoscene=1",
        "out": "gif14-action-overview-pixel.gif",
        "selector": "#stage",
        "compare": False,
        "view": "oblique_side",
        "warmup_steps": 8,     # Pure 2D 288x162: Greatsword P1-P5 overhead -> 7-way deflect -> B2 mutual deflect -> E2 Fireball AOE -> Run snap -> Dual daggers
        "gif_frames": 144,     # 144 * 3 = 432 logic frames (7.2s @ 20fps, exact 2x 576x324, < 2 MB)
        "step_per_frame": 3,
        "fps": 20,
        "scale_w": 576,        # Exact 2x integer scale of 288x162 logical pixel framebuffer
        "max_colors": 80,
        "script_hooks": {
            69: "window.ACTION_DEMO.triggerSpec('parry_b2_duel_demo', { dir: 'left' });",
            94: "window.ACTION_DEMO.triggerSpec('dodge', { dir: 'back_left' });",
            96: "window.ACTION_DEMO.triggerSpec('enemy_aoe', { aoeType: 'fireball' });",
            114: "window.ACTION_DEMO.triggerSpec('locomotion', { mode: 'run', turnDeg: 90, turnDir: 'left' });",
            126: "window.ACTION_DEMO.setWeapon('dual_daggers'); window.ACTION_DEMO.triggerSpec('attack', { atkKind: 'light', dirKey: 'up_left' });",
            135: "window.ACTION_DEMO.triggerSpec('attack', { atkKind: 'light', dirKey: 'up_right' });",
        },
    },
}

TARGETS = {**TARGETS_2D, **{k: v["out"] for k, v in TARGETS_ACTION.items()}}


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


def encode_gif(
    ffmpeg: str,
    frames_dir: Path,
    fps: int,
    out: Path,
    scale_w: int | None = None,
    max_colors: int = 128,
    stats_mode: str = "full",
    neighbor_scale: bool = False,
) -> None:
    scale_flags = "neighbor" if neighbor_scale else "lanczos"
    prefix = f"scale={scale_w}:-1:flags={scale_flags}," if scale_w else ""
    graph = (
        f"{prefix}split[a][b];"
        f"[a]palettegen=max_colors={max_colors}:stats_mode={stats_mode}:reserve_transparent=1[p];"
        f"[b][p]paletteuse=dither=none:diff_mode=rectangle"
    )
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


def record_action_pixel_scene(browser, ffmpeg: str, key: str) -> None:
    cfg = TARGETS_ACTION[key]
    html_path: Path = cfg["html"]
    if not html_path.exists():
        raise SystemExit(f"Pixel action lab HTML not found: {html_path}")

    # Pure file:// deterministic capture: freeze rAF so step() is 100% deterministic
    page = browser.new_page(viewport={"width": 1440, "height": 900}, device_scale_factor=1)
    page.add_init_script("window.requestAnimationFrame = function() { return 1; };")
    errors: list[str] = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)

    url = html_path.as_uri() + str(cfg.get("query", ""))
    page.goto(url, wait_until="domcontentloaded")
    page.wait_for_function("window.ACTION_DEMO && window.ACTION_DEMO.ready === true", timeout=20000)
    want_compare = "true" if cfg.get("compare", True) else "false"
    want_view = cfg.get("view", "side")
    page.evaluate(f"window.ACTION_DEMO.setCompare({want_compare}); window.ACTION_DEMO.setView({want_view!r}); window.ACTION_DEMO.setSlowMo(false);")

    target_loc = page.locator(cfg["selector"]).first
    box = target_loc.bounding_box()
    if not box or box["width"] < 300:
        raise SystemExit(f"Target stage container {cfg['selector']} not visible for {key}: {box}")

    warmup = int(cfg.get("warmup_steps", 0))
    if warmup > 0:
        page.evaluate(f"window.ACTION_DEMO.step({warmup})")

    gif_frames = int(cfg["gif_frames"])
    step_per = int(cfg.get("step_per_frame", 2))
    fps = int(cfg["fps"])
    scale_w = cfg.get("scale_w")
    max_colors = int(cfg.get("max_colors", 128))
    out = OUT / cfg["out"]
    use_native_fb = bool(cfg.get("native_fb", False))

    with tempfile.TemporaryDirectory() as tmp:
        tmpd = Path(tmp)
        if use_native_fb:
            page.evaluate("""() => {
              const fb = window.ACTION_DEMO.world.fb;
              window.__REC_C = document.createElement('canvas');
              window.__REC_C.width = fb.w;
              window.__REC_C.height = fb.h;
              window.__REC_CTX = window.__REC_C.getContext('2d');
            }""")
            for i in range(gif_frames):
                page.evaluate(f"window.ACTION_DEMO.step({step_per})")
                b64 = page.evaluate("""() => {
                  window.__REC_CTX.putImageData(window.ACTION_DEMO.world.fb.img, 0, 0);
                  return window.__REC_C.toDataURL('image/png').split(',')[1];
                }""")
                (tmpd / f"f{i:04d}.png").write_bytes(base64.b64decode(b64))
        else:
            hooks = cfg.get("script_hooks") or {}
            for i in range(gif_frames):
                if i in hooks:
                    page.evaluate(hooks[i])
                page.evaluate(f"window.ACTION_DEMO.step({step_per})")
                target_loc.screenshot(path=str(tmpd / f"f{i:04d}.png"))
        encode_gif(
            ffmpeg,
            tmpd,
            fps,
            out,
            scale_w=scale_w,
            max_colors=max_colors,
            stats_mode="diff",
            neighbor_scale=True,
        )
        if os.environ.get("KEEP_FRAMES"):
            keep = ROOT / "source-notes" / "_frames" / key
            keep.mkdir(parents=True, exist_ok=True)
            for f in tmpd.glob("*.png"):
                shutil.copy(f, keep / f.name)
    page.close()
    if errors:
        raise SystemExit(f"Browser errors while recording {key}: {errors}")
    print(f"  [OK] {out.name}: {gif_frames} frames @ {fps}fps (src {int(box['width'])}x{int(box['height'])}), {out.stat().st_size / 1024:.1f} KB")


def record(names: list[str], with_lab: bool = True) -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    if with_lab:
        cleanup_stale_gifs()
    ffmpeg = find_ffmpeg()
    names_2d = [n for n in names if n in TARGETS_2D]
    names_action = [n for n in names if n in TARGETS_ACTION]

    with sync_playwright() as p:
        browser = launch_browser(p)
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

        for key in names_action:
            record_action_pixel_scene(browser, ffmpeg, key)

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
