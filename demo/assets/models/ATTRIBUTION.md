# 3D 资产版权与来源声明（CC0 1.0 Public Domain）

本目录（`demo/assets/models/`）下全部 3D 模型、蒙皮骨骼与动作数据均采用 **CC0 1.0 Universal（公有领域，可自由商用与二次开发，无需署名但特此致谢）**：

## 1. 核心 67 骨通用战斗人形骨骼（`ual_combat_rig.glb`）
- **原作者**：[Quaternius](https://quaternius.com/) — *Universal Animation Library (Standard) 1 & 2*（CC0 1.0）
- **开源镜像**：`NafisRayan/Animate-Rigged-Humanoid-No-Blender`（`UAL1_Standard.glb` + `UAL2_Standard.glb`）
- **裁剪构建**：由 `source-notes/build_3d_assets.py` 合并标准 65 骨 UE5/Godot 人形蒙皮骨架与精选 **51 条** 战斗/连斩/闪避/翻滚/格挡/受击/轻功/施法/法相动作，剔除未引用二进制块后体积为 `3.02 MB`。

## 2. 武器、盔甲与场景组件（15 份 `.glb`）
- **原作者**：[Quaternius](https://quaternius.com/)（CC0 1.0 Public Domain）
- **开源镜像**：`trebeljahr/quaternius-showcase`（`public/glb/`）
- **包含包**：
  - `medieval_weapons_pack`：`Claymore.glb`（中世纪双手大剑）
  - `single_knight_pack`：`Katana.glb`、`Sword.glb`、`Helmet1.glb`、`Helmet2.glb`、`Helmet3.glb`、`ShoulderPads.glb`
  - `rpg_items_pack`：`Armor_Metal.glb`、`Armor_Black.glb`、`Armor_Golden.glb`
  - `modular_dungeon_1`：`Arch.glb`、`Banner.glb`
  - `modular_dungeon_pack`：`Candelabrum_tall.glb`
  - `simple_nature_pack`：`Rock1.glb`、`Rock2.glb`

## 3. Three.js 运行时
- `demo/vendor/` 下 `three.module.min.js`、`GLTFLoader.js`、`SkeletonUtils.js`、`BufferGeometryUtils.js` 遵循 MIT License（见 `demo/vendor/LICENSE-three.txt`）。
