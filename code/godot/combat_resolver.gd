# CombatResolver - Godot 4 (GDScript 2.0) Reference Implementation
# Implements orthogonal AC + 3-layer armor + penetration/shred + itemized physical/magic split
# + double-confirm crits + balanced dice + bonus compression.
# Note: Authored against Godot 4.x GDScript 2.0 API; verify in an empty scene upon integration.
class_name CombatResolver
extends RefCounted

const ELEMENTAL_RESIST_CAP: float = 0.75
const MAGIC_RESIST_CAP: float = 0.50
const ARMOR_REDUCTION_RATE: float = 0.10


class BalancedDiceTracker:
	var attack_streak: int = 0
	var save_streak: int = 0
	var enabled: bool = true

	func get_attack_mod() -> int:
		return -attack_streak if enabled else 0

	func record_attack(hit: bool) -> void:
		if not enabled:
			return
		if hit:
			attack_streak = (attack_streak + 1) if attack_streak > 0 else 1
		else:
			attack_streak = (attack_streak - 1) if attack_streak < 0 else -1


## Attribute modifier per 5.5E baseline: floor((score - 10) / 2).
static func attr_modifier(score: int) -> int:
	return int(floor(float(score - 10) / 2.0))


## Small-source stacking without total cap: non-attribute bonuses > 2 clamp to 2,
## converting excess into stamina/MP discount (capped at 50% of base cost).
static func compress_damage_bonuses(raw_bonuses: Array, base_resource_cost: int) -> Dictionary:
	var effective_bonus: int = 0
	var excess_total: int = 0
	for b in raw_bonuses:
		var v: int = int(b)
		if v > 2:
			effective_bonus += 2
			excess_total += (v - 2)
		else:
			effective_bonus += v
	var discount: int = 0
	if excess_total >= 4:
		discount = 2
	elif excess_total >= 1:
		discount = 1
	discount = mini(discount, int(floor(float(base_resource_cost) * 0.5)))
	return {
		"effective_bonus": effective_bonus,
		"resource_discount": discount,
		"excess_converted": excess_total,
	}


## Orthogonal 3-layer (+ outer) armor, penetration, shred & independent magic/elemental math.
static func compute_damage_breakdown(params: Dictionary) -> Dictionary:
	var raw_phys: float = maxf(0.0, float(params.get("raw_physical", 0.0)))
	var pen_rate: float = clampf(float(params.get("penetration_rate", 0.0)), 0.0, 0.95)
	var shred_rate: float = maxf(0.0, float(params.get("shred_rate", 0.0)))
	var wear_mult: float = float(params.get("global_wear_mult", 1.0))

	var outer_armor: float = maxf(0.0, float(params.get("outer_armor", 0.0)))
	var shield_armor: float = maxf(0.0, float(params.get("shield_armor", 0.0)))
	var raising_shield: bool = bool(params.get("raising_shield", false))
	var part_armor: float = maxf(0.0, float(params.get("part_armor", 0.0)))
	var skin_armor: float = maxf(0.0, float(params.get("skin_armor", 0.0)))
	var heavy_mastery: float = maxf(0.0, float(params.get("heavy_mastery_bonus", 0.0)))
	var flat_skin_red: float = maxf(0.0, float(params.get("flat_skin_reduction", 0.0)))

	var effective_shield: float = shield_armor * (2.0 if raising_shield else 1.0)
	var effective_armor: float = outer_armor + effective_shield + part_armor + skin_armor

	# Heavy armor mastery applies ONLY to non-penetrating portion so maces/hammers counter heavy armor.
	var phys_reduction: float = effective_armor * ARMOR_REDUCTION_RATE + heavy_mastery
	var pen_part: float = raw_phys * pen_rate
	var blocked_part: float = maxf(0.0, raw_phys * (1.0 - pen_rate) - phys_reduction)
	var phys_final: float = maxf(0.0, pen_part + blocked_part - flat_skin_red)

	# Armor wear deducted strictly in order: outer -> shield -> part_armor -> skin_armor.
	var wear_remaining: float = raw_phys * shred_rate * wear_mult
	var wear_outer: float = minf(outer_armor, wear_remaining)
	wear_remaining -= wear_outer
	var wear_shield: float = minf(shield_armor, wear_remaining)
	wear_remaining -= wear_shield
	var wear_part: float = minf(part_armor, wear_remaining)
	wear_remaining -= wear_part
	var wear_skin: float = minf(skin_armor, wear_remaining)

	# Magic / elemental damage bypasses physical armor and uses multiplicative capped resistance.
	var raw_elem: float = maxf(0.0, float(params.get("raw_elemental", 0.0)))
	var elem_res: float = clampf(float(params.get("elemental_resist", 0.0)), 0.0, ELEMENTAL_RESIST_CAP)
	var magic_res: float = clampf(float(params.get("magic_resist", 0.0)), 0.0, MAGIC_RESIST_CAP)
	var combined_magic_mitigation: float = 1.0 - (1.0 - elem_res) * (1.0 - magic_res)
	var elem_final: float = maxf(0.0, raw_elem * (1.0 - combined_magic_mitigation))

	var total_final: float = phys_final + elem_final
	var absorbed_ratio: float = (1.0 - phys_final / raw_phys) if raw_phys > 0.0 else 0.0

	return {
		"effective_armor": effective_armor,
		"physical_final": phys_final,
		"elemental_final": elem_final,
		"total_final": total_final,
		"physical_absorbed_ratio": absorbed_ratio,
		"armor_wear": {
			"outer": wear_outer,
			"shield": wear_shield,
			"part": wear_part,
			"skin": wear_skin,
			"total": wear_outer + wear_shield + wear_part + wear_skin,
		},
		"log_line": "物理 %.1f + 元素 %.1f = 总伤 %.1f（破甲 %.1f）" % [
			phys_final, elem_final, total_final, wear_outer + wear_shield + wear_part + wear_skin
		],
	}


## Full attack roll with advantage/disadvantage cancellation, balanced dice, and double-confirm crit.
static func resolve_attack(rng: DualStreamRng, tracker: BalancedDiceTracker, atk: Dictionary) -> Dictionary:
	var adv: int = int(atk.get("advantage_sources", 0))
	var disadv: int = int(atk.get("disadvantage_sources", 0))
	var roll_mode: int = 0
	if adv > 0 and disadv == 0:
		roll_mode = 1
	elif disadv > 0 and adv == 0:
		roll_mode = -1

	var r1: int = rng.rule_roll_die(20)
	var d20: int = r1
	if roll_mode != 0:
		var r2: int = rng.rule_roll_die(20)
		d20 = maxi(r1, r2) if roll_mode > 0 else mini(r1, r2)

	var bal_mod: int = tracker.get_attack_mod() if tracker != null else 0
	var adjusted_d20: int = clampi(d20 + bal_mod, 1, 20)
	var attack_bonus: int = int(atk.get("attack_bonus", 0))
	var target_ac: int = int(atk.get("target_ac", 10))
	var crit_min: int = int(atk.get("crit_threshold", 20))

	if adjusted_d20 == 1:
		if tracker != null:
			tracker.record_attack(false)
		return {"hit": false, "crit": false, "d20": adjusted_d20, "damage": {}}

	var is_hit: bool = (adjusted_d20 >= crit_min) or ((adjusted_d20 + attack_bonus) >= target_ac)
	if tracker != null:
		tracker.record_attack(is_hit)
	if not is_hit:
		return {"hit": false, "crit": false, "d20": adjusted_d20, "damage": {}}

	var is_crit: bool = false
	if adjusted_d20 >= crit_min:
		var confirm_roll: int = rng.rule_roll_die(20)
		is_crit = (confirm_roll + attack_bonus) >= target_ac

	var dmg_params: Dictionary = atk.get("damage_params", {}).duplicate()
	if is_crit:
		dmg_params["raw_physical"] = float(dmg_params.get("raw_physical", 0.0)) * 1.5
		dmg_params["raw_elemental"] = float(dmg_params.get("raw_elemental", 0.0)) * 1.5

	var dmg := compute_damage_breakdown(dmg_params)
	var hit_part: String = "head" if is_crit else String(atk.get("default_part", "chest"))
	return {
		"hit": true,
		"crit": is_crit,
		"d20": adjusted_d20,
		"hit_part": hit_part,
		"damage": dmg,
	}
