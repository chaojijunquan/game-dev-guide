# XianxiaSwordArray - Godot 4 (GDScript 2.0) Reference Implementation
# Implements 1..36 instanced flying-sword formations (Liangyi Guard / Zhuxian Rain / Suoyao Cage),
# high-frequency hit-feel budget limiter (first sword 2f, rest 0f; <=300ms/s hitstop; <=3 flashes/s),
# cross-realm oppression shatter via perfect-dodge golden afterimages, and Fa Tian Xiang Di avatar FSM.
class_name XianxiaSwordArray
extends RefCounted

enum Formation { LIANGYI_GUARD, ZHUXIAN_RAIN, SUOYAO_CAGE }
enum AvatarState { NORMAL, TRANSFORMING, GIANT_AVATAR, RECOVERING }

const MAX_SWORDS: int = 36
const FRAME_MS: float = 1000.0 / 60.0
const MAX_HITSTOP_MS_PER_SEC: float = 300.0
const MAX_FLASHES_PER_SEC: int = 3
const AUDIO_THROTTLE_MS: float = 40.0
const PENTATONIC_RATIOS: Array[float] = [1.0, 1.125, 1.25, 1.5, 1.6667, 2.0]

var sword_count: int = 36
var formation: int = Formation.LIANGYI_GUARD
var orbit_phase: float = 0.0
var volley_first_hit_consumed: bool = false

# Hit-feel sliding-window limiters (timestamps in ms)
var _hitstop_window: Array[Dictionary] = []
var _flash_window: Array[float] = []
var _last_sword_chime_ms: float = -9999.0
var _chime_index: int = 0

# Cross-realm oppression & perfect-dodge defiance state
var oppression_gauge: float = 0.0
var defiance_stacks: int = 0
var defiance_timer_s: float = 0.0
var shatter_timer_s: float = 0.0

# Fa Tian Xiang Di (Avatar Giant Form) state machine
var avatar_state: int = AvatarState.NORMAL
var avatar_timer_s: float = 0.0
var avatar_scale: float = 1.0
var camera_arm_mult: float = 1.0
var startup_frame_mult: float = 1.0


func set_formation(next_formation: int) -> void:
	formation = next_formation
	volley_first_hit_consumed = false


func step_formation_transforms(dt_s: float, owner_pos: Vector3, target_pos: Vector3) -> Array[Vector3]:
	orbit_phase += dt_s * 2.8
	var n: int = clampi(sword_count, 1, MAX_SWORDS)
	var positions: Array[Vector3] = []
	positions.resize(n)
	for i in range(n):
		var angle: float = orbit_phase + TAU * float(i) / float(n)
		match formation:
			Formation.LIANGYI_GUARD:
				var ring_r: float = 1.8 if (i % 2 == 0) else 2.4
				var dir_sign: float = 1.0 if (i % 2 == 0) else -1.0
				var a: float = dir_sign * angle
				positions[i] = owner_pos + Vector3(cos(a) * ring_r, 1.4 + sin(a * 2.0) * 0.25, sin(a) * ring_r)
			Formation.ZHUXIAN_RAIN:
				var ring_idx: int = i / 12
				var r: float = 1.5 + float(ring_idx) * 1.4
				positions[i] = target_pos + Vector3(cos(angle) * r, 6.0 - float(ring_idx) * 0.8, sin(angle) * r)
			Formation.SUOYAO_CAGE:
				var shrink: float = 1.1 + 2.1 * (0.5 + 0.5 * cos(orbit_phase * 0.7))
				positions[i] = target_pos + Vector3(cos(angle) * shrink, 1.0 + float(i % 6) * 0.35, sin(angle) * shrink)
	return positions


func _prune_windows(now_ms: float) -> void:
	while not _hitstop_window.is_empty() and (now_ms - float(_hitstop_window[0]["t"])) > 1000.0:
		_hitstop_window.pop_front()
	while not _flash_window.is_empty() and (now_ms - _flash_window[0]) > 1000.0:
		_flash_window.pop_front()


func request_hit_feedback(now_ms: float, kind: String, is_primary_target: bool, req_frames: int, req_flash: bool) -> Dictionary:
	_prune_windows(now_ms)
	var granted_frames: int = req_frames
	if kind == "sword_volley":
		if is_primary_target and not volley_first_hit_consumed:
			granted_frames = mini(req_frames, 2)
			volley_first_hit_consumed = true
		else:
			granted_frames = 0

	var used_ms: float = 0.0
	for rec in _hitstop_window:
		used_ms += float(rec["ms"])
	var grant_ms: float = float(granted_frames) * FRAME_MS
	if grant_ms > 0.0 and (used_ms + grant_ms) <= MAX_HITSTOP_MS_PER_SEC:
		_hitstop_window.append({"t": now_ms, "ms": grant_ms})
	else:
		granted_frames = 0
		grant_ms = 0.0

	var flash_allowed: bool = false
	if req_flash and _flash_window.size() < MAX_FLASHES_PER_SEC:
		_flash_window.append(now_ms)
		flash_allowed = true

	var play_audio: bool = true
	var pitch_ratio: float = 1.0
	if kind == "sword_volley":
		if (now_ms - _last_sword_chime_ms) < AUDIO_THROTTLE_MS:
			play_audio = false
		else:
			_last_sword_chime_ms = now_ms
			pitch_ratio = PENTATONIC_RATIOS[_chime_index % PENTATONIC_RATIOS.size()]
			_chime_index += 1

	var bgm_duck: float = 0.35 if (kind == "giant_avatar_palm" or kind == "fantian_seal") else 1.0
	return {
		"hitstop_frames": granted_frames,
		"hitstop_ms": grant_ms,
		"fullscreen_flash": flash_allowed,
		"play_audio": play_audio,
		"pitch_ratio": pitch_ratio,
		"bgm_duck_ratio": bgm_duck,
		"sub_bass_hz": 55 if kind == "giant_avatar_palm" else 0,
	}


func on_perfect_dodge(enemy_attack_remaining_ms: float) -> Dictionary:
	if enemy_attack_remaining_ms < 0.0 or enemy_attack_remaining_ms > 100.0:
		return {"triggered": false, "afterimage": false, "shatter": false}
	oppression_gauge = maxf(0.0, oppression_gauge - 35.0)
	defiance_stacks = mini(3, defiance_stacks + 1)
	defiance_timer_s = 10.0
	var shatter: bool = defiance_stacks >= 3
	if shatter:
		shatter_timer_s = 8.0
	return {
		"triggered": true,
		"afterimage": true,
		"afterimage_duration_s": 1.2,
		"defiance_stacks": defiance_stacks,
		"shatter": shatter,
	}


func compute_cross_realm_multiplier(realm_delta: float) -> float:
	var raw_dr: float = minf(0.75, maxf(0.0, realm_delta * 0.22))
	if shatter_timer_s > 0.0:
		return 1.25
	var cancel: float = minf(1.0, float(defiance_stacks) * 0.28)
	var eff_dr: float = raw_dr * (1.0 - cancel)
	var mult: float = 1.0 - eff_dr
	return mult * 1.25 if defiance_stacks >= 3 else mult


func activate_giant_avatar(duration_s: float = 20.0) -> void:
	avatar_state = AvatarState.TRANSFORMING
	avatar_timer_s = duration_s


func tick_timers(dt_s: float) -> void:
	if defiance_timer_s > 0.0:
		defiance_timer_s = maxf(0.0, defiance_timer_s - dt_s)
		if defiance_timer_s == 0.0:
			defiance_stacks = 0
	if shatter_timer_s > 0.0:
		shatter_timer_s = maxf(0.0, shatter_timer_s - dt_s)

	match avatar_state:
		AvatarState.TRANSFORMING:
			avatar_scale = minf(2.8, avatar_scale + dt_s * 4.0)
			camera_arm_mult = minf(2.4, camera_arm_mult + dt_s * 3.1)
			if avatar_scale >= 2.8:
				avatar_state = AvatarState.GIANT_AVATAR
				startup_frame_mult = 1.35
		AvatarState.GIANT_AVATAR:
			avatar_timer_s -= dt_s
			if avatar_timer_s <= 0.0:
				avatar_state = AvatarState.RECOVERING
		AvatarState.RECOVERING:
			avatar_scale = maxf(1.0, avatar_scale - dt_s * 4.0)
			camera_arm_mult = maxf(1.0, camera_arm_mult - dt_s * 3.1)
			if avatar_scale <= 1.0:
				avatar_state = AvatarState.NORMAL
				startup_frame_mult = 1.0
