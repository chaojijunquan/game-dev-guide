# DualStreamRng - Godot 4 (GDScript 2.0) Reference Implementation
# Strictly isolates battle rule randomness (rng_rule) from visual/VFX randomness (rng_fx).
# Uses deterministic 32-bit xorshift so battle replay is bit-exact regardless of VFX toggles.
# Note: Authored against Godot 4.x GDScript 2.0 API; verify in an empty scene upon integration.
class_name DualStreamRng
extends RefCounted

const MASK32: int = 0xFFFFFFFF
const FALLBACK_SEED: int = 0x6D2B79F5
const FX_SALT: int = 0x9E3779B9

var _rule_state: int = FALLBACK_SEED
var _fx_state: int = FALLBACK_SEED
var rule_draw_count: int = 0
var fx_draw_count: int = 0


func _init(battle_seed: int, fx_seed: int = -1) -> void:
	reset(battle_seed, fx_seed)


func reset(battle_seed: int, fx_seed: int = -1) -> void:
	_rule_state = _sanitize_seed(battle_seed)
	var derived_fx: int = (battle_seed ^ FX_SALT) if fx_seed < 0 else fx_seed
	_fx_state = _sanitize_seed(derived_fx)
	rule_draw_count = 0
	fx_draw_count = 0


static func _sanitize_seed(seed_val: int) -> int:
	var s: int = seed_val & MASK32
	return FALLBACK_SEED if s == 0 else s


static func _xorshift32(state: int) -> int:
	var x: int = state & MASK32
	x = (x ^ ((x << 13) & MASK32)) & MASK32
	x = (x ^ (x >> 17)) & MASK32
	x = (x ^ ((x << 5) & MASK32)) & MASK32
	return FALLBACK_SEED if x == 0 else x


## --- Rule Stream (ONLY for combat logic, initiative, hit/crit, AI, loot) ---

func rule_next_u32() -> int:
	_rule_state = _xorshift32(_rule_state)
	rule_draw_count += 1
	return _rule_state


func rule_next_float() -> float:
	return float(rule_next_u32()) / 4294967296.0


func rule_int(min_val: int, max_val: int) -> int:
	if max_val <= min_val:
		return min_val
	var span: int = max_val - min_val + 1
	return min_val + int(rule_next_u32() % span)


func rule_roll_die(sides: int) -> int:
	return rule_int(1, maxi(1, sides))


func rule_roll_dice(count: int, sides: int) -> int:
	var total: int = 0
	for _i in range(maxi(0, count)):
		total += rule_roll_die(sides)
	return total


## --- FX Stream (ONLY for particles, blood decals, screen shake noise, lightning jitter) ---

func fx_next_u32() -> int:
	_fx_state = _xorshift32(_fx_state)
	fx_draw_count += 1
	return _fx_state


func fx_next_float() -> float:
	return float(fx_next_u32()) / 4294967296.0


func fx_range(min_val: float, max_val: float) -> float:
	return min_val + (max_val - min_val) * fx_next_float()


func fx_int(min_val: int, max_val: int) -> int:
	if max_val <= min_val:
		return min_val
	var span: int = max_val - min_val + 1
	return min_val + int(fx_next_u32() % span)


func snapshot_rule_state() -> Dictionary:
	return {"state": _rule_state, "draws": rule_draw_count}


func restore_rule_state(snap: Dictionary) -> void:
	_rule_state = _sanitize_seed(int(snap.get("state", FALLBACK_SEED)))
	rule_draw_count = int(snap.get("draws", 0))
