# ActionCombatFSM - Godot 4 (GDScript 2.0) Reference Implementation
# Medieval Zweihander 5-state skeletal FSM (Attack / Quickstep & Tucked Roll / Half-Sword Block /
# 45-deg Deflect / Guard & Two-Stage Lethal Counter) + self-contained 7-channel 3D hit-feel closed loop.
# Note: Authored against Godot 4.x GDScript 2.0 API; verify in an empty scene upon integration.
class_name ActionCombatFSM
extends RefCounted

enum State {
	IDLE,
	STARTUP,
	ACTIVE,
	RECOVERY,
	QUICKSTEP,
	TUCKED_ROLL,
	BLOCK_HOLD,
	DEFLECT,
	LETHAL_COUNTER_PIERCE,
	LETHAL_COUNTER_EXTRACT,
	STAGGERED,
}

const FPS: float = 60.0
const FRAME_DT: float = 1.0 / 60.0
const INPUT_BUFFER_SEC: float = 0.120

# Dodge constants: 11f quickstep (f3..f13) & 13f tucked roll (f4..f16, no stiff plank flip)
const QUICKSTEP_TOTAL_FRAMES: int = 20
const QUICKSTEP_IFRAME_START: int = 3
const QUICKSTEP_IFRAME_END: int = 13
const ROLL_TOTAL_FRAMES: int = 27
const ROLL_IFRAME_START: int = 4
const ROLL_IFRAME_END: int = 16

# Half-sword Block & 45-deg Deflect constants
const BLOCK_DAMAGE_MITIGATION: float = 0.85
const BLOCK_HITSTOP_FRAMES: int = 4
const BLOCK_SLIDE_BACK_METERS: float = 0.45
const GUARD_COUNTER_WINDOW_FRAMES: int = 18

const DEFLECT_STARTUP_FRAMES: int = 4
const DEFLECT_ACTIVE_FRAMES: int = 11     # active f5..f15 inclusive
const DEFLECT_TOTAL_FRAMES: int = 31
const DEFLECT_HITSTOP_FRAMES: int = 6
const DEFLECT_POISE_DAMAGE: float = 45.0
const LETHAL_COUNTER_WINDOW_FRAMES: int = 30

# Two-stage Lethal Counter & Guard Counter constants
const GUARD_COUNTER_HITSTOP_FRAMES: int = 7
const LETHAL_PIERCE_FRAMES: int = 10
const LETHAL_PIERCE_HITSTOP_FRAMES: int = 4
const LETHAL_EXTRACT_FRAMES: int = 14
const LETHAL_EXTRACT_HITSTOP_FRAMES: int = 10

# Poise & 7-channel hit-feel hard guardrails
const POISE_REGEN_DELAY_SEC: float = 4.5
const HITSTOP_BUDGET_PER_SEC: float = 0.300
const FLASH_BUDGET_PER_SEC: int = 3

var state: int = State.IDLE
var state_frame: int = 0
var current_move: Dictionary = {}
var _frame_accum: float = 0.0

# Real-time decoupled input buffer, hitstop & flash budgets
var _input_queue: Array = []
var hitstop_remain_sec: float = 0.0
var _hitstop_history: Array = []
var _flash_history: Array = []
var _real_clock: float = 0.0
var _pending_knockback_meters: float = 0.0

# Stamina, poise, counter windows & anti-stunlock state
var stamina: float = 100.0
var max_stamina: float = 100.0
var max_poise: float = 80.0
var current_poise: float = 80.0
var poise_regen_per_sec: float = 20.0
var time_since_last_hit: float = 99.0
var guard_counter_frames_left: int = 0
var lethal_counter_frames_left: int = 0
var stagger_frames_left: int = 0
var combo_hitstun_count: int = 0
var block_held: bool = false


func _init(p_max_poise: float = 80.0, p_max_stamina: float = 100.0) -> void:
	max_poise = maxf(1.0, p_max_poise)
	current_poise = max_poise
	poise_regen_per_sec = max_poise * 0.25
	max_stamina = maxf(1.0, p_max_stamina)
	stamina = max_stamina


## Built-in Zweihander move presets (hip leads shoulders by 3-4f on Zornhau).
static func zweihander_move(move_id: String) -> Dictionary:
	match move_id:
		"zornhau":
			return {"name": "zornhau", "startup": 16, "active": 5, "recovery": 20, "cancel_start": 15, "hip_lead_frames": 4, "hitstop": 3, "has_hyper_armor": false}
		"unterhau":
			return {"name": "unterhau", "startup": 14, "active": 5, "recovery": 18, "cancel_start": 13, "hip_lead_frames": 3, "hitstop": 3, "has_hyper_armor": false}
		"sweep":
			return {"name": "sweep", "startup": 18, "active": 6, "recovery": 22, "cancel_start": 16, "hip_lead_frames": 4, "hitstop": 4, "has_hyper_armor": false}
		"overhead_slam":
			return {"name": "overhead_slam", "startup": 34, "active": 7, "recovery": 32, "cancel_start": 24, "hip_lead_frames": 4, "hitstop": 7, "has_hyper_armor": true}
		"guard_counter":
			return {"name": "guard_counter_360", "startup": 14, "active": 5, "recovery": 18, "cancel_start": 14, "hip_lead_frames": 3, "hitstop": GUARD_COUNTER_HITSTOP_FRAMES, "has_hyper_armor": true}
		_:
			return {"name": move_id, "startup": 10, "active": 4, "recovery": 14, "cancel_start": 10, "hip_lead_frames": 3, "hitstop": 2, "has_hyper_armor": false}


## Input queue always uses unscaled real time so hitstop never drops inputs.
func queue_input(action_name: String, move_def: Dictionary = {}) -> void:
	_input_queue.append({
		"action": action_name,
		"move": move_def,
		"remain_sec": INPUT_BUFFER_SEC,
	})


func set_block_held(held: bool) -> void:
	block_held = held
	if held and state == State.IDLE:
		state = State.BLOCK_HOLD
		state_frame = 0
	elif not held and state == State.BLOCK_HOLD:
		state = State.IDLE
		state_frame = 0


## Requests hitstop under the rolling 1s <= 300ms guardrail; returns granted seconds.
func trigger_hitstop(frames_60fps: int, is_primary_target: bool = true, knockback_meters: float = 0.35) -> float:
	if not is_primary_target or frames_60fps <= 0:
		return 0.0
	_prune_histories()
	var used: float = 0.0
	for item in _hitstop_history:
		used += float(item["dur"])
	var req_sec: float = minf(float(frames_60fps) * FRAME_DT, 10.0 * FRAME_DT)
	var granted: float = minf(req_sec, maxf(0.0, HITSTOP_BUDGET_PER_SEC - used))
	if granted < FRAME_DT * 0.5:
		return 0.0
	hitstop_remain_sec = maxf(hitstop_remain_sec, granted)
	_hitstop_history.append({"time": _real_clock, "dur": granted})
	_pending_knockback_meters = maxf(_pending_knockback_meters, knockback_meters)
	return granted


## Enforces WCAG 2.3.1 <= 3 flashes per rolling 1s window.
func allow_flash() -> bool:
	_prune_histories()
	if _flash_history.size() >= FLASH_BUDGET_PER_SEC:
		return false
	_flash_history.append(_real_clock)
	return true


func is_invulnerable() -> bool:
	if state == State.QUICKSTEP:
		return state_frame >= QUICKSTEP_IFRAME_START and state_frame <= QUICKSTEP_IFRAME_END
	if state == State.TUCKED_ROLL:
		return state_frame >= ROLL_IFRAME_START and state_frame <= ROLL_IFRAME_END
	return false


func is_deflect_active() -> bool:
	return state == State.DEFLECT and state_frame > DEFLECT_STARTUP_FRAMES and state_frame <= (DEFLECT_STARTUP_FRAMES + DEFLECT_ACTIVE_FRAMES)


func is_blocking() -> bool:
	return state == State.BLOCK_HOLD


func has_hyper_armor() -> bool:
	if not bool(current_move.get("has_hyper_armor", false)):
		return false
	if state == State.ACTIVE:
		return true
	var startup_f: int = int(current_move.get("startup", 10))
	return state == State.STARTUP and state_frame >= maxi(1, startup_f - 3)


func step(unscaled_dt: float) -> Dictionary:
	_real_clock += unscaled_dt
	var events: Dictionary = {
		"knockback_release": false,
		"knockback_meters": 0.0,
		"move_started": "",
		"active_hit_frame": false,
		"feedback_event": {},
	}

	# 1. Tick real-time input buffer (NEVER frozen by hitstop)
	var kept: Array = []
	for item in _input_queue:
		item["remain_sec"] = float(item["remain_sec"]) - unscaled_dt
		if float(item["remain_sec"]) > 0.0:
			kept.append(item)
	_input_queue = kept

	# 2. Tick real-time hitstop; release knockback / block slide-back strictly on first post-hitstop frame
	if hitstop_remain_sec > 0.0:
		hitstop_remain_sec = maxf(0.0, hitstop_remain_sec - unscaled_dt)
		if hitstop_remain_sec <= 1e-3:
			hitstop_remain_sec = 0.0
			if _pending_knockback_meters > 0.0:
				events["knockback_release"] = true
				events["knockback_meters"] = _pending_knockback_meters
				_pending_knockback_meters = 0.0
		return events

	# 3. Poise recovery after 4.5s hit-free break
	time_since_last_hit += unscaled_dt
	if time_since_last_hit >= POISE_REGEN_DELAY_SEC and state != State.STAGGERED:
		current_poise = minf(max_poise, current_poise + poise_regen_per_sec * unscaled_dt)
		combo_hitstun_count = 0

	# 4. Fixed 60fps combat frame step
	_frame_accum += unscaled_dt
	while _frame_accum >= FRAME_DT - 1e-9:
		_frame_accum -= FRAME_DT
		_advance_one_frame(events)

	return events


func _advance_one_frame(events: Dictionary) -> void:
	if guard_counter_frames_left > 0:
		guard_counter_frames_left -= 1
	if lethal_counter_frames_left > 0:
		lethal_counter_frames_left -= 1

	match state:
		State.IDLE:
			if not _try_consume_buffered_input(events) and block_held:
				state = State.BLOCK_HOLD
				state_frame = 0
		State.BLOCK_HOLD:
			state_frame += 1
			if _try_consume_buffered_input(events):
				return
			if not block_held:
				state = State.IDLE
				state_frame = 0
		State.STARTUP:
			state_frame += 1
			if state_frame >= int(current_move.get("startup", 10)):
				state = State.ACTIVE
				state_frame = 0
				events["active_hit_frame"] = true
		State.ACTIVE:
			state_frame += 1
			events["active_hit_frame"] = true
			if state_frame >= int(current_move.get("active", 4)):
				state = State.RECOVERY
				state_frame = 0
		State.RECOVERY:
			state_frame += 1
			var cancel_at: int = int(current_move.get("cancel_start", 999))
			if state_frame >= cancel_at and _try_consume_buffered_input(events):
				return
			if state_frame >= int(current_move.get("recovery", 14)):
				state = State.IDLE
				state_frame = 0
				current_move = {}
				_try_consume_buffered_input(events)
		State.QUICKSTEP:
			state_frame += 1
			if state_frame >= QUICKSTEP_TOTAL_FRAMES - 3 and _try_consume_buffered_input(events):
				return
			if state_frame >= QUICKSTEP_TOTAL_FRAMES:
				state = State.IDLE
				state_frame = 0
		State.TUCKED_ROLL:
			state_frame += 1
			if state_frame >= ROLL_TOTAL_FRAMES - 4 and _try_consume_buffered_input(events):
				return
			if state_frame >= ROLL_TOTAL_FRAMES:
				state = State.IDLE
				state_frame = 0
		State.DEFLECT:
			state_frame += 1
			if state_frame >= DEFLECT_TOTAL_FRAMES:
				state = State.IDLE
				state_frame = 0
		State.LETHAL_COUNTER_PIERCE:
			state_frame += 1
			if state_frame == 4:
				trigger_hitstop(LETHAL_PIERCE_HITSTOP_FRAMES, true, 0.0)
				events["feedback_event"] = _build_feedback("lethal_pierce", LETHAL_PIERCE_HITSTOP_FRAMES, 0.40, "riposte_pierce", 0.35, true)
			if state_frame >= LETHAL_PIERCE_FRAMES:
				state = State.LETHAL_COUNTER_EXTRACT
				state_frame = 0
		State.LETHAL_COUNTER_EXTRACT:
			state_frame += 1
			if state_frame == 4:
				trigger_hitstop(LETHAL_EXTRACT_HITSTOP_FRAMES, true, 1.35)
				events["feedback_event"] = _build_feedback("lethal_extract", LETHAL_EXTRACT_HITSTOP_FRAMES, 0.95, "riposte_boom", 0.35, true)
			if state_frame >= LETHAL_EXTRACT_FRAMES:
				state = State.IDLE
				state_frame = 0
				current_move = {}
		State.STAGGERED:
			stagger_frames_left -= 1
			if stagger_frames_left <= 0:
				state = State.IDLE
				state_frame = 0
				current_poise = max_poise
				combo_hitstun_count = 0


func _try_consume_buffered_input(events: Dictionary) -> bool:
	if _input_queue.is_empty():
		return false
	var next_cmd: Dictionary = _input_queue.pop_front()
	var action: String = String(next_cmd["action"])
	if action == "quickstep":
		state = State.QUICKSTEP
		state_frame = 0
		current_move = {}
		events["move_started"] = "quickstep"
		return true
	if action == "roll" or action == "tucked_roll":
		state = State.TUCKED_ROLL
		state_frame = 0
		current_move = {}
		events["move_started"] = "tucked_roll"
		return true
	if action == "deflect" or action == "parry":
		state = State.DEFLECT
		state_frame = 0
		current_move = {}
		events["move_started"] = "deflect"
		return true
	if action == "lethal_counter" and lethal_counter_frames_left > 0:
		lethal_counter_frames_left = 0
		state = State.LETHAL_COUNTER_PIERCE
		state_frame = 0
		current_move = {"name": "lethal_counter_2stage"}
		events["move_started"] = "lethal_counter"
		return true
	if action == "guard_counter" and guard_counter_frames_left > 0:
		guard_counter_frames_left = 0
		current_move = zweihander_move("guard_counter")
		state = State.STARTUP
		state_frame = 0
		events["move_started"] = "guard_counter"
		return true
	var mdef: Dictionary = next_cmd.get("move", {})
	if mdef.is_empty() and action in ["zornhau", "unterhau", "sweep", "overhead_slam"]:
		mdef = zweihander_move(action)
	if not mdef.is_empty():
		current_move = mdef
		state = State.STARTUP
		state_frame = 0
		events["move_started"] = String(mdef.get("name", action))
		return true
	return false


## Resolve incoming hit across i-frames, 45-deg deflect, half-sword block, hyper-armor & poise.
func apply_incoming_hit(raw_damage: float, poise_damage: float, base_hitstun_frames: int, is_large_boss: bool = false) -> Dictionary:
	if is_invulnerable():
		return {"outcome": "evaded_iframe", "damage_taken": 0.0, "stamina_cost": 0.0, "staggered": false}

	if is_deflect_active():
		lethal_counter_frames_left = LETHAL_COUNTER_WINDOW_FRAMES
		trigger_hitstop(DEFLECT_HITSTOP_FRAMES, true, 0.0)
		return {
			"outcome": "deflected",
			"damage_taken": 0.0,
			"stamina_cost": 0.0,
			"enemy_poise_damage": DEFLECT_POISE_DAMAGE,
			"enemy_exposed_chest": true,
			"lethal_counter_open": true,
			"feedback": _build_feedback("deflect", DEFLECT_HITSTOP_FRAMES, 0.52, "deflect_ring", 1.0, is_large_boss),
		}

	if is_blocking():
		var stam_cost: float = minf(stamina, maxf(12.0, poise_damage * 0.65))
		stamina = maxf(0.0, stamina - stam_cost)
		guard_counter_frames_left = GUARD_COUNTER_WINDOW_FRAMES
		trigger_hitstop(BLOCK_HITSTOP_FRAMES, true, BLOCK_SLIDE_BACK_METERS)
		return {
			"outcome": "blocked_half_sword",
			"damage_taken": raw_damage * (1.0 - BLOCK_DAMAGE_MITIGATION),
			"mitigation_ratio": BLOCK_DAMAGE_MITIGATION,
			"stamina_cost": stam_cost,
			"slide_back_meters": BLOCK_SLIDE_BACK_METERS,
			"guard_counter_open": true,
			"feedback": _build_feedback("block", BLOCK_HITSTOP_FRAMES, 0.30, "block_clang", 1.0, is_large_boss),
		}

	time_since_last_hit = 0.0
	var eff_poise_dmg: float = poise_damage / (1.5 if has_hyper_armor() else 1.0)
	current_poise = maxf(0.0, current_poise - eff_poise_dmg)
	if current_poise <= 0.0:
		state = State.STAGGERED
		state_frame = 0
		stagger_frames_left = 150
		current_move = {}
		return {
			"outcome": "poise_broken",
			"damage_taken": raw_damage,
			"staggered": true,
			"hitstun_frames": 150,
			"lethal_counter_open": true,
		}

	var decay: float = pow(0.85, float(combo_hitstun_count))
	combo_hitstun_count += 1
	var final_hitstun: int = maxi(1, int(round(float(base_hitstun_frames) * decay)))
	return {
		"outcome": "hit",
		"damage_taken": raw_damage,
		"staggered": false,
		"hitstun_frames": final_hitstun,
	}


func _build_feedback(tier: String, hitstop_f: int, trauma_add: float, sfx_layer: String, bgm_duck: float, is_large_boss: bool) -> Dictionary:
	return {
		"tier": tier,
		"hitstop_frames": hitstop_f,
		"camera_shake_mode": "3d_pitch_yaw_only",
		"trauma_add": trauma_add,
		"flash_allowed": allow_flash(),
		"flash_style": "rim_side_light" if is_large_boss else "brief_white_1_2f",
		"sfx_layer": sfx_layer,
		"bgm_duck_gain": bgm_duck,
	}


func _prune_histories() -> void:
	var kept_hs: Array = []
	for item in _hitstop_history:
		if _real_clock - float(item["time"]) <= 1.0:
			kept_hs.append(item)
	_hitstop_history = kept_hs
	var kept_fl: Array = []
	for t in _flash_history:
		if _real_clock - float(t) <= 1.0:
			kept_fl.append(t)
	_flash_history = kept_fl
