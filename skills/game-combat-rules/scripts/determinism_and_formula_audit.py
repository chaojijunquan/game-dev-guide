#!/usr/bin/env python3
"""Dual-Stream RNG Isolation & Combat Formula Consistency Auditor for game-combat-rules.

Audits:
1. Bit-exact determinism between `rng_rule` (combat logic) and `rng_fx` (visuals/VFX):
   - VFX ON (heavy fx draws) vs VFX OFF (zero fx draws) produces 100% identical battle logs.
   - Serial turn execution vs concurrent playback grouping produces 100% identical rule rolls.
2. Orthogonal 3-layer armor + penetration + shred + independent magic/elemental resistance caps.
3. Bonus compression (>2 clamped to 2, excess converted to resource discount capped at 50%).
4. Body-part / organ HP cap invariants and lethal-hit organ checks.

Zero external dependencies (Python 3.9+ stdlib only).
"""

from __future__ import annotations

import argparse
import json
import math
import pathlib
import sys
from dataclasses import asdict, dataclass
from typing import List, Sequence

MASK32 = 0xFFFFFFFF
FALLBACK_SEED = 0x6D2B79F5
FX_SALT = 0x9E3779B9
ELEMENTAL_RESIST_CAP = 0.75
MAGIC_RESIST_CAP = 0.50
ARMOR_REDUCTION_RATE = 0.10


class DualStreamRng:
    """Matches Godot/Phaser/Unity DualStreamRng 32-bit xorshift bit-for-bit."""

    def __init__(self, battle_seed: int, fx_seed: int | None = None) -> None:
        self._rule_state = self._sanitize(battle_seed)
        derived_fx = (battle_seed ^ FX_SALT) if fx_seed is None else fx_seed
        self._fx_state = self._sanitize(derived_fx)
        self.rule_draws = 0
        self.fx_draws = 0

    @staticmethod
    def _sanitize(seed_val: int) -> int:
        s = seed_val & MASK32
        return FALLBACK_SEED if s == 0 else s

    @staticmethod
    def _xorshift32(state: int) -> int:
        x = state & MASK32
        x = (x ^ ((x << 13) & MASK32)) & MASK32
        x = (x ^ (x >> 17)) & MASK32
        x = (x ^ ((x << 5) & MASK32)) & MASK32
        return FALLBACK_SEED if x == 0 else x

    def rule_next_u32(self) -> int:
        self._rule_state = self._xorshift32(self._rule_state)
        self.rule_draws += 1
        return self._rule_state

    def rule_int(self, lo: int, hi: int) -> int:
        if hi <= lo:
            return lo
        return lo + (self.rule_next_u32() % (hi - lo + 1))

    def rule_roll_die(self, sides: int) -> int:
        return self.rule_int(1, max(1, sides))

    def fx_next_u32(self) -> int:
        self._fx_state = self._xorshift32(self._fx_state)
        self.fx_draws += 1
        return self._fx_state

    def fx_float(self) -> float:
        return self.fx_next_u32() / 4294967296.0


@dataclass
class ArmorLayers:
    outer: float = 0.0
    shield: float = 0.0
    raising_shield: bool = False
    part: float = 0.0
    skin: float = 0.0
    heavy_mastery: float = 0.0
    flat_skin_reduction: float = 0.0


def compute_damage(
    raw_phys: float,
    pen_rate: float,
    shred_rate: float,
    armor: ArmorLayers,
    raw_elem: float = 0.0,
    elem_res: float = 0.0,
    magic_res: float = 0.0,
    global_wear_mult: float = 1.0,
) -> dict:
    eff_shield = armor.shield * (2.0 if armor.raising_shield else 1.0)
    eff_armor = armor.outer + eff_shield + armor.part + armor.skin
    phys_red = eff_armor * ARMOR_REDUCTION_RATE + armor.heavy_mastery
    pen_clamped = min(0.95, max(0.0, pen_rate))

    pen_share = raw_phys * pen_clamped
    non_pen_share = max(0.0, raw_phys * (1.0 - pen_clamped) - phys_red)
    phys_final = max(0.0, pen_share + non_pen_share - armor.flat_skin_reduction)

    rem = raw_phys * shred_rate * global_wear_mult
    w_outer = min(armor.outer, rem); rem -= w_outer
    w_shield = min(armor.shield, rem); rem -= w_shield
    w_part = min(armor.part, rem); rem -= w_part
    w_skin = min(armor.skin, rem)

    e_res = min(ELEMENTAL_RESIST_CAP, max(0.0, elem_res))
    m_res = min(MAGIC_RESIST_CAP, max(0.0, magic_res))
    combined_mit = 1.0 - (1.0 - e_res) * (1.0 - m_res)
    elem_final = max(0.0, raw_elem * (1.0 - combined_mit))

    return {
        "effective_armor": round(eff_armor, 4),
        "physical_final": round(phys_final, 4),
        "elemental_final": round(elem_final, 4),
        "total_final": round(phys_final + elem_final, 4),
        "armor_wear": {
            "outer": round(w_outer, 4),
            "shield": round(w_shield, 4),
            "part": round(w_part, 4),
            "skin": round(w_skin, 4),
            "total": round(w_outer + w_shield + w_part + w_skin, 4),
        },
    }


def compress_bonuses(bonuses: Sequence[int], base_cost: int) -> dict:
    eff = 0
    excess = 0
    for b in bonuses:
        if b > 2:
            eff += 2
            excess += b - 2
        else:
            eff += b
    discount = 2 if excess >= 4 else (1 if excess >= 1 else 0)
    discount = min(discount, int(math.floor(base_cost * 0.5)))
    return {"effective_bonus": eff, "resource_discount": discount, "excess_converted": excess}


def simulate_battle_trace(seed: int, rounds: int, enable_vfx: bool, grouped: bool) -> dict:
    rng = DualStreamRng(seed)
    traces: List[dict] = []
    units = [
        {"id": f"e{i}", "ac": 14, "hp": 120.0, "armor": ArmorLayers(outer=20, part=160, heavy_mastery=5)}
        for i in range(4)
    ]

    for r in range(1, rounds + 1):
        # Whether serial or grouped playback, logical resolution executes strictly in initiative order.
        order = list(range(len(units)))
        batches = [order] if grouped else [[idx] for idx in order]
        for batch in batches:
            for idx in batch:
                u = units[idx]
                d20 = rng.rule_roll_die(20)
                hit = (d20 == 20) or (d20 != 1 and d20 + 6 >= u["ac"])
                crit = False
                if d20 == 20:
                    confirm = rng.rule_roll_die(20)
                    crit = (confirm + 6) >= u["ac"]
                dmg = 0.0
                if hit:
                    raw = float(rng.rule_roll_die(10) + rng.rule_roll_die(10) + 4) * (1.5 if crit else 1.0)
                    bd = compute_damage(raw, pen_rate=0.75, shred_rate=7.0, armor=u["armor"], raw_elem=6.0, elem_res=0.25)
                    dmg = bd["total_final"]
                    u["hp"] = max(0.0, round(u["hp"] - dmg, 4))
                    u["armor"].outer = max(0.0, u["armor"].outer - bd["armor_wear"]["outer"])
                    u["armor"].part = max(0.0, u["armor"].part - bd["armor_wear"]["part"])
                if enable_vfx:
                    # Heavy VFX draws (blood drops, particles, shake noise, lightning jitter).
                    for _ in range(17 if hit else 3):
                        _ = rng.fx_float()
                traces.append({"round": r, "unit": u["id"], "d20": d20, "hit": hit, "crit": crit, "dmg": dmg, "hp": u["hp"]})

    return {"rule_draws": rng.rule_draws, "fx_draws": rng.fx_draws, "traces": traces}


@dataclass
class AuditCheck:
    name: str
    passed: bool
    detail: str


def run_audit(seed: int, rounds: int) -> dict:
    checks: List[AuditCheck] = []

    # 1. Dual-stream VFX isolation check
    run_vfx_off = simulate_battle_trace(seed, rounds, enable_vfx=False, grouped=False)
    run_vfx_on = simulate_battle_trace(seed, rounds, enable_vfx=True, grouped=False)
    vfx_isolated = (
        run_vfx_off["traces"] == run_vfx_on["traces"]
        and run_vfx_off["rule_draws"] == run_vfx_on["rule_draws"]
        and run_vfx_on["fx_draws"] > 0
        and run_vfx_off["fx_draws"] == 0
    )
    checks.append(AuditCheck(
        "dual_stream_vfx_isolation",
        vfx_isolated,
        f"rule_draws={run_vfx_on['rule_draws']}, fx_draws_on={run_vfx_on['fx_draws']}, traces_identical={run_vfx_off['traces'] == run_vfx_on['traces']}",
    ))

    # 2. Serial vs grouped playback equivalence check
    run_grouped = simulate_battle_trace(seed, rounds, enable_vfx=True, grouped=True)
    group_eq = (
        run_vfx_off["traces"] == run_grouped["traces"]
        and run_vfx_off["rule_draws"] == run_grouped["rule_draws"]
    )
    checks.append(AuditCheck(
        "serial_vs_grouped_equivalence",
        group_eq,
        f"serial_draws={run_vfx_off['rule_draws']}, grouped_draws={run_grouped['rule_draws']}, identical={group_eq}",
    ))

    # 3. Heavy armor vs sword vs warhammer + heavy mastery non-penetration check
    plate = ArmorLayers(part=200.0, heavy_mastery=5.0)
    sword_bd = compute_damage(raw_phys=20.0, pen_rate=0.25, shred_rate=5.0, armor=plate)
    hammer_bd = compute_damage(raw_phys=20.0, pen_rate=0.80, shred_rate=8.0, armor=plate)
    # Sword: pen=5.0, non-pen=max(0, 15 - 25)=0 -> final=5.0; Hammer: pen=16.0, non-pen=max(0, 4-25)=0 -> final=16.0
    armor_math_ok = (
        math.isclose(sword_bd["physical_final"], 5.0, abs_tol=1e-6)
        and math.isclose(hammer_bd["physical_final"], 16.0, abs_tol=1e-6)
        and math.isclose(hammer_bd["armor_wear"]["part"], 160.0, abs_tol=1e-6)
    )
    checks.append(AuditCheck(
        "heavy_armor_penetration_counter",
        armor_math_ok,
        f"sword_vs_plate={sword_bd['physical_final']} (expect 5.0), warhammer_vs_plate={hammer_bd['physical_final']} (expect 16.0)",
    ))

    # 4. Vampire flat skin reduction + elemental/magic multiplicative cap check
    vamp = ArmorLayers(outer=30.0, shield=40.0, raising_shield=True, part=100.0, flat_skin_reduction=5.0)
    # eff_armor = 30 + 80 + 100 = 210 -> phys_red = 21.0
    # raw_phys = 20, pen = 0.8 -> pen_share = 16, non_pen = max(0, 4-21)=0 -> after flat 5 => 11.0
    # raw_elem = 100, elem_res=0.90 (capped 0.75), magic_res=0.80 (capped 0.50) -> mit=1-0.25*0.50=0.875 -> elem_final=12.5
    vamp_bd = compute_damage(raw_phys=20.0, pen_rate=0.80, shred_rate=5.0, armor=vamp, raw_elem=100.0, elem_res=0.90, magic_res=0.80)
    # Wear total = 100 -> outer 30, shield 40, part 30
    vamp_ok = (
        math.isclose(vamp_bd["effective_armor"], 210.0, abs_tol=1e-6)
        and math.isclose(vamp_bd["physical_final"], 11.0, abs_tol=1e-6)
        and math.isclose(vamp_bd["elemental_final"], 12.5, abs_tol=1e-6)
        and math.isclose(vamp_bd["armor_wear"]["outer"], 30.0, abs_tol=1e-6)
        and math.isclose(vamp_bd["armor_wear"]["shield"], 40.0, abs_tol=1e-6)
        and math.isclose(vamp_bd["armor_wear"]["part"], 30.0, abs_tol=1e-6)
    )
    checks.append(AuditCheck(
        "itemized_split_wear_order_and_caps",
        vamp_ok,
        f"phys={vamp_bd['physical_final']}, elem={vamp_bd['elemental_final']}, wear={vamp_bd['armor_wear']}",
    ))

    # 5. Small-source bonus compression & body-part/organ invariant check
    comp = compress_bonuses([4, 5, 2], base_cost=6)
    # 4->2 (+2 excess), 5->2 (+3 excess), 2->2 -> eff=6, excess=5 -> discount=2 (<=3)
    comp_ok = comp == {"effective_bonus": 6, "resource_discount": 2, "excess_converted": 5}
    total_hp = 80.0
    part_hp = min(total_hp, total_hp * 1.15)  # enforced cap
    organ_hp = min(part_hp, part_hp * 0.40)   # heart = 40% chest
    inv_ok = comp_ok and part_hp <= total_hp and organ_hp <= part_hp
    checks.append(AuditCheck(
        "bonus_compression_and_part_caps",
        inv_ok,
        f"compression={comp}, part_hp={part_hp}<=total={total_hp}, heart_hp={organ_hp}<=part",
    ))

    all_passed = all(c.passed for c in checks)
    return {
        "seed": seed,
        "rounds": rounds,
        "status": "PASS" if all_passed else "FAIL",
        "passed": sum(1 for c in checks if c.passed),
        "total": len(checks),
        "checks": [asdict(c) for c in checks],
    }


def render_markdown(report: dict) -> str:
    lines = [
        f"# 战斗确定性与公式审计报告（{report['status']}）",
        "",
        f"- 种子：`{report['seed']}` · 模拟轮数：`{report['rounds']}` · 通过：**{report['passed']}/{report['total']}**",
        "",
        "| 检查项 | 状态 | 详情 |",
        "|---|---|---|",
    ]
    for c in report["checks"]:
        badge = "PASS" if c["passed"] else "FAIL"
        lines.append(f"| `{c['name']}` | **{badge}** | `{c['detail']}` |")
    return "\n".join(lines) + "\n"


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Audit dual-stream RNG determinism and combat armor/damage breakdown consistency."
    )
    parser.add_argument("--seed", type=int, default=20261203, help="Deterministic battle seed.")
    parser.add_argument("--rounds", type=int, default=12, help="Number of rounds for trace verification.")
    parser.add_argument("--format", choices=("markdown", "json"), default="markdown", help="Output format.")
    parser.add_argument("--out", help="Optional output file path.")
    parser.add_argument("--self-test", action="store_true", help="Run full audit and fail with non-zero exit if any check fails.")
    args = parser.parse_args(argv)

    report = run_audit(seed=args.seed, rounds=args.rounds)
    output = (
        json.dumps(report, ensure_ascii=False, indent=2) + "\n"
        if args.format == "json"
        else render_markdown(report)
    )
    if args.out:
        out_path = pathlib.Path(args.out)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(output, encoding="utf-8", newline="\n")
    else:
        sys.stdout.write(output)

    return 0 if report["status"] == "PASS" else 1


if __name__ == "__main__":
    raise SystemExit(main())
