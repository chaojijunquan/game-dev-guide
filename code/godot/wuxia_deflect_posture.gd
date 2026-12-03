# wuxia_deflect_posture.gd —— 武侠瞬发弹反/连按衰减 + 太极卸势 + 白蓝红克制 + 气血联动架势
# 按 Godot 4.x 官方 API 编写，未在本地 Godot 编辑器实机运行，接入前请先在空场景验证。
class_name WuxiaDeflectPosture
extends Node

signal deflect_resolved(result: Dictionary)
signal posture_broken(target_id: String)

const FPS: float = 60.0
const SPAM_DECAY_WINDOW_SEC: float = 0.40
const DECAY_LADDER_FRAMES: PackedInt32Array = [12, 6, 3] # 0.4s 内空按衰减：12f -> 6f -> 3f
const SEETHROUGH_WINDOW_SEC: float = 8.0 / 60.0          # 切手「识破」前 8f
const INPUT_BUFFER_SEC: float = 0.12                     # 120ms 真实时间输入缓冲
const HITSTOP_BUDGET_SEC_PER_SEC: float = 0.30           # 1s 累计顿帧 <= 300ms
const PITCH_STEP_CENTS: float = 40.0
const PITCH_MAX_CENTS: float = 240.0

var hp_ratio: float = 1.0
var posture: float = 0.0
var max_posture: float = 100.0
var is_guarding: bool = false
var deflect_chain: int = 0

var _real_clock: float = 0.0
var _empty_press_times: Array[float] = []
var _deflect_active_until: float = -1.0
var _deflect_consumed: bool = false
var _seethrough_until: float = -1.0
var _buffered_action: String = ""
var _buffered_until: float = -1.0
var _hitstop_history: Array[Dictionary] = [] # [{ "t": float, "dur": float }]

## 真实时间推进（顿帧期间须传入 unscaled delta，保证缓冲与预算不被冻结）。
func tick_realtime(unscaled_dt: float, posture_recover_rate: float = 12.0) -> void:
	_real_clock += maxf(0.0, unscaled_dt)
	_prune_windows()
	if posture > 0.0 and posture < max_posture:
		var mult := posture_recovery_mult(hp_ratio) * (1.8 if is_guarding else 1.0)
		posture = maxf(0.0, posture - posture_recover_rate * mult * unscaled_dt)

## 气血-架势恢复倍率：半血（<=50%）恢复减半。
static func posture_recovery_mult(cur_hp_ratio: float) -> float:
	var r := clampf(cur_hp_ratio, 0.0, 1.0)
	if r > 0.75:
		return 1.00
	if r > 0.50:
		return 0.75
	if r > 0.25:
		return 0.50
	return 0.25

## 1f 瞬发弹反按键：按下当帧立即生效，0.4s 内连续空按按 12f -> 6f -> 3f 衰减。
func press_deflect() -> int:
	_prune_windows()
	var idx := mini(_empty_press_times.size(), DECAY_LADDER_FRAMES.size() - 1)
	var win_frames := DECAY_LADDER_FRAMES[idx]
	_deflect_active_until = _real_clock + float(win_frames) / FPS
	_deflect_consumed = false
	_empty_press_times.append(_real_clock)
	is_guarding = true
	return win_frames

## 轻连段取消窗内按下重击：开启前 8f 切手「识破」判定。
func trigger_seethrough() -> void:
	_seethrough_until = _real_clock + SEETHROUGH_WINDOW_SEC

## 120ms 真实时间输入缓冲（顿帧期间照常入队，防吞键）。
func buffer_action(action_name: String) -> void:
	_buffered_action = action_name
	_buffered_until = _real_clock + INPUT_BUFFER_SEC

func consume_buffered_action() -> String:
	if _buffered_action.is_empty() or _real_clock > _buffered_until:
		_buffered_action = ""
		return ""
	var out := _buffered_action
	_buffered_action = ""
	return out

## 判定来袭攻击：优先识破（前 8f）→ 1f 瞬发弹反（2-3f 轻顿 +40 cents 音高）→ 普通格挡/受击。
func resolve_incoming_hit(posture_dmg: float, is_heavy_break: bool = false) -> Dictionary:
	if _real_clock <= _seethrough_until:
		_seethrough_until = -1.0
		var hs := grant_hitstop_frames(8)
		var res := {
			"outcome": "seethrough",
			"hitstop_frames": hs,
			"pitch_cents": 120.0,
			"enemy_posture_dmg": posture_dmg * 1.8,
			"trauma": 0.75,
		}
		deflect_resolved.emit(res)
		return res

	if _real_clock <= _deflect_active_until and not _deflect_consumed:
		_deflect_consumed = true
		if not _empty_press_times.is_empty():
			_empty_press_times.pop_back()
		deflect_chain += 1
		var pitch := minf(PITCH_MAX_CENTS, float(deflect_chain - 1) * PITCH_STEP_CENTS)
		var req_frames := 9 if is_heavy_break else 2
		var hs := grant_hitstop_frames(req_frames)
		posture = minf(max_posture * 0.95, posture + posture_dmg * 0.25)
		var res := {
			"outcome": "perfect_deflect",
			"hitstop_frames": hs,
			"pitch_cents": pitch,
			"enemy_posture_dmg": posture_dmg * 1.15,
			"trauma": 0.85 if is_heavy_break else 0.25,
		}
		deflect_resolved.emit(res)
		return res

	deflect_chain = 0
	posture += posture_dmg * (0.75 if is_guarding else 1.25)
	var broken := posture >= max_posture
	if broken:
		posture_broken.emit("self")
	return {
		"outcome": "guard_break" if broken else ("block" if is_guarding else "hit"),
		"hitstop_frames": grant_hitstop_frames(8 if broken else 3),
		"pitch_cents": 0.0,
		"trauma": 0.75 if broken else 0.35,
	}

## 太极卸势化劲：切向引偏来袭冲量（65°-85°），自损架势归零并借力反震。
static func taiji_redirect_impulse(in_vec: Vector2, angle_deg: float = 75.0, transfer: float = 0.65) -> Dictionary:
	var redirect := in_vec.rotated(deg_to_rad(angle_deg))
	return {
		"redirect_vec": redirect,
		"self_posture_damage": 0.0,
		"counter_impulse": in_vec.length() * transfer,
		"hitstop_frames": 4,
	}

## 白光普攻 > 红光振刀 > 蓝霸体蓄力 > 白光普攻（零支配策略三角克制）。
static func resolve_counter_triangle(player_move: String, enemy_move: String) -> Dictionary:
	if player_move == enemy_move:
		return { "result": "clash_draw", "hitstop_frames": 2, "disarm": false }
	if player_move == "white" and enemy_move == "red":
		return { "result": "win_interrupt_parry", "hitstop_frames": 3, "disarm": false }
	if player_move == "blue" and enemy_move == "white":
		return { "result": "win_armor_crush", "hitstop_frames": 5, "disarm": false }
	if player_move == "red" and enemy_move == "blue":
		return { "result": "win_disarm_riposte", "hitstop_frames": 9, "disarm": true }
	return { "result": "lose", "hitstop_frames": 4, "disarm": (player_move == "blue" and enemy_move == "red") }

## 1s 滚动顿帧预算门阀（<=300ms/s），防止高频拼刀变成幻灯片。
func grant_hitstop_frames(requested_frames: int) -> int:
	_prune_windows()
	var used_sec := 0.0
	for item in _hitstop_history:
		used_sec += float(item["dur"])
	var remain_sec := maxf(0.0, HITSTOP_BUDGET_SEC_PER_SEC - used_sec)
	var req_sec := float(maxi(0, requested_frames)) / FPS
	var granted_sec := minf(req_sec, remain_sec)
	var granted_frames := int(floor(granted_sec * FPS + 1e-4))
	if granted_frames > 0:
		_hitstop_history.append({ "t": _real_clock, "dur": float(granted_frames) / FPS })
	return granted_frames

func _prune_windows() -> void:
	_empty_press_times = _empty_press_times.filter(func(t: float) -> bool:
		return _real_clock - t <= SPAM_DECAY_WINDOW_SEC
	)
	_hitstop_history = _hitstop_history.filter(func(it: Dictionary) -> bool:
		return _real_clock - float(it["t"]) < 1.0
	)
