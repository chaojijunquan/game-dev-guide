# ActionRiskGate - Godot 4 (GDScript 2.0) Reference Implementation
# Follows the "risk & cost over hard ban" principle (can_do + risk_of two-layer gate).
# Note: Authored against Godot 4.x GDScript 2.0 API; verify in an empty scene upon integration.
class_name ActionRiskGate
extends RefCounted

enum GateCategory { OK, RULE_LIMIT, PHYSICAL_LIMIT, PRODUCER_LOCK }

class GateResult:
	var allowed: bool = true
	var category: int = GateCategory.OK
	var hard_reason: String = ""

class RiskAssessment:
	var has_risk: bool = false
	var risk_prob: float = 0.0
	var requires_confirm: bool = false
	var costs: Dictionary = {}
	var threat_sources: PackedStringArray = PackedStringArray()
	var ui_hint: String = ""


## Layer 1: Only enforces the 3 legitimate hard limits (rule, physical, producer lock).
static func can_do(actor: Dictionary, action_id: String, ctx: Dictionary) -> GateResult:
	var res := GateResult.new()
	var ap_cost: int = int(ctx.get("ap_cost", 0))
	if int(actor.get("ap", 0)) < ap_cost:
		res.allowed = false
		res.category = GateCategory.RULE_LIMIT
		res.hard_reason = "行动点不足（需要 %d AP）" % ap_cost
		return res
	if bool(ctx.get("target_immune_creature_type", false)):
		res.allowed = false
		res.category = GateCategory.RULE_LIMIT
		res.hard_reason = "目标生物类型不受该效果影响"
		return res
	if bool(ctx.get("blocked_by_solid_wall", false)):
		res.allowed = false
		res.category = GateCategory.PHYSICAL_LIMIT
		res.hard_reason = "被实心障碍完全阻挡，物理上无法触及"
		return res
	if bool(ctx.get("producer_hard_lock", false)):
		res.allowed = false
		res.category = GateCategory.PRODUCER_LOCK
		res.hard_reason = String(ctx.get("producer_lock_reason", "制作人定案硬限制"))
		return res
	return res


## Layer 2: Converts soft restrictions into explicit probability, resource cost, and UI copy.
static func risk_of(_actor: Dictionary, action_id: String, ctx: Dictionary) -> RiskAssessment:
	var risk := RiskAssessment.new()
	var nearby_enemies: Array = ctx.get("nearby_enemies", [])
	var enemy_count: int = nearby_enemies.size()

	match action_id:
		"camp":
			if enemy_count > 0:
				risk.has_risk = true
				risk.risk_prob = 0.25
				risk.requires_confirm = true
				for e in nearby_enemies:
					risk.threat_sources.append(String(e))
				risk.ui_hint = "警戒圈内有敌军（%s）：可强行扎营，但夜袭几率 +25%%" % "、".join(risk.threat_sources)
		"short_rest", "long_rest":
			var is_long: bool = (action_id == "long_rest")
			var base_prob: float = 0.0
			if enemy_count > 0:
				base_prob = minf(0.75, 0.30 + 0.10 * float(enemy_count))
				if is_long:
					base_prob = minf(0.95, base_prob * 1.6)
				for e in nearby_enemies:
					risk.threat_sources.append(String(e))
			elif is_long and bool(ctx.get("in_dungeon", false)) and not bool(ctx.get("is_safe_zone", false)):
				base_prob = 0.45
				risk.threat_sources.append("地城游荡怪")
			if base_prob > 0.0:
				risk.has_risk = true
				risk.risk_prob = base_prob
				risk.requires_confirm = true
				risk.ui_hint = "可以休息，但被发现/遇敌几率 %.0f%%（来源：%s）" % [base_prob * 100.0, "、".join(risk.threat_sources)]
		"march":
			var deficit_hours: int = int(ctx.get("rest_deficit_hours", 0))
			var has_forage: bool = bool(ctx.get("has_forage", true))
			var hints: PackedStringArray = PackedStringArray()
			if deficit_hours > 0:
				var morale_loss: int = maxi(4, deficit_hours * 2)
				risk.has_risk = true
				risk.requires_confirm = true
				risk.costs["morale"] = -morale_loss
				hints.append("未休整足够（缺 %d 小时）：士气 -%d" % [deficit_hours, morale_loss])
			if not has_forage:
				risk.has_risk = true
				risk.costs["move_speed_mult"] = 0.65
				hints.append("缺少草料：车队减速，骑手需下马牵行")
			risk.ui_hint = "；".join(hints)
		"aoe_cast":
			var allies_in_area: Array = ctx.get("allies_in_area", [])
			if allies_in_area.size() > 0:
				risk.has_risk = true
				risk.requires_confirm = true
				for a in allies_in_area:
					risk.threat_sources.append(String(a))
				risk.ui_hint = "范围内包含友军（%s），再次点击确认施放" % "、".join(risk.threat_sources)
		"attack_ally":
			risk.has_risk = true
			risk.requires_confirm = true
			risk.costs["honor"] = -10
			risk.costs["affinity"] = -20
			risk.ui_hint = "允许攻击友军，但会导致荣誉 -10、好感 -20"

	return risk


static func evaluate(actor: Dictionary, action_id: String, ctx: Dictionary) -> Dictionary:
	var gate := can_do(actor, action_id, ctx)
	var risk := risk_of(actor, action_id, ctx) if gate.allowed else RiskAssessment.new()
	return {
		"allowed": gate.allowed,
		"category": gate.category,
		"hard_reason": gate.hard_reason,
		"has_risk": risk.has_risk,
		"risk_prob": risk.risk_prob,
		"requires_confirm": risk.requires_confirm,
		"costs": risk.costs,
		"threat_sources": risk.threat_sources,
		"ui_hint": risk.ui_hint,
	}
