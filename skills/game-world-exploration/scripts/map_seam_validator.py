#!/usr/bin/env python3
"""Square scene grid connectivity & adjacent tile seam validator.

Zero external dependencies (Python 3 standard library only).
Validates:
1. Square tile dimensions & valid cell codes ('.', '#', 'R', 'W', 'B', 'L').
2. Boundary rules: 4 corner 2x2 open, edge center 9-cell open, >=45% edge open,
   2-cell seam depth consistency (walkable edge cell -> walkable inward neighbor).
3. BFS reachability of all walkable border cells, spawns, POIs, and optional 2x2
   large-unit spawns; forbids lava ('L') on spawns/landing cells.
4. Adjacent tile pair seam alignment (East-West and North-South): passability on
   d=0 and d=1, plus road ('R'/'B') and water ('W') continuity across borders.
"""

from __future__ import annotations

import argparse
from collections import deque
import hashlib
import json
from pathlib import Path
import sys
from typing import Any

WALKABLE = {".", "R", "B"}
ROAD_LIKE = {"R", "B"}
WATER_LIKE = {"W", "B"}
VALID_CELLS = {".", "#", "R", "W", "B", "L"}


def is_walkable(cell: str) -> bool:
    return cell in WALKABLE


def _bfs_reachable(grid: list[str], start: tuple[int, int]) -> set[tuple[int, int]]:
    n = len(grid)
    if not is_walkable(grid[start[1]][start[0]]):
        return set()
    seen = {start}
    q: deque[tuple[int, int]] = deque([start])
    while q:
        x, y = q.popleft()
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            nx, ny = x + dx, y + dy
            if 0 <= nx < n and 0 <= ny < n and (nx, ny) not in seen:
                if is_walkable(grid[ny][nx]):
                    seen.add((nx, ny))
                    q.append((nx, ny))
    return seen


def _bfs_large_2x2(grid: list[str], start: tuple[int, int]) -> set[tuple[int, int]]:
    n = len(grid)

    def can_stand(x: int, y: int) -> bool:
        if x < 0 or y < 0 or x + 1 >= n or y + 1 >= n:
            return False
        return all(
            is_walkable(grid[y + dy][x + dx])
            for dy in (0, 1)
            for dx in (0, 1)
        )

    if not can_stand(start[0], start[1]):
        return set()
    seen = {start}
    q: deque[tuple[int, int]] = deque([start])
    while q:
        x, y = q.popleft()
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            nx, ny = x + dx, y + dy
            if (nx, ny) not in seen and can_stand(nx, ny):
                seen.add((nx, ny))
                q.append((nx, ny))
    return seen


def _largest_component(grid: list[str]) -> set[tuple[int, int]]:
    n = len(grid)
    visited: set[tuple[int, int]] = set()
    best: set[tuple[int, int]] = set()
    for y in range(n):
        for x in range(n):
            if (x, y) not in visited and is_walkable(grid[y][x]):
                comp = _bfs_reachable(grid, (x, y))
                visited |= comp
                if len(comp) > len(best):
                    best = comp
    return best


def validate_tile(
    tile: dict[str, Any],
    min_edge_open: float = 0.45,
    center_opening: int = 9,
) -> dict[str, Any]:
    coord = tuple(tile["coord"])
    grid: list[str] = tile["grid"]
    issues: list[dict[str, Any]] = []
    n = len(grid)

    if n < 6 or any(len(row) != n for row in grid):
        issues.append({
            "severity": "P0",
            "rule": "SQUARE_GRID",
            "coord": list(coord),
            "detail": f"Scene must be a square grid >=6x6, got rows={n}, widths={sorted({len(r) for r in grid})}.",
        })
        return {"coord": list(coord), "size": n, "ok": False, "issues": issues}

    for y, row in enumerate(grid):
        for x, ch in enumerate(row):
            if ch not in VALID_CELLS:
                issues.append({
                    "severity": "P0",
                    "rule": "INVALID_CELL",
                    "coord": list(coord),
                    "detail": f"Invalid cell '{ch}' at ({x},{y}).",
                })

    # 1. Corner 2x2 open rule
    corners = [
        ("NW", (0, 0)),
        ("NE", (n - 2, 0)),
        ("SW", (0, n - 2)),
        ("SE", (n - 2, n - 2)),
    ]
    for label, (cx, cy) in corners:
        blocked = [
            (cx + dx, cy + dy)
            for dy in (0, 1)
            for dx in (0, 1)
            if not is_walkable(grid[cy + dy][cx + dx])
        ]
        if blocked:
            issues.append({
                "severity": "P0",
                "rule": "CORNER_2X2_BLOCKED",
                "coord": list(coord),
                "detail": f"Corner {label} 2x2 has non-walkable cells: {blocked}.",
            })

    # 2. Edge open ratio, center opening, and 2-cell seam depth
    open_span = min(center_opening, n)
    c_start = (n - open_span) // 2
    c_end = c_start + open_span

    edges = {
        "N": ([(x, 0) for x in range(n)], [(x, 1) for x in range(n)]),
        "S": ([(x, n - 1) for x in range(n)], [(x, n - 2) for x in range(n)]),
        "W": ([(0, y) for y in range(n)], [(1, y) for y in range(n)]),
        "E": ([(n - 1, y) for y in range(n)], [(n - 2, y) for y in range(n)]),
    }
    edge_stats: dict[str, float] = {}
    for side, (outer, inner) in edges.items():
        open_cnt = sum(1 for x, y in outer if is_walkable(grid[y][x]))
        ratio = open_cnt / n
        edge_stats[side] = round(ratio, 4)
        if ratio < min_edge_open:
            issues.append({
                "severity": "P0",
                "rule": "EDGE_OPEN_RATIO_LOW",
                "coord": list(coord),
                "detail": f"Edge {side} walkable ratio {ratio:.2%} < {min_edge_open:.0%}.",
            })
        center_blocked = [
            outer[i] for i in range(c_start, c_end)
            if not is_walkable(grid[outer[i][1]][outer[i][0]])
        ]
        if center_blocked:
            issues.append({
                "severity": "P0",
                "rule": "EDGE_CENTER_BLOCKED",
                "coord": list(coord),
                "detail": f"Edge {side} center {open_span}-cell opening blocked at {center_blocked[:5]}.",
            })
        depth_traps = [
            outer[i] for i in range(n)
            if is_walkable(grid[outer[i][1]][outer[i][0]])
            and not is_walkable(grid[inner[i][1]][inner[i][0]])
        ]
        if depth_traps:
            issues.append({
                "severity": "P1",
                "rule": "SEAM_DEPTH_2_TRAP",
                "coord": list(coord),
                "detail": f"Edge {side} has {len(depth_traps)} walkable border cells whose inward d=1 cell is blocked (e.g. {depth_traps[:4]}).",
            })

    # 3. Main component connectivity
    main_comp = _largest_component(grid)
    if not main_comp:
        issues.append({
            "severity": "P0",
            "rule": "NO_WALKABLE_AREA",
            "coord": list(coord),
            "detail": "Tile has zero walkable cells.",
        })
    else:
        for side, (outer, _) in edges.items():
            unreachable_border = [
                pt for pt in outer
                if is_walkable(grid[pt[1]][pt[0]]) and pt not in main_comp
            ]
            if unreachable_border:
                issues.append({
                    "severity": "P0",
                    "rule": "BORDER_DISCONNECTED",
                    "coord": list(coord),
                    "detail": f"Edge {side} has {len(unreachable_border)} walkable border cells disconnected from main area (e.g. {unreachable_border[:4]}).",
                })

        for key, rule_name in (("spawns", "SPAWN_UNREACHABLE"), ("poi", "POI_UNREACHABLE")):
            for pt_raw in tile.get(key, []):
                pt = (int(pt_raw[0]), int(pt_raw[1]))
                if not (0 <= pt[0] < n and 0 <= pt[1] < n):
                    issues.append({
                        "severity": "P0",
                        "rule": rule_name,
                        "coord": list(coord),
                        "detail": f"{key} point {pt} out of bounds.",
                    })
                    continue
                cell = grid[pt[1]][pt[0]]
                if cell == "L":
                    issues.append({
                        "severity": "P0",
                        "rule": "LAVA_LANDING_FORBIDDEN",
                        "coord": list(coord),
                        "detail": f"{key} point {pt} placed on lava ('L').",
                    })
                elif pt not in main_comp:
                    issues.append({
                        "severity": "P0",
                        "rule": rule_name,
                        "coord": list(coord),
                        "detail": f"{key} point {pt} (cell='{cell}') is not connected to main walkable region.",
                    })

        # Optional 2x2 large-unit reachability check
        large_spawns = [tuple(int(v) for v in p) for p in tile.get("large_spawns", [])]
        if len(large_spawns) >= 2:
            large_comp = _bfs_large_2x2(grid, large_spawns[0])
            for pt in large_spawns[1:]:
                if pt not in large_comp:
                    issues.append({
                        "severity": "P1",
                        "rule": "LARGE_UNIT_DISCONNECTED",
                        "coord": list(coord),
                        "detail": f"2x2 unit spawn {pt} cannot reach anchor {large_spawns[0]}.",
                    })

    return {
        "coord": list(coord),
        "size": n,
        "edge_open_ratio": edge_stats,
        "main_component_cells": len(main_comp),
        "ok": len(issues) == 0,
        "issues": issues,
    }


def validate_seams(tiles_by_coord: dict[tuple[int, int], dict[str, Any]]) -> list[dict[str, Any]]:
    seam_issues: list[dict[str, Any]] = []
    checked_pairs: set[tuple[tuple[int, int], tuple[int, int]]] = set()

    for (gx, gy), tile_a in sorted(tiles_by_coord.items()):
        grid_a = tile_a["grid"]
        na = len(grid_a)
        for dx, dy, direction in ((1, 0, "E-W"), (0, 1, "S-N")):
            nb = (gx + dx, gy + dy)
            if nb not in tiles_by_coord:
                continue
            pair = ((gx, gy), nb)
            if pair in checked_pairs:
                continue
            checked_pairs.add(pair)
            tile_b = tiles_by_coord[nb]
            grid_b = tile_b["grid"]
            if len(grid_b) != na:
                seam_issues.append({
                    "severity": "P0",
                    "rule": "SEAM_SIZE_MISMATCH",
                    "pair": [list((gx, gy)), list(nb)],
                    "detail": f"Adjacent tiles differ in size: {na} vs {len(grid_b)}.",
                })
                continue

            pass_mismatch = []
            depth1_mismatch = []
            road_mismatch = []
            water_mismatch = []

            for i in range(na):
                if direction == "E-W":
                    ca0, ca1 = grid_a[i][na - 1], grid_a[i][na - 2]
                    cb0, cb1 = grid_b[i][0], grid_b[i][1]
                else:
                    # (gx, gy) South edge meets (gx, gy+1) North edge
                    ca0, ca1 = grid_a[na - 1][i], grid_a[na - 2][i]
                    cb0, cb1 = grid_b[0][i], grid_b[1][i]

                if is_walkable(ca0) != is_walkable(cb0):
                    pass_mismatch.append((i, ca0, cb0))
                if is_walkable(ca0) and is_walkable(cb0) and (is_walkable(ca1) != is_walkable(cb1)):
                    depth1_mismatch.append((i, ca1, cb1))
                if (ca0 in ROAD_LIKE) != (cb0 in ROAD_LIKE):
                    road_mismatch.append((i, ca0, cb0))
                if (ca0 == "W" and cb0 not in WATER_LIKE) or (cb0 == "W" and ca0 not in WATER_LIKE):
                    water_mismatch.append((i, ca0, cb0))

            if pass_mismatch:
                seam_issues.append({
                    "severity": "P0",
                    "rule": "SEAM_PASSABILITY_MISMATCH",
                    "pair": [list((gx, gy)), list(nb)],
                    "direction": direction,
                    "detail": f"{len(pass_mismatch)} edge cells differ in passability (e.g. {pass_mismatch[:5]}).",
                })
            if depth1_mismatch:
                seam_issues.append({
                    "severity": "P1",
                    "rule": "SEAM_DEPTH1_MISMATCH",
                    "pair": [list((gx, gy)), list(nb)],
                    "direction": direction,
                    "detail": f"{len(depth1_mismatch)} inward d=1 seam cells misaligned (e.g. {depth1_mismatch[:5]}).",
                })
            if road_mismatch:
                seam_issues.append({
                    "severity": "P0",
                    "rule": "SEAM_ROAD_BREAK",
                    "pair": [list((gx, gy)), list(nb)],
                    "direction": direction,
                    "detail": f"Road seam broken at {len(road_mismatch)} cells (e.g. {road_mismatch[:5]}).",
                })
            if water_mismatch:
                seam_issues.append({
                    "severity": "P1",
                    "rule": "SEAM_WATER_BREAK",
                    "pair": [list((gx, gy)), list(nb)],
                    "direction": direction,
                    "detail": f"Water seam broken at {len(water_mismatch)} cells (e.g. {water_mismatch[:5]}).",
                })

    return seam_issues


def validate_world(
    data: dict[str, Any],
    min_edge_open: float = 0.45,
    center_opening: int = 9,
) -> dict[str, Any]:
    tiles = data.get("tiles", [])
    tile_reports = [
        validate_tile(t, min_edge_open=min_edge_open, center_opening=center_opening)
        for t in tiles
    ]
    tiles_by_coord = {tuple(t["coord"]): t for t in tiles}
    seam_issues = validate_seams(tiles_by_coord)

    all_issues = [iss for tr in tile_reports for iss in tr["issues"]] + seam_issues
    p0 = sum(1 for i in all_issues if i["severity"] == "P0")
    p1 = sum(1 for i in all_issues if i["severity"] == "P1")
    return {
        "world_seed": data.get("world_seed"),
        "tile_count": len(tiles),
        "status": "PASS" if len(all_issues) == 0 else "FAIL",
        "summary": {"total_issues": len(all_issues), "P0": p0, "P1": p1},
        "tiles": tile_reports,
        "seam_issues": seam_issues,
    }


def _shared_edge_pattern(seed: int, edge_key: str, n: int, road_idx: int | None, water_idx: int | None) -> list[str]:
    h = hashlib.sha256(f"{seed}:{edge_key}".encode("utf-8")).digest()
    c_start = (n - 9) // 2
    c_end = c_start + 9
    pattern = ["."] * n
    for i in range(n):
        if i < 2 or i >= n - 2 or (c_start <= i < c_end):
            pattern[i] = "."
        else:
            b = h[i % len(h)]
            pattern[i] = "#" if (b % 100) < 28 else "."
    if water_idx is not None:
        pattern[water_idx] = "W"
    if road_idx is not None:
        pattern[road_idx] = "B" if pattern[road_idx] == "W" else "R"
    return pattern


def build_sample_world(seed: int = 2026, n: int = 20, inject_defects: bool = False) -> dict[str, Any]:
    coords = [(0, 0), (1, 0), (0, 1), (1, 1)]
    road_y = n // 2
    water_x = 3
    tiles: list[dict[str, Any]] = []

    for gx, gy in coords:
        g = [["." for _ in range(n)] for _ in range(n)]
        # Paint deterministic edges via shared edge keys
        for side, nb in (("N", (gx, gy - 1)), ("S", (gx, gy + 1)), ("W", (gx - 1, gy)), ("E", (gx + 1, gy))):
            a, b = sorted([(gx, gy), nb])
            key = f"{a[0]},{a[1]}|{b[0]},{b[1]}"
            r_idx = road_y if side in ("E", "W") and gy == 0 else None
            w_idx = water_x if side in ("N", "S") and gx == 1 else None
            pat = _shared_edge_pattern(seed, key, n, r_idx, w_idx)
            for i, ch in enumerate(pat):
                if side == "N":
                    g[0][i] = ch
                    if ch != "W":
                        g[1][i] = "." if is_walkable(ch) else ch
                elif side == "S":
                    g[n - 1][i] = ch
                    if ch != "W":
                        g[n - 2][i] = "." if is_walkable(ch) else ch
                elif side == "W":
                    g[i][0] = ch
                    if ch != "W":
                        g[i][1] = "." if is_walkable(ch) else ch
                else:
                    g[i][n - 1] = ch
                    if ch != "W":
                        g[i][n - 2] = "." if is_walkable(ch) else ch

        # Internal road & river continuity
        if gy == 0:
            for x in range(n):
                g[road_y][x] = "B" if (gx == 1 and x == water_x) else "R"
        if gx == 1:
            for y in range(n):
                if g[y][water_x] != "B":
                    g[y][water_x] = "W"
            # Add a crossing bridge in (1,1) and near NW corner of (1,0) so west bank connects to main area
            g[road_y][water_x] = "B"
            g[2][water_x] = "B"

        # Ensure corners 2x2 walkable
        for cx, cy in ((0, 0), (n - 2, 0), (0, n - 2), (n - 2, n - 2)):
            for dy in (0, 1):
                for dx in (0, 1):
                    g[cy + dy][cx + dx] = "."
        # Keep NW/SW west-bank access open along column 2 when river runs at x=3
        if gx == 1:
            for y in range(n):
                if g[y][water_x - 1] == "#":
                    g[y][water_x - 1] = "."
                if g[y][water_x + 1] == "#":
                    g[y][water_x + 1] = "."

        # Add a small interior boulder cluster safely off-road
        for y in range(13, 15):
            for x in range(12, 14):
                g[y][x] = "#"

        tile = {
            "coord": [gx, gy],
            "grid": ["".join(r) for r in g],
            "spawns": [[10, 10]],
            "poi": [[6, 6], [15, 6]],
            "large_spawns": [[8, 8], [14, 14]],
        }
        tiles.append(tile)

    if inject_defects:
        # 1) Break E-W road & passability seam between (0,0) and (1,0)
        g00 = [list(r) for r in tiles[0]["grid"]]
        g00[road_y][n - 1] = "#"
        # 2) Seal a POI inside trees
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                if not (dx == 0 and dy == 0):
                    g00[6 + dy][6 + dx] = "#"
        # 3) Place lava on a spawn in (0,1)
        g01 = [list(r) for r in tiles[2]["grid"]]
        g01[10][10] = "L"
        tiles[0]["grid"] = ["".join(r) for r in g00]
        tiles[2]["grid"] = ["".join(r) for r in g01]

    return {"world_seed": seed, "tiles": tiles}


def render_markdown(report: dict[str, Any]) -> str:
    lines = [
        "# 场景网格连通性与接边校验报告",
        "",
        f"- **世界种子**：`{report.get('world_seed')}`",
        f"- **校验地块数**：`{report['tile_count']}`",
        f"- **总判定**：`{report['status']}`（P0: `{report['summary']['P0']}` / P1: `{report['summary']['P1']}`）",
        "",
        "## 地块概览",
        "",
        "| 坐标 | 尺寸 | N/S/W/E 可通行率 | 主连通格数 | 状态 |",
        "| --- | ---: | --- | ---: | --- |",
    ]
    for t in report["tiles"]:
        er = t.get("edge_open_ratio", {})
        ratio_str = (
            f"{er.get('N', 0):.0%}/{er.get('S', 0):.0%}/"
            f"{er.get('W', 0):.0%}/{er.get('E', 0):.0%}"
            if er else "N/A"
        )
        lines.append(
            f"| `{tuple(t['coord'])}` | {t['size']}×{t['size']} | {ratio_str} | "
            f"{t.get('main_component_cells', 0)} | {'PASS' if t['ok'] else 'FAIL'} |"
        )
    all_issues = [i for t in report["tiles"] for i in t["issues"]] + report["seam_issues"]
    if all_issues:
        lines.extend(["", "## 发现问题明细", ""])
        for i in all_issues:
            loc = i.get("coord") or i.get("pair")
            lines.append(f"- **[{i['severity']}] `{i['rule']}`** @ `{loc}`: {i['detail']}")
    else:
        lines.extend(["", "全部地块连通性与相邻接边校验通过，零阻断问题。"])
    return "\n".join(lines) + "\n"


def run_self_test(fmt: str) -> int:
    clean = validate_world(build_sample_world(seed=2026, n=20, inject_defects=False))
    broken = validate_world(build_sample_world(seed=2026, n=20, inject_defects=True))
    broken_rules = {
        i["rule"]
        for i in ([x for t in broken["tiles"] for x in t["issues"]] + broken["seam_issues"])
    }
    expected_rules = {
        "SEAM_PASSABILITY_MISMATCH",
        "SEAM_ROAD_BREAK",
        "POI_UNREACHABLE",
        "LAVA_LANDING_FORBIDDEN",
    }
    ok = (
        clean["status"] == "PASS"
        and broken["status"] == "FAIL"
        and expected_rules.issubset(broken_rules)
    )
    payload = {
        "self_test": "PASS" if ok else "FAIL",
        "clean_world": clean,
        "defect_injection_world": broken,
        "detected_expected_rules": sorted(expected_rules & broken_rules),
    }
    if fmt == "json":
        print(json.dumps(payload, ensure_ascii=False, indent=2))
    else:
        print(render_markdown(clean))
        print("---\n### 自检缺陷注入验证\n")
        print(f"- 自检结论：`{'PASS' if ok else 'FAIL'}`")
        print(f"- 成功捕获预期缺陷：`{', '.join(sorted(expected_rules & broken_rules))}`")
    return 0 if ok else 1


def main() -> int:
    parser = argparse.ArgumentParser(
        description="校验正方形场景网格连通性与相邻地块边界（道路/水系/可通行性）seam 对齐。"
    )
    parser.add_argument("--input", type=str, help="待校验的世界/场景集合 JSON 文件路径")
    parser.add_argument("--min-edge-open", type=float, default=0.45, help="单边最低可通行比例（默认 0.45）")
    parser.add_argument("--center-opening", type=int, default=9, help="每边正中强制开口格数（默认 9）")
    parser.add_argument("--format", choices=["md", "json"], default="md", help="输出格式（md 或 json）")
    parser.add_argument("--out", type=str, help="可选输出文件路径（UTF-8 无 BOM + LF）")
    parser.add_argument("--self-test", action="store_true", help="运行内置 2x2 样例与缺陷注入自检")
    args = parser.parse_args()

    if args.self_test:
        return run_self_test(args.format)

    if not args.input:
        parser.error("请提供 --input <world.json> 或使用 --self-test")

    data = json.loads(Path(args.input).read_text(encoding="utf-8-sig"))
    report = validate_world(data, min_edge_open=args.min_edge_open, center_opening=args.center_opening)
    rendered = (
        json.dumps(report, ensure_ascii=False, indent=2) + "\n"
        if args.format == "json"
        else render_markdown(report)
    )
    if args.out:
        Path(args.out).write_text(rendered, encoding="utf-8", newline="\n")
    else:
        sys.stdout.write(rendered)
    return 0 if report["status"] == "PASS" else 1


if __name__ == "__main__":
    raise SystemExit(main())
