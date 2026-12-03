# ActionCombatFSM - Godot 4 (GDScript 2.0) Reference Implementation
# Implements 60fps Startup/Active/Recovery/Cancel FSM, 120ms unscaled real-time input buffer,
# 13f roll i-frames (from f4), 6f+12f buckler parry, 18f guard counter, 4.5s poise recovery,
# hitstun decay against infinite stunlock, and rolling 300ms/s hitstop budget.
# Note: Authored against Godot 4.x GDScript 2.0 API; verify in an empty scene upon integration.
class_name ActionCombatFSM
extends RefCounted

enum State { IDLE, STARTUP, ACTIVE, RECOVERY, ROLL, PARRY, STAGGERED }

const FPS: float = 60.0
const FRAME_DT: float = 1.0 / 60.0
const INPUT_BUFFER_SEC: float = 0.120
const ROLL_TOTAL_FRAMES: int = 27
const ROLL_IFRAME_START: int = 4
const ROLL_IFRAME_END: int = 16       # 13f i-frames (f4..f16 inclusive)
const PARRY_STARTUP_FRAMES: int = 6
const PARRY_ACTIVE_FRAMES: int = 12   # active f7..f18 inclusive
const PARRY_TOTAL_FRAMES: int = 36
const GUARD_COUNTER_WINDOW_FRAMES: int = 18
const POISE_REGEN_DELAY_SEC: float = 4.5
const HITSTOP_BUDGET_PER_SEC: float = 0.300

var state: int = State.IDLE
var state_frame: int = 0
var current_move: Dictionary = {}
var _frame_accum: float = 0.0

# Real-time decoupled input buffer & hitstop budget
var _input_queue: Array = []          # [{action: String, remain_sec: float}]
var hitstop_remain_sec: float = 0.0
var _hitstop_history: Array = []      # [{time: float, dur: float}]
var _real_clock: float = 0.0
var _pending_knockback: bool = false

# Poise, guard counter & anti-stunlock state
var max_poise: float = 80.0
var current_poise: float = 80.0
var poise_regen_per_sec: float = 20.0
var time_since_last_hit: float = 99.0
var guard_counter_frames_left: int = 0
var stagger_frames_left: int = 0
var combo_hitstun_count: int = 0


func _init(p_max_poise: float = 80.0) -> void:
	max_poise = maxf(1.0, p_max_poise)
	current_poise = max_poise
	poise_regen_per_sec = max_poise * 0.25


## Input queue always uses unscaled real time so hitstop never drops inputs.
func queue_input(action_name: String, move_def: Dictionary = {}) -> void:
	_input_queue.append({
		"action": action_name,
		"move": move_def,
		"remain_sec": INPUT_BUFFER_SEC,
	})


## Requests hitstop under the rolling 1s <= 300ms guardrail.
func trigger_hitstop(frames_60fps: int, is_primary_target: bool = true) -> float:
	if not is_primary_target or frames_60fps <= 0:
		return 0.0
	_prune_hitstop_history()
	var used: float = 0.0
	for item in _hitstop_history:
		used += float(item["dur"])
	var req_sec: float = minf(float(frames_60fps) * FRAME_DT, 10.0 * FRAME_DT)
	var remaining_budget: float = maxf(0.0, HITSTOP_BUDGET_PER_SEC - used)
	var granted: float = minf(req_sec, remaining_budget)
	if granted < FRAME_DT * 0.5:
		return 0.0
	hitstop_remain_sec = maxf(hitstop_remain_sec, granted)
	_hitstop_history.append({"time": _real_clock, "dur": granted})
	_pending_knockback = true
	return granted


func is_invulnerable() -> bool:
	return state == State.ROLL and state_frame >= ROLL_IFRAME_START and state_frame <= ROLL_IFRAME_END


func is_parry_active() -> bool:
	return state == State.PARRY and state_frame > PARRY_STARTUP_FRAMES and state_frame <= (PARRY_STARTUP_FRAMES + PARRY_ACTIVE_FRAMES)


func has_hyper_armor() -> bool:
	if not bool(current_move.get("has_hyper_armor", false)):
		return false
	if state == State.ACTIVE:
		return true
	var startup_f: int = int(current_move.get("startup", 10))
	return state == State.STARTUP and state_frame >= maxi(1, startup_f - 3)


func notify_guard_block() -> void:
	guard_counter_frames_left = GUARD_COUNTER_WINDOW_FRAMES


## Advance simulation: pass unscaled_dt so input buffer & hitstop stay real-time accurate.
func step(unscaled_dt: float) -> Dictionary:
	_real_clock += unscaled_dt
	var events: Dictionary = {
		"knockback_release": false,
		"move_started": "",
		"active_hit_frame": false,
	}

	# 1. Tick input buffer in real time (NEVER frozen by hitstop)
	var kept: Array = []
	for item in _input_queue:
		item["remain_sec"] = float(item["remain_sec"]) - unscaled_dt
		if float(item["remain_sec"]) > 0.0:
			kept.append(item)
	_input_queue = kept

	# 2. Tick hitstop in real time with float tolerance (1e-3)
	if hitstop_remain_sec > 0.0:
		hitstop_remain_sec = maxf(0.0, hitstop_remain_sec - unscaled_dt)
		if hitstop_remain_sec <= 1e-3:
			hitstop_remain_sec = 0.0
			if _pending_knockback:
				_pending_knockback = false
				events["knockback_release"] = true
		return events

	# 3. Poise recovery after 4.5s without taking poise damage
	time_since_last_hit += unscaled_dt
	if time_since_last_hit >= POISE_REGEN_DELAY_SEC and state != State.STAGGERED:
		current_poise = minf(max_poise, current_poise + poise_regen_per_sec * unscaled_dt)
		combo_hitstun_count = 0

	# 4. Fixed 60fps combat frame step
	_frame_accum += unscaled_dt
	while _frame_accum >= FRAME_DT:
		_frame_accum -= FRAME_DT
		_advance_one_frame(events)

	return events


func _advance_one_frame(events: Dictionary) -> void:
	if guard_counter_frames_left > 0:
		guard_counter_frames_left -= 1

	match state:
		State.IDLE:
			_try_consume_buffered_input(events)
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
		State.ROLL:
			state_frame += 1
			if state_frame >= ROLL_TOTAL_FRAMES - 4 and _try_consume_buffered_input(events):
				return
			if state_frame >= ROLL_TOTAL_FRAMES:
				state = State.IDLE
				state_frame = 0
		State.PARRY:
			state_frame += 1
			if state_frame >= PARRY_TOTAL_FRAMES:
				state = State.IDLE
				state_frame = 0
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
	if action == "roll":
		state = State.ROLL
		state_frame = 0
		current_move = {}
		events["move_started"] = "roll"
		return true
	if action == "parry":
		state = State.PARRY
		state_frame = 0
		current_move = {}
		events["move_started"] = "parry"
		return true
	if action == "guard_counter" and guard_counter_frames_left > 0:
		guard_counter_frames_left = 0
		current_move = {"name": "guard_counter", "startup": 14, "active": 5, "recovery": 18, "cancel_start": 14, "has_hyper_armor": true}
		state = State.STARTUP
		state_frame = 0
		events["move_started"] = "guard_counter"
		return true
	var mdef: Dictionary = next_cmd.get("move", {})
	if not mdef.is_empty():
		current_move = mdef
		state = State.STARTUP
		state_frame = 0
		events["move_started"] = String(mdef.get("name", action))
		return true
	return false


## Resolve an incoming hit against i-frames, buckler parry, hyper-armor, and poise pool.
func apply_incoming_hit(poise_damage: float, base_hitstun_frames: int) -> Dictionary:
	if is_invulnerable():
		return {"outcome": "evaded_iframe", "staggered": false, "hitstun_frames": 0}
	if is_parry_active():
		return {"outcome": "parried", "staggered": false, "hitstun_frames": 0, "riposte_open": true}

	time_since_last_hit = 0.0
	var effective_poise_dmg: float = poise_damage / (1.5 if has_hyper_armor() else 1.0)
	current_poise = maxf(0.0, current_poise - effective_poise_dmg)
	if current_poise <= 0.0:
		state = State.STAGGERED
		state_frame = 0
		stagger_frames_left = 150  # 2.5s riposte window
		current_move = {}
		return {"outcome": "poise_broken", "staggered": true, "hitstun_frames": 150, "riposte_open": true}

	var decay: float = pow(0.85, float(combo_hitstun_count))
	combo_hitstun_count += 1
	var final_hitstun: int = maxi(1, int(round(float(base_hitstun_frames) * decay)))
	return {"outcome": "hit", "staggered": false, "hitstun_frames": final_hitstun}


func _prune_hitstop_history() -> void:
	var kept: Array = []
	for item in _hitstop_history:
		if _real_clock - float(item["time"]) <= 1.0:
			kept.append(item)
	_hitstop_history = kept
