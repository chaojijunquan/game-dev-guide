#!/usr/bin/env python3
"""60fps Frame Data, Zweihander 5-State Pose & 7-Channel 3D Hit-Feel Auditor for game-action-fantasy.

Statically audits a moveset JSON file to catch:
1. ZERO_STARTUP_HIT (P0): Attack startup < 4f or delayed downswing telegraph < 3f.
2. INFINITE_TRUE_COMBO (P0): Hitstun >= next startup with no hitstun decay or knockback escape.
3. DPS_POISE_IMBALANCE (P1): Fast low-commitment weapon exceeding heavy poise/sec or extreme DPS outlier.
4. BOSS_FULL_WHITE_FLASH (P0): Large boss using full-white flash instead of rim/side-light, or flashes > 3/s.
5. HITSTOP_BUDGET_OVERFLOW (P0): Single hitstop > 10f (167ms), rolling 1s combo hitstop > 300ms,
   knockback during hitstop, or 3D camera translation shake.
6. ZWEIHANDER_POSE_VIOLATION (P0/P1): Stiff plank flip dodge, missing 3-4f hip-lead-shoulder twist,
   undifferentiated Block vs Deflect (slide-back/stamina/hitstop), or broken 2-stage Lethal Counter.
7. CAPCOM_CLIP_SPEED_DISTORTION (P0): clip_speed > 1.8x brute-force fast-forward destroying weight & readability.
8. CAPCOM_MISSING_REC_TRANSITION (P0): Heavy attack missing dedicated `_Rec` recovery transition or clamp_when_finished=False snap-back.
9. CAPCOM_HARD_CUT_NO_INERTIAL (P0): blend_mode == "hard_cut" or "linear_crossfade" instead of C2 quintic inertialization.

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
MAX_SINGLE_HITSTOP_FRAMES = 10
MAX_HITSTOP_MS_PER_SEC = 300.0
MAX_FLASHES_PER_SEC = 3.0
MAX_CAPCOM_CLIP_SPEED = 1.8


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
        flash_mode = str(m.get("boss_flash_mode", "rim_light"))
        target_is_large_boss = bool(m.get("target_is_large_boss", False))
        flashes_per_sec = float(m.get("max_flashes_per_sec", 0.0))

        # --- Capcom DD2 / MHWilds fluency static redline checks (all state types) ---
        if "clip_speed" in m and float(m["clip_speed"]) > MAX_CAPCOM_CLIP_SPEED:
            findings.append(AuditFinding(
                code="CAPCOM_CLIP_SPEED_DISTORTION",
                severity="P0",
                move_id=mid,
                message=f"clip_speed={float(m['clip_speed']):.2f}x (> 1.80x)，暴力快进压缩破坏重兵器剪影与前兆可读性",
                fix="将整段播放倍速压至 <= 1.8x，改用非线性重量曲线（0.68x 蓄力 -> 1.68x 挥斩 -> 0.76x 拖刀）",
            ))

        blend_mode = str(m.get("blend_mode", "c2_inertialization")).lower()
        if blend_mode in {"hard_cut", "linear_crossfade"}:
            findings.append(AuditFinding(
                code="CAPCOM_HARD_CUT_NO_INERTIAL",
                severity="P0",
                move_id=mid,
                message=f"blend_mode='{blend_mode}' 缺乏惯性混合，快速取消易产生瞬切跳帧或双臂穿胸糊模",
                fix="改用 C2 五次多项式惯性混合（blend_mode='c2_inertialization', 0.10–0.18s）替代硬切与线性 crossFadeTo",
            ))

        if "clamp_when_finished" in m and not bool(m["clamp_when_finished"]):
            findings.append(AuditFinding(
                code="CAPCOM_MISSING_REC_TRANSITION",
                severity="P0",
                move_id=mid,
                message="clamp_when_finished=False，非循环招式末帧将瞬间闪回首帧导致抽搐回弹",
                fix="所有非循环招式强制 clamp_when_finished=True，并衔接专属 _Rec 卸力收势回 Idle",
            ))

        is_heavy = bool(m.get("is_heavy_attack", False)) or (
            state_type == "attack" and (str(m.get("weapon_family", "")).lower() == "zweihander" or startup >= 16)
        )
        if is_heavy:
            missing_rec_flag = ("has_rec_clip" in m and not bool(m["has_rec_clip"]))
            empty_rec_name = ("rec_clip_name" in m and not str(m["rec_clip_name"]).strip())
            if missing_rec_flag or empty_rec_name:
                findings.append(AuditFinding(
                    code="CAPCOM_MISSING_REC_TRANSITION",
                    severity="P0",
                    move_id=mid,
                    message="重兵器攻击缺失专属 _Rec 卸力收势动画，未派生直接回 Idle 会失重回弹",
                    fix="补齐 Strike -> 取消窗/派生 -> 专属 *_Rec（如 Sword_Heavy_A_Rec）-> Idle 三段生命周期",
                ))

        # --- Zweihander 5-state skeletal & mechanics checks ---
        if state_type == "dodge":
            pose = str(m.get("dodge_pose", "tucked_roll"))
            iframes = int(m.get("iframe_frames", 0))
            iframe_start = int(m.get("iframe_start_frame", 1))
            if pose == "plank_flip":
                findings.append(AuditFinding(
                    code="ZWEIHANDER_POSE_VIOLATION",
                    severity="P0",
                    move_id=mid,
                    message="翻滚采用木板直立空翻（plank_flip），破坏中世纪冷兵器重量感",
                    fix="改为收颚曲膝斜肩团身翻滚（tucked_roll, 13f 无敌）或压重心垫步侧滑（quickstep, 11f 无敌）",
                ))
            if iframe_start < 3 or iframes < 9 or iframes > 15:
                findings.append(AuditFinding(
                    code="ZWEIHANDER_POSE_VIOLATION",
                    severity="P1",
                    move_id=mid,
                    message=f"闪避无敌帧配置异常（start=f{iframe_start}, len={iframes}f）",
                    fix="推荐垫步 f3 起 11f 无敌，团身翻滚 f4 起 13f 无敌（保留起手暴露帧）",
                ))
            continue

        if state_type == "block":
            mit = float(m.get("block_mitigation", 0.0))
            slide = float(m.get("block_slide_back_meters", 0.0))
            gc_win = int(m.get("guard_counter_window_frames", 0))
            stam = float(m.get("stamina_cost", 0.0))
            if mit < 0.75 or slide < 0.30 or gc_win < 12 or stam <= 0.0 or hitstop_f < 3 or hitstop_f > 5:
                findings.append(AuditFinding(
                    code="ZWEIHANDER_POSE_VIOLATION",
                    severity="P0",
                    move_id=mid,
                    message=f"半剑格挡参数未与偏斜区分（mit={mit}, slide={slide}m, gc_win={gc_win}f, stam={stam}, hitstop={hitstop_f}f）",
                    fix="半剑横架格挡应配 4f 顿帧 + 0.45m 擦火星滑退 + 85% 减伤 + 耗耐力 + 18f 防御反击窗",
                ))
            continue

        if state_type == "deflect":
            stam = float(m.get("stamina_cost", 0.0))
            if startup < 3 or active < 8 or active > 14 or stam != 0.0 or hitstop_f < 5 or hitstop_f > 7 or poise_dmg < 30.0:
                findings.append(AuditFinding(
                    code="ZWEIHANDER_POSE_VIOLATION",
                    severity="P0",
                    move_id=mid,
                    message=f"45° 偏斜窗口/反馈不达标（startup={startup}f, active={active}f, stam={stam}, hitstop={hitstop_f}f, poise={poise_dmg}）",
                    fix="偏斜应配 4f 起手 + 11f 精准窗 + 6f 清脆顿帧 + 零耐力损耗 + >=30 高额削韧",
                ))
            continue

        if state_type == "lethal_counter":
            s1_hs = int(m.get("stage1_pierce_hitstop_frames", 0))
            s2_hs = int(m.get("stage2_extract_hitstop_frames", hitstop_f))
            if s1_hs < 3 or s1_hs > 5 or s2_hs < 8 or s2_hs > MAX_SINGLE_HITSTOP_FRAMES:
                findings.append(AuditFinding(
                    code="ZWEIHANDER_POSE_VIOLATION",
                    severity="P0",
                    move_id=mid,
                    message=f"两段式致命反击顿帧节奏失衡（贯胸={s1_hs}f, 拔剑={s2_hs}f）",
                    fix="两段致命反击应为一段半剑贯胸定格 4f → 二段拔剑横甩爆血 10f（单次 <=10f）",
                ))
            if (s1_hs + s2_hs) * FRAME_MS > MAX_HITSTOP_MS_PER_SEC:
                findings.append(AuditFinding(
                    code="HITSTOP_BUDGET_OVERFLOW",
                    severity="P0",
                    move_id=mid,
                    message=f"两段处决总顿帧 {(s1_hs + s2_hs) * FRAME_MS:.0f}ms 超过 300ms/s 预算",
                    fix="控制两段合计顿帧 <= 18f（300ms），推荐 4f + 10f = 14f（233ms）",
                ))
            continue

        # --- Attack & Guard-Counter checks ---
        if str(m.get("weapon_family", "")).lower() == "zweihander" and "hip_lead_shoulder_frames" in m:
            hip_lead = int(m.get("hip_lead_shoulder_frames", 0))
            if hip_lead < 3:
                findings.append(AuditFinding(
                    code="ZWEIHANDER_POSE_VIOLATION",
                    severity="P1",
                    move_id=mid,
                    message=f"双手大剑挥砍腰胯先行仅 {hip_lead}f (< 3f)，易显漂浮僵硬",
                    fix="Zornhau/Unterhau 需腰胯先于双肩拧转 3–4f 引导重剑势能",
                ))

        # 1. Zero-startup / fast-slow downswing telegraph check
        if startup < 4:
            findings.append(AuditFinding(
                code="ZERO_STARTUP_HIT",
                severity="P0",
                move_id=mid,
                message=f"startup_frames={startup} (< 4f)，存在零前摇瞬发帧杀风险",
                fix="将起手前摇提高至 >= 4f（轻武器 >= 6f，双手大剑 >= 14f）",
            ))
        if m.get("is_delayed_attack", False):
            telegraph = int(m.get("downswing_telegraph_frames", 0))
            if telegraph < 3:
                findings.append(AuditFinding(
                    code="ZERO_STARTUP_HIT",
                    severity="P0",
                    move_id=mid,
                    message=f"快慢刀下劈加速前兆仅 {telegraph}f (< 3f)",
                    fix="蓄力可长，但真正下劈加速段须保留 >= 3–5f 清晰前兆与音效提示",
                ))

        # 2. Infinite true-combo stunlock check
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
                message=f"hitstun={hitstun}f >= next_startup={next_startup}f 且无硬直递减或击退脱离，构成无限真连死锁",
                fix="开启受击硬直衰减（×0.85/段）或在连段第 3–4 击强制施加顺向击退/翻滚逃生窗",
            ))

        # 3. Compute DPS & Poise/sec metrics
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
                message=f"轻快招式（startup={startup}f）削韧速率高达 {poise_ps:.1f}/s (> 45/s)，侵占重武器破韧生态",
                fix="下调轻招单次削韧或延长收招硬直，将高削韧留给双手大剑/战锤/偏斜防反",
            ))
        if recovery < 4:
            findings.append(AuditFinding(
                code="DPS_POISE_IMBALANCE",
                severity="P1",
                move_id=mid,
                message=f"recovery_frames={recovery} (< 4f)，缺乏动作承诺与博弈惩罚窗口",
                fix="保证至少 6–10f 收招硬直并用 CancelWindow 衔接连段",
            ))

        # 4. Large boss full-white flash & WCAG 2.3.1 flash cap
        if target_is_large_boss and flash_mode == "full_white":
            findings.append(AuditFinding(
                code="BOSS_FULL_WHITE_FLASH",
                severity="P0",
                move_id=mid,
                message="大体型 Boss 使用整模型全白闪屏（full_white），易导致满屏白闪眩晕",
                fix="改用边缘侧光提亮（rim_light / side_light）并限制 1–2f",
            ))
        if flashes_per_sec > MAX_FLASHES_PER_SEC:
            findings.append(AuditFinding(
                code="BOSS_FULL_WHITE_FLASH",
                severity="P0",
                move_id=mid,
                message=f"闪光频率 {flashes_per_sec:.1f}/s 超过 WCAG 2.3.1 上限（<= 3/s）",
                fix="接入全屏与单目标 1s <= 3 次闪光计数预算，并提供减闪设置开关",
            ))

        # 5. Hitstop single/rolling budget + knockback timing + 3D camera shake check
        if hitstop_f > MAX_SINGLE_HITSTOP_FRAMES:
            findings.append(AuditFinding(
                code="HITSTOP_BUDGET_OVERFLOW",
                severity="P0",
                move_id=mid,
                message=f"单次顿帧 {hitstop_f}f ({hitstop_f * FRAME_MS:.0f}ms) 超过 10f（167ms）上限",
                fix="单次顿帧封顶 10f（拔剑处决档），蓄力/防反控制在 7f",
            ))
        hits_per_sec = min(10.0, 1.0 / max(0.05, cycle_sec))
        est_hitstop_ms_per_sec = hitstop_f * FRAME_MS * hits_per_sec
        if not bool(m.get("has_hitstop_budget_cap", False)) and est_hitstop_ms_per_sec > MAX_HITSTOP_MS_PER_SEC:
            findings.append(AuditFinding(
                code="HITSTOP_BUDGET_OVERFLOW",
                severity="P0",
                move_id=mid,
                message=f"连续命中估算 1s 累计顿帧 {est_hitstop_ms_per_sec:.0f}ms (> 300ms/s) 且未启用滚动预算封顶",
                fix="接入 1s 累计 <= 300ms 顿帧总预算，AOE 仅主目标停顿",
            ))
        if bool(m.get("knockback_during_hitstop", False)):
            findings.append(AuditFinding(
                code="HITSTOP_BUDGET_OVERFLOW",
                severity="P0",
                move_id=mid,
                message="击退在顿帧期间同步位移，破坏嵌肉再弹飞的重量感",
                fix="将击退严格延迟至顿帧结束后的第一帧释放",
            ))
        if bool(m.get("camera_shake_3d_uses_translation", False)):
            findings.append(AuditFinding(
                code="HITSTOP_BUDGET_OVERFLOW",
                severity="P0",
                move_id=mid,
                message="3D 相机震屏使用了平移偏移，易诱发 3D 眩晕",
                fix="3D 视角仅做 Pitch/Yaw trauma² 平滑旋转震屏，禁止平移",
            ))

    # Cross-move DPS outlier check (neutral spammable moves only)
    if len(dps_values) >= 3:
        med_dps = statistics.median(dps_values)
        if med_dps > 0:
            for mm in move_metrics:
                if not mm["is_finisher"] and mm["dps"] > med_dps * 2.2:
                    findings.append(AuditFinding(
                        code="DPS_POISE_IMBALANCE",
                        severity="P1",
                        move_id=mm["id"],
                        message=f"DPS={mm['dps']} 超过同招式表中位数({med_dps:.1f})的 2.2 倍",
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
                "id": "zweihander_zornhau", "state_type": "attack", "weapon_family": "zweihander",
                "hip_lead_shoulder_frames": 4,
                "clip_speed": 1.15, "blend_mode": "c2_inertialization", "clamp_when_finished": True,
                "has_rec_clip": True, "rec_clip_name": "Sword_Heavy_A_Rec",
                "startup_frames": 16, "active_frames": 5, "recovery_frames": 20, "cancel_start_frames": 15,
                "damage": 30, "poise_damage": 18, "hitstun_frames": 16, "next_startup_frames": 14,
                "has_hitstun_decay": True, "hitstop_frames": 3, "has_hitstop_budget_cap": True,
                "target_is_large_boss": True, "boss_flash_mode": "rim_light", "max_flashes_per_sec": 2.0,
            },
            {
                "id": "zweihander_unterhau", "state_type": "attack", "weapon_family": "zweihander",
                "hip_lead_shoulder_frames": 3,
                "clip_speed": 1.20, "blend_mode": "c2_inertialization", "clamp_when_finished": True,
                "has_rec_clip": True, "rec_clip_name": "Sword_Heavy_B_Rec",
                "startup_frames": 14, "active_frames": 5, "recovery_frames": 18, "cancel_start_frames": 13,
                "damage": 26, "poise_damage": 16, "hitstun_frames": 14, "next_startup_frames": 18,
                "has_hitstun_decay": True, "hitstop_frames": 3, "has_hitstop_budget_cap": True,
                "target_is_large_boss": True, "boss_flash_mode": "rim_light", "max_flashes_per_sec": 2.0,
            },
            {
                "id": "zweihander_overhead_slam", "state_type": "attack", "weapon_family": "zweihander",
                "hip_lead_shoulder_frames": 4,
                "clip_speed": 1.05, "blend_mode": "c2_inertialization", "clamp_when_finished": True,
                "has_rec_clip": True, "rec_clip_name": "Sword_Heavy_D_Rec",
                "startup_frames": 34, "active_frames": 7, "recovery_frames": 32, "cancel_start_frames": 24,
                "damage": 58, "poise_damage": 40, "hitstun_frames": 24, "knockback_escapes_combo": True,
                "is_delayed_attack": True, "downswing_telegraph_frames": 5,
                "hitstop_frames": 7, "has_hitstop_budget_cap": True,
                "target_is_large_boss": True, "boss_flash_mode": "rim_light", "max_flashes_per_sec": 1.0,
            },
            {
                "id": "quickstep_dodge", "state_type": "dodge", "dodge_pose": "quickstep",
                "blend_mode": "c2_inertialization", "clamp_when_finished": True,
                "iframe_start_frame": 3, "iframe_frames": 11,
            },
            {
                "id": "tucked_roll_dodge", "state_type": "dodge", "dodge_pose": "tucked_roll",
                "blend_mode": "c2_inertialization", "clamp_when_finished": True,
                "iframe_start_frame": 4, "iframe_frames": 13,
            },
            {
                "id": "half_sword_ricasso_block", "state_type": "block",
                "blend_mode": "c2_inertialization",
                "block_mitigation": 0.85, "block_slide_back_meters": 0.45,
                "guard_counter_window_frames": 18, "stamina_cost": 18, "hitstop_frames": 4,
            },
            {
                "id": "blade_deflect_45deg", "state_type": "deflect",
                "blend_mode": "c2_inertialization", "clamp_when_finished": True,
                "startup_frames": 4, "active_frames": 11, "stamina_cost": 0,
                "hitstop_frames": 6, "poise_damage": 45,
            },
            {
                "id": "guard_counter_360", "state_type": "guard_counter", "weapon_family": "zweihander",
                "hip_lead_shoulder_frames": 3,
                "clip_speed": 1.25, "blend_mode": "c2_inertialization", "clamp_when_finished": True,
                "has_rec_clip": True, "rec_clip_name": "Sword_Heavy_C_Rec",
                "startup_frames": 14, "active_frames": 5, "recovery_frames": 18, "cancel_start_frames": 14,
                "damage": 54, "poise_damage": 38, "hitstun_frames": 22, "knockback_escapes_combo": True,
                "hitstop_frames": 7, "has_hitstop_budget_cap": True,
                "target_is_large_boss": True, "boss_flash_mode": "rim_light", "max_flashes_per_sec": 1.5,
            },
            {
                "id": "lethal_counter_2stage", "state_type": "lethal_counter",
                "blend_mode": "c2_inertialization", "clamp_when_finished": True,
                "stage1_pierce_hitstop_frames": 4, "stage2_extract_hitstop_frames": 10,
            },
        ]
    }


def build_defective_sample() -> Dict[str, Any]:
    return {
        "moves": [
            {
                "id": "instant_jab", "state_type": "attack", "weapon_family": "zweihander",
                "hip_lead_shoulder_frames": 0,
                "clip_speed": 2.4, "blend_mode": "hard_cut", "clamp_when_finished": False,
                "has_rec_clip": False, "rec_clip_name": "",
                "startup_frames": 2, "active_frames": 3, "recovery_frames": 3, "cancel_start_frames": 2,
                "damage": 35, "poise_damage": 20, "hitstun_frames": 14, "next_startup_frames": 8,
                "has_hitstun_decay": False, "knockback_escapes_combo": False,
                "hitstop_frames": 6, "has_hitstop_budget_cap": False,
                "target_is_large_boss": True, "boss_flash_mode": "full_white", "max_flashes_per_sec": 6.0,
                "knockback_during_hitstop": True, "camera_shake_3d_uses_translation": True,
            },
            {
                "id": "unfair_delayed_slam", "state_type": "attack",
                "blend_mode": "linear_crossfade", "has_rec_clip": False,
                "startup_frames": 28, "active_frames": 6, "recovery_frames": 20, "cancel_start_frames": 16,
                "is_delayed_attack": True, "downswing_telegraph_frames": 1,
                "damage": 40, "poise_damage": 30, "hitstun_frames": 10,
                "hitstop_frames": 14, "has_hitstop_budget_cap": True,
            },
            {
                "id": "bad_plank_roll", "state_type": "dodge", "dodge_pose": "plank_flip",
                "iframe_start_frame": 1, "iframe_frames": 18,
            },
            {
                "id": "bad_block", "state_type": "block",
                "block_mitigation": 0.50, "block_slide_back_meters": 0.0,
                "guard_counter_window_frames": 0, "stamina_cost": 0, "hitstop_frames": 1,
            },
            {
                "id": "bad_deflect", "state_type": "deflect",
                "startup_frames": 1, "active_frames": 20, "stamina_cost": 25,
                "hitstop_frames": 2, "poise_damage": 5,
            },
            {
                "id": "bad_lethal_counter", "state_type": "lethal_counter",
                "stage1_pierce_hitstop_frames": 9, "stage2_extract_hitstop_frames": 13,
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
        "BOSS_FULL_WHITE_FLASH",
        "HITSTOP_BUDGET_OVERFLOW",
        "ZWEIHANDER_POSE_VIOLATION",
        "CAPCOM_CLIP_SPEED_DISTORTION",
        "CAPCOM_MISSING_REC_TRANSITION",
        "CAPCOM_HARD_CUT_NO_INERTIAL",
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
            f"- 合规五态大剑招式表检出问题：**{report['compliant_findings']}**（期望 `0`）\n"
            f"- 缺陷招式表检出问题：**{report['defective_findings']}**\n"
            f"- 已命中缺陷码：`{', '.join(report['defective_codes_detected'])}`\n"
        )
    lines = [
        f"# 剑与魔法动作招式表审计报告（{report['status']}）",
        "",
        f"- 审计招式数：**{report['moves_audited']}** · P0 违规：**{report['p0_count']}** · P1 告警：**{report['p1_count']}**",
        "",
    ]
    if not report["findings"]:
        lines.append("全部招式通过 60fps 五态大剑骨骼、韧性平衡与七通道 3D 打击感护栏检查。")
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
        description="Audit 60fps Zweihander 5-state moveset JSON for pose, frame data, poise balance, and 7-channel 3D hit-feel violations."
    )
    parser.add_argument("--input", help="Path to moveset JSON file.")
    parser.add_argument("--format", choices=("md", "markdown", "json"), default="md", help="Output format.")
    parser.add_argument("--out", help="Optional output file path.")
    parser.add_argument("--self-test", action="store_true", help="Run built-in compliant + defective Zweihander 5-state self-test.")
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
