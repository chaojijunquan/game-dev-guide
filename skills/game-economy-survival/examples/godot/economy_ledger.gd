# economy_ledger.gd —— 生存经济总账（防套利定价 / 三段耐久 / FIFO 腐坏 / 低现金赊账缓冲）
# 按 Godot 4.x 官方 API 编写，未在本地 Godot 编辑器实机运行，接入前请先在空场景验证。
class_name EconomyLedger
extends Node

signal ledger_updated(snapshot: Dictionary)
signal alert_changed(alerts: Dictionary)

const MAX_SELL_TO_BUY_RATIO: float = 0.90
const RELATION_PRICE_SLOPE: float = 0.001 # 1/1000，防止 1/400 高好感同地倒卖
const RECRUITED_STARTER_SELL_MULT: float = 0.10
const DEBT_DEFER_FLOOR: float = 100.0
const BUYBACK_MAX_ITEMS: int = 12
const ENCHANT_UPKEEP := { 1: 1.0, 2: 3.0, 3: 8.0 }
const SEASON_SPOILAGE := { "spring": 0.01, "summer": 0.02, "autumn": 0.01, "winter": 0.005 }

var gold: float = 1200.0
var debt_balance: float = 0.0
var ration_batches: Array[Dictionary] = [] # [{ "qty": float, "days_left": int, "perishable": bool }]
var buyback_queue: Array[Dictionary] = []  # [{ "item_id": String, "sold_price": float, "shop_price": float, "left_shop": bool }]

## 耐久三段折损曲线：100% 原价；90-99% 每少 1% 降 0.5%；90% 以下每少 21% 减半，最低 5%。
static func durability_value_mult(durability_pct: float) -> float:
	var d := clampf(durability_pct, 0.0, 100.0)
	if d >= 100.0:
		return 1.0
	if d >= 90.0:
		return 1.0 - (100.0 - d) * 0.005
	return maxf(0.05, 0.95 * pow(0.5, (90.0 - d) / 21.0))

## 库存平方根弹性 + 关系修正 + 卖价硬上限（<= 买价 90%），杜绝同地套利与 NaN 漏洞。
static func quote_prices(
	base_price: float,
	stock: int = 30,
	ref_stock: int = 30,
	relation: float = 0.0,
	durability_pct: float = 100.0,
	is_recruited_starter: bool = false
) -> Dictionary:
	if is_nan(base_price) or base_price <= 0.0:
		return { "valid": false, "buy": 0.0, "sell": 0.0, "error": "invalid_base_price" }
	var stock_mult := clampf(sqrt(float(maxi(ref_stock, 1)) / float(maxi(stock, 1))), 0.55, 1.90)
	var mid := base_price * stock_mult
	var rel_adj := clampf(relation, -100.0, 100.0) * RELATION_PRICE_SLOPE
	var buy_price := mid * maxf(0.20, 1.05 - rel_adj)
	var raw_sell := mid * (0.90 + rel_adj)
	var capped_sell := minf(raw_sell, buy_price * MAX_SELL_TO_BUY_RATIO)
	var dur_mult := durability_value_mult(durability_pct)
	var final_sell := capped_sell * dur_mult
	if is_recruited_starter:
		final_sell = minf(final_sell, base_price * RECRUITED_STARTER_SELL_MULT)
	return {
		"valid": true,
		"buy": snappedf(buy_price, 0.01),
		"sell": snappedf(final_sell, 0.01),
		"stock_mult": snappedf(stock_mult, 0.001),
	}

## 记录售出物品进回购队列（最多 12 件；未离店原价买回，离店后按商店售价）。
func record_sale_for_buyback(item_id: String, sold_price: float, shop_price: float) -> void:
	buyback_queue.append({
		"item_id": item_id,
		"sold_price": sold_price,
		"shop_price": shop_price,
		"left_shop": false,
	})
	while buyback_queue.size() > BUYBACK_MAX_ITEMS:
		buyback_queue.pop_front()

func mark_left_shop() -> void:
	for entry in buyback_queue:
		entry["left_shop"] = true

func get_buyback_price(index: int) -> float:
	if index < 0 or index >= buyback_queue.size():
		return -1.0
	var entry: Dictionary = buyback_queue[index]
	return float(entry["shop_price"] if bool(entry["left_shop"]) else entry["sold_price"])

## FIFO 先消耗最快过期的口粮批次，返回是否断粮。
func consume_rations_fifo(amount: float) -> bool:
	ration_batches.sort_custom(func(a: Dictionary, b: Dictionary) -> bool:
		return int(a.get("days_left", 999)) < int(b.get("days_left", 999))
	)
	var remain := amount
	var kept: Array[Dictionary] = []
	for batch in ration_batches:
		var qty := float(batch.get("qty", 0.0))
		if remain > 0.0 and qty > 0.0:
			var used := minf(qty, remain)
			qty -= used
			remain -= used
		if qty > 0.001:
			batch["qty"] = qty
			kept.append(batch)
	ration_batches = kept
	return remain > 0.001

## 按季节与仓储环境结算每日口粮腐坏（室内减半，冷库再减半；干粮不腐坏）。
func apply_daily_spoilage(season: String, indoor: bool = true, cold_cellar: bool = false) -> void:
	var rate := float(SEASON_SPOILAGE.get(season, 0.01))
	if indoor:
		rate *= 0.5
	if cold_cellar:
		rate *= 0.5
	var kept: Array[Dictionary] = []
	for batch in ration_batches:
		if not bool(batch.get("perishable", true)):
			kept.append(batch)
			continue
		var days_left := int(batch.get("days_left", 14)) - 1
		var qty := float(batch.get("qty", 0.0)) * (1.0 - rate)
		if days_left > 0 and qty > 0.001:
			batch["days_left"] = days_left
			batch["qty"] = qty
			kept.append(batch)
	ration_batches = kept

## 每日结算：仅主角免日薪，其余按等级 +10% 计薪；资金 <100 金自动赊账防软锁。
func settle_day(
	party: Array[Dictionary],
	facility_upkeep: float,
	enchant_tiers: Array[int],
	season: String = "spring",
	indoor: bool = true
) -> Dictionary:
	apply_daily_spoilage(season, indoor, false)
	var wages := 0.0
	var ration_need := 0.0
	for member in party:
		ration_need += float(member.get("daily_ration", 1.2))
		if bool(member.get("is_protagonist", false)):
			continue
		var lv := maxi(1, int(member.get("level", 1)))
		var base_wage := float(member.get("base_wage", 8.0))
		var tier_mult := float(member.get("tier_mult", 1.0))
		wages += base_wage * (1.0 + 0.10 * float(lv - 1)) * tier_mult

	var enchant_cost := 0.0
	for tier in enchant_tiers:
		enchant_cost += float(ENCHANT_UPKEEP.get(tier, 0.0))

	var total_cash_due := wages + facility_upkeep + enchant_cost
	var deferred := 0.0
	if gold < DEBT_DEFER_FLOOR:
		debt_balance += total_cash_due
		deferred = total_cash_due
	else:
		gold -= total_cash_due
		if gold < 0.0:
			debt_balance += -gold
			deferred = -gold
			gold = 0.0

	var repaid := 0.0
	if debt_balance > 0.0 and gold > DEBT_DEFER_FLOOR:
		repaid = minf(debt_balance, gold - DEBT_DEFER_FLOOR)
		gold -= repaid
		debt_balance -= repaid

	var starving := consume_rations_fifo(ration_need)
	var total_rations := 0.0
	for b in ration_batches:
		total_rations += float(b.get("qty", 0.0))

	var alerts := {
		"starving": starving,
		"low_rations": total_rations < ration_need * 1.5,
		"in_debt": debt_balance > 0.01,
	}
	var snapshot := {
		"gold": snappedf(gold, 0.01),
		"debt_balance": snappedf(debt_balance, 0.01),
		"wages": snappedf(wages, 0.01),
		"upkeep": snappedf(facility_upkeep + enchant_cost, 0.01),
		"deferred": snappedf(deferred, 0.01),
		"repaid": snappedf(repaid, 0.01),
		"rations_left": snappedf(total_rations, 0.01),
		"alerts": alerts,
	}
	ledger_updated.emit(snapshot)
	alert_changed.emit(alerts)
	return snapshot
