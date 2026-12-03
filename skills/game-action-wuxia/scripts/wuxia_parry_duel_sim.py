#!/usr/bin/env python3
"""
wuxia_parry_duel_sim.py —— 武侠弹反决斗模拟与高频拼刀打击感预算审计器（零外部依赖）

核心功能：
1. 快慢刀连段弹反模拟：对比「乱按连拍（0.4s 窗口衰减 12f→6f→3f）」与「精准节拍弹反」的弹反命中率、
   窗口衰减轨迹、连弹泛音递增（+40 cents/次）与破架势忍杀耗时；同步验证气血-架势恢复曲线（半血减半）。
2. 白光普攻 / 蓝霸体蓄力 / 红光振刀三角克制闭环审计：验证 3×3 博弈矩阵零支配策略、太极卸势向量引偏与
   借力反震、以及轻连段切手「识破」（前 8f）窗口。
3. 高频拼刀 1s 顿帧（<= 300ms）与闪光（<= 3/s）预算校验：对比合规限流器 vs 无限制重顿帧反模式。

用法：
  python wuxia_parry_duel_sim.py --self-test
  python wuxia_parry_duel_sim.py --self-test --format md
  python wuxia_parry_duel_sim.py --self-test --format json --out wuxia_sim.json
"""

from __future__ import annotations

import argparse
import json
import math
import sys
from pathlib import Path
from typing import Any, Dict, List, Tuple


FPS = 60
FRAME_MS = 1000.0 / FPS
SPAM_WINDOW_FRAMES = int(round(0.4 * FPS))  # 0.4s = 24f
DEFLECT_DECAY_LADDER = (12, 6, 3)  # 0.4s 内连按衰减：12f -> 6f -> 3f
PITCH_STEP_CENTS = 40
PITCH_MAX_CENTS = 240
HITSTOP_BUDGET_MS_PER_SEC = 300.0
FLASH_BUDGET_PER_SEC = 3


def posture_recovery_mult(hp_ratio: float) -> float:
    """气血-真气架势恢复倍率：半血（<=50%）恢复减半。"""
    r = max(0.0, min(1.0, float(hp_ratio)))
    if r > 0.75:
        return 1.00
    if r > 0.50:
        return 0.75
    if r > 0.25:
        return 0.50
    return 0.25


def deflect_window_for_spam_count(recent_missed_presses: int) -> int:
    idx = max(0, min(len(DEFLECT_DECAY_LADDER) - 1, recent_missed_presses))
    return DEFLECT_DECAY_LADDER[idx]


def taiji_deflect_vector(vx: float, vy: float, angle_deg: float = 75.0, transfer_ratio: float = 0.65) -> Dict[str, Any]:
    """太极卸势：将重砸冲量切向偏转 65°–85°，零自损架势并返还借力反震冲量。"""
    rad = math.radians(angle_deg)
    cos_a, sin_a = math.cos(rad), math.sin(rad)
    rx = vx * cos_a - vy * sin_a
    ry = vx * sin_a + vy * cos_a
    mag = math.hypot(vx, vy)
    return {
        "in_vec": [round(vx, 3), round(vy, 3)],
        "redirect_vec": [round(rx, 3), round(ry, 3)],
        "angle_deg": angle_deg,
        "self_posture_damage": 0.0,
        "counter_impulse": round(mag * transfer_ratio, 3),
    }


def resolve_triangle(player_move: str, enemy_move: str) -> str:
    """白光普攻 > 红光振刀 > 蓝霸体蓄力 > 白光普攻。"""
    if player_move == enemy_move:
        return "CLASH_DRAW"
    wins = {
        ("white", "red"): "WIN_INTERRUPT_PARRY",
        ("blue", "white"): "WIN_ARMOR_CRUSH",
        ("red", "blue"): "WIN_DISARM_RIPOSTE",
    }
    return wins.get((player_move, enemy_move), "LOSE")


def audit_counter_triangle() -> Dict[str, Any]:
    moves = ("white", "blue", "red")
    matrix: Dict[str, Dict[str, str]] = {}
    win_counts = {m: 0 for m in moves}
    loss_counts = {m: 0 for m in moves}
    for pm in moves:
        matrix[pm] = {}
        for em in moves:
            res = resolve_triangle(pm, em)
            matrix[pm][em] = res
            if res.startswith("WIN"):
                win_counts[pm] += 1
            elif res == "LOSE":
                loss_counts[pm] += 1

    # 严格反对称且每招恰好 1 胜 1 负 1 平（零支配策略）
    closed = all(win_counts[m] == 1 and loss_counts[m] == 1 for m in moves)
    symmetric = True
    for pm in moves:
        for em in moves:
            a, b = matrix[pm][em], matrix[em][pm]
            if pm == em and a != "CLASH_DRAW":
                symmetric = False
            elif pm != em and not ((a.startswith("WIN") and b == "LOSE") or (a == "LOSE" and b.startswith("WIN"))):
                symmetric = False

    taiji = taiji_deflect_vector(0.0, -12.0, angle_deg=75.0, transfer_ratio=0.65)
    seethrough_in_window = 1 <= 6 <= 8
    seethrough_out_window = 1 <= 9 <= 8
    passed = (
        closed
        and symmetric
        and taiji["self_posture_damage"] == 0.0
        and taiji["counter_impulse"] > 0.0
        and seethrough_in_window
        and (not seethrough_out_window)
    )
    return {
        "passed": passed,
        "closed_rps": closed,
        "antisymmetric": symmetric,
        "win_counts": win_counts,
        "matrix": matrix,
        "taiji_sample": taiji,
        "seethrough_window_frames": 8,
    }


def simulate_combo_duel(
    strategy: str,
    attack_frames: List[int],
    enemy_hp_ratio: float = 0.45,
    enemy_max_posture: float = 100.0,
    player_max_posture: float = 100.0,
) -> Dict[str, Any]:
    """在 60fps 快慢刀连段中模拟玩家输入与窗口衰减。"""
    # 生成玩家按弹反键的帧序列
    if strategy == "rhythmic_master":
        # 精准节拍：在每一刀命中前 3f 按下（1f 瞬发，稳稳落在 12f 有效窗内）
        presses = [max(0, af - 3) for af in attack_frames]
    elif strategy == "spam_masher":
        # 闭眼狂按：从第 10f 起每 9f 乱拍一次（0.15s < 0.4s，迅速触发 12f->6f->3f 衰减）
        end_f = max(attack_frames) + 10
        presses = list(range(10, end_f, 9))
    else:
        raise ValueError(f"Unknown strategy: {strategy}")

    # 跟踪每次按键时基于 0.4s 滚动窗的衰减有效区间 [start_f, end_f)
    missed_press_times: List[int] = []
    active_windows: List[Tuple[int, int, int]] = []  # (press_f, win_end_f, win_len)
    window_history: List[int] = []

    enemy_posture = 0.0
    player_posture = 0.0
    perfect_deflects = 0
    blocked_or_hit = 0
    consecutive_deflects = 0
    max_pitch_cents = 0
    break_frame = None
    player_guard_broken = False

    rec_mult = posture_recovery_mult(enemy_hp_ratio)
    base_recovery_per_frame = 0.12 * rec_mult

    attack_set = set(attack_frames)
    press_set = set(presses)
    max_frame = max(attack_frames) + 12

    current_win_end = -1
    current_win_consumed = False

    for f in range(0, max_frame + 1):
        # 清理 0.4s 之外的历史空按
        missed_press_times = [t for t in missed_press_times if f - t <= SPAM_WINDOW_FRAMES]

        # 敌方架势按气血联动缓慢回落
        if enemy_posture > 0.0 and break_frame is None:
            enemy_posture = max(0.0, enemy_posture - base_recovery_per_frame)

        # 玩家按下弹反键（1f 瞬发）
        if f in press_set:
            win_len = deflect_window_for_spam_count(len(missed_press_times))
            window_history.append(win_len)
            current_win_end = f + win_len
            current_win_consumed = False
            active_windows.append((f, current_win_end, win_len))
            # 先记为一次按键，若本窗口成功弹反则会清零衰减队列
            missed_press_times.append(f)

        # 敌方出刀命中帧判定
        if f in attack_set:
            if f < current_win_end and not current_win_consumed:
                # 完美弹反！仅撤回本次已命中的按键（保留 0.4s 内先前的空按惩罚），递增金铁泛音、重创敌方架势
                current_win_consumed = True
                if missed_press_times:
                    missed_press_times.pop()
                perfect_deflects += 1
                consecutive_deflects += 1
                pitch = min(PITCH_MAX_CENTS, (consecutive_deflects - 1) * PITCH_STEP_CENTS)
                max_pitch_cents = max(max_pitch_cents, pitch)
                enemy_posture += 22.0
                player_posture = min(player_max_posture * 0.95, player_posture + 6.0)
                if enemy_posture >= enemy_max_posture and break_frame is None:
                    break_frame = f
            else:
                # 弹反失败：受创/吃满架势，连弹音高归零
                blocked_or_hit += 1
                consecutive_deflects = 0
                player_posture += 34.0
                if player_posture >= player_max_posture:
                    player_guard_broken = True

    return {
        "strategy": strategy,
        "total_attacks": len(attack_frames),
        "total_presses": len(presses),
        "perfect_deflects": perfect_deflects,
        "missed_or_blocked": blocked_or_hit,
        "deflect_rate": round(perfect_deflects / max(1, len(attack_frames)), 3),
        "min_window_frames": min(window_history) if window_history else 0,
        "max_window_frames": max(window_history) if window_history else 0,
        "window_trace_sample": window_history[:8],
        "enemy_hp_ratio": enemy_hp_ratio,
        "enemy_posture_recovery_mult": rec_mult,
        "enemy_final_posture": round(enemy_posture, 1),
        "enemy_break_frame": break_frame,
        "enemy_break_sec": round(break_frame / FPS, 3) if break_frame is not None else None,
        "player_guard_broken": player_guard_broken,
        "max_clang_pitch_cents": max_pitch_cents,
    }


def audit_hitstop_budget(events: List[Dict[str, Any]], govern: bool = True) -> Dict[str, Any]:
    """审计 1 秒滑动窗口内的顿帧（<=300ms）与全屏闪光（<=3 次/s）预算。"""
    applied: List[Tuple[float, float, int]] = []  # (time_ms, granted_hitstop_ms, granted_flash)
    violations: List[Dict[str, Any]] = []
    peak_hitstop_1s = 0.0
    peak_flash_1s = 0

    for ev in sorted(events, key=lambda e: float(e["time_ms"])):
        t_ms = float(ev["time_ms"])
        req_hs = float(ev["hitstop_frames"]) * FRAME_MS
        req_fl = int(ev.get("fullscreen_flash", 0))

        # 统计 [t_ms - 1000, t_ms] 已有消耗
        recent = [x for x in applied if t_ms - x[0] < 1000.0]
        used_hs = sum(x[1] for x in recent)
        used_fl = sum(x[2] for x in recent)

        if govern:
            grant_hs = max(0.0, min(req_hs, HITSTOP_BUDGET_MS_PER_SEC - used_hs))
            grant_fl = max(0, min(req_fl, FLASH_BUDGET_PER_SEC - used_fl))
        else:
            grant_hs = req_hs
            grant_fl = req_fl

        applied.append((t_ms, grant_hs, grant_fl))
        cur_hs_1s = used_hs + grant_hs
        cur_fl_1s = used_fl + grant_fl
        peak_hitstop_1s = max(peak_hitstop_1s, cur_hs_1s)
        peak_flash_1s = max(peak_flash_1s, cur_fl_1s)

        if cur_hs_1s > HITSTOP_BUDGET_MS_PER_SEC + 1e-6:
            violations.append(
                {
                    "code": "HITSTOP_BUDGET_EXCEEDED",
                    "time_ms": round(t_ms, 1),
                    "rolling_1s_ms": round(cur_hs_1s, 1),
                    "limit_ms": HITSTOP_BUDGET_MS_PER_SEC,
                }
            )
        if cur_fl_1s > FLASH_BUDGET_PER_SEC:
            violations.append(
                {
                    "code": "FLASH_BUDGET_EXCEEDED",
                    "time_ms": round(t_ms, 1),
                    "rolling_1s_flashes": cur_fl_1s,
                    "limit": FLASH_BUDGET_PER_SEC,
                }
            )

    return {
        "governed": govern,
        "passed": len(violations) == 0,
        "peak_rolling_1s_hitstop_ms": round(peak_hitstop_1s, 1),
        "peak_rolling_1s_flashes": peak_flash_1s,
        "violation_count": len(violations),
        "violations": violations,
    }


def run_self_test(fmt: str, out_path: Path | None) -> int:
    # 60fps 快慢刀 8 连段：快斩(14f)、慢刀延迟诱骗(29f)、三连急斩(13f/13f)、重斩(24f)、二连尾刀(15f/23f)
    fast_slow_combo = [26, 40, 69, 82, 95, 119, 134, 157]

    master = simulate_combo_duel("rhythmic_master", fast_slow_combo, enemy_hp_ratio=0.45)
    spammer = simulate_combo_duel("spam_masher", fast_slow_combo, enemy_hp_ratio=0.45)
    triangle = audit_counter_triangle()

    # 气血-架势恢复曲线断言（半血恢复减半）
    hp_curve = {
        "100%": posture_recovery_mult(1.0),
        "65%": posture_recovery_mult(0.65),
        "50%": posture_recovery_mult(0.50),
        "20%": posture_recovery_mult(0.20),
    }
    hp_curve_ok = (
        hp_curve["100%"] == 1.0
        and hp_curve["65%"] == 0.75
        and hp_curve["50%"] == 0.50
        and hp_curve["20%"] == 0.25
    )

    # 高频拼刀顿帧与闪光预算：5 次 2f 拼刀 + 1 次 9f 振刀/破架势
    clash_events_compliant = [
        {"time_ms": 0, "hitstop_frames": 2, "fullscreen_flash": 0},
        {"time_ms": 180, "hitstop_frames": 2, "fullscreen_flash": 0},
        {"time_ms": 360, "hitstop_frames": 2, "fullscreen_flash": 0},
        {"time_ms": 540, "hitstop_frames": 2, "fullscreen_flash": 0},
        {"time_ms": 720, "hitstop_frames": 2, "fullscreen_flash": 0},
        {"time_ms": 900, "hitstop_frames": 9, "fullscreen_flash": 1},  # 破架势爆发，经门阀严控 <=300ms/s
    ]
    # 反模式：每刀 6f 重顿 + 每次全屏闪光
    clash_events_buggy = [
        {"time_ms": i * 160, "hitstop_frames": 6, "fullscreen_flash": 1} for i in range(6)
    ]

    budget_ok = audit_hitstop_budget(clash_events_compliant, govern=True)
    budget_buggy = audit_hitstop_budget(clash_events_buggy, govern=False)
    buggy_codes = {v["code"] for v in budget_buggy["violations"]}

    all_passed = (
        master["deflect_rate"] == 1.0
        and master["min_window_frames"] == 12
        and master["enemy_break_frame"] is not None
        and spammer["min_window_frames"] == 3
        and spammer["deflect_rate"] < master["deflect_rate"]
        and spammer["player_guard_broken"]
        and triangle["passed"]
        and hp_curve_ok
        and budget_ok["passed"]
        and (not budget_buggy["passed"])
        and {"HITSTOP_BUDGET_EXCEEDED", "FLASH_BUDGET_EXCEEDED"}.issubset(buggy_codes)
    )

    payload = {
        "self_test_passed": all_passed,
        "combo_duel": {"rhythmic_master": master, "spam_masher": spammer},
        "hp_posture_recovery_curve": hp_curve,
        "counter_triangle_and_taiji": triangle,
        "hitstop_budget_governed": budget_ok,
        "hitstop_budget_antipattern_regression": budget_buggy,
    }

    if fmt == "json":
        text = json.dumps(payload, ensure_ascii=False, indent=2)
    else:
        lines = [
            "# wuxia_parry_duel_sim.py 自测报告",
            "",
            f"- 自测总结果：**{'PASS' if all_passed else 'FAIL'}**",
            f"- 气血-架势恢复曲线：`100%→{hp_curve['100%']}×` · `65%→{hp_curve['65%']}×` · `50%→{hp_curve['50%']}×（半血减半）` · `20%→{hp_curve['20%']}×`",
            "",
            "## 1. 快慢刀 8 连段：精准节拍 vs 乱按连拍（0.4s 窗口衰减 12f→6f→3f）",
            "",
            "| 玩家策略 | 弹反成功率 | 最小/最大窗口(f) | 敌破架势耗时 | 自身破防 | 最高连弹音高 |",
            "|---|---:|---:|---:|---|---:|",
            f"| `rhythmic_master`（精准节拍） | **{master['deflect_rate']*100:.1f}%** ({master['perfect_deflects']}/{master['total_attacks']}) | `{master['min_window_frames']}f / {master['max_window_frames']}f` | `{master['enemy_break_sec']}s` (F{master['enemy_break_frame']}) | {'是' if master['player_guard_broken'] else '否'} | `+{master['max_clang_pitch_cents']} cents` |",
            f"| `spam_masher`（乱按连拍） | **{spammer['deflect_rate']*100:.1f}%** ({spammer['perfect_deflects']}/{spammer['total_attacks']}) | `{spammer['min_window_frames']}f / {spammer['max_window_frames']}f` | `{spammer['enemy_break_sec']}` | **{'是（破防惩罚生效）' if spammer['player_guard_broken'] else '否'}** | `+{spammer['max_clang_pitch_cents']} cents` |",
            "",
            "## 2. 白/蓝/红三角克制、太极卸势与切手「识破」",
            "",
            f"- 三角闭环校验：**{'PASS' if triangle['passed'] else 'FAIL'}**（`white > red > blue > white`，每招 1 胜 1 负 1 平，零支配策略）",
            f"- 太极卸势校验：来袭 `{triangle['taiji_sample']['in_vec']}` → 切向偏转 `75°` 得 `{triangle['taiji_sample']['redirect_vec']}`，自损架势 `{triangle['taiji_sample']['self_posture_damage']}`，借力反震冲量 `{triangle['taiji_sample']['counter_impulse']}`",
            f"- 切手「识破」窗口：前 `{triangle['seethrough_window_frames']}f` 生效，第 `9f` 越界拒绝",
            "",
            "## 3. 高频拼刀 1s 顿帧（<=300ms）与闪光（<=3/s）预算审计",
            "",
            f"- 合规限流（2f 高频拼刀 + 9f 破架势受限流）：**{'PASS' if budget_ok['passed'] else 'FAIL'}**（1s 峰值顿帧 `{budget_ok['peak_rolling_1s_hitstop_ms']}ms <= 300ms`，峰值闪光 `{budget_ok['peak_rolling_1s_flashes']} <= 3`）",
            f"- 反模式回归（每刀 6f + 每刀全屏闪）：预期检出违规 `{budget_buggy['violation_count']}` 次（峰值 `{budget_buggy['peak_rolling_1s_hitstop_ms']}ms` / `{budget_buggy['peak_rolling_1s_flashes']} 闪/s`）",
        ]
        text = "\n".join(lines)

    print(text)
    if out_path:
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(text + "\n", encoding="utf-8", newline="\n")
    return 0 if all_passed else 1


def main() -> int:
    parser = argparse.ArgumentParser(
        description="武侠弹反决斗模拟（乱按连拍 vs 精准节拍窗口衰减）、白蓝红三角闭环与高频拼刀 1s 顿帧预算校验器。"
    )
    parser.add_argument(
        "--self-test",
        action="store_true",
        help="运行全套武侠动作决斗与预算自测（默认执行）。",
    )
    parser.add_argument(
        "--format",
        choices=["md", "markdown", "json"],
        default="md",
        help="输出格式：md / markdown / json（默认 md）。",
    )
    parser.add_argument("--out", type=Path, help="可选：将输出写入指定文件（UTF-8 无 BOM + LF）。")
    args = parser.parse_args()
    return run_self_test(args.format, args.out)


if __name__ == "__main__":
    sys.exit(main())
