# TacticalUtilityAI - Godot 4 (GDScript 2.0) Reference Implementation
# Implements utility scoring, melee sprint/wait-or-push gates, ranged 3-personality disadvantage
# clearing, 5-level anti-air fallback, and BG3-style concurrent playback grouping (max 20).
# Note: Authored against Godot 4.x GDScript 2.0 API; verify in an empty scene upon integration.
class_name TacticalUtilityAI
extends RefCounted

const MAX_GROUP_SIZE: int = 20
const MAX_CONSECUTIVE_WAITS: int = 2
const MAX_STONES_PER_TURN: int = 3


static func score_attack_action(skill: Dictionary, target: Dictionary, ctx: Dictionary) -> float:
	if bool(skill.get("is_aoe", false)) and int(ctx.get("allies_hit", 0)) > 0:
		return -1e9

	var hit_chance: float = clampf(float(ctx.get("hit_chance", 0.5)), 0.0, 1.0)
	var expected_dmg: float = maxf(0.0, float(ctx.get("expected_damage", 0.0)))
	var bonus_val: float = float(ctx.get("extra_damage_bonus", 0.0))
	var stun_fail: float = clampf(float(ctx.get("stun_save_fail_rate", 0.0)), 0.0, 1.0)
	var debuff_fail: float = clampf(float(ctx.get("debuff_save_fail_rate", 0.0)), 0.0, 1.0)

	var score: float = hit_chance * (expected_dmg + bonus_val)
	score += 8.0 * hit_chance * stun_fail
	score += 4.0 * hit_chance * debuff_fail

	var hp: float = maxf(1.0, float(target.get("hp", 1.0)))
	var max_hp: float = maxf(hp, float(target.get("max_hp", hp)))
	if expected_dmg >= hp:
		score *= 1.9
	elif expected_dmg >= 0.6 * max_hp:
		score *= 1.25

	var missing_ratio: float = clampf(1.0 - hp / max_hp, 0.0, 1.0)
	score *= (1.0 + 0.5 * missing_ratio)

	if bool(target.get("is_caster", false)):
		score *= 1.25
	elif bool(target.get("is_ranged", false)):
		score *= 1.15

	if bool(ctx.get("taunted_by_target", false)) and int(ctx.get("distance", 99)) <= 6:
		score *= 3.0

	if bool(skill.get("is_aoe", false)):
		var extra_enemies: int = maxi(0, int(ctx.get("enemies_hit", 1)) - 1)
		score *= (1.0 + 0.6 * float(extra_enemies))

	return score


static func score_melee_tile(base_action_score: float, allies_adjacent: int, other_enemies: int, opp_attacks: int, steps: int) -> float:
	var flank_mult: float = 1.0 + 0.25 * float(mini(2, maxi(0, allies_adjacent)))
	return base_action_score * flank_mult - 6.0 * float(other_enemies) - 8.0 * float(opp_attacks) - 0.3 * float(steps)


static func should_sprint(actor: Dictionary, ctx: Dictionary) -> bool:
	var high_value: bool = (
		bool(ctx.get("can_cripple_or_kill", false))
		or bool(ctx.get("target_is_ranged_or_caster", false))
		or bool(ctx.get("can_flank", false))
		or bool(ctx.get("ally_already_engaged", false))
	)
	if not high_value:
		return false
	if int(ctx.get("other_enemies_at_dest", 0)) >= 2:
		return false
	var stamina_after: float = float(actor.get("stamina", 0.0)) - float(ctx.get("sprint_stamina_cost", 10.0))
	var min_floor: float = maxf(15.0, float(actor.get("max_stamina", 100.0)) * 0.20)
	return stamina_after >= min_floor


static func should_wait_instead_of_push(ctx: Dictionary) -> bool:
	return (
		bool(ctx.get("has_melee_capability", true))
		and bool(ctx.get("enemy_is_mostly_melee", false))
		and not bool(ctx.get("under_ranged_fire", false))
		and not bool(ctx.get("outnumbers_enemy", false))
		and not bool(ctx.get("already_engaged", false))
		and int(ctx.get("consecutive_waits", 0)) < MAX_CONSECUTIVE_WAITS
	)


## Ranged disadvantage clearing with 3 personalities: "bold" | "guarded" | "cautious".
static func choose_ranged_plan(actor: Dictionary, ctx: Dictionary) -> Dictionary:
	var personality: String = String(actor.get("ranged_personality", "guarded"))
	var current_ev: float = float(ctx.get("current_expected_damage", 0.0))
	var best_move_ev: float = float(ctx.get("best_move_expected_damage", 0.0))
	var has_disadv: bool = bool(ctx.get("has_disadvantage", false))
	var can_move_and_shoot: bool = bool(ctx.get("can_move_and_shoot", false))
	var melee_threats: int = int(ctx.get("enemy_melee_can_reach", 0))
	var frontline_covered: bool = bool(ctx.get("frontline_covered", false))

	var allowed_to_advance: bool = false
	match personality:
		"bold":
			allowed_to_advance = melee_threats < 2
		"guarded":
			allowed_to_advance = frontline_covered
		_:
			allowed_to_advance = false

	if allowed_to_advance and best_move_ev >= current_ev * 1.10 and current_ev > 0.0:
		if can_move_and_shoot:
			return {"action": "move_then_shoot", "reason": "前移消除劣势（期望伤害提升 ≥10%）"}
		return {"action": "shoot_then_reposition", "reason": "本回合 AP 不足先走后射，先开火再占优位"}
	if has_disadv and allowed_to_advance and not can_move_and_shoot:
		return {"action": "shoot_then_reposition", "reason": "先射击再用剩余 AP 逼近消除劣势"}
	return {"action": "hold_and_shoot", "reason": "原地安全输出"}


## 5-level anti-air / unreachable target fallback chain (zero idle turns).
static func resolve_anti_air_fallback(actor: Dictionary, ctx: Dictionary) -> Dictionary:
	if bool(ctx.get("has_reachable_ground_enemy", false)):
		return {"action": "attack_ground_enemy", "reason": "优先转火地面可达目标"}
	if bool(actor.get("has_backup_ranged_weapon", false)):
		return {"action": "swap_to_backup_ranged", "reason": "切换备用远程武器对空输出"}
	var stones_used: int = int(actor.get("stones_thrown_this_turn", 0))
	if int(ctx.get("nearest_air_distance", 99)) <= 4 and stones_used < MAX_STONES_PER_TURN and int(actor.get("ap", 0)) >= 4:
		return {"action": "throw_stone", "reason": "近战对空降级：投掷石块"}
	if bool(ctx.get("air_enemy_is_ranged_or_caster", false)) and bool(ctx.get("cover_tile_available", false)):
		return {"action": "retreat_to_cover", "reason": "躲入树下或墙边掩体规避空中远程"}
	return {"action": "brace_guard", "reason": "原地严阵以待（AC +1）"}


## BG3-style concurrent playback batching: max 20 contiguous same-faction non-boss non-player units.
static func build_concurrent_groups(initiative_units: Array) -> Array:
	var groups: Array = []
	var i: int = 0
	var n: int = initiative_units.size()
	while i < n:
		var u: Dictionary = initiative_units[i]
		if bool(u.get("incapacitated", false)):
			i += 1
			continue
		if bool(u.get("is_player", false)) or bool(u.get("is_boss", false)):
			groups.append([u])
			i += 1
			continue
		var faction: String = String(u.get("faction", "enemy"))
		var batch: Array = [u]
		var j: int = i + 1
		while j < n and batch.size() < MAX_GROUP_SIZE:
			var nxt: Dictionary = initiative_units[j]
			if bool(nxt.get("incapacitated", false)):
				j += 1
				continue
			if bool(nxt.get("is_player", false)) or bool(nxt.get("is_boss", false)):
				break
			if String(nxt.get("faction", "")) != faction:
				break
			batch.append(nxt)
			j += 1
		groups.append(batch)
		i = j
	return groups
