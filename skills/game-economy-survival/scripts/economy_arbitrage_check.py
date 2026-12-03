#!/usr/bin/env python3
"""
economy_arbitrage_check.py —— 防套利环路扫描器 + 60 天佣兵团现金流曲线模拟器（零外部依赖）

核心功能：
1. 反套利扫描（Anti-Arbitrage Audit）：
   - 同地倒卖扫描：校验最高关系加成下是否满足 sell_price <= max_sell_ratio * buy_price（默认 0.90）；
   - 合成/拆解套利环扫描：检查单步与多步配方转换是否存在净收益 > 0 的无风险印钞环（含 Bellman-Ford 对数负环检测）；
   - 雇人拆装套利扫描：校验招募佣兵费用 vs 初始自带装备卖店回收价（强制初始装备低价折率）。
2. 60 天现金流模拟（60-Day Cashflow & Survival Curve）：
   - 逐日结算：雇员工钱（仅主角免薪、每级 +10%）、口粮消耗（每人 ~1.2 份/天 + 季节腐坏）、草料（按牲口+人数+总重）、
     设施与附魔装备每日维护费、战斗维修费、合同收入、以及资金 < 100 金时的赊账缓冲与自动补交；
   - 同步输出「静默不接单破产天数」与「正常接单 60 天现金曲线摘要」。

用法：
  python economy_arbitrage_check.py --self-test
  python economy_arbitrage_check.py --config economy.json --days 60 --format markdown
  python economy_arbitrage_check.py --config economy.json --format json --out eco_report.json
"""

from __future__ import annotations

import argparse
import json
import math
import sys
from pathlib import Path
from typing import Any, Dict, List, Tuple


SEASON_NAMES = ("春", "夏", "秋", "冬")
SEASON_SPOILAGE = {"春": 0.01, "夏": 0.02, "秋": 0.01, "冬": 0.005}


def scan_arbitrage(cfg: Dict[str, Any]) -> Dict[str, Any]:
    """扫描同地倒卖、合成/拆解套利环与雇人拆装暴富漏洞。"""
    violations: List[Dict[str, Any]] = []
    pricing = cfg.get("pricing", {}) or {}
    buy_mult = float(pricing.get("buy_mult", 1.05))
    sell_mult = float(pricing.get("sell_mult", 0.90))
    rel_slope = float(pricing.get("relation_slope", 0.001))  # 1/1000 安全；1/400=0.0025 易套利
    max_rel = float(pricing.get("max_relation", 100.0))
    enforce_cap = bool(pricing.get("enforce_sell_cap", True))
    max_sell_cap = float(pricing.get("max_sell_ratio_of_buy", 0.90))

    items: Dict[str, Dict[str, Any]] = {}
    for it in cfg.get("items", []) or []:
        items[str(it["id"])] = it

    def effective_prices(item_id: str, relation: float = 0.0) -> Tuple[float, float]:
        base = float(items[item_id]["base_price"])
        adj = relation * rel_slope
        buy_p = base * max(0.20, buy_mult - adj)
        raw_sell_p = base * (sell_mult + adj)
        sell_p = min(raw_sell_p, buy_p * max_sell_cap) if enforce_cap else raw_sell_p
        return buy_p, sell_p

    # 1. 同地买入-卖出检查（在 0 关系与最高关系两端均测）
    for item_id in sorted(items.keys()):
        for rel in (0.0, max_rel):
            b_p, s_p = effective_prices(item_id, rel)
            if s_p > b_p * max_sell_cap + 1e-6:
                violations.append(
                    {
                        "code": "SAME_TOWN_FLIP_ARBITRAGE",
                        "severity": "ERROR",
                        "target": f"{item_id}@rel={rel:g}",
                        "detail": (
                            f"买价={b_p:.2f}、卖价={s_p:.2f}（卖/买={s_p / max(b_p, 1e-9):.3f} > "
                            f"上限 {max_sell_cap:.2f}），同地倒卖存在套利风险。"
                        ),
                    }
                )
            elif s_p >= b_p - 1e-6:
                violations.append(
                    {
                        "code": "SAME_TOWN_POSITIVE_LOOP",
                        "severity": "ERROR",
                        "target": f"{item_id}@rel={rel:g}",
                        "detail": f"买价={b_p:.2f} <= 卖价={s_p:.2f}，原地买卖直接印钞。",
                    }
                )

    # 2. 合成 / 拆解单步与多步套利环扫描
    recipes = cfg.get("recipes", []) or []
    for rec in recipes:
        rec_id = str(rec.get("id", "unknown_recipe"))
        fee = float(rec.get("craft_fee", 0.0))
        in_cost = 0.0
        for item_id, qty in (rec.get("inputs", {}) or {}).items():
            if item_id not in items:
                continue
            b_p, _ = effective_prices(item_id, max_rel)
            in_cost += b_p * float(qty)
        out_rev = 0.0
        for item_id, qty in (rec.get("outputs", {}) or {}).items():
            if item_id not in items:
                continue
            _, s_p = effective_prices(item_id, max_rel)
            out_rev += s_p * float(qty)

        net = out_rev - (in_cost + fee)
        if net > 1e-6:
            violations.append(
                {
                    "code": "RECIPE_ARBITRAGE",
                    "severity": "ERROR",
                    "target": rec_id,
                    "detail": (
                        f"配方 `{rec_id}` 在最高关系下买料成本+手续费={in_cost + fee:.2f}，"
                        f"成品卖店={out_rev:.2f}，单次无风险净赚 +{net:.2f} 金！"
                    ),
                }
            )

    # 多步有向图（含 Gold 货币中转）Bellman-Ford 负环扫描：检出 A -> B -> A 或 Gold -> A -> B -> Gold 印钞环
    # 边权重 w = -ln(ratio)，若存在总权重 < -1e-6 的负环，说明乘积倍率 > 1.0
    nodes = ["__GOLD__"] + sorted(items.keys())
    edges: List[Tuple[str, str, float, str]] = []
    for item_id in sorted(items.keys()):
        b_p, s_p = effective_prices(item_id, max_rel)
        if b_p > 0:
            edges.append(("__GOLD__", item_id, -math.log(1.0 / b_p), f"买({item_id})"))
        if s_p > 0:
            edges.append((item_id, "__GOLD__", -math.log(s_p), f"卖({item_id})"))

    # 单输入单输出配方作为直接物品转换边（含手续费归零近似下界校验）
    for rec in recipes:
        ins = rec.get("inputs", {}) or {}
        outs = rec.get("outputs", {}) or {}
        if len(ins) == 1 and len(outs) == 1 and float(rec.get("craft_fee", 0.0)) == 0.0:
            (in_id, in_qty) = next(iter(ins.items()))
            (out_id, out_qty) = next(iter(outs.items()))
            if in_id in items and out_id in items and float(in_qty) > 0 and float(out_qty) > 0:
                ratio = float(out_qty) / float(in_qty)
                edges.append((in_id, out_id, -math.log(ratio), f"配方({rec.get('id')})"))

    dist = {n: 0.0 for n in nodes}
    for _ in range(len(nodes) - 1):
        changed = False
        for u, v, w, _ in edges:
            if dist[u] + w < dist[v] - 1e-9:
                dist[v] = dist[u] + w
                changed = True
        if not changed:
            break

    cycle_edges = []
    for u, v, w, label in edges:
        if dist[u] + w < dist[v] - 1e-6:
            cycle_edges.append(label)
    if cycle_edges:
        violations.append(
            {
                "code": "MULTI_STEP_ARBITRAGE_CYCLE",
                "severity": "ERROR",
                "target": "trade_graph",
                "detail": f"检测到多步交易/转换套利环（触发边示例：{', '.join(cycle_edges[:5])}）。",
            }
        )

    # 3. 雇人拆装备卖暴富检查
    starter_mult = float(pricing.get("recruited_starter_sell_mult", 0.10))
    for merc in cfg.get("mercenary_tiers", []) or []:
        tier_id = str(merc.get("id", "merc"))
        hire_cost = float(merc.get("hire_cost", 0.0))
        gear_base = float(merc.get("starter_gear_base_value", 0.0))
        # 若未限制初始装备回收折率，则按常规卖价计算
        sell_ratio = starter_mult if bool(merc.get("tag_starter_gear", True)) else sell_mult
        strip_rev = gear_base * sell_ratio
        if strip_rev > hire_cost + 1e-6:
            violations.append(
                {
                    "code": "MERCENARY_STRIP_ARBITRAGE",
                    "severity": "ERROR",
                    "target": tier_id,
                    "detail": (
                        f"佣兵档位 `{tier_id}` 签约费 {hire_cost:.1f} 金，拆卖初始装备可得 {strip_rev:.1f} 金"
                        f"（折率 {sell_ratio:.2f}），存在雇人扒装刷钱漏洞！"
                    ),
                }
            )

    return {
        "passed": len(violations) == 0,
        "violation_count": len(violations),
        "violations": violations,
    }


def simulate_cashflow(cfg: Dict[str, Any], days: int = 60, with_income: bool = True) -> Dict[str, Any]:
    """运行确定性逐日经济与补给现金流曲线模拟（支持低现金 <100 赊账缓冲）。"""
    sim = cfg.get("simulation", {}) or {}
    gold = float(sim.get("starting_gold", 1800.0))
    debt = 0.0
    debt_floor = float(sim.get("debt_defer_floor", 100.0))

    # 队伍规模：1 名主角免薪 + N 名雇员
    mercs: List[Dict[str, Any]] = list(sim.get("mercenaries", []) or [])
    party_size = 1 + len(mercs)
    animals = int(sim.get("animals", 3))
    cargo_weight = float(sim.get("cargo_weight", 240.0))
    tiles_per_day = float(sim.get("avg_tiles_per_day", 6.0))

    ration_per_person_day = float(sim.get("ration_per_person_day", 1.2))
    ration_unit_price = float(sim.get("ration_unit_price", 4.5))
    fodder_unit_price = float(sim.get("fodder_unit_price", 3.0))
    facility_daily_upkeep = float(sim.get("facility_daily_upkeep", 18.0))
    enchant_upkeep = float(sim.get("enchant_daily_upkeep", 10.0))  # +1/+2/+3 每件 1/3/8 金
    daily_repair_avg = float(sim.get("avg_daily_repair", 22.0)) if with_income else 0.0

    # 合同与战斗收入（每 N 天结算一笔，按队伍人数放大）
    contract_interval = max(1, int(sim.get("contract_interval_days", 4)))
    base_contract_reward = float(sim.get("base_contract_reward", 320.0))
    # 12 人约为 3 人的 2.3x 线性插值
    size_scale = 1.0 + max(0, party_size - 3) * (1.3 / 9.0)
    contract_reward = base_contract_reward * size_scale
    extra_loot_per_contract = float(sim.get("loot_per_contract", 95.0))

    rations_stock = float(sim.get("starting_rations", party_size * 8.0))
    fodder_stock = float(sim.get("starting_fodder", max(10.0, animals * 12.0)))
    indoor_storage = bool(sim.get("indoor_storage", True))

    # 每日雇员总工钱（每升 1 级涨 10%）
    daily_wages = 0.0
    for m in mercs:
        base_wage = float(m.get("base_wage", 8.0))
        lv = max(1, int(m.get("level", 1)))
        tier_mult = float(m.get("tier_wage_mult", 1.0))
        daily_wages += base_wage * (1.0 + 0.10 * (lv - 1)) * tier_mult

    # 每日草料消耗：每格 = 牲口*0.12 + 人*0.03 + 总重*0.0015
    daily_fodder_need = tiles_per_day * (animals * 0.12 + party_size * 0.03 + cargo_weight * 0.0015)
    daily_ration_need = party_size * ration_per_person_day

    bankrupt_day = None
    debt_days = 0
    starve_days = 0
    min_gold = gold
    max_gold = gold
    total_income = 0.0
    total_expense = 0.0
    milestones: List[Dict[str, Any]] = []

    for day in range(1, days + 1):
        season = SEASON_NAMES[((day - 1) // 15) % 4]
        spoil_rate = SEASON_SPOILAGE[season] * (0.5 if indoor_storage else 1.0)
        rations_stock = max(0.0, rations_stock * (1.0 - spoil_rate))

        # 合同与战利品收入
        day_income = 0.0
        if with_income and (day % contract_interval == 0):
            day_income = contract_reward + extra_loot_per_contract
            gold += day_income
            total_income += day_income

        # 补给消耗与自动按需采购（资金够时补至 5 天量）
        day_supply_buy = 0.0
        if rations_stock < daily_ration_need:
            buy_qty = max(daily_ration_need * 5.0 - rations_stock, daily_ration_need)
            cost = buy_qty * ration_unit_price
            if gold >= cost:
                gold -= cost
                day_supply_buy += cost
                rations_stock += buy_qty
        if rations_stock >= daily_ration_need:
            rations_stock -= daily_ration_need
        else:
            rations_stock = 0.0
            starve_days += 1

        if fodder_stock < daily_fodder_need * 1.5:
            buy_f = max(daily_fodder_need * 6.0 - fodder_stock, daily_fodder_need)
            cost_f = buy_f * fodder_unit_price
            if gold >= cost_f:
                gold -= cost_f
                day_supply_buy += cost_f
                fodder_stock += buy_f
        fodder_stock = max(0.0, fodder_stock - daily_fodder_need)

        # 刚性现金开销：工钱 + 维护费 + 维修费
        fixed_cost = daily_wages + facility_daily_upkeep + enchant_upkeep + daily_repair_avg
        total_expense += fixed_cost + day_supply_buy

        if gold < debt_floor:
            # 触发低现金赊账缓冲（不硬锁战役）
            debt += fixed_cost
            debt_days += 1
        elif gold - fixed_cost < debt_floor and not with_income:
            paid = max(0.0, gold - debt_floor)
            gold -= paid
            debt += fixed_cost - paid
            debt_days += 1
        else:
            gold -= fixed_cost
            if gold < 0:
                debt += -gold
                gold = 0.0
                debt_days += 1

        # 资金 > 100 时自动偿还欠款（保留 100 金缓冲）
        if debt > 0 and gold > debt_floor:
            repay = min(debt, gold - debt_floor)
            gold -= repay
            debt -= repay

        if bankrupt_day is None and (gold <= debt_floor and debt > 0):
            bankrupt_day = day

        min_gold = min(min_gold, gold)
        max_gold = max(max_gold, gold)
        if day in (1, 15, 30, 45, days):
            milestones.append(
                {
                    "day": day,
                    "season": season,
                    "gold": round(gold, 1),
                    "debt": round(debt, 1),
                    "rations": round(rations_stock, 1),
                    "fodder": round(fodder_stock, 1),
                }
            )

    return {
        "days": days,
        "with_income": with_income,
        "party_size": party_size,
        "daily_wages": round(daily_wages, 2),
        "daily_ration_need": round(daily_ration_need, 2),
        "daily_fodder_need": round(daily_fodder_need, 2),
        "daily_upkeep_and_repair": round(facility_daily_upkeep + enchant_upkeep + daily_repair_avg, 2),
        "ending_gold": round(gold, 1),
        "ending_debt": round(debt, 1),
        "min_gold": round(min_gold, 1),
        "max_gold": round(max_gold, 1),
        "total_income": round(total_income, 1),
        "total_expense": round(total_expense, 1),
        "first_debt_or_bankrupt_day": bankrupt_day,
        "debt_days": debt_days,
        "starve_days": starve_days,
        "milestones": milestones,
    }


def build_clean_sample() -> Dict[str, Any]:
    return {
        "pricing": {
            "buy_mult": 1.05,
            "sell_mult": 0.85,
            "relation_slope": 0.001,
            "max_relation": 100.0,
            "enforce_sell_cap": True,
            "max_sell_ratio_of_buy": 0.90,
            "recruited_starter_sell_mult": 0.10,
        },
        "items": [
            {"id": "iron_ore", "base_price": 20},
            {"id": "iron_ingot", "base_price": 45},
            {"id": "iron_sword", "base_price": 110},
            {"id": "grain", "base_price": 6},
            {"id": "ration_pack", "base_price": 10},
            {"id": "starlight_dust", "base_price": 1200},
        ],
        "recipes": [
            {
                "id": "smelt_ingot",
                "inputs": {"iron_ore": 2},
                "outputs": {"iron_ingot": 1},
                "craft_fee": 5,
            },
            {
                "id": "forge_sword",
                "inputs": {"iron_ingot": 2},
                "outputs": {"iron_sword": 1},
                "craft_fee": 15,
            },
            {
                "id": "salvage_sword",
                "inputs": {"iron_sword": 1},
                "outputs": {"iron_ingot": 1},
                "craft_fee": 0,
            },
        ],
        "mercenary_tiers": [
            {"id": "common", "hire_cost": 100, "starter_gear_base_value": 180, "tag_starter_gear": True},
            {"id": "veteran", "hire_cost": 150, "starter_gear_base_value": 480, "tag_starter_gear": True},
            {"id": "elite", "hire_cost": 250, "starter_gear_base_value": 1800, "tag_starter_gear": True},
        ],
        "simulation": {
            "starting_gold": 4800.0,
            "debt_defer_floor": 100.0,
            "mercenaries": [
                {"level": 3, "base_wage": 8.0, "tier_wage_mult": 1.0},
                {"level": 3, "base_wage": 8.0, "tier_wage_mult": 1.0},
                {"level": 4, "base_wage": 8.0, "tier_wage_mult": 1.25},
                {"level": 4, "base_wage": 8.0, "tier_wage_mult": 1.25},
                {"level": 5, "base_wage": 8.0, "tier_wage_mult": 1.5},
                {"level": 2, "base_wage": 8.0, "tier_wage_mult": 1.0},
                {"level": 2, "base_wage": 8.0, "tier_wage_mult": 1.0},
                {"level": 3, "base_wage": 8.0, "tier_wage_mult": 1.0},
                {"level": 3, "base_wage": 8.0, "tier_wage_mult": 1.0},
                {"level": 2, "base_wage": 8.0, "tier_wage_mult": 1.0},
                {"level": 2, "base_wage": 8.0, "tier_wage_mult": 1.0},
            ],
            "animals": 4,
            "cargo_weight": 260.0,
            "avg_tiles_per_day": 6.0,
            "ration_per_person_day": 1.2,
            "ration_unit_price": 4.0,
            "fodder_unit_price": 2.5,
            "facility_daily_upkeep": 20.0,
            "enchant_daily_upkeep": 14.0,
            "avg_daily_repair": 24.0,
            "contract_interval_days": 4,
            "base_contract_reward": 400.0,
            "loot_per_contract": 110.0,
            "starting_rations": 80.0,
            "starting_fodder": 40.0,
            "indoor_storage": True,
        },
    }


def build_buggy_sample() -> Dict[str, Any]:
    """内置套利漏洞样例：关系 1/400 无上限 + 合成净赚 + 雇顶尖佣兵扒装备卖。"""
    cfg = build_clean_sample()
    cfg["pricing"]["relation_slope"] = 0.0025  # 1/400 历史坑
    cfg["pricing"]["enforce_sell_cap"] = False
    cfg["recipes"].append(
        {
            "id": "broken_alchemy_print",
            "inputs": {"grain": 2},
            "outputs": {"iron_sword": 1},
            "craft_fee": 0,
        }
    )
    cfg["mercenary_tiers"][2]["tag_starter_gear"] = False
    return cfg


def format_markdown(title: str, arb: Dict[str, Any], active: Dict[str, Any], idle: Dict[str, Any]) -> str:
    arb_status = (
        "PASS（0 套利漏洞）"
        if arb["passed"]
        else f"FAIL（检出 {arb['violation_count']} 处漏洞）"
    )
    lines = [
        f"## {title}",
        "",
        f"- 套利扫描：**{arb_status}**",
        f"- 队伍配置：`{active['party_size']}` 人（1 主角免薪 + `{active['party_size'] - 1}` 雇员）· 日薪 `{active['daily_wages']}` 金 · 口粮 `{active['daily_ration_need']}` 份/天 · 草料 `{active['daily_fodder_need']}` 份/天",
        f"- 静默不接单压力测试：第 `{idle['first_debt_or_bankrupt_day']}` 天触达低现金赊账线（60 天末余额 `{idle['ending_gold']}` 金 / 欠款 `{idle['ending_debt']}` 金）",
        f"- 正常接单 `{active['days']}` 天现金流：期末 `{active['ending_gold']}` 金（最低 `{active['min_gold']}` / 峰值 `{active['max_gold']}` / 期末欠款 `{active['ending_debt']}` / 断粮 `{active['starve_days']}` 天）",
        "",
    ]
    if arb["violations"]:
        lines.append("### 套利违规明细")
        lines.append("| 缺陷码 | 目标 | 说明 |")
        lines.append("|---|---|---|")
        for v in arb["violations"]:
            lines.append(f"| `{v['code']}` | `{v['target']}` | {v['detail']} |")
        lines.append("")

    lines.append("### 60 天现金流节点（正常接单）")
    lines.append("| 天数 | 季节 | 现金(金) | 欠款(金) | 口粮存量 | 草料存量 |")
    lines.append("|---:|---|---:|---:|---:|---:|")
    for m in active["milestones"]:
        lines.append(
            f"| D{m['day']} | {m['season']} | {m['gold']} | {m['debt']} | {m['rations']} | {m['fodder']} |"
        )
    return "\n".join(lines)


def run_self_test(days: int, fmt: str) -> int:
    clean_cfg = build_clean_sample()
    buggy_cfg = build_buggy_sample()

    clean_arb = scan_arbitrage(clean_cfg)
    clean_active = simulate_cashflow(clean_cfg, days=days, with_income=True)
    clean_idle = simulate_cashflow(clean_cfg, days=days, with_income=False)

    buggy_arb = scan_arbitrage(buggy_cfg)
    buggy_codes = {v["code"] for v in buggy_arb["violations"]}
    expected = {"SAME_TOWN_FLIP_ARBITRAGE", "RECIPE_ARBITRAGE", "MERCENARY_STRIP_ARBITRAGE"}
    missing = expected - buggy_codes

    ok = (
        clean_arb["passed"]
        and (not buggy_arb["passed"])
        and len(missing) == 0
        and clean_idle["first_debt_or_bankrupt_day"] is not None
        and clean_active["starve_days"] == 0
    )

    payload = {
        "self_test_passed": ok,
        "missing_expected_codes": sorted(missing),
        "clean": {"arbitrage": clean_arb, "active_60d": clean_active, "idle_stress": clean_idle},
        "buggy": {"arbitrage": buggy_arb},
    }
    if fmt == "json":
        print(json.dumps(payload, ensure_ascii=False, indent=2))
    else:
        print("# economy_arbitrage_check.py 自测报告\n")
        print(f"- 自测总结果：**{'PASS' if ok else 'FAIL'}**")
        print(f"- 缺陷样例检出：{len(expected - missing)}/{len(expected)} 类套利漏洞\n")
        print(format_markdown("1. 合规经济基线（60 天模拟 + 零套利校验）", clean_arb, clean_active, clean_idle))
        print("")
        print(
            format_markdown(
                "2. 漏洞样例回归（预期抓出同地倒卖/合成印钞/雇人拆装）",
                buggy_arb,
                clean_active,
                clean_idle,
            )
        )
    return 0 if ok else 1


def main() -> int:
    parser = argparse.ArgumentParser(
        description="扫描商品/配方/折率/佣兵拆装无风险套利环，并模拟 60 天佣兵团现金流与补给曲线。"
    )
    parser.add_argument("--config", type=Path, help="待检查的经济配置 JSON 文件路径。")
    parser.add_argument("--days", type=int, default=60, help="现金流模拟天数（默认 60 天 = 1 年四季）。")
    parser.add_argument(
        "--self-test",
        action="store_true",
        help="运行内置合规基线与漏洞样例自测（无 --config 时默认执行）。",
    )
    parser.add_argument(
        "--format",
        choices=["markdown", "json"],
        default="markdown",
        help="输出格式（默认 markdown）。",
    )
    parser.add_argument("--out", type=Path, help="可选：将输出同步写入文件（UTF-8 无 BOM + LF）。")
    args = parser.parse_args()

    if args.self_test or args.config is None:
        return run_self_test(args.days, args.format)

    cfg = json.loads(args.config.read_text(encoding="utf-8"))
    arb = scan_arbitrage(cfg)
    active = simulate_cashflow(cfg, days=args.days, with_income=True)
    idle = simulate_cashflow(cfg, days=args.days, with_income=False)
    report = {"passed": arb["passed"], "arbitrage": arb, "active_simulation": active, "idle_stress": idle}
    text = (
        json.dumps(report, ensure_ascii=False, indent=2)
        if args.format == "json"
        else format_markdown(f"经济审计与 {args.days} 天现金流：{args.config.name}", arb, active, idle)
    )
    print(text)
    if args.out:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(text + "\n", encoding="utf-8", newline="\n")
    return 0 if arb["passed"] else 1


if __name__ == "__main__":
    sys.exit(main())
