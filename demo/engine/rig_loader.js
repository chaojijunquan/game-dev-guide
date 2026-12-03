/**
 * rig_loader.js v2.0 - Capcom-Grade 3D Skinned Humanoid Combat & Animation Fluency Engine
 *
 * 6 Capcom Fluency Pillars built-in (100% backward-compatible with v1 API):
 *   1. InertialPoseBlender (David Bollo C2 quintic polynomial inertialization + LoopOnce clamp=true)
 *   2. ActionClipRunner.playStrikeWithRecovery (Strike -> dedicated _Rec -> Idle lifecycle)
 *   3. Non-linear Weight Velocity Curves (heavy_arc / snappy_whip / celestial_flow / linear)
 *   4. sampleRootMotionDelta (true mocap Root Motion displacement from ual_root_motion.json)
 *   5. Two-Bone Analytical Left-Arm IK (pommel / ricasso) + Focus Mode Upper-Body Tracking + Momentum Lean
 *   6. Living Hitstop 55Hz Impact Tremor + Unfrozen VerletCapeSolver spring cloth chain (CEDEC 2024)
 */
import * as THREE from '../vendor/three.module.min.js';
import { GLTFLoader } from '../vendor/GLTFLoader.js';
import * as SkeletonUtils from '../vendor/SkeletonUtils.js';

export const DEFAULT_MODEL_FILES = [
  'Claymore', 'Katana', 'Sword',
  'Helmet1', 'Helmet2', 'Helmet3', 'ShoulderPads',
  'Armor_Metal', 'Armor_Black', 'Armor_Golden',
  'Arch', 'Banner', 'Candelabrum_tall', 'Rock1', 'Rock2',
];

// Fallback aliases only used if a requested clip name is absent from ual_combat_rig.glb
export const CLIP_ALIASES = {
  Sword_Heavy_A: 'Sword_Heavy_Combo',
  Sword_Heavy_A_Rec: 'Sword_Regular_A_Rec',
  Sword_Heavy_B: 'Sword_Regular_B',
  Sword_Heavy_B_Rec: 'Sword_Regular_B_Rec',
  Sword_Heavy_C: 'Sword_Regular_C',
  Sword_Heavy_C_Rec: 'Sword_Regular_A_Rec',
  Sword_Heavy_D: 'Sword_Attack',
  Sword_GroundPound: 'Sword_Heavy_Combo',
  Sword_Light_A: 'Sword_Regular_A',
  Sword_Light_A_Rec: 'Sword_Regular_A_Rec',
  Sword_Light_B: 'Sword_Regular_B',
  Sword_Light_B_Rec: 'Sword_Regular_B_Rec',
  Sword_Light_C: 'Sword_Regular_C',
  Sword_Light_C_Rec: 'Sword_Regular_A_Rec',
  Sword_Light_D: 'Sword_Attack',
  Sword_Light_Combo: 'Sword_Regular_Combo',
  Sword_UpperCut: 'Melee_Hook',
  Sword_Aerial_A: 'NinjaJump_Idle_Loop',
  Sword_Aerial_A_Rec: 'NinjaJump_Land',
  Sword_Aerial_B: 'Sword_Attack',
  Dodge_Left: 'Slide_Start',
  Dodge_Right: 'Slide_Start',
  BackFlip: 'Roll',
  JogToFlip: 'Roll',
  KipUp: 'LayToIdle',
  NinjaJump_Double: 'NinjaJump_Idle_Loop',
  IdleToLay: 'Death01',
  Spell_Double_Enter: 'Spell_Simple_Enter',
  Spell_Double_Idle_Loop: 'Spell_Simple_Idle_Loop',
  Spell_Double_Shoot_Loop: 'Spell_Simple_Shoot',
  Spell_Double_Exit: 'Spell_Simple_Exit',
  MonsterTransformation: 'Spell_Simple_Enter',
};

const _assetCache = new Map();
const _IDENTITY_QUAT = new THREE.Quaternion();

/**
 * C2 Quintic decay curve w(u) = 1 - 10u^3 + 15u^4 - 6u^5 (w(0)=1, w(1)=0, zero 1st & 2nd derivatives at ends).
 */
export function quinticDecay(u) {
  const t = Math.max(0, Math.min(1, u));
  const t3 = t * t * t;
  return 1 - t3 * (10 - 15 * t + 6 * t * t);
}

/**
 * Capcom Non-linear Weight Velocity Curves (normalized so integral over [0,1] == 1.0).
 */
export const WEIGHT_PROFILES = {
  linear: () => 1.0,
  heavy_arc: (u) => {
    // Windup 0..0.38 @ 0.68x -> Whip 0.38..0.60 @ 1.68x -> Heavy drag 0.60..1.0 @ 0.76x (mean = 0.932)
    let raw;
    if (u < 0.34) raw = 0.68;
    else if (u < 0.42) raw = THREE.MathUtils.lerp(0.68, 1.68, THREE.MathUtils.smoothstep(u, 0.34, 0.42));
    else if (u < 0.56) raw = 1.68;
    else if (u < 0.64) raw = THREE.MathUtils.lerp(1.68, 0.76, THREE.MathUtils.smoothstep(u, 0.56, 0.64));
    else raw = 0.76;
    return raw / 0.932;
  },
  snappy_whip: (u) => {
    // Snappy start 0..0.28 @ 1.25x -> Cut 0.28..0.55 @ 1.52x -> Zanshin 0.55..1.0 @ 0.85x (mean = 1.143)
    let raw;
    if (u < 0.25) raw = 1.25;
    else if (u < 0.31) raw = THREE.MathUtils.lerp(1.25, 1.52, THREE.MathUtils.smoothstep(u, 0.25, 0.31));
    else if (u < 0.52) raw = 1.52;
    else if (u < 0.58) raw = THREE.MathUtils.lerp(1.52, 0.85, THREE.MathUtils.smoothstep(u, 0.52, 0.58));
    else raw = 0.85;
    return raw / 1.143;
  },
  celestial_flow: (u) => {
    // Gather 0..0.35 @ 0.78x -> Release 0.35..0.65 @ 1.42x -> Flowing 0.65..1.0 @ 0.90x (mean = 1.014)
    let raw;
    if (u < 0.31) raw = 0.78;
    else if (u < 0.39) raw = THREE.MathUtils.lerp(0.78, 1.42, THREE.MathUtils.smoothstep(u, 0.31, 0.39));
    else if (u < 0.61) raw = 1.42;
    else if (u < 0.69) raw = THREE.MathUtils.lerp(1.42, 0.90, THREE.MathUtils.smoothstep(u, 0.61, 0.69));
    else raw = 0.90;
    return raw / 1.014;
  },
};

/**
 * Sample world-space Root Motion (dx, dz) increment between prevNormT and currNormT.
 */
export function sampleRootMotionDelta(rootMotionMap, clipName, prevNormT, currNormT, facingYaw = 0) {
  if (!rootMotionMap || !clipName) return { dx: 0, dz: 0, localDx: 0, localDz: 0 };
  const entry = rootMotionMap[clipName] || rootMotionMap[CLIP_ALIASES[clipName]];
  if (!entry || !entry.samples || entry.samples.length < 2) {
    return { dx: 0, dz: 0, localDx: 0, localDz: 0 };
  }
  const samples = entry.samples;
  const n = samples.length;
  const evalAt = (norm) => {
    const t = Math.max(0, Math.min(1, norm));
    const idxF = t * (n - 1);
    const i0 = Math.floor(idxF);
    const i1 = Math.min(n - 1, i0 + 1);
    const frac = idxF - i0;
    return [
      samples[i0][0] + (samples[i1][0] - samples[i0][0]) * frac,
      samples[i0][1] + (samples[i1][1] - samples[i0][1]) * frac,
    ];
  };

  let lx = 0;
  let lz = 0;
  if (currNormT >= prevNormT) {
    const p0 = evalAt(prevNormT);
    const p1 = evalAt(currNormT);
    lx = p1[0] - p0[0];
    lz = p1[1] - p0[1];
  } else {
    // Handle looping wrap cleanly
    const p0 = evalAt(prevNormT);
    const pEnd = samples[n - 1];
    const pStart = samples[0];
    const p1 = evalAt(currNormT);
    lx = (pEnd[0] - p0[0]) + (p1[0] - pStart[0]);
    lz = (pEnd[1] - p0[1]) + (p1[1] - pStart[1]);
  }

  const c = Math.cos(facingYaw);
  const s = Math.sin(facingYaw);
  const dx = lx * c + lz * s;
  const dz = -lx * s + lz * c;
  return { dx, dz, localDx: lx, localDz: lz };
}

/**
 * Load and cache ual_combat_rig.glb, ual_root_motion.json, and modular Quaternius CC0 GLBs.
 */
export async function loadCombatAssets(basePath = './assets/models', extraNames = []) {
  const cleanBase = basePath.replace(/\/+$/, '');
  const names = Array.from(new Set([...DEFAULT_MODEL_FILES, ...extraNames]));
  const cacheKey = `${cleanBase}|${names.join(',')}`;
  if (_assetCache.has(cacheKey)) {
    return _assetCache.get(cacheKey);
  }

  const loader = new GLTFLoader();
  const loadOne = (url) => new Promise((resolve, reject) => {
    loader.load(url, resolve, undefined, (err) => reject(new Error(`Failed to load ${url}: ${err?.message || err}`)));
  });

  const promise = (async () => {
    const [rigGltf, rootMotion] = await Promise.all([
      loadOne(`${cleanBase}/ual_combat_rig.glb`),
      fetch(`${cleanBase}/ual_root_motion.json`)
        .then((r) => (r.ok ? r.json() : {}))
        .catch(() => ({})),
    ]);

    const clipsByName = {};
    for (const clip of rigGltf.animations || []) {
      clipsByName[clip.name] = clip;
    }

    const models = {};
    await Promise.all(names.map(async (name) => {
      const file = name.endsWith('.glb') ? name : `${name}.glb`;
      const key = name.replace(/\.glb$/i, '');
      try {
        const gltf = await loadOne(`${cleanBase}/${file}`);
        models[key] = gltf.scene;
      } catch (err) {
        console.warn(`[rig_loader] optional model skipped (${file}):`, err.message);
      }
    }));

    return {
      rigGltf,
      clipsByName,
      clipNames: Object.keys(clipsByName),
      models,
      rootMotion: rootMotion || {},
      cloneModel(name) {
        const key = name.replace(/\.glb$/i, '');
        const src = models[key];
        return src ? src.clone(true) : null;
      },
    };
  })();

  _assetCache.set(cacheKey, promise);
  return promise;
}

/**
 * Procedurally construct a high-dynamic studio light-box environment map using PMREMGenerator.
 */
export function createStudioEnvMap(renderer, preset = 'fantasy') {
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const presets = {
    fantasy: {
      exposure: 1.18,
      bg: 0x161926,
      hemiSky: 0x8aa8e8,
      hemiGnd: 0x3b2416,
      lights: [
        { pos: [6, 8, 6], col: 0xffd296, size: [6, 4], int: 4.5 },
        { pos: [-7, 5, -4], col: 0x6ea8ff, size: [6, 5], int: 3.4 },
        { pos: [0, 10, 0], col: 0xfff0d6, size: [8, 8], int: 2.6 },
        { pos: [0, 2, -9], col: 0xff7b42, size: [7, 3], int: 2.8 },
      ],
    },
    wuxia: {
      exposure: 1.15,
      bg: 0x182524,
      hemiSky: 0xcbe8df,
      hemiGnd: 0x1d2b24,
      lights: [
        { pos: [5, 9, 5], col: 0xf4fff8, size: [7, 5], int: 4.0 },
        { pos: [-8, 5, -5], col: 0x68d4b0, size: [6, 5], int: 3.2 },
        { pos: [0, 10, 0], col: 0xdff2ec, size: [9, 9], int: 2.8 },
        { pos: [4, 2, -8], col: 0xffc87a, size: [5, 3], int: 2.2 },
      ],
    },
    xianxia: {
      exposure: 1.22,
      bg: 0x14152c,
      hemiSky: 0xb8a4ff,
      hemiGnd: 0x262042,
      lights: [
        { pos: [6, 9, 5], col: 0xffe49c, size: [7, 5], int: 4.8 },
        { pos: [-7, 6, -5], col: 0x9b6dff, size: [7, 5], int: 4.2 },
        { pos: [0, 11, 0], col: 0x73e8ff, size: [8, 8], int: 3.0 },
        { pos: [0, 2, -9], col: 0xffd066, size: [7, 3], int: 3.0 },
      ],
    },
  };
  const cfg = presets[preset] || presets.fantasy;
  renderer.toneMappingExposure = cfg.exposure;

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(cfg.bg);
  envScene.add(new THREE.HemisphereLight(cfg.hemiSky, cfg.hemiGnd, 1.4));

  for (const l of cfg.lights) {
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(l.col).multiplyScalar(l.int),
      side: THREE.DoubleSide,
    });
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(l.size[0], l.size[1]), mat);
    panel.position.set(l.pos[0], l.pos[1], l.pos[2]);
    panel.lookAt(0, 1.2, 0);
    envScene.add(panel);
  }

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const rt = pmrem.fromScene(envScene, 0.04);
  pmrem.dispose();
  envScene.traverse((o) => {
    if (o.isMesh) {
      o.geometry?.dispose();
      o.material?.dispose();
    }
  });
  return rt.texture;
}

function prepareNormalizedModel(srcModel, targetSize, options = {}) {
  const wrapper = new THREE.Group();
  const inner = srcModel.clone(true);
  inner.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(inner);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const maxDim = Math.max(size.x, size.y, size.z, 1e-5);
  const s = targetSize / maxDim;
  inner.scale.multiplyScalar(s);

  inner.updateMatrixWorld(true);
  const box2 = new THREE.Box3().setFromObject(inner);
  const center2 = new THREE.Vector3();
  const size2 = new THREE.Vector3();
  box2.getCenter(center2);
  box2.getSize(size2);

  if (options.pivotMode === 'grip') {
    let axis = 'z';
    if (size2.y >= size2.x && size2.y >= size2.z) axis = 'y';
    else if (size2.x >= size2.y && size2.x >= size2.z) axis = 'x';

    const holder = new THREE.Group();
    const gripRatio = options.gripRatio !== undefined ? options.gripRatio : 0.16;
    if (axis === 'z') {
      const gripZ = box2.min.z + size2.z * gripRatio;
      inner.position.set(-center2.x, -center2.y, -gripZ);
      holder.add(inner);
      holder.rotation.x = -Math.PI / 2;
    } else if (axis === 'x') {
      const gripX = box2.min.x + size2.x * gripRatio;
      inner.position.set(-gripX, -center2.y, -center2.z);
      holder.add(inner);
      holder.rotation.z = Math.PI / 2;
    } else {
      const gripY = box2.min.y + size2.y * gripRatio;
      inner.position.set(-center2.x, -gripY, -center2.z);
      holder.add(inner);
    }
    wrapper.add(holder);
    const totalLen = Math.max(size2.x, size2.y, size2.z);
    return {
      group: wrapper,
      length: totalLen,
      gripOffset: totalLen * gripRatio,
    };
  }

  inner.position.set(-center2.x, -center2.y, -center2.z);
  wrapper.add(inner);
  return { group: wrapper, size: size2 };
}

function applyPbrTint(object, tintHex, metalness, roughness, emissiveHex = 0x000000, emissiveIntensity = 0) {
  object.traverse((node) => {
    if (!node.isMesh) return;
    node.castShadow = true;
    node.receiveShadow = true;
    const mats = Array.isArray(node.material) ? node.material : [node.material];
    const nextMats = mats.map((m) => {
      const cloned = m ? m.clone() : new THREE.MeshStandardMaterial();
      if (tintHex !== undefined && tintHex !== null && cloned.color) {
        cloned.color.setHex(tintHex);
      }
      if ('metalness' in cloned && metalness !== undefined) cloned.metalness = metalness;
      if ('roughness' in cloned && roughness !== undefined) cloned.roughness = roughness;
      if ('envMapIntensity' in cloned) cloned.envMapIntensity = 1.35;
      if (cloned.emissive && emissiveHex) {
        cloned.emissive.setHex(emissiveHex);
        cloned.emissiveIntensity = emissiveIntensity;
      }
      return cloned;
    });
    node.material = Array.isArray(node.material) ? nextMats : nextMats[0];
  });
}

/**
 * Pillar 1: David Bollo C2 Quintic Inertial Pose Blender.
 * Eliminates linear crossFadeTo limb collapse and instant-cancel snapping.
 */
export class InertialPoseBlender {
  constructor(rigRoot) {
    this.bones = [];
    this.pelvis = null;
    rigRoot.traverse((o) => {
      if (o.isBone) {
        this.bones.push(o);
        if (o.name === 'pelvis') this.pelvis = o;
      }
    });
    this.srcQuats = this.bones.map(() => new THREE.Quaternion());
    this.deltaQuats = this.bones.map(() => new THREE.Quaternion());
    this.srcPelvisPos = new THREE.Vector3();
    this.deltaPelvisPos = new THREE.Vector3();
    this.tmpQ = new THREE.Quaternion();
    this.active = false;
    this.elapsed = 0;
    this.duration = 0.11;
    this.lastWeight = 0;
    this.transitionsCount = 0;
  }

  captureSourcePose() {
    for (let i = 0; i < this.bones.length; i++) {
      this.srcQuats[i].copy(this.bones[i].quaternion);
    }
    if (this.pelvis) {
      this.srcPelvisPos.copy(this.pelvis.position);
    }
  }

  beginBlendFromCaptured(fadeDuration) {
    const dur = Math.max(0.001, Number(fadeDuration) || 0.11);
    for (let i = 0; i < this.bones.length; i++) {
      const dstQ = this.bones[i].quaternion;
      // deltaQ = dstQ^-1 * srcQ  so that dstQ * deltaQ == srcQ at u=0
      this.tmpQ.copy(dstQ).invert();
      this.deltaQuats[i].copy(this.tmpQ).multiply(this.srcQuats[i]);
      if (this.deltaQuats[i].w < 0) {
        this.deltaQuats[i].set(
          -this.deltaQuats[i].x,
          -this.deltaQuats[i].y,
          -this.deltaQuats[i].z,
          -this.deltaQuats[i].w
        );
      }
      this.deltaQuats[i].normalize();
    }
    if (this.pelvis) {
      this.deltaPelvisPos.copy(this.srcPelvisPos).sub(this.pelvis.position);
    }
    this.elapsed = 0;
    this.duration = dur;
    this.active = true;
    this.lastWeight = 1.0;
    this.transitionsCount++;
  }

  apply(dtSec) {
    if (!this.active) {
      this.lastWeight = 0;
      return;
    }
    this.elapsed += dtSec;
    const u = this.elapsed / this.duration;
    if (u >= 1.0) {
      this.active = false;
      this.lastWeight = 0;
      return;
    }
    const w = quinticDecay(u);
    this.lastWeight = w;
    for (let i = 0; i < this.bones.length; i++) {
      const dq = this.deltaQuats[i];
      // Skip near-identity offsets for speed
      if (1.0 - dq.w < 1e-6) continue;
      this.tmpQ.copy(_IDENTITY_QUAT).slerp(dq, w);
      this.bones[i].quaternion.multiply(this.tmpQ).normalize();
    }
    if (this.pelvis && this.deltaPelvisPos.lengthSq() > 1e-8) {
      this.pelvis.position.addScaledVector(this.deltaPelvisPos, w);
    }
  }

  getStats() {
    return {
      active: this.active,
      elapsed: this.elapsed,
      duration: this.duration,
      weight: this.lastWeight,
      blendCount: this.transitionsCount,
      transitionsCount: this.transitionsCount,
    };
  }
}

/**
 * Pillar 6: Unfrozen Multi-Row Verlet/Spring Cape Solver (runs on rawDt, immune to hitstop freeze).
 */
export class VerletCapeSolver {
  constructor(capeMesh, cols = 5, rows = 9) {
    this.mesh = capeMesh;
    this.cols = cols;
    this.rows = rows;
    const pos = capeMesh.geometry.attributes.position;
    this.restPos = new Float32Array(pos.array);
    this.offsetsZ = new Float32Array(rows);
    this.velZ = new Float32Array(rows);
    this.offsetsX = new Float32Array(rows);
    this.velX = new Float32Array(rows);
    this.prevWorldPos = new THREE.Vector3();
    this.hasPrev = false;
    this.time = 0;
  }

  update(rawDt, worldAnchorObj, hitstopActive = false) {
    if (!this.mesh || !worldAnchorObj) return;
    const dt = Math.min(0.033, Math.max(0.001, rawDt));
    this.time += dt;

    const curWorld = new THREE.Vector3();
    worldAnchorObj.getWorldPosition(curWorld);
    let speed = 0;
    let latVel = 0;
    if (this.hasPrev) {
      const dx = (curWorld.x - this.prevWorldPos.x) / dt;
      const dz = (curWorld.z - this.prevWorldPos.z) / dt;
      speed = Math.min(8, Math.hypot(dx, dz));
      latVel = THREE.MathUtils.clamp(dx * 0.12, -1.5, 1.5);
    }
    this.prevWorldPos.copy(curWorld);
    this.hasPrev = true;

    // During hitstop, inject forward-billow wind impulse so cape surges dynamically while fighter freezes!
    const billowDrive = hitstopActive ? 0.34 : (0.06 + speed * 0.085);
    const stiffness = 36.0;
    const damping = 7.2;

    for (let r = 1; r < this.rows; r++) {
      const rowT = r / (this.rows - 1);
      const flutter = Math.sin(this.time * 7.5 - r * 0.72) * (0.028 + speed * 0.012) * rowT;
      const targetZ = -(billowDrive * rowT * rowT) + flutter;
      const targetX = -latVel * 0.14 * rowT + Math.cos(this.time * 5.2 - r * 0.6) * 0.016 * rowT;

      const az = stiffness * (targetZ - this.offsetsZ[r]) - damping * this.velZ[r];
      this.velZ[r] += az * dt;
      this.offsetsZ[r] += this.velZ[r] * dt;

      const ax = stiffness * (targetX - this.offsetsX[r]) - damping * this.velX[r];
      this.velX[r] += ax * dt;
      this.offsetsX[r] += this.velX[r] * dt;
    }

    const pos = this.mesh.geometry.attributes.position;
    for (let r = 0; r < this.rows; r++) {
      const oz = this.offsetsZ[r];
      const ox = this.offsetsX[r];
      const liftY = Math.min(0.18, Math.abs(oz) * 0.24);
      for (let c = 0; c < this.cols; c++) {
        const idx = r * this.cols + c;
        const b3 = idx * 3;
        const edgeRipple = Math.sin(this.time * 9.0 + c * 1.1 - r * 0.8) * 0.012 * (r / (this.rows - 1));
        pos.setXYZ(
          idx,
          this.restPos[b3] + ox,
          this.restPos[b3 + 1] + liftY,
          this.restPos[b3 + 2] + oz + edgeRipple
        );
      }
    }
    pos.needsUpdate = true;
    this.mesh.geometry.computeVertexNormals();
  }
}

/**
 * Analytical Two-Bone Law-of-Cosines IK solver for left arm gripping pommel or ricasso.
 * Strictly clamps target distance [0.15L, 0.985L] and locks outward/downward pole vector.
 */
function solveLeftArmTwoBoneIK(fighter, targetWorldPos, weight) {
  const { upperarm_l: upper, lowerarm_l: lower, hand_l: hand, spine_03: chest } = fighter.bones;
  if (!upper || !lower || !hand || weight <= 0.005) return;

  fighter.root.updateMatrixWorld(true);
  const A = new THREE.Vector3();
  const B = new THREE.Vector3();
  const C = new THREE.Vector3();
  upper.getWorldPosition(A);
  lower.getWorldPosition(B);
  hand.getWorldPosition(C);

  const L1 = A.distanceTo(B);
  const L2 = B.distanceTo(C);
  const totalL = L1 + L2;
  if (L1 < 1e-4 || L2 < 1e-4) return;

  const toTarget = new THREE.Vector3().subVectors(targetWorldPos, A);
  const rawDist = toTarget.length();
  // Smooth comfort attenuation: if target swings behind torso or beyond arm reach, release cleanly instead of clipping chest
  const localT = targetWorldPos.clone();
  fighter.root.worldToLocal(localT);
  const reachFactor = 1.0 - THREE.MathUtils.smoothstep(rawDist, totalL * 0.88, totalL * 1.12);
  const frontFactor = THREE.MathUtils.smoothstep(localT.z, -0.16, 0.08);
  const effWeight = weight * reachFactor * frontFactor;
  if (effWeight <= 0.01) return;

  const d = THREE.MathUtils.clamp(rawDist, totalL * 0.15, totalL * 0.985);
  const dir = rawDist > 1e-5 ? toTarget.clone().divideScalar(rawDist) : new THREE.Vector3(0, -1, 0);

  // Natural outward-left + downward + slightly back elbow pole vector relative to chest
  const chestQuat = new THREE.Quaternion();
  if (chest) chest.getWorldQuaternion(chestQuat);
  else fighter.root.getWorldQuaternion(chestQuat);

  const poleDir = new THREE.Vector3(0.82, -0.45, -0.35).applyQuaternion(chestQuat).normalize();
  // Orthogonalize pole against dir
  const bendAxis = new THREE.Vector3().crossVectors(dir, poleDir);
  if (bendAxis.lengthSq() < 1e-6) {
    bendAxis.set(0, 1, 0).cross(dir);
  }
  bendAxis.normalize();
  const orthoPole = new THREE.Vector3().crossVectors(bendAxis, dir).normalize();

  // Law of cosines for shoulder angle alpha
  const cosAlpha = THREE.MathUtils.clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1);
  const sinAlpha = Math.sqrt(Math.max(0, 1 - cosAlpha * cosAlpha));
  const desiredB = A.clone()
    .addScaledVector(dir, L1 * cosAlpha)
    .addScaledVector(orthoPole, L1 * sinAlpha);

  // Rotate upperarm_l so current (B - A) aligns with (desiredB - A)
  const curUpperDir = new THREE.Vector3().subVectors(B, A).normalize();
  const desUpperDir = new THREE.Vector3().subVectors(desiredB, A).normalize();
  const deltaUpperWorld = new THREE.Quaternion().setFromUnitVectors(curUpperDir, desUpperDir);

  const parentUpperWorldQ = new THREE.Quaternion();
  upper.parent.getWorldQuaternion(parentUpperWorldQ);
  const curUpperWorldQ = new THREE.Quaternion();
  upper.getWorldQuaternion(curUpperWorldQ);
  const goalUpperWorldQ = deltaUpperWorld.clone().multiply(curUpperWorldQ);
  const goalUpperLocalQ = parentUpperWorldQ.clone().invert().multiply(goalUpperWorldQ).normalize();
  upper.quaternion.slerp(goalUpperLocalQ, effWeight).normalize();

  // Recompute lowerarm_l & hand_l world positions after upper arm adjustment
  upper.updateMatrixWorld(true);
  lower.getWorldPosition(B);
  hand.getWorldPosition(C);
  const curLowerDir = new THREE.Vector3().subVectors(C, B).normalize();
  const desLowerDir = new THREE.Vector3().subVectors(targetWorldPos, B).normalize();
  if (desLowerDir.lengthSq() > 1e-6) {
    const deltaLowerWorld = new THREE.Quaternion().setFromUnitVectors(curLowerDir, desLowerDir);
    const parentLowerWorldQ = new THREE.Quaternion();
    lower.parent.getWorldQuaternion(parentLowerWorldQ);
    const curLowerWorldQ = new THREE.Quaternion();
    lower.getWorldQuaternion(curLowerWorldQ);
    const goalLowerWorldQ = deltaLowerWorld.clone().multiply(curLowerWorldQ);
    const goalLowerLocalQ = parentLowerWorldQ.clone().invert().multiply(goalLowerWorldQ).normalize();
    lower.quaternion.slerp(goalLowerLocalQ, effWeight).normalize();
    lower.updateMatrixWorld(true);
  }
}

/**
 * ActionClipRunner v2.0 - C2 Inertialization + Strike->Recovery chains + Weight Curves + Living Hitstop.
 */
export class ActionClipRunner {
  constructor(rigRoot, clipsByName) {
    this.rigRoot = rigRoot;
    this.mixer = new THREE.AnimationMixer(rigRoot);
    this.clipsByName = clipsByName || {};
    this.actions = new Map();
    this.currentAction = null;
    this.currentName = '';
    this.slowMoScale = 1.0;
    this.hitstopActive = false;
    this.hitstopMeta = { active: false, role: 'attacker', hitDir: null };

    // Pillar 1: C2 Inertial Pose Blender + clean pose cache (prevents Three.js PropertyMixer cache drift on constant tracks)
    this.blender = new InertialPoseBlender(rigRoot);
    this._cleanQuats = this.blender.bones.map((b) => b.quaternion.clone());
    this._cleanPelvisPos = this.blender.pelvis ? this.blender.pelvis.position.clone() : new THREE.Vector3();
    this._hasCleanPose = false;
    this.baseTimeScale = 1.0;
    this.weightProfile = 'linear';
    this.prevNormTime = 0;

    // Pillar 2: Strike -> Recovery -> Idle chain state
    this._recoveryChain = null;
    this._postUpdateHooks = [];
  }

  _saveCleanPose() {
    const bones = this.blender.bones;
    for (let i = 0; i < bones.length; i++) {
      this._cleanQuats[i].copy(bones[i].quaternion);
    }
    if (this.blender.pelvis) {
      this._cleanPelvisPos.copy(this.blender.pelvis.position);
    }
    this._hasCleanPose = true;
  }

  _restoreCleanPose() {
    if (!this._hasCleanPose) return;
    const bones = this.blender.bones;
    for (let i = 0; i < bones.length; i++) {
      bones[i].quaternion.copy(this._cleanQuats[i]);
    }
    if (this.blender.pelvis) {
      this.blender.pelvis.position.copy(this._cleanPelvisPos);
    }
  }

  get isInertialBlending() {
    return this.blender.active;
  }

  getInertialStats() {
    return this.blender.getStats();
  }

  addPostUpdateHook(fn) {
    if (typeof fn === 'function') this._postUpdateHooks.push(fn);
  }

  resolveClip(name) {
    if (!name) return null;
    if (this.clipsByName[name]) return this.clipsByName[name];
    const aliased = CLIP_ALIASES[name];
    if (aliased && this.clipsByName[aliased]) return this.clipsByName[aliased];
    const lower = name.toLowerCase();
    for (const k of Object.keys(this.clipsByName)) {
      if (k.toLowerCase() === lower) return this.clipsByName[k];
    }
    return this.clipsByName.Sword_Idle || this.clipsByName.Idle_Loop || Object.values(this.clipsByName)[0] || null;
  }

  getAction(name) {
    const clip = this.resolveClip(name);
    if (!clip) return null;
    if (!this.actions.has(clip.name)) {
      this.actions.set(clip.name, this.mixer.clipAction(clip));
    }
    return this.actions.get(clip.name);
  }

  /**
   * Play clip via C2 quintic inertialization (no linear crossFadeTo collapse).
   * LoopOnce defaults to clamp = true to prevent 1-frame snap-back to frame 0 / T-pose!
   */
  play(name, opts = {}) {
    const {
      fade = 0.11,
      loop = true,
      timeScale = 1.0,
      clamp = undefined,
      targetDuration = null,
      startAt = 0,
      forceRestart = false,
      weightProfile = 'linear',
      _preserveChain = false,
    } = opts;

    if (!_preserveChain) {
      this._recoveryChain = null;
    }

    const action = this.getAction(name);
    if (!action) return null;

    const clip = action.getClip();
    const resolvedName = clip.name;
    const computedScale = targetDuration && targetDuration > 0 ? clip.duration / targetDuration : timeScale;

    if (this.currentAction === action && !forceRestart && action.isRunning()) {
      this.baseTimeScale = computedScale;
      this.weightProfile = WEIGHT_PROFILES[weightProfile] ? weightProfile : 'linear';
      action.setEffectiveTimeScale(computedScale);
      return action;
    }

    // 1. Snapshot exact live pose (including any active inertial residue / procedural layers) BEFORE switching
    const shouldBlend = this.currentAction !== null && fade > 0.001;
    if (shouldBlend) {
      this.blender.captureSourcePose();
    }

    // 2. Restore clean mixer pose before stopping/switching so Three.js PropertyMixer cache stays 100% synced
    this._restoreCleanPose();

    // 3. Hard-switch to single active track at weight 1.0 (zero double-clip linear mushing)
    if (this.currentAction && this.currentAction !== action) {
      this.currentAction.stop();
    }

    const effectiveClamp = clamp !== undefined ? !!clamp : !loop;
    action.enabled = true;
    action.reset();
    action.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
    action.clampWhenFinished = effectiveClamp;
    action.setEffectiveWeight(1.0);
    action.setEffectiveTimeScale(computedScale);
    if (startAt > 0) {
      action.time = Math.min(startAt, Math.max(0, clip.duration - 1e-4));
    }
    action.play();

    this.currentAction = action;
    this.currentName = resolvedName;
    this.baseTimeScale = computedScale;
    this.weightProfile = WEIGHT_PROFILES[weightProfile] ? weightProfile : 'linear';
    this.prevNormTime = clip.duration > 0 ? action.time / clip.duration : 0;

    // 4. Evaluate target pose at frame 0/startAt immediately, cache clean pose, and initialize C2 quintic delta
    this.mixer.update(0);
    this._saveCleanPose();
    if (shouldBlend) {
      this.blender.beginBlendFromCaptured(fade);
      this.blender.apply(0);
    } else {
      this.blender.active = false;
    }

    return action;
  }

  /**
   * Pillar 2: Play Strike -> automatic inertial transition into dedicated _Rec -> Idle.
   */
  playStrikeWithRecovery(strikeName, recName, opts = {}) {
    const {
      fade = 0.09,
      recFade = 0.10,
      idleFade = 0.14,
      idleClip = 'Sword_Idle',
      recHandoverNorm = 0.94,
      recTimeScale = 1.0,
      timeScale = 1.0,
      targetDuration = null,
      weightProfile = 'heavy_arc',
      startAt = 0,
      onRecoveryStart = null,
      onComplete = null,
    } = opts;

    this._recoveryChain = {
      stage: 'strike',
      recName: recName || null,
      recFade,
      recTimeScale,
      idleClip,
      idleFade,
      recHandoverNorm,
      onRecoveryStart,
      onComplete,
    };

    return this.play(strikeName, {
      fade,
      loop: false,
      clamp: true,
      timeScale,
      targetDuration,
      weightProfile,
      startAt,
      forceRestart: true,
      _preserveChain: true,
    });
  }

  setSlowMo(scale) {
    this.slowMoScale = Math.max(0.05, Number(scale) || 1.0);
    if (!this.hitstopActive) {
      this.mixer.timeScale = this.slowMoScale;
    }
  }

  setHitstop(active, meta = {}) {
    this.hitstopActive = !!active;
    this.mixer.timeScale = this.hitstopActive ? 0.02 : this.slowMoScale;
    this.hitstopMeta = {
      active: this.hitstopActive,
      role: meta.role || 'attacker',
      hitDir: meta.hitDir || null,
    };
  }

  update(dtSec) {
    if (!this.currentAction) {
      return { currentName: '', time: 0, duration: 0, normalizedTime: 0, prevNormalizedTime: 0, isInertialBlending: false };
    }

    const dur = this.currentAction.getClip().duration || 1;
    const prevNorm = Math.min(1, this.currentAction.time / dur);
    this.prevNormTime = prevNorm;

    // Pillar 3: Apply Capcom non-linear weight curve speed modulation
    const profFn = WEIGHT_PROFILES[this.weightProfile] || WEIGHT_PROFILES.linear;
    const weightMult = profFn(prevNorm);
    this.currentAction.setEffectiveTimeScale(this.baseTimeScale * weightMult);

    // Restore clean base pose so Three.js PropertyMixer cache hits stay exact, then advance mixer
    this._restoreCleanPose();
    this.mixer.update(dtSec);
    this._saveCleanPose();

    // Apply C2 quintic inertial pose decay (paused during hitstop freeze so pose stays razor-locked)
    const blendDt = this.hitstopActive ? dtSec * 0.02 : dtSec * this.slowMoScale;
    this.blender.apply(blendDt);

    const curTime = this.currentAction.time;
    const normT = Math.min(1, curTime / dur);

    // Pillar 2: Advance Strike -> _Rec -> Idle chain automatically if not cancelled
    if (this._recoveryChain && !this.hitstopActive) {
      const ch = this._recoveryChain;
      if (ch.stage === 'strike' && normT >= ch.recHandoverNorm) {
        if (ch.recName) {
          ch.stage = 'recovery';
          this.play(ch.recName, {
            fade: ch.recFade,
            loop: false,
            clamp: true,
            timeScale: ch.recTimeScale,
            weightProfile: 'linear',
            forceRestart: true,
            _preserveChain: true,
          });
          if (ch.onRecoveryStart) ch.onRecoveryStart();
        } else {
          this._recoveryChain = null;
          if (ch.idleClip) this.play(ch.idleClip, { fade: ch.idleFade, loop: true });
          if (ch.onComplete) ch.onComplete();
        }
      } else if (ch.stage === 'recovery' && normT >= 0.96) {
        this._recoveryChain = null;
        if (ch.idleClip) this.play(ch.idleClip, { fade: ch.idleFade, loop: true });
        if (ch.onComplete) ch.onComplete();
      }
    }

    // Run post-animation procedural layers (Two-Hand IK, Focus Tracking, Momentum Lean)
    for (const hook of this._postUpdateHooks) {
      hook(dtSec);
    }

    const activeDur = this.currentAction.getClip().duration || 1;
    const activeTime = this.currentAction.time;
    return {
      currentName: this.currentName,
      time: activeTime,
      duration: activeDur,
      normalizedTime: Math.min(1, activeTime / activeDur),
      prevNormalizedTime: prevNorm,
      isInertialBlending: this.blender.active,
    };
  }
}

/**
 * Spawn an independent 65-bone skinned fighter with calibrated PBR styling, two-handed pommel/ricasso
 * grip anchors, Analytical Left-Arm IK, Focus Mode upper-body tracking, Momentum Lean, Living Hitstop
 * jitter, and unfrozen VerletCapeSolver spring cloth.
 */
export function spawnFighter(assets, config = {}) {
  const {
    bodyColor = 0x3b4863,
    bodyMetalness = 0.55,
    bodyRoughness = 0.38,
    accentColor = 0xb82d3e,
    weapon = 'Claymore',
    weaponLength = null,
    weaponTint = null,
    weaponEmissive = 0x000000,
    weaponEmissiveIntensity = 0,
    helmet = 'Helmet1',
    helmetTint = 0xcfd7e6,
    shoulders = 'ShoulderPads',
    shouldersTint = 0xbec9dc,
    armor = null,
    armorTint = null,
    capeColor = null,
    scale = 1.0,
    initialClip = 'Sword_Idle',
    twoHandMode = 'off', // 'pommel' | 'ricasso' | 'off'
  } = config;

  const root = new THREE.Group();
  const rig = SkeletonUtils.clone(assets.rigGltf.scene);
  root.add(rig);

  const bones = {};
  const skinnedMeshes = [];

  rig.traverse((obj) => {
    if (obj.isBone) bones[obj.name] = obj;
    if (obj.isSkinnedMesh || obj.isMesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
      obj.frustumCulled = false;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      const styled = mats.map((m) => new THREE.MeshStandardMaterial({
        color: bodyColor,
        metalness: bodyMetalness,
        roughness: bodyRoughness,
        envMapIntensity: 1.3,
        map: m?.map || null,
        normalMap: m?.normalMap || null,
      }));
      obj.material = Array.isArray(obj.material) ? styled : styled[0];
      if (obj.isSkinnedMesh) skinnedMeshes.push(obj);
    }
  });

  // 1. Helmet (calibrated full cranium coverage)
  let helmetGroup = null;
  if (helmet && bones.Head && assets.models[helmet]) {
    const { group } = prepareNormalizedModel(assets.models[helmet], 0.37);
    group.position.set(0, 0.12, 0.012);
    group.rotation.set(-0.08, 0, 0);
    applyPbrTint(group, helmetTint, 0.84, 0.24);
    bones.Head.add(group);
    helmetGroup = group;
  }

  // 2. ShoulderPads
  let shouldersGroup = null;
  if (shoulders && bones.spine_03 && assets.models[shoulders]) {
    const { group } = prepareNormalizedModel(assets.models[shoulders], 0.64);
    group.position.set(0, 0.175, -0.015);
    applyPbrTint(group, shouldersTint, 0.84, 0.25);
    bones.spine_03.add(group);
    shouldersGroup = group;
  }

  // 3. Chest Armor
  let armorGroup = null;
  if (armor && bones.spine_02 && assets.models[armor]) {
    const { group } = prepareNormalizedModel(assets.models[armor], 0.50);
    group.position.set(0, 0.09, 0.01);
    applyPbrTint(group, armorTint, 0.85, 0.24);
    bones.spine_02.add(group);
    armorGroup = group;
  }

  // 4. Multi-Row Spring Cape (VerletCapeSolver)
  let capeMesh = null;
  let capeSolver = null;
  if (capeColor !== null && capeColor !== undefined && bones.spine_03) {
    const capeCols = 5;
    const capeRows = 9;
    const capeGeo = new THREE.PlaneGeometry(0.46, 0.98, capeCols - 1, capeRows - 1);
    capeGeo.translate(0, -0.49, 0);
    const pos = capeGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const t = Math.abs(y) / 0.98;
      pos.setZ(i, -0.04 - t * 0.13 - Math.sin(t * Math.PI) * 0.03);
      pos.setX(i, pos.getX(i) * (0.80 + t * 0.40));
    }
    capeGeo.computeVertexNormals();
    const capeMat = new THREE.MeshStandardMaterial({
      color: capeColor,
      roughness: 0.70,
      metalness: 0.08,
      side: THREE.DoubleSide,
    });
    capeMesh = new THREE.Mesh(capeGeo, capeMat);
    capeMesh.position.set(0, 0.12, -0.11);
    capeMesh.castShadow = true;
    bones.spine_03.add(capeMesh);
    capeSolver = new VerletCapeSolver(capeMesh, capeCols, capeRows);
  }

  // 5. Weapon with calibrated hand_r palm grip + pommelGrip/ricassoGrip IK anchors + bladeBase/bladeTip
  const weaponGroup = new THREE.Group();
  const bladeBase = new THREE.Object3D();
  const bladeTip = new THREE.Object3D();
  const pommelGrip = new THREE.Object3D();
  const ricassoGrip = new THREE.Object3D();

  if (weapon && bones.hand_r && assets.models[weapon]) {
    const defaultLens = { Claymore: 1.56, Katana: 1.18, Sword: 1.06 };
    const targetLen = weaponLength || defaultLens[weapon] || 1.25;
    const gripRatios = { Claymore: 0.18, Katana: 0.15, Sword: 0.17 };
    const { group, length, gripOffset } = prepareNormalizedModel(assets.models[weapon], targetLen, {
      pivotMode: 'grip',
      gripRatio: gripRatios[weapon] || 0.17,
    });
    applyPbrTint(group, weaponTint, 0.86, 0.24, weaponEmissive, weaponEmissiveIntensity);
    weaponGroup.add(group);

    // Anchors along local +Y blade axis
    pommelGrip.position.set(0, -Math.min(0.14, gripOffset * 0.68), 0);
    ricassoGrip.position.set(0, Math.max(0.24, length * 0.21), 0);
    bladeBase.position.set(0, Math.max(0.16, gripOffset * 0.95), 0);
    bladeTip.position.set(0, length - gripOffset, 0);
    weaponGroup.add(pommelGrip, ricassoGrip, bladeBase, bladeTip);

    weaponGroup.position.set(0.012, 0.078, 0.024);
    weaponGroup.rotation.set(Math.PI * 0.5, 0, -Math.PI * 0.05);
    bones.hand_r.add(weaponGroup);
  }

  root.scale.setScalar(scale);

  const runner = new ActionClipRunner(rig, assets.clipsByName);

  // Pillar 5 procedural layer state
  const ikState = {
    mode: twoHandMode,
    blendSpeed: 12,
    weight: twoHandMode === 'off' ? 0 : 1,
    pommelWeight: twoHandMode === 'ricasso' ? 0 : 1,
  };
  const focusState = { target: null, weight: 0, curYaw: 0 };
  const leanState = { pitch: 0, roll: 0, prevVx: 0, prevVz: 0 };
  let visualClock = 0;

  const tmpTargetA = new THREE.Vector3();
  const tmpTargetB = new THREE.Vector3();
  const tmpFocusLocal = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const tmpAxisY = new THREE.Vector3(0, 1, 0);
  const tmpAxisX = new THREE.Vector3(1, 0, 0);
  const tmpAxisZ = new THREE.Vector3(0, 0, 1);

  // Register Pillar 5 post-animation procedural layers right onto runner.update()
  runner.addPostUpdateHook((dtSec) => {
    const dt = Math.min(0.05, Math.max(0, dtSec));

    // A. Momentum lean on spine_01
    if (bones.spine_01 && (Math.abs(leanState.pitch) > 1e-4 || Math.abs(leanState.roll) > 1e-4)) {
      tmpQuat.setFromAxisAngle(tmpAxisX, leanState.pitch);
      bones.spine_01.quaternion.multiply(tmpQuat);
      tmpQuat.setFromAxisAngle(tmpAxisZ, leanState.roll);
      bones.spine_01.quaternion.multiply(tmpQuat).normalize();
    }

    // B. Focus Mode upper-body yaw tracking (spine_02 + spine_03 + Head)
    let goalYaw = 0;
    if (focusState.target && focusState.weight > 0.01) {
      root.updateMatrixWorld(true);
      tmpFocusLocal.copy(focusState.target);
      root.worldToLocal(tmpFocusLocal);
      const rawYaw = Math.atan2(tmpFocusLocal.x, Math.max(0.05, tmpFocusLocal.z));
      goalYaw = THREE.MathUtils.clamp(rawYaw, -0.72, 0.72) * focusState.weight;
    }
    focusState.curYaw = THREE.MathUtils.lerp(focusState.curYaw, goalYaw, Math.min(1, dt * 10));
    if (Math.abs(focusState.curYaw) > 1e-4) {
      if (bones.spine_02) {
        tmpQuat.setFromAxisAngle(tmpAxisY, focusState.curYaw * 0.35);
        bones.spine_02.quaternion.multiply(tmpQuat).normalize();
      }
      if (bones.spine_03) {
        tmpQuat.setFromAxisAngle(tmpAxisY, focusState.curYaw * 0.35);
        bones.spine_03.quaternion.multiply(tmpQuat).normalize();
      }
      if (bones.Head) {
        tmpQuat.setFromAxisAngle(tmpAxisY, focusState.curYaw * 0.30);
        bones.Head.quaternion.multiply(tmpQuat).normalize();
      }
    }

    // C. Two-Bone Analytical Left-Arm IK (pommel / ricasso / off)
    const goalW = ikState.mode === 'off' ? 0 : 1;
    const goalPommel = ikState.mode === 'ricasso' ? 0 : 1;
    ikState.weight = THREE.MathUtils.lerp(ikState.weight, goalW, Math.min(1, dt * ikState.blendSpeed));
    ikState.pommelWeight = THREE.MathUtils.lerp(ikState.pommelWeight, goalPommel, Math.min(1, dt * ikState.blendSpeed));

    if (ikState.weight > 0.01 && weaponGroup.visible) {
      root.updateMatrixWorld(true);
      pommelGrip.getWorldPosition(tmpTargetA);
      ricassoGrip.getWorldPosition(tmpTargetB);
      tmpTargetB.lerp(tmpTargetA, ikState.pommelWeight);
      solveLeftArmTwoBoneIK(fighter, tmpTargetB, ikState.weight);
    }
  });

  const allStyledMats = [];
  root.traverse((o) => {
    if (!o.isMesh) return;
    const ms = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of ms) {
      if (m && m.emissive) {
        allStyledMats.push({
          mat: m,
          origHex: m.emissive.getHex(),
          origInt: m.emissiveIntensity || 0,
        });
      }
    }
  });

  const fighter = {
    root,
    rig,
    bones,
    skinnedMeshes,
    helmetGroup,
    shouldersGroup,
    armorGroup,
    capeMesh,
    capeSolver,
    weaponGroup,
    weaponAnchors: { base: bladeBase, tip: bladeTip, pommel: pommelGrip, ricasso: ricassoGrip },
    runner,
    accentColor,

    setRimFlash(colorHex, intensity) {
      for (const entry of allStyledMats) {
        if (intensity > 0.01) {
          entry.mat.emissive.setHex(colorHex);
          entry.mat.emissiveIntensity = intensity;
        } else {
          entry.mat.emissive.setHex(entry.origHex);
          entry.mat.emissiveIntensity = entry.origInt;
        }
      }
    },

    setWeaponVisible(visible) {
      weaponGroup.visible = !!visible;
    },

    setScale(s) {
      root.scale.setScalar(s);
    },

    setTwoHandMode(mode = 'pommel', blendSpeed = 12) {
      ikState.mode = mode === 'ricasso' ? 'ricasso' : mode === 'off' ? 'off' : 'pommel';
      ikState.blendSpeed = Math.max(1, Number(blendSpeed) || 12);
    },

    setFocusTarget(worldPos, weight = 0.55) {
      focusState.target = worldPos ? worldPos.clone() : null;
      focusState.weight = THREE.MathUtils.clamp(weight, 0, 1);
    },

    applyMomentumLean(vx, vz, dt) {
      const safeDt = Math.max(0.004, Math.min(0.05, dt || 0.016));
      const ax = (vx - leanState.prevVx) / safeDt;
      const az = (vz - leanState.prevVz) / safeDt;
      leanState.prevVx = vx;
      leanState.prevVz = vz;

      const yaw = root.rotation.y;
      const fwdAcc = ax * Math.sin(yaw) + az * Math.cos(yaw);
      const sideAcc = ax * Math.cos(yaw) - az * Math.sin(yaw);
      const goalPitch = THREE.MathUtils.clamp(fwdAcc * 0.012, -0.14, 0.14);
      const goalRoll = THREE.MathUtils.clamp(-sideAcc * 0.014, -0.14, 0.14);
      leanState.pitch = THREE.MathUtils.lerp(leanState.pitch, goalPitch, Math.min(1, safeDt * 10));
      leanState.roll = THREE.MathUtils.lerp(leanState.roll, goalRoll, Math.min(1, safeDt * 10));
    },

    /**
     * Pillar 6: Runs on unfrozen rawDt every frame for 55Hz living hitstop tremor & unfrozen spring cape.
     */
    updateVisualDynamics(rawDt, hitstopInfo = null) {
      const dt = Math.min(0.05, Math.max(0.001, rawDt || 0.016));
      visualClock += dt;
      const hs = hitstopInfo || runner.hitstopMeta;
      if (hs && hs.active) {
        if (hs.role === 'victim') {
          const amp = 0.026 * Math.sin(visualClock * Math.PI * 2 * 55);
          const dir = hs.hitDir || { x: 1, z: 0 };
          const len = Math.hypot(dir.x || 0, dir.z || 0) || 1;
          rig.position.set(((dir.x || 1) / len) * amp, Math.abs(amp) * 0.25, ((dir.z || 0) / len) * amp);
        } else {
          const amp = 0.008 * Math.sin(visualClock * Math.PI * 2 * 48);
          rig.position.set(amp, 0, -amp * 0.5);
        }
      } else {
        rig.position.set(0, 0, 0);
      }

      if (capeSolver && bones.spine_03) {
        capeSolver.update(dt, bones.spine_03, !!(hs && hs.active));
      }
    },
  };

  if (initialClip) {
    runner.play(initialClip, { fade: 0, loop: true });
    runner.update(0.016);
  }

  return fighter;
}

/**
 * SwordTrailRibbon - Catmull-Rom subdivided additive weapon arc ribbon.
 */
export class SwordTrailRibbon {
  constructor(scene, options = {}) {
    this.maxSamples = options.maxSamples || 14;
    this.subdivisions = options.subdivisions || 3;
    this.lifetime = options.lifetime || 0.22;
    this.color = new THREE.Color(options.color || 0xffd27a);
    this.tipColor = new THREE.Color(options.tipColor || 0xffffff);
    this.active = false;
    this.samples = [];

    const maxSegs = (this.maxSamples - 1) * this.subdivisions + 1;
    this.maxVerts = maxSegs * 2;
    const positions = new Float32Array(this.maxVerts * 3);
    const colors = new Float32Array(this.maxVerts * 4);
    const indices = [];
    for (let i = 0; i < maxSegs - 1; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }

    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.geometry.setAttribute('color', new THREE.BufferAttribute(colors, 4));
    this.geometry.setIndex(indices);
    this.geometry.setDrawRange(0, 0);

    this.material = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.frustumCulled = false;
    if (scene) scene.add(this.mesh);
  }

  setActive(active, colorHex = null, tipColorHex = null) {
    this.active = !!active;
    if (colorHex !== null && colorHex !== undefined) this.color.setHex(colorHex);
    if (tipColorHex !== null && tipColorHex !== undefined) this.tipColor.setHex(tipColorHex);
  }

  clear() {
    this.samples.length = 0;
    this.geometry.setDrawRange(0, 0);
  }

  update(dtSec, anchors) {
    for (let i = this.samples.length - 1; i >= 0; i--) {
      this.samples[i].age += dtSec;
      if (this.samples[i].age > this.lifetime) {
        this.samples.splice(i, 1);
      }
    }

    if (this.active && anchors?.base && anchors?.tip) {
      const basePos = new THREE.Vector3();
      const tipPos = new THREE.Vector3();
      anchors.base.getWorldPosition(basePos);
      anchors.tip.getWorldPosition(tipPos);
      this.samples.unshift({ base: basePos, tip: tipPos, age: 0 });
      if (this.samples.length > this.maxSamples) {
        this.samples.length = this.maxSamples;
      }
    }

    if (this.samples.length < 2) {
      this.geometry.setDrawRange(0, 0);
      return;
    }

    const basePts = this.samples.map((s) => s.base);
    const tipPts = this.samples.map((s) => s.tip);
    const totalSegs = Math.min(
      Math.floor(this.maxVerts / 2) - 1,
      (this.samples.length - 1) * this.subdivisions
    );

    const curveBase = new THREE.CatmullRomCurve3(basePts);
    const curveTip = new THREE.CatmullRomCurve3(tipPts);
    const posAttr = this.geometry.attributes.position;
    const colAttr = this.geometry.attributes.color;
    const tmpB = new THREE.Vector3();
    const tmpT = new THREE.Vector3();

    for (let i = 0; i <= totalSegs; i++) {
      const u = totalSegs > 0 ? i / totalSegs : 0;
      curveBase.getPoint(u, tmpB);
      curveTip.getPoint(u, tmpT);
      const fade = Math.pow(Math.max(0, 1 - u), 1.45);
      const vIdx = i * 2;

      posAttr.setXYZ(vIdx, tmpB.x, tmpB.y, tmpB.z);
      posAttr.setXYZ(vIdx + 1, tmpT.x, tmpT.y, tmpT.z);
      colAttr.setXYZW(vIdx, this.color.r, this.color.g, this.color.b, fade * 0.28);
      colAttr.setXYZW(
        vIdx + 1,
        THREE.MathUtils.lerp(this.tipColor.r, this.color.r, u * 0.7),
        THREE.MathUtils.lerp(this.tipColor.g, this.color.g, u * 0.7),
        THREE.MathUtils.lerp(this.tipColor.b, this.color.b, u * 0.7),
        fade * 0.95
      );
    }

    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
    this.geometry.setDrawRange(0, totalSegs * 6);
  }
}

/**
 * GhostAfterimagePool - bakes live SkinnedMesh pose into glowing translucent 3D human silhouettes.
 */
export class GhostAfterimagePool {
  constructor(scene, maxGhosts = 10) {
    this.scene = scene;
    this.maxGhosts = maxGhosts;
    this.active = [];
  }

  spawn(fighter, options = {}) {
    const color = options.color !== undefined ? options.color : 0x6ce8ff;
    const opacity = options.opacity !== undefined ? options.opacity : 0.58;
    const duration = options.duration !== undefined ? options.duration : 0.48;

    fighter.root.updateMatrixWorld(true);
    const group = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    const tmpVec = new THREE.Vector3();
    for (const sm of fighter.skinnedMeshes || []) {
      const srcPos = sm.geometry.attributes.position;
      if (!srcPos) continue;
      const bakedPos = new Float32Array(srcPos.count * 3);
      for (let i = 0; i < srcPos.count; i++) {
        tmpVec.fromBufferAttribute(srcPos, i);
        if (typeof sm.applyBoneTransform === 'function') {
          sm.applyBoneTransform(i, tmpVec);
        }
        tmpVec.applyMatrix4(sm.matrixWorld);
        bakedPos[i * 3] = tmpVec.x;
        bakedPos[i * 3 + 1] = tmpVec.y;
        bakedPos[i * 3 + 2] = tmpVec.z;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(bakedPos, 3));
      if (sm.geometry.index) {
        geo.setIndex(sm.geometry.index.clone());
      }
      const ghostMesh = new THREE.Mesh(geo, mat);
      ghostMesh.frustumCulled = false;
      group.add(ghostMesh);
    }

    if (group.children.length === 0) {
      mat.dispose();
      return null;
    }

    this.scene.add(group);
    const rec = { group, mat, age: 0, duration, baseOpacity: opacity };
    this.active.push(rec);

    while (this.active.length > this.maxGhosts) {
      this._disposeRecord(this.active.shift());
    }
    return rec;
  }

  _disposeRecord(rec) {
    if (!rec) return;
    this.scene.remove(rec.group);
    rec.group.traverse((o) => {
      if (o.isMesh) o.geometry?.dispose();
    });
    rec.mat.dispose();
  }

  update(dtSec) {
    for (let i = this.active.length - 1; i >= 0; i--) {
      const rec = this.active[i];
      rec.age += dtSec;
      const u = rec.age / rec.duration;
      if (u >= 1) {
        this._disposeRecord(rec);
        this.active.splice(i, 1);
      } else {
        rec.mat.opacity = rec.baseOpacity * Math.pow(1 - u, 1.6);
      }
    }
  }

  clear() {
    while (this.active.length) {
      this._disposeRecord(this.active.pop());
    }
  }
}

export function showFileProtocolNotice(container, onlineUrl) {
  if (typeof window === 'undefined' || window.location.protocol !== 'file:') {
    return false;
  }
  const host = container || document.body;
  const box = document.createElement('div');
  box.id = 'fileProtocolNotice';
  box.style.cssText = [
    'position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;',
    'background:rgba(10,13,24,0.92);backdrop-filter:blur(6px);padding:20px;',
    'font-family:"Noto Sans SC","Microsoft YaHei",sans-serif;color:#f3f6ff;',
  ].join('');
  box.innerHTML = `
    <div style="max-width:560px;background:#161c30;border:2px solid #f4c867;border-radius:12px;padding:24px 26px;box-shadow:0 20px 60px rgba(0,0,0,0.6);">
      <h2 style="margin:0 0 10px;font-size:18px;color:#f4c867;">需要本地 HTTP 服务或访问线上 Pages 加载 3D 骨骼 GLB 模型</h2>
      <p style="margin:0 0 14px;font-size:13.5px;line-height:1.65;color:#c3d2ec;">
        浏览器安全策略禁止 <code>file://</code> 直接加载 ES Modules 与 <code>.glb</code> 3D 模型。请任选以下一种方式立即体验：
      </p>
      <div style="background:#0d111e;border:1px solid #33416b;border-radius:8px;padding:10px 12px;margin-bottom:16px;font-family:Consolas,monospace;font-size:12.5px;color:#79f09c;">
        python -m http.server 8080<br/>
        <span style="color:#96aad0;">然后打开 http://127.0.0.1:8080/demo/</span>
      </div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;">
        ${onlineUrl ? `<a href="${onlineUrl}" target="_blank" rel="noopener" style="display:inline-block;padding:8px 16px;border-radius:6px;background:#f4c867;color:#111524;font-weight:900;font-size:13px;text-decoration:none;">▶ 直达线上 GitHub Pages 在线试玩</a>` : ''}
        <button type="button" onclick="this.closest('#fileProtocolNotice').remove()" style="padding:8px 14px;border-radius:6px;background:#222c4a;color:#f3f6ff;border:1px solid #445588;font-weight:700;font-size:13px;cursor:pointer;">关闭提示</button>
      </div>
    </div>
  `;
  host.appendChild(box);
  return true;
}
