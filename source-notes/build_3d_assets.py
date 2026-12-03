#!/usr/bin/env python3
"""
Build and trim CC0 3D rigged humanoid + weapons/armor/props GLB assets into demo/assets/models/.

Sources (all CC0 1.0 Public Domain by Quaternius / Universal Animation Library):
  - NafisRayan/Animate-Rigged-Humanoid-No-Blender (UAL1_Standard.glb & UAL2_Standard.glb)
  - trebeljahr/quaternius-showcase (public/glb/* CC0 packs)

Usage:
    python source-notes/build_3d_assets.py
"""
from __future__ import annotations

import copy
import json
import math
import shutil
import struct
import subprocess
import tempfile
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "demo" / "assets" / "models"

UAL_BASE = "https://raw.githubusercontent.com/NafisRayan/Animate-Rigged-Humanoid-No-Blender/main"
UAL1_URL = f"{UAL_BASE}/Universal%20Animation%20Library%5BStandard%5D/Universal%20Animation%20Library%5BStandard%5D/Unreal-Godot/UAL1_Standard.glb"
UAL2_URL = f"{UAL_BASE}/Universal%20Animation%20Library%202%5BStandard%5D/Universal%20Animation%20Library%202%5BStandard%5D/Unreal-Godot/UAL2_Standard.glb"

QUAT_BASE = "https://raw.githubusercontent.com/trebeljahr/quaternius-showcase/main/public/glb"
QUATERNIUS_ASSETS: list[tuple[str, str]] = [
    ("medieval_weapons_pack/Claymore.glb", "Claymore.glb"),
    ("single_knight_pack/Katana.glb", "Katana.glb"),
    ("single_knight_pack/Sword.glb", "Sword.glb"),
    ("single_knight_pack/Helmet1.glb", "Helmet1.glb"),
    ("single_knight_pack/Helmet2.glb", "Helmet2.glb"),
    ("single_knight_pack/Helmet3.glb", "Helmet3.glb"),
    ("single_knight_pack/ShoulderPads.glb", "ShoulderPads.glb"),
    ("rpg_items_pack/Armor_Metal.glb", "Armor_Metal.glb"),
    ("rpg_items_pack/Armor_Black.glb", "Armor_Black.glb"),
    ("rpg_items_pack/Armor_Golden.glb", "Armor_Golden.glb"),
    ("modular_dungeon_1/Arch.glb", "Arch.glb"),
    ("modular_dungeon_1/Banner.glb", "Banner.glb"),
    ("modular_dungeon_pack/Candelabrum_tall.glb", "Candelabrum_tall.glb"),
    ("simple_nature_pack/Rock1.glb", "Rock1.glb"),
    ("simple_nature_pack/Rock2.glb", "Rock2.glb"),
]

# Curated 51 real combat, sword, shield, slide, roll, qinggong, hit, death & spell clips from UAL1 + UAL2
CLIP_WHITELIST: list[str] = [
    # Idle & Locomotion (10)
    "Idle_Loop", "Sword_Idle", "Walk_Loop", "Jog_Fwd_Loop", "Sprint_Loop",
    "Crouch_Idle_Loop", "Crouch_Fwd_Loop", "Idle_FoldArms_Loop", "Idle_Torch_Loop", "Idle_Lantern_Loop",
    # Sword Attacks & Combos (10)
    "Sword_Attack", "Sword_Heavy_Combo", "Sword_Regular_A", "Sword_Regular_A_Rec",
    "Sword_Regular_B", "Sword_Regular_B_Rec", "Sword_Regular_C", "Sword_Regular_Combo",
    "Sword_Dash", "OverhandThrow",
    # Unarmed / Melee / Boss Attacks (6)
    "Punch_Jab", "Punch_Cross", "Melee_Hook", "Melee_Hook_Rec", "Zombie_Idle_Loop", "Zombie_Scratch",
    # Block & Shield (5)
    "Sword_Block", "Idle_Shield_Loop", "Idle_Shield_Break", "Shield_Dash", "Shield_OneShot",
    # Dodge, Roll, Slide & Qinggong Jumps (10)
    "Roll", "Slide_Start", "Slide_Loop", "Slide_Exit",
    "Jump_Start", "Jump_Loop", "Jump_Land",
    "NinjaJump_Start", "NinjaJump_Idle_Loop", "NinjaJump_Land",
    # Hit React, Knockdown & Death (5)
    "Hit_Chest", "Hit_Head", "Hit_Knockback", "LayToIdle", "Death01",
    # Spells & Interactions (5)
    "Spell_Simple_Enter", "Spell_Simple_Idle_Loop", "Spell_Simple_Shoot", "Spell_Simple_Exit", "Interact",
]

COMP_INFO = {
    5120: ("b", 1),  # BYTE
    5121: ("B", 1),  # UNSIGNED_BYTE
    5122: ("h", 2),  # SHORT
    5123: ("H", 2),  # UNSIGNED_SHORT
    5125: ("I", 4),  # UNSIGNED_INT
    5126: ("f", 4),  # FLOAT
}

TYPE_COUNTS = {
    "SCALAR": 1,
    "VEC2": 2,
    "VEC3": 3,
    "VEC4": 4,
    "MAT2": 4,
    "MAT3": 9,
    "MAT4": 16,
}


def download(url: str, dest: Path) -> None:
    curl = shutil.which("curl.exe") or shutil.which("curl")
    if not curl:
        raise SystemExit("curl not found in PATH")
    cmd = [curl, "-fsSL", "--retry", "3", "--retry-delay", "2", "--max-time", "120", "-o", str(dest), url]
    subprocess.run(cmd, check=True)


def parse_glb(path: Path) -> tuple[dict[str, Any], bytes]:
    data = path.read_bytes()
    magic, version, length = struct.unpack_from("<4sII", data, 0)
    if magic != b"glTF" or version != 2:
        raise ValueError(f"Invalid GLB header in {path}")
    offset = 12
    gltf_json: dict[str, Any] | None = None
    bin_chunk = b""
    while offset < length:
        chunk_len, chunk_type = struct.unpack_from("<II", data, offset)
        offset += 8
        chunk_data = data[offset : offset + chunk_len]
        offset += chunk_len
        if chunk_type == 0x4E4F534A:  # JSON
            gltf_json = json.loads(chunk_data.decode("utf-8"))
        elif chunk_type == 0x004E4942:  # BIN
            bin_chunk = chunk_data
    if gltf_json is None:
        raise ValueError(f"Missing JSON chunk in {path}")
    return gltf_json, bin_chunk


def write_glb(path: Path, gltf: dict[str, Any], bin_data: bytes) -> None:
    # Pad BIN to 4-byte boundary with 0x00
    bin_pad = (-len(bin_data)) % 4
    bin_padded = bin_data + (b"\x00" * bin_pad)
    gltf["buffers"] = [{"byteLength": len(bin_padded)}]

    json_bytes = json.dumps(gltf, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    json_pad = (-len(json_bytes)) % 4
    json_padded = json_bytes + (b" " * json_pad)

    total_len = 12 + 8 + len(json_padded) + 8 + len(bin_padded)
    header = struct.pack("<4sII", b"glTF", 2, total_len)
    j_hdr = struct.pack("<II", len(json_padded), 0x4E4F534A)
    b_hdr = struct.pack("<II", len(bin_padded), 0x004E4942)
    path.write_bytes(header + j_hdr + json_padded + b_hdr + bin_padded)


def read_accessor_bytes(gltf: dict[str, Any], bin_data: bytes, acc_idx: int) -> tuple[bytes, dict[str, Any]]:
    """Extract tightly packed bytes for a single accessor (de-interleaving if byteStride is set)."""
    acc = copy.deepcopy(gltf["accessors"][acc_idx])
    bv = gltf["bufferViews"][acc["bufferView"]]
    comp_fmt, comp_size = COMP_INFO[acc["componentType"]]
    num_comps = TYPE_COUNTS[acc["type"]]
    elem_size = comp_size * num_comps
    count = acc["count"]
    base_off = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
    stride = bv.get("byteStride", elem_size)

    if stride == elem_size:
        raw = bin_data[base_off : base_off + count * elem_size]
    else:
        chunks = [bin_data[base_off + i * stride : base_off + i * stride + elem_size] for i in range(count)]
        raw = b"".join(chunks)

    # Clean metadata for standalone tightly packed bufferView
    acc.pop("byteOffset", None)
    return raw, acc


def unpack_floats(raw: bytes, num_comps: int) -> list[tuple[float, ...]]:
    count = len(raw) // (4 * num_comps)
    vals = struct.unpack(f"<{count * num_comps}f", raw)
    return [vals[i * num_comps : (i + 1) * num_comps] for i in range(count)]


def pack_floats(tuples: list[tuple[float, ...]]) -> bytes:
    flat = [v for t in tuples for v in t]
    return struct.pack(f"<{len(flat)}f", *flat)


def decimate_channel_keyframes(
    times: list[float],
    values: list[tuple[float, ...]],
    is_quat: bool,
    tol: float,
) -> tuple[list[float], list[tuple[float, ...]]]:
    """Lossless/precision-preserving linear keyframe simplification."""
    n = len(times)
    if n <= 2 or tol <= 0.0:
        return times, values

    # Fast check: constant track -> keep just endpoints
    first = values[0]
    all_const = True
    for v in values[1:]:
        if is_quat:
            dot = abs(sum(a * b for a, b in zip(first, v)))
            if 1.0 - dot > tol * 0.25:
                all_const = False
                break
        else:
            if max(abs(a - b) for a, b in zip(first, v)) > tol:
                all_const = False
                break
    if all_const:
        return [times[0], times[-1]], [values[0], values[-1]]

    # Greedy collinear/slerp decimation preserving endpoints
    kept_idx = [0]
    anchor = 0
    for i in range(1, n - 1):
        # Check if all points between anchor and i+1 lie within tolerance of linear/nlerp segment
        t0, t1 = times[anchor], times[i + 1]
        span = t1 - t0
        if span <= 1e-6:
            continue
        v0, v1 = values[anchor], values[i + 1]
        ok = True
        for j in range(anchor + 1, i + 1):
            u = (times[j] - t0) / span
            vj = values[j]
            if is_quat:
                dot_ends = sum(a * b for a, b in zip(v0, v1))
                sign = -1.0 if dot_ends < 0 else 1.0
                interp = [a + (sign * b - a) * u for a, b in zip(v0, v1)]
                norm = math.sqrt(sum(c * c for c in interp)) or 1.0
                interp = [c / norm for c in interp]
                err = 1.0 - abs(sum(c * d for c, d in zip(interp, vj)))
                if err > tol:
                    ok = False
                    break
            else:
                interp = [a + (b - a) * u for a, b in zip(v0, v1)]
                if max(abs(c - d) for c, d in zip(interp, vj)) > tol:
                    ok = False
                    break
        if not ok:
            kept_idx.append(i)
            anchor = i
    kept_idx.append(n - 1)
    return [times[k] for k in kept_idx], [values[k] for k in kept_idx]


def build_merged_rig(ual1_path: Path, ual2_path: Path, out_path: Path, decimate_tol: float = 0.0) -> tuple[int, list[str], int]:
    g1, b1 = parse_glb(ual1_path)
    g2, b2 = parse_glb(ual2_path)

    # Map node names on UAL1 skeleton so UAL2 channels remap 100% accurately by bone name
    name_to_node1: dict[str, int] = {}
    for idx, node in enumerate(g1.get("nodes", [])):
        nm = node.get("name")
        if nm:
            name_to_node1[nm] = idx

    # Collect matching animations from UAL1 then UAL2 (deduped by exact name)
    wanted_set = set(CLIP_WHITELIST)
    selected_anims: list[tuple[dict[str, Any], dict[str, Any], bytes, bool]] = []
    seen_names: set[str] = set()

    for src_gltf, src_bin, is_ual2 in ((g1, b1, False), (g2, b2, True)):
        for anim in src_gltf.get("animations", []):
            aname = anim.get("name", "")
            if aname in wanted_set and aname not in seen_names:
                seen_names.add(aname)
                selected_anims.append((anim, src_gltf, src_bin, is_ual2))

    # Order animations according to CLIP_WHITELIST for deterministic output
    order_idx = {name: i for i, name in enumerate(CLIP_WHITELIST)}
    selected_anims.sort(key=lambda item: order_idx.get(item[0].get("name", ""), 9999))

    # Build fresh clean glTF structure from UAL1 base (keep scene/nodes/meshes/materials/skins/textures/images)
    out: dict[str, Any] = {
        "asset": copy.deepcopy(g1.get("asset", {"version": "2.0"})),
        "scene": g1.get("scene", 0),
        "scenes": copy.deepcopy(g1.get("scenes", [])),
        "nodes": copy.deepcopy(g1.get("nodes", [])),
        "meshes": copy.deepcopy(g1.get("meshes", [])),
        "skins": copy.deepcopy(g1.get("skins", [])),
        "materials": copy.deepcopy(g1.get("materials", [])),
        "accessors": [],
        "bufferViews": [],
        "animations": [],
    }
    for opt_key in ("textures", "samplers", "images", "extensionsUsed", "extensionsRequired"):
        if opt_key in g1:
            out[opt_key] = copy.deepcopy(g1[opt_key])

    new_bin = bytearray()
    bv_cache: dict[bytes, int] = {}
    acc_map_g1: dict[int, int] = {}

    def append_bv(raw: bytes, target: int | None = None) -> int:
        # Deduplicate identical byte blocks (e.g., shared timestamps across bone tracks!)
        key = (raw if target is None else struct.pack("<I", target) + raw)
        if key in bv_cache:
            return bv_cache[key]
        pad = (-len(new_bin)) % 4
        if pad:
            new_bin.extend(b"\x00" * pad)
        offset = len(new_bin)
        new_bin.extend(raw)
        bv: dict[str, Any] = {"buffer": 0, "byteOffset": offset, "byteLength": len(raw)}
        if target is not None:
            bv["target"] = target
        idx = len(out["bufferViews"])
        out["bufferViews"].append(bv)
        bv_cache[key] = idx
        return idx

    def copy_g1_accessor(old_idx: int, target: int | None = None) -> int:
        if old_idx in acc_map_g1:
            return acc_map_g1[old_idx]
        raw, acc = read_accessor_bytes(g1, b1, old_idx)
        bv_idx = append_bv(raw, target=target)
        acc["bufferView"] = bv_idx
        new_idx = len(out["accessors"])
        out["accessors"].append(acc)
        acc_map_g1[old_idx] = new_idx
        return new_idx

    # 1. Copy embedded images if any
    for img in out.get("images", []):
        if "bufferView" in img:
            old_bv = g1["bufferViews"][img["bufferView"]]
            off = old_bv.get("byteOffset", 0)
            raw = b1[off : off + old_bv["byteLength"]]
            img["bufferView"] = append_bv(raw)

    # 2. Remap mesh accessors
    for mesh in out["meshes"]:
        for prim in mesh.get("primitives", []):
            if "indices" in prim:
                prim["indices"] = copy_g1_accessor(prim["indices"], target=34963)
            for attr_name, old_idx in list(prim.get("attributes", {}).items()):
                prim["attributes"][attr_name] = copy_g1_accessor(old_idx, target=34962)
            for morph in prim.get("targets", []):
                for attr_name, old_idx in list(morph.items()):
                    morph[attr_name] = copy_g1_accessor(old_idx, target=34962)

    # 3. Remap skin inverseBindMatrices
    for skin in out["skins"]:
        if "inverseBindMatrices" in skin:
            skin["inverseBindMatrices"] = copy_g1_accessor(skin["inverseBindMatrices"])

    # 4. Copy and optionally simplify retained animations
    float_acc_cache: dict[tuple[bytes, str], int] = {}

    def add_float_accessor(raw: bytes, acc_type: str, count: int, with_minmax: bool = False, vals: list[tuple[float, ...]] | None = None) -> int:
        cache_key = (raw, acc_type)
        if cache_key in float_acc_cache:
            return float_acc_cache[cache_key]
        bv_idx = append_bv(raw)
        acc: dict[str, Any] = {
            "bufferView": bv_idx,
            "componentType": 5126,
            "count": count,
            "type": acc_type,
        }
        if with_minmax and vals:
            n_c = len(vals[0])
            acc["min"] = [min(v[c] for v in vals) for c in range(n_c)]
            acc["max"] = [max(v[c] for v in vals) for c in range(n_c)]
        idx = len(out["accessors"])
        out["accessors"].append(acc)
        float_acc_cache[cache_key] = idx
        return idx

    kept_names: list[str] = []
    for anim, src_gltf, src_bin, is_ual2 in selected_anims:
        new_channels: list[dict[str, Any]] = []
        new_samplers: list[dict[str, Any]] = []
        src_nodes = src_gltf.get("nodes", [])

        for ch in anim.get("channels", []):
            tgt = ch.get("target", {})
            if "node" not in tgt:
                continue
            src_node_idx = tgt["node"]
            if is_ual2:
                nm = src_nodes[src_node_idx].get("name", "")
                if nm not in name_to_node1:
                    continue
                mapped_node = name_to_node1[nm]
            else:
                mapped_node = src_node_idx

            path_str = tgt.get("path", "")
            smp = anim["samplers"][ch["sampler"]]
            interp = smp.get("interpolation", "LINEAR")

            in_raw, in_acc = read_accessor_bytes(src_gltf, src_bin, smp["input"])
            out_raw, out_acc = read_accessor_bytes(src_gltf, src_bin, smp["output"])

            if (
                decimate_tol > 0.0
                and interp == "LINEAR"
                and in_acc["componentType"] == 5126
                and out_acc["componentType"] == 5126
                and out_acc["type"] in ("VEC3", "VEC4")
                and in_acc["count"] == out_acc["count"]
            ):
                times_t = unpack_floats(in_raw, 1)
                times = [t[0] for t in times_t]
                n_c = TYPE_COUNTS[out_acc["type"]]
                vals = unpack_floats(out_raw, n_c)
                is_q = (path_str == "rotation" and n_c == 4)
                tol = decimate_tol * (0.25 if is_q else 1.0)
                k_times, k_vals = decimate_channel_keyframes(times, vals, is_quat=is_q, tol=tol)
                in_raw = struct.pack(f"<{len(k_times)}f", *k_times)
                out_raw = pack_floats(k_vals)
                new_in = add_float_accessor(in_raw, "SCALAR", len(k_times), with_minmax=True, vals=[(t,) for t in k_times])
                new_out = add_float_accessor(out_raw, out_acc["type"], len(k_vals))
            else:
                # Copy verbatim with deduplication
                if in_acc["componentType"] == 5126:
                    t_vals = unpack_floats(in_raw, 1)
                    new_in = add_float_accessor(in_raw, "SCALAR", in_acc["count"], with_minmax=True, vals=t_vals)
                else:
                    bv_in = append_bv(in_raw)
                    in_acc["bufferView"] = bv_in
                    new_in = len(out["accessors"])
                    out["accessors"].append(in_acc)
                if out_acc["componentType"] == 5126:
                    new_out = add_float_accessor(out_raw, out_acc["type"], out_acc["count"])
                else:
                    bv_out = append_bv(out_raw)
                    out_acc["bufferView"] = bv_out
                    new_out = len(out["accessors"])
                    out["accessors"].append(out_acc)

            s_idx = len(new_samplers)
            new_samplers.append({"input": new_in, "output": new_out, "interpolation": interp})
            new_channels.append({"sampler": s_idx, "target": {"node": mapped_node, "path": path_str}})

        if new_channels:
            out["animations"].append({
                "name": anim["name"],
                "channels": new_channels,
                "samplers": new_samplers,
            })
            kept_names.append(anim["name"])

    write_glb(out_path, out, bytes(new_bin))
    bone_count = len(out["skins"][0]["joints"]) if out.get("skins") else 0
    return bone_count, kept_names, out_path.stat().st_size


def write_attribution(out_dir: Path, kept_names: list[str], rig_size: int, bone_count: int) -> None:
    lines = [
        "# 3D 资产版权与来源声明（CC0 1.0 Public Domain）",
        "",
        "本目录（`demo/assets/models/`）下全部 3D 模型、蒙皮骨骼与动作数据均采用 **CC0 1.0 Universal（公有领域，可自由商用与二次开发，无需署名但特此致谢）**：",
        "",
        "## 1. 核心 67 骨通用战斗人形骨骼（`ual_combat_rig.glb`）",
        "- **原作者**：[Quaternius](https://quaternius.com/) — *Universal Animation Library (Standard) 1 & 2*（CC0 1.0）",
        "- **开源镜像**：`NafisRayan/Animate-Rigged-Humanoid-No-Blender`（`UAL1_Standard.glb` + `UAL2_Standard.glb`）",
        f"- **裁剪构建**：由 `source-notes/build_3d_assets.py` 合并标准 {bone_count} 骨 UE5/Godot 人形蒙皮骨架与精选 **{len(kept_names)} 条** 战斗/连斩/闪避/翻滚/格挡/受击/轻功/施法/法相动作，剔除未引用二进制块后体积为 `{rig_size / (1024 * 1024):.2f} MB`。",
        "",
        "## 2. 武器、盔甲与场景组件（15 份 `.glb`）",
        "- **原作者**：[Quaternius](https://quaternius.com/)（CC0 1.0 Public Domain）",
        "- **开源镜像**：`trebeljahr/quaternius-showcase`（`public/glb/`）",
        "- **包含包**：",
        "  - `medieval_weapons_pack`：`Claymore.glb`（中世纪双手大剑）",
        "  - `single_knight_pack`：`Katana.glb`、`Sword.glb`、`Helmet1.glb`、`Helmet2.glb`、`Helmet3.glb`、`ShoulderPads.glb`",
        "  - `rpg_items_pack`：`Armor_Metal.glb`、`Armor_Black.glb`、`Armor_Golden.glb`",
        "  - `modular_dungeon_1`：`Arch.glb`、`Banner.glb`",
        "  - `modular_dungeon_pack`：`Candelabrum_tall.glb`",
        "  - `simple_nature_pack`：`Rock1.glb`、`Rock2.glb`",
        "",
        "## 3. Three.js 运行时",
        "- `demo/vendor/` 下 `three.module.min.js`、`GLTFLoader.js`、`SkeletonUtils.js`、`BufferGeometryUtils.js` 遵循 MIT License（见 `demo/vendor/LICENSE-three.txt`）。",
        "",
    ]
    (out_dir / "ATTRIBUTION.md").write_text("\n".join(lines), encoding="utf-8", newline="\n")


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        tmpd = Path(tmp)
        ual1 = tmpd / "UAL1_Standard.glb"
        ual2 = tmpd / "UAL2_Standard.glb"
        print("[1/3] Downloading UAL1 & UAL2 Standard GLBs via curl...")
        download(UAL1_URL, ual1)
        download(UAL2_URL, ual2)
        print(f"  UAL1: {ual1.stat().st_size / 1024:.1f} KB, UAL2: {ual2.stat().st_size / 1024:.1f} KB")

        print("[2/3] Merging & trimming ual_combat_rig.glb (target <= 4.0 MB)...")
        rig_out = OUT_DIR / "ual_combat_rig.glb"
        bone_count, kept_names, rig_size = build_merged_rig(ual1, ual2, rig_out, decimate_tol=0.0)
        print(f"  Raw merged size (0 decimation): {rig_size / (1024 * 1024):.2f} MB ({len(kept_names)} clips, {bone_count} bones)")

        for tol in (0.0004, 0.001, 0.0022, 0.004):
            if rig_size <= 3_950_000:
                break
            bone_count, kept_names, rig_size = build_merged_rig(ual1, ual2, rig_out, decimate_tol=tol)
            print(f"  Decimated (tol={tol}): {rig_size / (1024 * 1024):.2f} MB ({len(kept_names)} clips)")

        if rig_size > 4_000_000:
            raise SystemExit(f"ual_combat_rig.glb still exceeds 4 MB: {rig_size}")

        print("[3/3] Downloading 15 Quaternius CC0 weapon/armor/scene GLBs...")
        for rel_url, out_name in QUATERNIUS_ASSETS:
            dest = OUT_DIR / out_name
            download(f"{QUAT_BASE}/{rel_url}", dest)
            print(f"  [OK] {out_name}: {dest.stat().st_size / 1024:.1f} KB")

    write_attribution(OUT_DIR, kept_names, rig_size, bone_count)

    # Summary & total size check (< 7 MB)
    total_bytes = sum(p.stat().st_size for p in OUT_DIR.glob("*.glb"))
    missing = [n for n in CLIP_WHITELIST if n not in kept_names]
    print("\n=== Asset Build Summary ===")
    for p in sorted(OUT_DIR.iterdir()):
        print(f"  {p.name:28s} {p.stat().st_size / 1024:8.1f} KB")
    print(f"Total GLB size : {total_bytes / (1024 * 1024):.2f} MB (limit < 7.00 MB)")
    print(f"Skeleton bones : {bone_count}")
    print(f"Retained clips : {len(kept_names)} / {len(CLIP_WHITELIST)}")
    if missing:
        print(f"Not found in upstream UAL1/2 ({len(missing)}): {missing}")
    assert total_bytes < 7 * 1024 * 1024, f"Total models size exceeded 7 MB: {total_bytes}"
    print("[PASS] 3D GLB asset pipeline complete.")


if __name__ == "__main__":
    main()
