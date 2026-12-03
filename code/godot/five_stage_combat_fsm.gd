# FiveStageCombatFSM - Godot 4 (GDScript 2.0) Reference Implementation
# Implements all 14 core rules from the Action Kinematics & Capcom Craft specification:
# - Walk swing gradual turning (7.5/22.5 deg) vs Run/Sprint foot-plant torque turning (0 deg airborne)
# - Lead-foot grip reach (+12%) & High/Low guard stance transition frames (+6f..+12f)
# - 4 weapon weights (0.55x / 0.85x / 1.05x / 1.65x) x strict P1..P5 attack stages + kinetic chain
# - 7 diagonal slashes (top 1.35x max P4 -> right) & 2 side-swapping thrusts
# - 3-stage 3-dir Guard, 4-stage 7-dir Deflect (+ skip-P1 counter), 2-stage Deflected,
#   4-stage 8-dir Dodge (AOE penetrates E2, E4 light counter), 8-dir 2-step resettable Unguarded Hit
# - Rolling <= 18f/60f hitstop budget + post-hitstop knockback release.
# Note: Authored against Godot 4.x GDScript 2.0 API; verify in an empty scene upon integration.
class_name FiveStageCombatFSM
extends RefCounted

enum State {
	IDLE,
	P1_PREP, P2_WINDUP, P3_RELEASE, P4_INERTIA_LOCK, P5_RECOVERY,
	G1_RAISE, G2_HOLD, G3_END_STAGGER,
	D1_PREP, D2_ACTIVE, D3_STAGGER, D4_RECOVERY,
	B1_STAGGER, B2_RECOVERY,
	E1_PREP, E2_EVADE, E3_STAGGER, E4_RECOVERY,
	UNGUARDED_HIT,
}

const FPS: float = 60.0
const FRAME_DT: float = 1.0 / 60.0
const HITSTOP_BUDGET_PER_SEC: int = 18
const TOP_SLASH_P4_MULT: float = 1.35
const LEFT_FOOT_REACH_MULT: float = 1.12

const SLASH_DIAGONAL_END: Dictionary = {
	"top": "bottom",
	"top_left": "bottom_right",
	"left": "right",
	"bottom_left": "top_right",
	"top_right": "bottom_left",
	"right": "left",
	"bottom_right": "top_left",
}

const OPPOSITE_8DIR: Dictionary = {
	"front": "back", "back": "front",
	"left": "right", "right": "left",
	"front_left": "back_right", "back_right": "front_left",
	"front_right": "back_left", "back_left": "front_right",
}

var weapon_id: String = "duel_sword"
var lead_foot: String = "left"          # "left" | "right"
var guard_height: String = "high"       # "high" | "low"
var ready_side: String = "right"        # "left" | "right"
var skill_rating: float = 50.0
var guard_power_cap: float = 60.0

var state: int = State.IDLE
var state_frame: int = 0
var phase_len: int = 0
var current_attack: Dictionary = {}
var active_dir: String = "front"
var deflect_counter_window: int = 0
var unguarded_steps_dir: String = "back"

var _real_clock: float = 0.0
var _frame_accum: float = 0.0
var hitstop_remain_frames: int = 0
var _hitstop_history: Array = []
var _pending_knockback: float = 0.0


func _init(p_weapon: String = "duel_sword") -> void:
	set_weapon(p_weapon)


func set_weapon(p_weapon: String) -> void:
	if p_weapon in ["dual_daggers", "duel_sword", "sword_buckler", "zweihander"]:
		weapon_id = p_weapon
		guard_power_cap = float(weapon_profile(weapon_id)["guard_cap"])


static func weapon_profile(wid: String) -> Dictionary:
	match wid:
		"dual_daggers":
			return {"weight": 0.55, "stance_shift": 6, "p1": 5, "p2": 5, "p3": 4, "p4_light": 4, "p4_heavy": 10, "p5_light": 6, "p5_heavy": 14, "guard_cap": 35.0}
		"sword_buckler":
			return {"weight": 1.05, "stance_shift": 9, "p1": 8, "p2": 8, "p3": 5, "p4_light": 7, "p4_heavy": 16, "p5_light": 9, "p5_heavy": 18, "guard_cap": 85.0}
		"zweihander":
			return {"weight": 1.65, "stance_shift": 12, "p1": 12, "p2": 14, "p3": 7, "p4_light": 10, "p4_heavy": 24, "p5_light": 12, "p5_heavy": 26, "guard_cap": 70.0}
		_:
			return {"weight": 0.85, "stance_shift": 8, "p1": 7, "p2": 7, "p3": 5, "p4_light": 6, "p4_heavy": 14, "p5_light": 8, "p5_heavy": 16, "guard_cap": 55.0}


## Walk turns gradually during airborne swing; Run/Sprint locks 0 deg airborne & torques on foot plant.
static func compute_turn_delta(mode: String, target_step_deg: float, is_foot_plant: bool, swing_frac_dt: float) -> float:
	var per_foot_deg: float = 22.5 if absf(target_step_deg) >= 45.0 else 7.5
	var sign_dir: float = -1.0 if target_step_deg < 0.0 else 1.0
	if mode == "walk":
		return 0.0 if is_foot_plant else sign_dir * per_foot_deg * clampf(swing_frac_dt, 0.0, 1.0)
	# "run" or "sprint": 0 deg during airborne swing, crisp burst on foot plant
	return (sign_dir * per_foot_deg) if is_foot_plant else 0.0


## Left foot forward <-> left hand front grip gives +12% reach advantage.
func get_effective_reach_mult() -> float:
	return LEFT_FOOT_REACH_MULT if lead_foot == "left" else 1.0


func get_front_grip_hand() -> String:
	return "left" if lead_foot == "left" else "right"


func needs_stance_transition(direction: String) -> bool:
	var is_high_atk: bool = direction in ["top", "top_left", "top_right"]
	var is_low_atk: bool = direction in ["bottom_left", "bottom_right"]
	return (guard_height == "high" and is_low_atk) or (guard_height == "low" and is_high_atk)


## Kinetic chain activation order during P3: foot(+0f) -> hip(+2f) -> lumbar(+4f) -> shoulder(+6f) -> wrist.
func get_kinetic_chain_stage() -> String:
	if state != State.P3_RELEASE:
		return "none"
	if state_frame < 2:
		return "foot_drive"
	if state_frame < 4:
		return "knee_hip_twist"
	if state_frame < 6:
		return "lumbar_thorax_bend"
	if state_frame < 7:
		return "shoulder_elbow_whip"
	return "wrist_blade_peak"


func start_attack(kind: String, direction: String, skip_p1_deflect_counter: bool = false) -> bool:
	# Check legal entry permissions by current state
	if state == State.P4_INERTIA_LOCK or state in [State.D3_STAGGER, State.E3_STAGGER, State.B1_STAGGER, State.G3_END_STAGGER, State.UNGUARDED_HIT]:
		return false
	if state == State.P5_RECOVERY:
		var prev_heavy: bool = String(current_attack.get("kind", "light")) == "heavy"
		if prev_heavy and kind != "ultimate":
			return false
	elif state == State.E4_RECOVERY:
		if kind != "light":
			return false
	elif state != State.IDLE and not (skip_p1_deflect_counter and deflect_counter_window > 0):
		return false

	var prof := weapon_profile(weapon_id)
	var is_heavy: bool = (kind == "heavy" or kind == "ultimate")
	var shift_f: int = int(prof["stance_shift"]) if (not skip_p1_deflect_counter and needs_stance_transition(direction)) else 0
	var base_p4: int = int(prof["p4_heavy"] if is_heavy else prof["p4_light"])
	var p4_len: int = int(round(float(base_p4) * TOP_SLASH_P4_MULT)) if direction == "top" else base_p4
	var end_dir: String = String(SLASH_DIAGONAL_END.get(direction, "front"))
	var recover_side: String = "right"
	if direction == "thrust_left":
		recover_side = "right"
	elif direction == "thrust_right":
		recover_side = "left"
	elif direction == "top":
		recover_side = "right"
	else:
		recover_side = "left" if end_dir.find("left") >= 0 else "right"

	current_attack = {
		"kind": kind,
		"direction": direction,
		"end_dir": end_dir,
		"recover_side": recover_side,
		"p1": int(prof["p1"]) + shift_f,
		"p2": int(prof["p2"]),
		"p3": int(prof["p3"]),
		"p4": p4_len,
		"p5": int(prof["p5_heavy"] if is_heavy else prof["p5_light"]),
		"skipped_p1": skip_p1_deflect_counter and deflect_counter_window > 0,
	}
	deflect_counter_window = 0
	state_frame = 0
	if bool(current_attack["skipped_p1"]):
		state = State.P2_WINDUP
		phase_len = int(current_attack["p2"])
	else:
		state = State.P1_PREP
		phase_len = int(current_attack["p1"])
	return true


func start_guard(direction_3: String) -> bool:
	# Guard forbidden in P4, G3, D3, D4, B1, B2, E3, E4, UNGUARDED_HIT
	if state != State.IDLE:
		return false
	if not (direction_3 in ["left", "right", "front"]):
		return false
	active_dir = direction_3
	state = State.G1_RAISE
	state_frame = 0
	phase_len = 5
	return true


func release_guard() -> void:
	if state == State.G2_HOLD:
		state = State.G3_END_STAGGER
		state_frame = 0
		phase_len = 10


func start_deflect(direction_7: String) -> bool:
	# Deflect allowed from IDLE, G3, D4, B2, E4
	if not (state in [State.IDLE, State.G3_END_STAGGER, State.D4_RECOVERY, State.B2_RECOVERY, State.E4_RECOVERY]):
		return false
	if not (direction_7 in ["top_left", "left", "bottom_left", "top_right", "right", "bottom_right", "front"]):
		return false
	active_dir = direction_7
	state = State.D1_PREP
	state_frame = 0
	phase_len = 4
	return true


func start_dodge(direction_8: String) -> bool:
	# Dodge allowed from IDLE and D4 (forbidden in G3, B2, P4, D3, E3)
	if not (state in [State.IDLE, State.D4_RECOVERY]):
		return false
	if not OPPOSITE_8DIR.has(direction_8):
		return false
	active_dir = direction_8
	state = State.E1_PREP
	state_frame = 0
	phase_len = 4
	return true


func enter_deflected_state(push_dir: String) -> void:
	active_dir = push_dir
	state = State.B1_STAGGER
	state_frame = 0
	phase_len = 14
	current_attack = {}


func enter_unguarded_hit(attack_from_dir_8: String) -> void:
	unguarded_steps_dir = String(OPPOSITE_8DIR.get(attack_from_dir_8, "back"))
	state = State.UNGUARDED_HIT
	state_frame = 0
	phase_len = 36   # 2 steps stagger + bend yield + turn recovery; re-hit resets to 0
	current_attack = {}


func resolve_incoming_attack(attack_dir: String, attacker_skill: float, attacker_power: float, is_aoe: bool = false, knockback_px: float = 8.0) -> Dictionary:
	# 1. Re-hit during unguarded hit resets unguarded stagger immediately
	if state == State.UNGUARDED_HIT:
		enter_unguarded_hit(attack_dir)
		return {"outcome": "unguarded_hit_reset", "steps_back_dir": unguarded_steps_dir, "hitstop": trigger_hitstop(4, knockback_px)}

	# 2. Dodge E1 (vulnerable -> unguarded), E2 (evades physical ONLY; AOE still hits!)
	if state == State.E1_PREP:
		enter_unguarded_hit(attack_dir)
		return {"outcome": "unguarded_hit_e1", "steps_back_dir": unguarded_steps_dir, "hitstop": trigger_hitstop(4, knockback_px)}
	if state == State.E2_EVADE:
		if is_aoe:
			enter_unguarded_hit(attack_dir)
			return {"outcome": "aoe_hit_through_dodge", "steps_back_dir": unguarded_steps_dir, "hitstop": trigger_hitstop(4, knockback_px)}
		return {"outcome": "evaded_physical", "hitstop": 0}

	# 3. Guard G1 (no protection) vs G2 (matching dir + within cap -> zero-stagger yield)
	if state == State.G1_RAISE:
		enter_unguarded_hit(attack_dir)
		return {"outcome": "unguarded_hit_g1", "hitstop": trigger_hitstop(4, knockback_px)}
	if state == State.G2_HOLD and not is_aoe:
		if attack_dir == active_dir and attacker_power <= guard_power_cap:
			state = State.IDLE
			state_frame = 0
			return {"outcome": "guard_yield_zero_stagger", "stagger_frames": 0, "hitstop": trigger_hitstop(4, 0.0)}
		enter_unguarded_hit(attack_dir)
		return {"outcome": "guard_broken", "hitstop": trigger_hitstop(5, knockback_px)}

	# 4. Deflect D2 (7-dir + 3-tier skill/power matchup)
	if state == State.D2_ACTIVE and not is_aoe:
		var same_dir: bool = (attack_dir == active_dir)
		if attacker_skill > skill_rating and attacker_power >= guard_power_cap * 1.4:
			enter_unguarded_hit(attack_dir)
			return {"outcome": "deflect_crushed_unguarded", "hitstop": trigger_hitstop(6, knockback_px)}
		if not same_dir or attacker_skill > skill_rating:
			state = State.D3_STAGGER
			state_frame = 0
			phase_len = 16
			return {"outcome": "deflect_outskilled_d3", "hitstop": trigger_hitstop(3, 2.0)}
		# Success: sidestep 1 step, zero stagger, open skip-P1 deflect counter
		state = State.IDLE
		state_frame = 0
		deflect_counter_window = 18
		return {"outcome": "deflected_sidestep_zero_stagger", "enemy_enters_b1": true, "can_skip_p1_counter": true, "hitstop": trigger_hitstop(6, 0.0)}

	# 5. Deflected B1 guaranteed hit
	if state == State.B1_STAGGER:
		enter_unguarded_hit(attack_dir)
		return {"outcome": "punished_in_b1", "hitstop": trigger_hitstop(5, knockback_px)}

	enter_unguarded_hit(attack_dir)
	return {"outcome": "unguarded_hit", "steps_back_dir": unguarded_steps_dir, "hitstop": trigger_hitstop(4, knockback_px)}


func trigger_hitstop(requested_frames: int, knockback_px: float = 0.0) -> int:
	if requested_frames <= 0:
		return 0
	var kept: Array = []
	var used: int = 0
	for h in _hitstop_history:
		if _real_clock - float(h["time"]) <= 1.0:
			kept.append(h)
			used += int(h["frames"])
	_hitstop_history = kept
	var granted: int = mini(requested_frames, maxi(0, HITSTOP_BUDGET_PER_SEC - used))
	if granted <= 0:
		return 0
	hitstop_remain_frames = maxi(hitstop_remain_frames, granted)
	_hitstop_history.append({"time": _real_clock, "frames": granted})
	_pending_knockback = maxf(_pending_knockback, knockback_px)
	return granted


func step(unscaled_dt: float) -> Dictionary:
	_real_clock += unscaled_dt
	var ev: Dictionary = {"knockback_release": 0.0, "kinetic_stage": "none"}
	_frame_accum += unscaled_dt
	while _frame_accum >= FRAME_DT - 1e-9:
		_frame_accum -= FRAME_DT
		if hitstop_remain_frames > 0:
			hitstop_remain_frames -= 1
			if hitstop_remain_frames == 0 and _pending_knockback > 0.0:
				ev["knockback_release"] = _pending_knockback
				_pending_knockback = 0.0
			continue
		_advance_frame(ev)
	return ev


func _advance_frame(ev: Dictionary) -> void:
	if deflect_counter_window > 0:
		deflect_counter_window -= 1
	if state == State.IDLE:
		return
	state_frame += 1
	if state == State.P3_RELEASE:
		ev["kinetic_stage"] = get_kinetic_chain_stage()
	if state_frame < phase_len:
		return
	state_frame = 0
	match state:
		State.P1_PREP:
			state = State.P2_WINDUP; phase_len = int(current_attack["p2"])
		State.P2_WINDUP:
			state = State.P3_RELEASE; phase_len = int(current_attack["p3"])
		State.P3_RELEASE:
			state = State.P4_INERTIA_LOCK; phase_len = int(current_attack["p4"])
		State.P4_INERTIA_LOCK:
			state = State.P5_RECOVERY; phase_len = int(current_attack["p5"])
		State.P5_RECOVERY:
			ready_side = String(current_attack.get("recover_side", "right"))
			current_attack = {}; state = State.IDLE
		State.G1_RAISE:
			state = State.G2_HOLD; phase_len = 999999
		State.G3_END_STAGGER:
			state = State.IDLE
		State.D1_PREP:
			state = State.D2_ACTIVE; phase_len = 10
		State.D2_ACTIVE:
			state = State.D3_STAGGER; phase_len = 14
		State.D3_STAGGER:
			state = State.D4_RECOVERY; phase_len = 10
		State.D4_RECOVERY:
			state = State.IDLE
		State.B1_STAGGER:
			state = State.B2_RECOVERY; phase_len = 14
		State.B2_RECOVERY:
			state = State.IDLE
		State.E1_PREP:
			state = State.E2_EVADE; phase_len = 11
		State.E2_EVADE:
			state = State.E3_STAGGER; phase_len = 8
		State.E3_STAGGER:
			state = State.E4_RECOVERY; phase_len = 10
		State.E4_RECOVERY:
			state = State.IDLE
		State.UNGUARDED_HIT:
			state = State.IDLE
