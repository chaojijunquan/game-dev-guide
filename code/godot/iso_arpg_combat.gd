# IsoArpgCombat - Godot 4 (GDScript 2.0) Reference Implementation
# Isometric Soulslike ARPG ("No Rest for the Wicked" style) 60fps combat state machine:
# - Tri-resource loop: Stamina (100, 36f delay -> 45/s), Focus (100, +35 on parry), Poise (60, 90f stagger x1.3 dmg, 240f regen)
# - 3-tier Encumbrance Dodge: light (16f), medium (26f), heavy (36f + f4..f12 shoulder barge 14 poise)
# - Light/Medium/Heavy weapon frame commitment (chainFrom / cancelFrom / hyperArmor / chargeAt..chargeMax / Rune Skills)
# - Block / Parry (5f weapon / 10f shield, parryWhiff >= 18f) / Unblockable red attacks
# - 7-channel 2D pixel hit-feel guardrails (<= 18f/60f hitstop budget, 1-2f target flash, post-hitstop knockback, <= 3px 2D shake, 10-12f buffer)
# Note: Authored against Godot 4.x GDScript 2.0 API; verify in an empty scene upon integration.
class_name IsoArpgCombat
extends RefCounted

enum State {
	IDLE,
	ATTACK,
	CHARGE_HOLD,
	DODGE,
	PARRY_WINDOW,
	BLOCK_HOLD,
	PARRY_WHIFF,
	GUARD_BROKEN,
	STAGGERED,
}

const FPS: float = 60.0
const FRAME_DT: float = 1.0 / 60.0

# Tri-resource constants
const MAX_STAMINA: float = 100.0
const STAMINA_REGEN_PER_SEC: float = 45.0
const STAMINA_REGEN_DELAY_FRAMES: int = 36
const STAMINA_EXHAUST_DELAY_FRAMES: int = 72
const MAX_FOCUS: float = 100.0
const PARRY_FOCUS_GAIN: float = 35.0
const MAX_POISE: float = 60.0
const POISE_STAGGER_FRAMES: int = 90
const POISE_STAGGER_DMG_MULT: float = 1.3
const POISE_REGEN_DELAY_FRAMES: int = 240
const POISE_REGEN_PER_SEC: float = 30.0
const GUARD_BREAK_STAGGER_FRAMES: int = 50

# 7-channel 2D pixel hit-feel guardrails
const HITSTOP_BUDGET_FRAMES_PER_SEC: int = 18
const MAX_SHAKE_PX: int = 3

var weight_class: String = "medium"   # "light" | "medium" | "heavy"
var state: int = State.IDLE
var state_frame: int = 0
var current_move: Dictionary = {}
var combo_step: int = 0
var charge_frames: int = 0
var charge_held: bool = false
var block_held: bool = false

# Tri-resources
var stamina: float = MAX_STAMINA
var stamina_delay_frames: int = 0
var exhausted: bool = false
var focus: float = 0.0
var poise: float = MAX_POISE
var frames_since_poise_hit: int = POISE_REGEN_DELAY_FRAMES
var stagger_frames_left: int = 0

# Real-time decoupled input buffer, hitstop budget & 2D trauma
var _frame_accum: float = 0.0
var _real_clock: float = 0.0
var _input_queue: Array = []          # [{action: String, remain_frames: float}]
var hitstop_remain_frames: int = 0
var _hitstop_history: Array = []      # [{time: float, frames: int}]
var _pending_knockback_px: float = 0.0
var trauma: float = 0.0


func _init(p_weight_class: String = "medium") -> void:
	set_weight_class(p_weight_class)


func set_weight_class(p_weight_class: String) -> void:
	if p_weight_class in ["light", "medium", "heavy"]:
		weight_class = p_weight_class


static func dodge_profile(wclass: String) -> Dictionary:
	match wclass:
		"light":
			return {"total": 16, "i_start": 2, "i_end": 11, "stamina": 14.0, "act_from": 12, "barge_start": 0, "barge_end": 0, "barge_poise": 0.0}
		"heavy":
			return {"total": 36, "i_start": 4, "i_end": 13, "stamina": 28.0, "act_from": 30, "barge_start": 4, "barge_end": 12, "barge_poise": 14.0}
		_:
			return {"total": 26, "i_start": 3, "i_end": 14, "stamina": 20.0, "act_from": 20, "barge_start": 0, "barge_end": 0, "barge_poise": 0.0}


static func defense_profile(wclass: String) -> Dictionary:
	match wclass:
		"light":
			return {"mitigation": 0.60, "stam_coeff": 1.6, "parry_window": 5, "parry_whiff": 22}
		"heavy":
			return {"mitigation": 0.70, "stam_coeff": 1.3, "parry_window": 5, "parry_whiff": 30}
		_:
			return {"mitigation": 0.90, "stam_coeff": 0.9, "parry_window": 10, "parry_whiff": 18}


static func weapon_moves(wclass: String) -> Dictionary:
	match wclass:
		"light":
			return {
				"focus_on_hit": 6.0,
				"buffer_frames": 10,
				"combo": [
					{"name": "dagger_l1", "startup": 8, "active": 3, "recovery": 11, "chain_from": 14, "cancel_from": 16, "stamina": 8.0, "damage": 9.0, "poise": 4.0, "hitstop": 2, "knockback": 2.0, "trauma": 0.10, "hyper_armor": false},
					{"name": "dagger_l2", "startup": 7, "active": 3, "recovery": 11, "chain_from": 13, "cancel_from": 15, "stamina": 8.0, "damage": 9.0, "poise": 4.0, "hitstop": 2, "knockback": 2.0, "trauma": 0.10, "hyper_armor": false},
					{"name": "dagger_l3", "startup": 7, "active": 5, "recovery": 13, "chain_from": 15, "cancel_from": 18, "stamina": 10.0, "damage": 14.0, "poise": 6.0, "hitstop": 4, "knockback": 3.0, "trauma": 0.15, "hyper_armor": false},
					{"name": "dagger_l4", "startup": 11, "active": 4, "recovery": 22, "chain_from": 999, "cancel_from": 27, "stamina": 12.0, "damage": 16.0, "poise": 10.0, "hitstop": 4, "knockback": 5.0, "trauma": 0.22, "hyper_armor": false},
				],
				"charged": {"name": "dagger_thrust", "charge_at": 6, "charge_max": 36, "startup": 6, "active": 5, "recovery": 24, "cancel_from": 25, "stamina": 22.0, "damage_min": 26.0, "damage_max": 40.0, "poise_min": 18.0, "poise_max": 28.0, "hitstop_min": 5, "hitstop_max": 7, "knockback": 6.0, "trauma": 0.30, "hyper_armor": false},
				"rune": {"name": "rune_shadow_strike", "startup": 10, "active": 12, "recovery": 20, "cancel_from": 32, "focus_cost": 40.0, "damage": 44.0, "poise": 28.0, "hitstop": 6, "knockback": 8.0, "trauma": 0.40, "hyper_armor": false},
			}
		"heavy":
			return {
				"focus_on_hit": 15.0,
				"buffer_frames": 12,
				"combo": [
					{"name": "hammer_h1", "startup": 20, "active": 6, "recovery": 27, "chain_from": 34, "cancel_from": 42, "stamina": 22.0, "damage": 30.0, "poise": 25.0, "hitstop": 6, "knockback": 14.0, "trauma": 0.50, "hyper_armor": true, "hyper_armor_from": 12},
					{"name": "hammer_h2", "startup": 22, "active": 6, "recovery": 31, "chain_from": 999, "cancel_from": 46, "stamina": 24.0, "damage": 34.0, "poise": 28.0, "hitstop": 6, "knockback": 16.0, "trauma": 0.55, "hyper_armor": true, "hyper_armor_from": 12},
				],
				"charged": {"name": "hammer_slam", "charge_at": 10, "charge_max": 50, "startup": 14, "active": 6, "recovery": 36, "cancel_from": 44, "stamina": 34.0, "damage_min": 55.0, "damage_max": 80.0, "poise_min": 50.0, "poise_max": 70.0, "hitstop_min": 8, "hitstop_max": 10, "knockback": 20.0, "trauma": 0.70, "hyper_armor": true, "hyper_armor_from": 8},
				"rune": {"name": "rune_ground_shatter", "startup": 18, "active": 8, "recovery": 34, "cancel_from": 48, "focus_cost": 60.0, "damage": 70.0, "poise": 60.0, "hitstop": 10, "knockback": 22.0, "trauma": 0.75, "hyper_armor": true, "hyper_armor_from": 10},
			}
		_:
			return {
				"focus_on_hit": 9.0,
				"buffer_frames": 10,
				"combo": [
					{"name": "sword_m1", "startup": 11, "active": 4, "recovery": 15, "chain_from": 18, "cancel_from": 22, "stamina": 12.0, "damage": 14.0, "poise": 8.0, "hitstop": 3, "knockback": 6.0, "trauma": 0.25, "hyper_armor": false},
					{"name": "sword_m2", "startup": 10, "active": 4, "recovery": 15, "chain_from": 17, "cancel_from": 21, "stamina": 12.0, "damage": 14.0, "poise": 8.0, "hitstop": 3, "knockback": 6.0, "trauma": 0.25, "hyper_armor": false},
					{"name": "sword_m3", "startup": 14, "active": 5, "recovery": 21, "chain_from": 999, "cancel_from": 31, "stamina": 14.0, "damage": 18.0, "poise": 12.0, "hitstop": 4, "knockback": 9.0, "trauma": 0.30, "hyper_armor": false},
				],
				"charged": {"name": "sword_cleave", "charge_at": 8, "charge_max": 40, "startup": 10, "active": 5, "recovery": 26, "cancel_from": 31, "stamina": 26.0, "damage_min": 30.0, "damage_max": 46.0, "poise_min": 25.0, "poise_max": 40.0, "hitstop_min": 6, "hitstop_max": 8, "knockback": 11.0, "trauma": 0.45, "hyper_armor": false},
				"rune": {"name": "rune_shield_bash", "startup": 12, "active": 14, "recovery": 24, "cancel_from": 38, "focus_cost": 50.0, "damage": 24.0, "poise": 45.0, "hitstop": 6, "knockback": 14.0, "trauma": 0.45, "hyper_armor": true, "hyper_armor_from": 8},
			}


## Real-time 10-12f input buffer (never frozen by hitstop).
func queue_input(action_name: String) -> void:
	var buf_f: float = float(weapon_moves(weight_class)["buffer_frames"])
	_input_queue.append({"action": action_name, "remain_frames": buf_f})


func set_charge_held(held: bool) -> void:
	charge_held = held


func set_block_held(held: bool) -> void:
	var was_held: bool = block_held
	block_held = held
	if held and not was_held:
		queue_input("parry_or_block")


func is_invulnerable() -> bool:
	if state != State.DODGE:
		return false
	var d := dodge_profile(weight_class)
	return state_frame >= int(d["i_start"]) and state_frame <= int(d["i_end"])


func is_shoulder_barge_active() -> bool:
	if state != State.DODGE or weight_class != "heavy":
		return false
	var d := dodge_profile(weight_class)
	return state_frame >= int(d["barge_start"]) and state_frame <= int(d["barge_end"])


func is_parry_active() -> bool:
	if state != State.PARRY_WINDOW:
		return false
	return state_frame >= 1 and state_frame <= int(defense_profile(weight_class)["parry_window"])


func has_hyper_armor() -> bool:
	if state != State.ATTACK or not bool(current_move.get("hyper_armor", false)):
		return false
	var from_f: int = int(current_move.get("hyper_armor_from", 12))
	var end_f: int = int(current_move.get("startup", 10)) + int(current_move.get("active", 4))
	return state_frame >= from_f and state_frame <= end_f


## Rolling 1s (60f) hitstop budget <= 18f (0.30s).
func trigger_hitstop(requested_frames: int, knockback_px: float = 0.0, trauma_add: float = 0.0) -> int:
	trauma = minf(1.0, trauma + maxf(0.0, trauma_add))
	if requested_frames <= 0:
		return 0
	_prune_hitstop_history()
	var used: int = 0
	for h in _hitstop_history:
		used += int(h["frames"])
	var granted: int = mini(requested_frames, maxi(0, HITSTOP_BUDGET_FRAMES_PER_SEC - used))
	if granted <= 0:
		return 0
	hitstop_remain_frames = maxi(hitstop_remain_frames, granted)
	_hitstop_history.append({"time": _real_clock, "frames": granted})
	_pending_knockback_px = maxf(_pending_knockback_px, knockback_px)
	return granted


## Integer-aligned <= 3px 2D translation-only shake (zero pixel rotation).
func sample_2d_shake_px(noise_x: float, noise_y: float) -> Vector2i:
	var amp: float = trauma * trauma * float(MAX_SHAKE_PX)
	return Vector2i(
		clampi(int(round(noise_x * amp)), -MAX_SHAKE_PX, MAX_SHAKE_PX),
		clampi(int(round(noise_y * amp)), -MAX_SHAKE_PX, MAX_SHAKE_PX)
	)


## Advance 60fps combat logic with real-time unscaled_dt.
func step(unscaled_dt: float) -> Dictionary:
	_real_clock += unscaled_dt
	trauma = maxf(0.0, trauma - 1.4 * unscaled_dt)
	var events: Dictionary = {
		"knockback_release_px": 0.0,
		"move_started": "",
		"active_hit_frame": false,
		"shoulder_barge_poise": 0.0,
		"hit_flash_frames": 0,
	}

	# 1. Tick real-time input buffer (NEVER frozen by hitstop)
	var dt_frames: float = unscaled_dt * FPS
	var kept: Array = []
	for item in _input_queue:
		item["remain_frames"] = float(item["remain_frames"]) - dt_frames
		if float(item["remain_frames"]) > 0.0:
			kept.append(item)
	_input_queue = kept

	# 2. Fixed 60fps stepping
	_frame_accum += unscaled_dt
	while _frame_accum >= FRAME_DT - 1e-9:
		_frame_accum -= FRAME_DT
		if hitstop_remain_frames > 0:
			hitstop_remain_frames -= 1
			if hitstop_remain_frames == 0 and _pending_knockback_px > 0.0:
				events["knockback_release_px"] = _pending_knockback_px
				_pending_knockback_px = 0.0
			continue
		_advance_one_frame(events)

	return events


func _spend_stamina(amount: float) -> void:
	stamina = maxf(0.0, stamina - amount)
	if stamina <= 0.0:
		exhausted = true
		stamina_delay_frames = STAMINA_EXHAUST_DELAY_FRAMES
	else:
		stamina_delay_frames = maxi(stamina_delay_frames, STAMINA_REGEN_DELAY_FRAMES)


func _tick_resources() -> void:
	# Stamina pauses recovery during ATTACK / CHARGE_HOLD / DODGE / PARRY_WINDOW / BLOCK_HOLD
	var busy: bool = state in [State.ATTACK, State.CHARGE_HOLD, State.DODGE, State.PARRY_WINDOW, State.BLOCK_HOLD]
	if not busy:
		if stamina_delay_frames > 0:
			stamina_delay_frames -= 1
		else:
			exhausted = false
			stamina = minf(MAX_STAMINA, stamina + STAMINA_REGEN_PER_SEC * FRAME_DT)

	# Poise recovers after 240f without taking poise damage
	frames_since_poise_hit += 1
	if frames_since_poise_hit >= POISE_REGEN_DELAY_FRAMES and state != State.STAGGERED:
		poise = minf(MAX_POISE, poise + POISE_REGEN_PER_SEC * FRAME_DT)


func _advance_one_frame(events: Dictionary) -> void:
	_tick_resources()

	match state:
		State.IDLE:
			combo_step = 0
			_try_consume_input(events, true, true)
		State.CHARGE_HOLD:
			charge_frames += 1
			var ch: Dictionary = weapon_moves(weight_class)["charged"]
			if not charge_held or charge_frames >= int(ch["charge_max"]):
				_release_charged_attack(events)
		State.ATTACK:
			state_frame += 1
			var s_f: int = int(current_move["startup"])
			var a_f: int = int(current_move["active"])
			var total_f: int = s_f + a_f + int(current_move["recovery"])
			if state_frame > s_f and state_frame <= s_f + a_f:
				events["active_hit_frame"] = true
			var can_chain: bool = state_frame >= int(current_move.get("chain_from", 999))
			var can_cancel: bool = state_frame >= int(current_move.get("cancel_from", 999))
			if (can_chain or can_cancel) and _try_consume_input(events, can_chain, can_cancel):
				return
			if state_frame >= total_f:
				state = State.IDLE
				state_frame = 0
				current_move = {}
				combo_step = 0
				_try_consume_input(events, true, true)
		State.DODGE:
			state_frame += 1
			var d := dodge_profile(weight_class)
			if is_shoulder_barge_active():
				events["shoulder_barge_poise"] = float(d["barge_poise"])
			if state_frame >= int(d["act_from"]) and _try_consume_input(events, true, true):
				return
			if state_frame >= int(d["total"]):
				state = State.IDLE
				state_frame = 0
		State.PARRY_WINDOW:
			state_frame += 1
			var def := defense_profile(weight_class)
			if state_frame >= int(def["parry_window"]):
				if block_held:
					state = State.BLOCK_HOLD
					state_frame = 0
				else:
					state = State.PARRY_WHIFF
					state_frame = 0
		State.BLOCK_HOLD:
			state_frame += 1
			if not block_held:
				state = State.IDLE
				state_frame = 0
		State.PARRY_WHIFF:
			state_frame += 1
			if state_frame >= int(defense_profile(weight_class)["parry_whiff"]):
				state = State.IDLE
				state_frame = 0
		State.GUARD_BROKEN, State.STAGGERED:
			stagger_frames_left -= 1
			if stagger_frames_left <= 0:
				state = State.IDLE
				state_frame = 0
				if poise <= 0.0:
					poise = MAX_POISE


func _try_consume_input(events: Dictionary, allow_attack: bool, allow_defense_or_dodge: bool) -> bool:
	if _input_queue.is_empty():
		return false
	var cmd: Dictionary = _input_queue[0]
	var act: String = String(cmd["action"])

	if act == "dodge" and allow_defense_or_dodge:
		var d := dodge_profile(weight_class)
		if exhausted or stamina < float(d["stamina"]):
			return false
		_input_queue.pop_front()
		_spend_stamina(float(d["stamina"]))
		state = State.DODGE
		state_frame = 0
		current_move = {}
		combo_step = 0
		events["move_started"] = "dodge_" + weight_class
		return true

	if act == "parry_or_block" and allow_defense_or_dodge:
		_input_queue.pop_front()
		state = State.PARRY_WINDOW
		state_frame = 0
		current_move = {}
		combo_step = 0
		events["move_started"] = "parry"
		return true

	if act == "rune" and allow_attack:
		var rune: Dictionary = weapon_moves(weight_class)["rune"]
		if focus < float(rune["focus_cost"]):
			return false
		_input_queue.pop_front()
		focus = maxf(0.0, focus - float(rune["focus_cost"]))
		current_move = rune.duplicate()
		state = State.ATTACK
		state_frame = 0
		combo_step = 0
		events["move_started"] = String(rune["name"])
		return true

	if act == "charge_attack" and allow_attack:
		var ch: Dictionary = weapon_moves(weight_class)["charged"]
		if exhausted or stamina < float(ch["stamina"]):
			return false
		_input_queue.pop_front()
		charge_frames = 0
		charge_held = true
		state = State.CHARGE_HOLD
		state_frame = 0
		events["move_started"] = "charge_hold"
		return true

	if act == "attack" and allow_attack:
		var combo: Array = weapon_moves(weight_class)["combo"]
		var idx: int = mini(combo_step, combo.size() - 1)
		var move: Dictionary = combo[idx]
		if exhausted or stamina < float(move["stamina"]):
			return false
		_input_queue.pop_front()
		_spend_stamina(float(move["stamina"]))
		current_move = move.duplicate()
		state = State.ATTACK
		state_frame = 0
		combo_step = (idx + 1) % combo.size()
		events["move_started"] = String(move["name"])
		return true

	return false


func _release_charged_attack(events: Dictionary) -> void:
	var ch: Dictionary = weapon_moves(weight_class)["charged"]
	var min_c: float = float(ch["charge_at"])
	var max_c: float = float(ch["charge_max"])
	var ratio: float = clampf((float(charge_frames) - min_c) / maxf(1.0, max_c - min_c), 0.0, 1.0)
	_spend_stamina(float(ch["stamina"]))
	current_move = {
		"name": String(ch["name"]),
		"startup": int(ch["startup"]),
		"active": int(ch["active"]),
		"recovery": int(ch["recovery"]),
		"chain_from": 999,
		"cancel_from": int(ch["cancel_from"]),
		"damage": lerpf(float(ch["damage_min"]), float(ch["damage_max"]), ratio),
		"poise": lerpf(float(ch["poise_min"]), float(ch["poise_max"]), ratio),
		"hitstop": int(round(lerpf(float(ch["hitstop_min"]), float(ch["hitstop_max"]), ratio))),
		"knockback": float(ch["knockback"]),
		"trauma": float(ch["trauma"]),
		"hyper_armor": bool(ch.get("hyper_armor", false)),
		"hyper_armor_from": int(ch.get("hyper_armor_from", 8)),
	}
	state = State.ATTACK
	state_frame = 0
	events["move_started"] = String(ch["name"])


## Register outgoing hit: awards Focus & triggers budgeted hitstop.
func on_deal_hit(is_rune: bool = false) -> Dictionary:
	var gain: float = 0.0 if is_rune else float(weapon_moves(weight_class)["focus_on_hit"])
	focus = minf(MAX_FOCUS, focus + gain)
	var hs: int = trigger_hitstop(int(current_move.get("hitstop", 2)), float(current_move.get("knockback", 2.0)), float(current_move.get("trauma", 0.1)))
	return {
		"focus_gained": gain,
		"focus": focus,
		"hitstop_granted": hs,
		"hit_flash_frames": 1 if weight_class == "light" else 2,
	}


## Resolve incoming hit: i-frames, unblockable red attack, parry (+35 Focus), block, hyper-armor & poise break (90f x1.3).
func apply_incoming_hit(raw_damage: float, poise_damage: float, unblockable: bool = false, knockback_px: float = 6.0) -> Dictionary:
	if is_invulnerable():
		return {"outcome": "evaded_iframe", "damage_taken": 0.0, "staggered": false}

	if not unblockable and is_parry_active():
		focus = minf(MAX_FOCUS, focus + PARRY_FOCUS_GAIN)
		var hs: int = trigger_hitstop(6, 0.0, 0.45)
		state = State.IDLE
		state_frame = 0
		return {
			"outcome": "parried",
			"damage_taken": 0.0,
			"focus_gained": PARRY_FOCUS_GAIN,
			"focus": focus,
			"enemy_stagger_frames": 48,
			"enemy_poise_damage": 30.0,
			"hitstop_granted": hs,
			"hit_flash_frames": 2,
		}

	if not unblockable and state == State.BLOCK_HOLD:
		var def := defense_profile(weight_class)
		var stam_cost: float = raw_damage * float(def["stam_coeff"])
		_spend_stamina(stam_cost)
		var dmg_taken: float = raw_damage * (1.0 - float(def["mitigation"]))
		var hs_b: int = trigger_hitstop(4, 4.0, 0.25)
		if stamina <= 0.0:
			state = State.GUARD_BROKEN
			state_frame = 0
			stagger_frames_left = GUARD_BREAK_STAGGER_FRAMES
			return {"outcome": "guard_broken", "damage_taken": dmg_taken, "staggered": true, "hitstop_granted": hs_b, "hit_flash_frames": 2}
		return {"outcome": "blocked", "damage_taken": dmg_taken, "stamina_cost": stam_cost, "staggered": false, "hitstop_granted": hs_b, "hit_flash_frames": 1}

	var dmg_mult: float = POISE_STAGGER_DMG_MULT if state == State.STAGGERED else 1.0
	var final_dmg: float = raw_damage * dmg_mult
	frames_since_poise_hit = 0
	poise = maxf(0.0, poise - poise_damage)
	var hs_h: int = trigger_hitstop(3 if weight_class == "light" else 4, knockback_px, 0.30)

	if poise <= 0.0 and state != State.STAGGERED:
		state = State.STAGGERED
		state_frame = 0
		stagger_frames_left = POISE_STAGGER_FRAMES
		current_move = {}
		return {"outcome": "poise_broken", "damage_taken": final_dmg, "staggered": true, "stagger_frames": POISE_STAGGER_FRAMES, "hitstop_granted": hs_h, "hit_flash_frames": 2}

	if has_hyper_armor():
		return {"outcome": "hyper_armor_trade", "damage_taken": final_dmg, "staggered": false, "hitstop_granted": hs_h, "hit_flash_frames": 1}

	return {"outcome": "hit", "damage_taken": final_dmg, "staggered": false, "hitstop_granted": hs_h, "hit_flash_frames": 2}


func _prune_hitstop_history() -> void:
	var kept: Array = []
	for h in _hitstop_history:
		if _real_clock - float(h["time"]) <= 1.0:
			kept.append(h)
	_hitstop_history = kept
