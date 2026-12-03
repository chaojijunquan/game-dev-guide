#!/usr/bin/env python3
"""2D Pixel Action, MH Wilds Heavy Weapon & 7-Channel Hit-Feel Auditor for game-action-fantasy.

Statically audits a 60fps moveset JSON file to catch:
1. ZERO_STARTUP_HIT (P0): Attack startup < 4f or delayed downswing telegraph < 3f.
2. INFINITE_TRUE_COMBO (P0): Hitstun >= next startup with no hitstun decay or knockback escape.
3. DPS_POISE_IMBALANCE (P1): Fast weapon poise/sec > 45/s, recovery < 4f, or neutral DPS outlier.
4. HITSTOP_BUDGET_OVERFLOW (P0): Single hitstop > 12f, rolling 1s hitstop > 18f/60f (30% / 300ms),
   knockback during hitstop, 2D pixel roll camera shake, or heavy TCS missing meaty drag spark hooks.
5. WCAG_FLASH_AND_PIXEL_VIOLATION (P0): Flashes > 3/s (WCAG 2.3.1), large monster full-white flash,
   blurry image smoothing enabled, or missing 1px pixel silhouette outline.
6. VFX_LIGHT_POLLUTION (P0): Highlight VFX screen coverage > 10%, fullscreen speedlines enabled,
   fullscreen white flash enabled, overly thick slash arc (> 11px), or excessive bg dim (> 25%).
7. MH_WINDOW_AND_RECOVERY_VIOLATION (P0/P1): Broken Tackle / Offset Rising Slash / Power Clash Block /
   Deflect / Focus Strike (2f+2f+10f) / Dodge windows, brute-force clip_speed > 1.8x, missing recovery
   settle buffer, or input buffer < 6f / frozen during hitstop.

Zero external dependencies (Python 3.9+ stdlib only).
"""

from __future__ import annotations

import argparse
import json
import pathlib
import statistics
import sys
from dataclasses import asdict, dataclass
from typing import Any, Dict, List, Sequence

FPS = 60.0
FRAME_MS = 1000.0 / FPS
MAX_SINGLE_HITSTOP_FRAMES = 12       # True Charged Slash cap (10-12f)
MAX_HITSTOP_FRAMES_PER_SEC = 18.0    # <= 30% of 60f (<= 300ms/s)
MAX_FLASHES_PER_SEC = 3.0            # WCAG 2.3.1 hard limit
MAX_CLIP_SPEED = 1.8
MAX_VFX_SCREEN_COVERAGE_PCT = 10.0   # Anti-light-pollution hard cap
MAX_SLASH_ARC_WIDTH_PX = 11.0
MAX_BG_DIM_PCT = 25.0


@dataclass
class AuditFinding:
    code: str
    severity: str  # "P0" | "P1"
    move_id: str
    message: str
    fix: str


def audit_moveset(data: Dict[str, Any]) -> Dict[str, Any]:
    moves: List[Dict[str, Any]] = list(data.get("moves", []))
    moves_by_id = {str(m.get("id", f"move_{i}")): m for i, m in enumerate(moves)}
    findings: List[AuditFinding] = []

    dps_values: List[float] = []
    move_metrics: List[Dict[str, Any]] = []

    for idx, m in enumerate(moves):
        mid = str(m.get("id", f"move_{idx}"))
        state_type = str(m.get("state_type", "attack")).lower()
        startup = int(m.get("startup_frames", 0))
        active = int(m.get("active_frames", 1))
        recovery = int(m.get("recovery_frames", 0))
        cancel_start = int(m.get("cancel_start_frames", recovery))
        hitstun = int(m.get("hitstun_frames", 0))
        damage = float(m.get("damage", 0.0))
        poise_dmg = float(m.get("poise_damage", 0.0))
        hitstop_f = int(m.get("hitstop_frames", 0))
        flash_mode = str(m.get("boss_flash_mode", "rim_outline"))
        target_is_large_boss = bool(m.get("target_is_large_boss", False))
        flashes_per_sec = float(m.get("max_flashes_per_sec", 0.0))

        # --- Universal 2D pixel quality, speed, recovery settle & input buffer checks ---
        if bool(m.get("image_smoothing_enabled", False)):
            findings.append(AuditFinding(
                code="WCAG_FLASH_AND_PIXEL_VIOLATION",
                severity="P0",
                move_id=mid,
                message="image_smoothing_enabled=True，2D 像素画放大产生双线性模糊",
                fix="强制 imageSmoothingEnabled=false 并按 3x–4x 整数缩放输出",
            ))
        if "has_pixel_outline" in m and not bool(m["has_pixel_outline"]):
            findings.append(AuditFinding(
                code="WCAG_FLASH_AND_PIXEL_VIOLATION",
                severity="P0",
                move_id=mid,
                message="缺少 1px 纯黑像素外轮廓（has_pixel_outline=False），前景剪影易融入背景",
                fix="在 Mask 渲染阶段单次扫描生成 1px 纯黑外轮廓，蓄力/霸体叠 1px 边光",
            ))
        if bool(m.get("camera_shake_uses_pixel_roll", False)):
            findings.append(AuditFinding(
                code="HITSTOP_BUDGET_OVERFLOW",
                severity="P0",
                move_id=mid,
                message="2D 像素相机震屏启用了旋转（roll），必然产生阶梯锯齿与像素闪烁",
                fix="2D 像素镜头震屏只允许整数像素平移（round(trauma^2 * maxPx * smoothNoise)）",
            ))
        if "clip_speed" in m and float(m["clip_speed"]) > MAX_CLIP_SPEED:
            findings.append(AuditFinding(
                code="MH_WINDOW_AND_RECOVERY_VIOLATION",
                severity="P0",
                move_id=mid,
                message=f"clip_speed={float(m['clip_speed']):.2f}x (> 1.80x)，暴力快进破坏重兵器像素剪影与前兆",
                fix="整段倍速 <= 1.8x，改用非对称缓动（0.68x 蓄力 -> 1.68x 鞭甩 -> 0.76x 拖刀）",
            ))
        if "has_recovery_settle" in m and not bool(m["has_recovery_settle"]):
            findings.append(AuditFinding(
                code="MH_WINDOW_AND_RECOVERY_VIOLATION",
                severity="P0",
                move_id=mid,
                message="招末缺少卸力收刀缓冲（has_recovery_settle=False），硬切回 Idle 显得失重抽搐",
                fix="补齐收刀卸力缓冲帧并保持 Verlet 披风惯性平滑回落",
            ))
        if "input_buffer_frames" in m and int(m["input_buffer_frames"]) < 6:
            findings.append(AuditFinding(
                code="MH_WINDOW_AND_RECOVERY_VIOLATION",
                severity="P0",
                move_id=mid,
                message=f"输入缓冲仅 {int(m['input_buffer_frames'])}f (< 6f)，顿帧后极易吞键",
                fix="配置 8f（约 133ms）真实时间输入缓冲队列",
            ))
        if bool(m.get("input_buffer_frozen_in_hitstop", False)):
            findings.append(AuditFinding(
                code="MH_WINDOW_AND_RECOVERY_VIOLATION",
                severity="P0",
                move_id=mid,
                message="顿帧期间冻结了输入缓冲队列，重击/真蓄连招必然吞键",
                fix="顿帧仅冻结战斗角色帧步进，输入缓冲与披风物理全程走真实时间",
            ))

        # --- WCAG flash limit check ---
        if target_is_large_boss and flash_mode == "full_white":
            findings.append(AuditFinding(
                code="WCAG_FLASH_AND_PIXEL_VIOLATION",
                severity="P0",
                move_id=mid,
                message="大型巨兽使用全白死闪（full_white），满屏过曝刺眼且掩盖招式前兆",
                fix="改用背景压暗 35–50% + 1px 亮边光（rim_outline / bg_dim_rim）",
            ))
        if flashes_per_sec > MAX_FLASHES_PER_SEC:
            findings.append(AuditFinding(
                code="WCAG_FLASH_AND_PIXEL_VIOLATION",
                severity="P0",
                move_id=mid,
                message=f"全屏/大面积闪光频率 {flashes_per_sec:.1f}/s 超过 WCAG 2.3.1 硬上限（<= 3/s）",
                fix="接入滚动 1s <= 3 次闪光硬限流器，并在设置页提供减闪开关",
            ))

        # --- Anti-Light-Pollution checks (<= 10% VFX coverage, no fullscreen speedlines/white flash) ---
        if "vfx_screen_coverage_pct" in m and float(m["vfx_screen_coverage_pct"]) > MAX_VFX_SCREEN_COVERAGE_PCT:
            findings.append(AuditFinding(
                code="VFX_LIGHT_POLLUTION",
                severity="P0",
                move_id=mid,
                message=f"高亮 VFX 屏占比 {float(m['vfx_screen_coverage_pct']):.1f}% 超过防光污染上限（<= 10%）",
                fix="将刀光收敛为 4–10px Bayer 半透细弧、星芒收敛为 4–8px、粒子削减至 3–9 颗，确保不遮挡人物剪影",
            ))
        if bool(m.get("fullscreen_speedlines", False)):
            findings.append(AuditFinding(
                code="VFX_LIGHT_POLLUTION",
                severity="P0",
                move_id=mid,
                message="启用了满屏放射集中线（fullscreen_speedlines=True），造成光污染并干扰 HUD",
                fix="废除满屏 16 射线集中线，改为接触点周围 4–6 条 8–14px、1px 细 Bayer 局部短切风线",
            ))
        if bool(m.get("fullscreen_white_flash", False)):
            findings.append(AuditFinding(
                code="VFX_LIGHT_POLLUTION",
                severity="P0",
                move_id=mid,
                message="启用了全屏白闪洗屏（fullscreen_white_flash=True），严重光污染且违背克制美学",
                fix="禁用全屏白闪洗屏，受击闪白严格限制在受击角色 Mask 轮廓内（1–2f）",
            ))
        if "slash_arc_width_px" in m and float(m["slash_arc_width_px"]) > MAX_SLASH_ARC_WIDTH_PX:
            findings.append(AuditFinding(
                code="VFX_LIGHT_POLLUTION",
                severity="P0",
                move_id=mid,
                message=f"刀光径向宽度 {float(m['slash_arc_width_px']):.1f}px (> 11px)，纯色大圆弧盖死人物剪影",
                fix="将刀光收敛至 4–10px 细锐弧，仅最外缘 1–2px 实色领航、中尾段走 4x4 Bayer 半透",
            ))
        if "bg_dim_percent" in m and float(m["bg_dim_percent"]) > MAX_BG_DIM_PCT:
            findings.append(AuditFinding(
                code="VFX_LIGHT_POLLUTION",
                severity="P0",
                move_id=mid,
                message=f"背景压暗幅度 {float(m['bg_dim_percent']):.0f}% (> 25%)，画面过黑破坏空间读图",
                fix="真蓄仅做 15–20% 柔和压暗（bgDimFactor ~0.80–0.85）配 5px 细电影黑边",
            ))

        # --- MH Wilds dedicated mechanic states ---
        if state_type == "dodge":
            pose = str(m.get("dodge_pose", "tucked_roll"))
            iframes = int(m.get("iframe_frames", 0))
            iframe_start = int(m.get("iframe_start_frame", 1))
            if pose == "plank_flip":
                findings.append(AuditFinding(
                    code="MH_WINDOW_AND_RECOVERY_VIOLATION",
                    severity="P0",
                    move_id=mid,
                    message="翻滚采用木板直立空翻（plank_flip），违背重甲像素重量剪影",
                    fix="改为 11f 压重心垫步（quickstep）或 13f 收颚团身翻滚（tucked_roll）",
                ))
            if iframe_start < 3 or iframes < 9 or iframes > 15:
                findings.append(AuditFinding(
                    code="MH_WINDOW_AND_RECOVERY_VIOLATION",
                    severity="P1",
                    move_id=mid,
                    message=f"闪避无敌帧配置异常（start=f{iframe_start}, len={iframes}f）",
                    fix="推荐垫步 f3 起 11f 无敌，团身滚 f4 起 13f 无敌",
                ))
            continue

        if state_type == "tackle":
            if startup < 3 or startup > 6 or not bool(m.get("has_hyper_armor", False)) or not bool(m.get("skips_charge_tier", False)):
                findings.append(AuditFinding(
                    code="MH_WINDOW_AND_RECOVERY_VIOLATION",
                    severity="P0",
                    move_id=mid,
                    message=f"肩撞铁山靠参数不达标（startup={startup}f, hyper_armor={m.get('has_hyper_armor')}, skip_tier={m.get('skips_charge_tier')}）",
                    fix="铁山靠需 4f 起手 + 显性霸体 + 跳过当前蓄力段衔接下一阶蓄力斩",
                ))
            continue

        if state_type == "offset_slash":
            owin = int(m.get("offset_window_frames", 0))
            if startup < 4 or owin < 2 or owin > 6 or not bool(m.get("triggers_knockdown", False)):
                findings.append(AuditFinding(
                    code="MH_WINDOW_AND_RECOVERY_VIOLATION",
                    severity="P0",
                    move_id=mid,
                    message=f"相杀上撩窗口/收益配置异常（startup={startup}f, offset_window={owin}f, knockdown={m.get('triggers_knockdown')}）",
                    fix="相杀上撩需在敌招前 2–5f 窗对撞强打断并触发倒地与十字追击",
                ))
            continue

        if state_type in {"block", "power_clash"}:
            mit = float(m.get("block_mitigation", 0.0))
            slide_px = float(m.get("block_slide_back_px", 0.0))
            gc_win = int(m.get("guard_counter_window_frames", 0))
            stam = float(m.get("stamina_cost", 0.0))
            if mit < 0.75 or slide_px < 4.0 or gc_win < 12 or stam <= 0.0 or hitstop_f < 3 or hitstop_f > 6:
                findings.append(AuditFinding(
                    code="MH_WINDOW_AND_RECOVERY_VIOLATION",
                    severity="P0",
                    move_id=mid,
                    message=f"格挡/角力拼刀参数不足（mit={mit}, slide={slide_px}px, gc_win={gc_win}f, stam={stam}, hitstop={hitstop_f}f）",
                    fix="格挡/角力需 >=75% 减伤、脚跟擦火星滑退 6–10px、耗耐力、4f 顿帧与 >=12f 反击/派生窗",
                ))
            continue

        if state_type == "deflect":
            stam = float(m.get("stamina_cost", 0.0))
            if startup < 3 or active < 8 or active > 14 or stam != 0.0 or hitstop_f < 5 or hitstop_f > 7 or poise_dmg < 30.0:
                findings.append(AuditFinding(
                    code="MH_WINDOW_AND_RECOVERY_VIOLATION",
                    severity="P0",
                    move_id=mid,
                    message=f"精准偏斜/弹反参数失衡（startup={startup}f, active={active}f, stam={stam}, hitstop={hitstop_f}f, poise={poise_dmg}）",
                    fix="精准偏斜需 4f 起手 + 11f 窗 + 6f 清脆顿帧 + 0 耗耐 + >=30 高削韧",
                ))
            continue

        if state_type == "focus_strike":
            seq = [int(x) for x in m.get("hitstop_sequence", [])]
            total_seq = sum(seq)
            if len(seq) < 2 or max(seq, default=0) > MAX_SINGLE_HITSTOP_FRAMES or total_seq > MAX_HITSTOP_FRAMES_PER_SEC:
                findings.append(AuditFinding(
                    code="HITSTOP_BUDGET_OVERFLOW",
                    severity="P0",
                    move_id=mid,
                    message=f"集中模式伤口处决多段顿帧序列异常：{seq}（合计 {total_seq}f，预算 <= 18f/60f）",
                    fix="集中伤口处决推荐 2f + 2f + 10f（合计 14f <= 18f 滚动预算）三段撕裂顿帧",
                ))
            continue

        # --- Attack frame commitment, true-combo, DPS/Poise & meaty hitstop checks ---
        if startup < 4:
            findings.append(AuditFinding(
                code="ZERO_STARTUP_HIT",
                severity="P0",
                move_id=mid,
                message=f"startup_frames={startup} (< 4f)，存在零前摇瞬发帧杀风险",
                fix="将起手前摇提高至 >= 4f（轻武器 >= 6f，巨剑 >= 16f）",
            ))
        if m.get("is_delayed_attack", False):
            telegraph = int(m.get("downswing_telegraph_frames", 0))
            if telegraph < 3:
                findings.append(AuditFinding(
                    code="ZERO_STARTUP_HIT",
                    severity="P0",
                    move_id=mid,
                    message=f"快慢刀下劈加速前兆仅 {telegraph}f (< 3f)",
                    fix="下劈加速段须保留 >= 3–5f 清晰像素前兆与音效预警",
                ))

        next_id = m.get("chains_into")
        next_startup = None
        if next_id and str(next_id) in moves_by_id:
            next_startup = int(moves_by_id[str(next_id)].get("startup_frames", 999))
        elif "next_startup_frames" in m:
            next_startup = int(m["next_startup_frames"])

        has_decay = bool(m.get("has_hitstun_decay", False))
        knockback_escape = bool(m.get("knockback_escapes_combo", False))
        if next_startup is not None and hitstun >= next_startup and not (has_decay or knockback_escape):
            findings.append(AuditFinding(
                code="INFINITE_TRUE_COMBO",
                severity="P0",
                move_id=mid,
                message=f"hitstun={hitstun}f >= next_startup={next_startup}f 且无衰减或击退脱离，构成无限真连死锁",
                fix="开启硬直衰减（×0.85/段）或在第 3–4 击强制顺向击退脱离",
            ))

        cycle_frames = max(1, startup + active + min(recovery, cancel_start))
        cycle_sec = cycle_frames / FPS
        dps = damage / cycle_sec
        poise_ps = poise_dmg / cycle_sec
        is_finisher = bool(m.get("is_finisher", False)) or state_type == "guard_counter"
        if not is_finisher:
            dps_values.append(dps)
        move_metrics.append({
            "id": mid,
            "dps": round(dps, 2),
            "poise_ps": round(poise_ps, 2),
            "cycle_frames": cycle_frames,
            "is_finisher": is_finisher,
        })

        if startup <= 10 and poise_ps > 45.0:
            findings.append(AuditFinding(
                code="DPS_POISE_IMBALANCE",
                severity="P1",
                move_id=mid,
                message=f"轻快招式（startup={startup}f）削韧速率 {poise_ps:.1f}/s (> 45/s)，侵占重武破韧生态",
                fix="下调轻招削韧或加长收招，将高削韧留给巨剑真蓄/战锤/铁山靠",
            ))
        if recovery < 4:
            findings.append(AuditFinding(
                code="DPS_POISE_IMBALANCE",
                severity="P1",
                move_id=mid,
                message=f"recovery_frames={recovery} (< 4f)，缺乏动作承诺与博弈惩罚窗口",
                fix="保证至少 6–10f 收招硬直并用 CancelWindow 衔接连段",
            ))

        # Meaty hitstop single cap, rolling 18f/60f (30%) budget & meaty drag spark hooks
        if hitstop_f > MAX_SINGLE_HITSTOP_FRAMES:
            findings.append(AuditFinding(
                code="HITSTOP_BUDGET_OVERFLOW",
                severity="P0",
                move_id=mid,
                message=f"单次顿帧 {hitstop_f}f ({hitstop_f * FRAME_MS:.0f}ms) 超过真蓄上限 12f（200ms）",
                fix="普通重击控制在 6–7f，真蓄力斩封顶 10–12f",
            ))
        if hitstop_f >= 10 and "meaty_drag_spark_frames" in m:
            sparks = [int(x) for x in m.get("meaty_drag_spark_frames", [])]
            if len(sparks) < 2:
                findings.append(AuditFinding(
                    code="HITSTOP_BUDGET_OVERFLOW",
                    severity="P0",
                    move_id=mid,
                    message=f"重斩长顿帧（{hitstop_f}f）缺少肉质拖刀多段火星钩子（meaty_drag_spark_frames={sparks}）",
                    fix="在重斩长顿帧的第 2/5/8 真实帧触发次级火星、裂甲像素粒与高频微颤，避免死机卡图感",
                ))
        hits_per_sec = min(10.0, 1.0 / max(0.05, cycle_sec))
        est_hitstop_frames_per_sec = hitstop_f * hits_per_sec
        if not bool(m.get("has_hitstop_budget_cap", False)) and est_hitstop_frames_per_sec > MAX_HITSTOP_FRAMES_PER_SEC:
            findings.append(AuditFinding(
                code="HITSTOP_BUDGET_OVERFLOW",
                severity="P0",
                move_id=mid,
                message=f"连续命中估算 1s 顿帧 {est_hitstop_frames_per_sec:.1f}f/60f (> 18f/60f 即 30%) 且未启用滚动预算",
                fix="接入 18f/60f（<= 30% / 300ms/s）滚动顿帧预算，AOE 仅主目标停顿",
            ))
        if bool(m.get("knockback_during_hitstop", False)):
            findings.append(AuditFinding(
                code="HITSTOP_BUDGET_OVERFLOW",
                severity="P0",
                move_id=mid,
                message="击退在顿帧期间同步位移，破坏巨剑嵌肉再弹飞的重量感",
                fix="将击退严格延迟至顿帧结束后的第一帧释放",
            ))

    if len(dps_values) >= 3:
        med_dps = statistics.median(dps_values)
        if med_dps > 0:
            for mm in move_metrics:
                if not mm["is_finisher"] and mm["dps"] > med_dps * 2.2:
                    findings.append(AuditFinding(
                        code="DPS_POISE_IMBALANCE",
                        severity="P1",
                        move_id=mm["id"],
                        message=f"DPS={mm['dps']} 超过中位数({med_dps:.1f})的 2.2 倍",
                        fix="核对伤害倍率、前摇与取消帧，确保高伤招式有匹配的时间承诺",
                    ))

    p0_count = sum(1 for f in findings if f.severity == "P0")
    p1_count = sum(1 for f in findings if f.severity == "P1")
    return {
        "status": "PASS" if p0_count == 0 else "FAIL",
        "moves_audited": len(moves),
        "p0_count": p0_count,
        "p1_count": p1_count,
        "metrics": move_metrics,
        "findings": [asdict(f) for f in findings],
    }


def build_compliant_sample() -> Dict[str, Any]:
    return {
        "moves": [
            {
                "id": "gs_overhead_slash", "state_type": "attack",
                "clip_speed": 1.15, "has_recovery_settle": True, "has_pixel_outline": True,
                "image_smoothing_enabled": False, "camera_shake_uses_pixel_roll": False,
                "vfx_screen_coverage_pct": 5.5, "fullscreen_speedlines": False, "fullscreen_white_flash": False,
                "slash_arc_width_px": 7.0, "bg_dim_percent": 0.0,
                "input_buffer_frames": 8, "input_buffer_frozen_in_hitstop": False,
                "startup_frames": 16, "active_frames": 5, "recovery_frames": 20, "cancel_start_frames": 15,
                "damage": 30, "poise_damage": 18, "hitstun_frames": 16, "next_startup_frames": 14,
                "has_hitstun_decay": True, "hitstop_frames": 4, "has_hitstop_budget_cap": True,
                "target_is_large_boss": True, "boss_flash_mode": "bg_dim_rim", "max_flashes_per_sec": 2.0,
            },
            {
                "id": "gs_strong_charged", "state_type": "attack",
                "clip_speed": 1.10, "has_recovery_settle": True, "has_pixel_outline": True,
                "vfx_screen_coverage_pct": 6.8, "fullscreen_speedlines": False, "fullscreen_white_flash": False,
                "slash_arc_width_px": 9.0, "bg_dim_percent": 12.0,
                "input_buffer_frames": 8,
                "startup_frames": 24, "active_frames": 6, "recovery_frames": 26, "cancel_start_frames": 20,
                "damage": 46, "poise_damage": 30, "hitstun_frames": 20, "next_startup_frames": 18,
                "has_hitstun_decay": True, "hitstop_frames": 6, "has_hitstop_budget_cap": True,
                "target_is_large_boss": True, "boss_flash_mode": "rim_outline", "max_flashes_per_sec": 1.5,
            },
            {
                "id": "gs_true_charged_slash", "state_type": "attack", "is_finisher": True,
                "clip_speed": 1.05, "has_recovery_settle": True, "has_pixel_outline": True,
                "vfx_screen_coverage_pct": 8.5, "fullscreen_speedlines": False, "fullscreen_white_flash": False,
                "slash_arc_width_px": 10.0, "bg_dim_percent": 18.0,
                "input_buffer_frames": 8,
                "startup_frames": 34, "active_frames": 7, "recovery_frames": 30, "cancel_start_frames": 24,
                "damage": 92, "poise_damage": 48, "hitstun_frames": 28, "knockback_escapes_combo": True,
                "is_delayed_attack": True, "downswing_telegraph_frames": 5,
                "hitstop_frames": 11, "meaty_drag_spark_frames": [2, 5, 8], "has_hitstop_budget_cap": True,
                "target_is_large_boss": True, "boss_flash_mode": "bg_dim_rim", "max_flashes_per_sec": 1.0,
            },
            {
                "id": "shoulder_tackle", "state_type": "tackle",
                "startup_frames": 4, "active_frames": 8, "has_hyper_armor": True, "skips_charge_tier": True,
                "has_pixel_outline": True, "input_buffer_frames": 8,
                "vfx_screen_coverage_pct": 3.0, "fullscreen_speedlines": False,
            },
            {
                "id": "offset_rising_slash", "state_type": "offset_slash",
                "startup_frames": 14, "active_frames": 5, "offset_window_frames": 4, "triggers_knockdown": True,
                "hitstop_frames": 7, "has_pixel_outline": True,
                "vfx_screen_coverage_pct": 7.5, "fullscreen_speedlines": False,
            },
            {
                "id": "power_clash_block", "state_type": "power_clash",
                "block_mitigation": 0.85, "block_slide_back_px": 8.0,
                "guard_counter_window_frames": 18, "stamina_cost": 18, "hitstop_frames": 4,
            },
            {
                "id": "perfect_deflect", "state_type": "deflect",
                "startup_frames": 4, "active_frames": 11, "stamina_cost": 0,
                "hitstop_frames": 6, "poise_damage": 45,
            },
            {
                "id": "focus_wound_strike", "state_type": "focus_strike",
                "hitstop_sequence": [2, 2, 10], "has_pixel_outline": True, "max_flashes_per_sec": 2.0,
                "vfx_screen_coverage_pct": 7.0, "fullscreen_speedlines": False,
            },
            {
                "id": "tucked_roll_dodge", "state_type": "dodge", "dodge_pose": "tucked_roll",
                "iframe_start_frame": 4, "iframe_frames": 13,
            },
        ]
    }


def build_defective_sample() -> Dict[str, Any]:
    return {
        "moves": [
            {
                "id": "bad_instant_slash", "state_type": "attack",
                "clip_speed": 2.4, "has_recovery_settle": False, "has_pixel_outline": False,
                "image_smoothing_enabled": True, "camera_shake_uses_pixel_roll": True,
                "vfx_screen_coverage_pct": 28.0, "fullscreen_speedlines": True, "fullscreen_white_flash": True,
                "slash_arc_width_px": 24.0, "bg_dim_percent": 55.0,
                "input_buffer_frames": 2, "input_buffer_frozen_in_hitstop": True,
                "startup_frames": 2, "active_frames": 3, "recovery_frames": 3, "cancel_start_frames": 2,
                "damage": 35, "poise_damage": 20, "hitstun_frames": 14, "next_startup_frames": 8,
                "has_hitstun_decay": False, "knockback_escapes_combo": False,
                "hitstop_frames": 6, "has_hitstop_budget_cap": False,
                "target_is_large_boss": True, "boss_flash_mode": "full_white", "max_flashes_per_sec": 6.0,
                "knockback_during_hitstop": True,
            },
            {
                "id": "bad_dead_tcs", "state_type": "attack",
                "startup_frames": 28, "active_frames": 6, "recovery_frames": 20, "cancel_start_frames": 16,
                "is_delayed_attack": True, "downswing_telegraph_frames": 1,
                "damage": 80, "poise_damage": 40, "hitstun_frames": 10,
                "hitstop_frames": 15, "meaty_drag_spark_frames": [], "has_hitstop_budget_cap": True,
            },
            {
                "id": "bad_tackle", "state_type": "tackle",
                "startup_frames": 12, "has_hyper_armor": False, "skips_charge_tier": False,
            },
            {
                "id": "bad_offset", "state_type": "offset_slash",
                "startup_frames": 2, "offset_window_frames": 0, "triggers_knockdown": False,
            },
            {
                "id": "bad_focus_wound", "state_type": "focus_strike",
                "hitstop_sequence": [8, 8, 10],
            },
            {
                "id": "bad_plank_roll", "state_type": "dodge", "dodge_pose": "plank_flip",
                "iframe_start_frame": 1, "iframe_frames": 18,
            },
        ]
    }


def run_self_test() -> Dict[str, Any]:
    ok_res = audit_moveset(build_compliant_sample())
    bad_res = audit_moveset(build_defective_sample())
    bad_codes = {f["code"] for f in bad_res["findings"]}
    expected_codes = {
        "ZERO_STARTUP_HIT",
        "INFINITE_TRUE_COMBO",
        "DPS_POISE_IMBALANCE",
        "HITSTOP_BUDGET_OVERFLOW",
        "WCAG_FLASH_AND_PIXEL_VIOLATION",
        "VFX_LIGHT_POLLUTION",
        "MH_WINDOW_AND_RECOVERY_VIOLATION",
    }
    passed = (
        ok_res["status"] == "PASS"
        and len(ok_res["findings"]) == 0
        and expected_codes.issubset(bad_codes)
    )
    return {
        "self_test": "PASS" if passed else "FAIL",
        "compliant_findings": len(ok_res["findings"]),
        "defective_findings": len(bad_res["findings"]),
        "defective_codes_detected": sorted(bad_codes),
        "missing_expected_codes": sorted(expected_codes - bad_codes),
    }


def render_markdown(report: Dict[str, Any], is_self_test: bool) -> str:
    if is_self_test:
        return (
            f"# action_frame_poise_auditor 自测报告（{report['self_test']}）\n\n"
            f"- 合规 2D 像素 MH Wilds 巨剑招式表检出问题：**{report['compliant_findings']}**（期望 `0`）\n"
            f"- 缺陷招式表检出问题：**{report['defective_findings']}**\n"
            f"- 已命中缺陷码：`{', '.join(report['defective_codes_detected'])}`\n"
        )
    lines = [
        f"# 2D 像素奇幻动作招式表审计报告（{report['status']}）",
        "",
        f"- 审计招式数：**{report['moves_audited']}** · P0 违规：**{report['p0_count']}** · P1 告警：**{report['p1_count']}**",
        "",
    ]
    if not report["findings"]:
        lines.append("全部招式通过 60fps 帧承诺、MH Wilds 重武机制、肉质顿帧预算（<=30%）与 WCAG 2D 像素护栏检查。")
        return "\n".join(lines) + "\n"
    lines.extend([
        "| 级别 | 违规码 | 招式 | 现象 | 修复建议 |",
        "|---|---|---|---|---|",
    ])
    for f in report["findings"]:
        lines.append(f"| **{f['severity']}** | `{f['code']}` | `{f['move_id']}` | {f['message']} | {f['fix']} |")
    return "\n".join(lines) + "\n"


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Audit 60fps 2D pixel MH Wilds moveset JSON for frame commitment, meaty hitstop budget (<=30%), mechanic windows, and WCAG pixel readability."
    )
    parser.add_argument("--input", help="Path to moveset JSON file.")
    parser.add_argument("--format", choices=("md", "markdown", "json"), default="md", help="Output format.")
    parser.add_argument("--out", help="Optional output file path.")
    parser.add_argument("--self-test", action="store_true", help="Run built-in compliant + defective 2D pixel MH Wilds self-test.")
    args = parser.parse_args(argv)

    if args.self_test:
        report = run_self_test()
        exit_code = 0 if report["self_test"] == "PASS" else 1
        output = (
            json.dumps(report, ensure_ascii=False, indent=2) + "\n"
            if args.format == "json"
            else render_markdown(report, is_self_test=True)
        )
    else:
        if not args.input:
            parser.error("Provide --input <moveset.json> or pass --self-test.")
        in_path = pathlib.Path(args.input)
        if not in_path.exists():
            print(f"Error: input file not found: {in_path}", file=sys.stderr)
            return 2
        data = json.loads(in_path.read_text(encoding="utf-8-sig"))
        report = audit_moveset(data)
        exit_code = 0 if report["status"] == "PASS" else 1
        output = (
            json.dumps(report, ensure_ascii=False, indent=2) + "\n"
            if args.format == "json"
            else render_markdown(report, is_self_test=False)
        )

    if args.out:
        out_path = pathlib.Path(args.out)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(output, encoding="utf-8", newline="\n")
    else:
        sys.stdout.write(output)
    return exit_code


if __name__ == "__main__":
    raise SystemExit(main())
