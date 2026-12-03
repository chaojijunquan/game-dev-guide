# 3D 资产版权与来源声明（CC0 1.0 Public Domain）

本目录（`demo/assets/models/`）下全部 3D 模型、蒙皮骨骼、动捕 Root Motion 曲线与动作数据均采用 **CC0 1.0 Universal（公有领域，可自由商用与二次开发，无需署名但特此致谢）**：

## 1. 核心 65 骨通用战斗人形骨骼（`ual_combat_rig.glb` + `ual_root_motion.json`）
- **原作者**：[Quaternius](https://quaternius.com/) — *Universal Animation Library 1 & 2 (Full 254-Clip Edition + Root Motion)*（CC0 1.0）
- **开源镜像**：`tilakpatell/tilakverse-assets`（`UAL1.glb`、`UAL2.glb`、`UAL1_RM.glb`、`UAL2_RM.glb`）
- **裁剪构建**：由 `source-notes/build_3d_assets.py` 合并标准 65 骨 UE5/Godot 人形蒙皮骨架与精选 **85 条** 独立重剑/轻剑/专属 `_Rec` 收招/八向专注步伐/真闪避/轻功/受击/双手施法/法相变身动作（剥离非 `pelvis` 冗余常量平移与缩放通道，保留全骨高精度旋转），总体积 `2.63 MB`；同步抽取动捕步幅曲线 `ual_root_motion.json`（`27.2 KB`）。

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
