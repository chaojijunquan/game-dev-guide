/**
 * rig_loader.js - Shared Three.js ES Module for Real 3D Skinned Humanoid Combat Rigs
 *
 * Exports:
 *   - CLIP_ALIASES
 *   - loadCombatAssets(basePath = './assets/models', extraNames = [])
 *   - createStudioEnvMap(renderer, preset = 'fantasy')
 *   - spawnFighter(assets, config = {})
 *   - ActionClipRunner
 *   - SwordTrailRibbon
 *   - GhostAfterimagePool
 *   - showFileProtocolNotice(container, onlineUrl)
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

// Semantic aliases mapping wave-2 gameplay clip requests onto actual UAL1+UAL2 clips
export const CLIP_ALIASES = {
  Sword_Heavy_A: 'Sword_Heavy_Combo',
  Sword_Heavy_B: 'Sword_Regular_B',
  Sword_Heavy_C: 'Sword_Regular_C',
  Sword_Heavy_D: 'Sword_Attack',
  Sword_GroundPound: 'Sword_Heavy_Combo',
  Sword_Light_A: 'Sword_Regular_A',
  Sword_Light_B: 'Sword_Regular_B',
  Sword_Light_C: 'Sword_Regular_C',
  Sword_Light_Combo: 'Sword_Regular_Combo',
  Sword_UpperCut: 'Melee_Hook',
  Sword_Aerial_A: 'NinjaJump_Idle_Loop',
  Sword_Aerial_B: 'Sword_Attack',
  Dodge_Left: 'Slide_Start',
  Dodge_Right: 'Slide_Start',
  BackFlip: 'Roll',
  KipUp: 'LayToIdle',
  NinjaJump_Double: 'NinjaJump_Idle_Loop',
  IdleToLay: 'Death01',
  Spell_Double_Enter: 'Spell_Simple_Enter',
  Spell_Double_Idle_Loop: 'Spell_Simple_Idle_Loop',
  Spell_Double_Shoot_Loop: 'Spell_Simple_Shoot',
  MonsterTransformation: 'Spell_Simple_Enter',
};

const _assetCache = new Map();

/**
 * Load and cache ual_combat_rig.glb plus modular Quaternius CC0 weapon/armor/scene GLBs.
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
    const rigGltf = await loadOne(`${cleanBase}/ual_combat_rig.glb`);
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
 * Presets: 'fantasy' | 'wuxia' | 'xianxia'. Zero external HDR files.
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

/**
 * Normalize an external GLB model by measuring its loaded world Box3, centering X/Z (or full XYZ),
 * and scaling so its dominant dimension equals targetSize.
 */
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

  // Re-measure after scaling
  inner.updateMatrixWorld(true);
  const box2 = new THREE.Box3().setFromObject(inner);
  const center2 = new THREE.Vector3();
  const size2 = new THREE.Vector3();
  box2.getCenter(center2);
  box2.getSize(size2);

  if (options.pivotMode === 'grip') {
    // Determine longest axis of weapon (usually Z or Y) and orient blade along +Y with grip at origin
    let axis = 'z';
    if (size2.y >= size2.x && size2.y >= size2.z) axis = 'y';
    else if (size2.x >= size2.y && size2.x >= size2.z) axis = 'x';

    const holder = new THREE.Group();
    // Place grip near min along blade axis (about 16% from pommel end)
    const gripRatio = options.gripRatio !== undefined ? options.gripRatio : 0.16;
    if (axis === 'z') {
      const gripZ = box2.min.z + size2.z * gripRatio;
      inner.position.set(-center2.x, -center2.y, -gripZ);
      holder.add(inner);
      // Rotate +Z blade to +Y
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
    return {
      group: wrapper,
      length: Math.max(size2.x, size2.y, size2.z),
      gripOffset: Math.max(size2.x, size2.y, size2.z) * gripRatio,
    };
  }

  // Standard centered attachment (helmets, armor, shoulders)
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
      if (tintHex !== undefined && tintHex !== null) {
        if (cloned.color) cloned.color.setHex(tintHex);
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
 * ActionClipRunner - wraps THREE.AnimationMixer with clip aliases, frame-table timeScale & hitstop.
 */
export class ActionClipRunner {
  constructor(rigRoot, clipsByName) {
    this.mixer = new THREE.AnimationMixer(rigRoot);
    this.clipsByName = clipsByName || {};
    this.actions = new Map();
    this.currentAction = null;
    this.currentName = '';
    this.slowMoScale = 1.0;
    this.hitstopActive = false;
  }

  resolveClip(name) {
    if (!name) return null;
    if (this.clipsByName[name]) return this.clipsByName[name];
    const aliased = CLIP_ALIASES[name];
    if (aliased && this.clipsByName[aliased]) return this.clipsByName[aliased];
    // Case-insensitive fallback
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
   * Play an animation clip with smooth cross-fade and optional frame-table targetDuration scaling.
   */
  play(name, opts = {}) {
    const {
      fade = 0.12,
      loop = true,
      timeScale = 1.0,
      clamp = false,
      targetDuration = null,
      startAt = 0,
      forceRestart = false,
    } = opts;

    const action = this.getAction(name);
    if (!action) return null;

    const clip = action.getClip();
    const resolvedName = clip.name;
    if (this.currentAction === action && !forceRestart && action.isRunning()) {
      const ts = targetDuration && targetDuration > 0 ? clip.duration / targetDuration : timeScale;
      action.setEffectiveTimeScale(ts);
      return action;
    }

    action.enabled = true;
    action.reset();
    action.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
    action.clampWhenFinished = !!clamp;

    const computedScale = targetDuration && targetDuration > 0 ? clip.duration / targetDuration : timeScale;
    action.setEffectiveTimeScale(computedScale);
    action.setEffectiveWeight(1.0);
    if (startAt > 0) {
      action.time = Math.min(startAt, Math.max(0, clip.duration - 1e-4));
    }

    if (this.currentAction && this.currentAction !== action && fade > 0) {
      action.play();
      this.currentAction.crossFadeTo(action, fade, false);
    } else {
      if (this.currentAction && this.currentAction !== action) {
        this.currentAction.stop();
      }
      action.play();
    }

    this.currentAction = action;
    this.currentName = resolvedName;
    return action;
  }

  setSlowMo(scale) {
    this.slowMoScale = Math.max(0.05, Number(scale) || 1.0);
    if (!this.hitstopActive) {
      this.mixer.timeScale = this.slowMoScale;
    }
  }

  setHitstop(active) {
    this.hitstopActive = !!active;
    this.mixer.timeScale = this.hitstopActive ? 0.02 : this.slowMoScale;
  }

  update(dtSec) {
    this.mixer.update(dtSec);
    if (!this.currentAction) {
      return { currentName: '', time: 0, duration: 0, normalizedTime: 0 };
    }
    const dur = this.currentAction.getClip().duration || 1;
    const t = this.currentAction.time;
    return {
      currentName: this.currentName,
      time: t,
      duration: dur,
      normalizedTime: Math.min(1, t / dur),
    };
  }
}

/**
 * Spawn an independent 65-bone skinned fighter with calibrated PBR styling, helmet, shoulders,
 * chest armor, cape, and hand_r weapon with bladeBase/bladeTip trail anchors.
 */
export function spawnFighter(assets, config = {}) {
  const {
    bodyColor = 0x3b4863,
    bodyMetalness = 0.55,
    bodyRoughness = 0.38,
    accentColor = 0xb82d3e,
    weapon = 'Claymore',        // 'Claymore' | 'Katana' | 'Sword' | null
    weaponLength = null,        // override meters (default: Claymore 1.55, Katana 1.18, Sword 1.08)
    weaponTint = null,
    weaponEmissive = 0x000000,
    weaponEmissiveIntensity = 0,
    helmet = 'Helmet1',         // 'Helmet1' | 'Helmet2' | 'Helmet3' | null
    helmetTint = 0xcfd7e6,
    shoulders = 'ShoulderPads', // 'ShoulderPads' | null
    shouldersTint = 0xbec9dc,
    armor = null,               // 'Armor_Metal' | 'Armor_Black' | 'Armor_Golden' | null
    armorTint = null,
    capeColor = null,
    scale = 1.0,
    initialClip = 'Sword_Idle',
  } = config;

  const root = new THREE.Group();
  const rig = SkeletonUtils.clone(assets.rigGltf.scene);
  root.add(rig);

  const bones = {};
  const skinnedMeshes = [];
  const baseEmissives = new Map();

  rig.traverse((obj) => {
    if (obj.isBone) {
      bones[obj.name] = obj;
    }
    if (obj.isSkinnedMesh || obj.isMesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
      obj.frustumCulled = false;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      const styled = mats.map((m) => {
        const nm = new THREE.MeshStandardMaterial({
          color: bodyColor,
          metalness: bodyMetalness,
          roughness: bodyRoughness,
          envMapIntensity: 1.3,
          map: m?.map || null,
          normalMap: m?.normalMap || null,
        });
        baseEmissives.set(nm, { col: nm.emissive.clone(), int: nm.emissiveIntensity });
        return nm;
      });
      obj.material = Array.isArray(obj.material) ? styled : styled[0];
      if (obj.isSkinnedMesh) skinnedMeshes.push(obj);
    }
  });

  // 1. Attach Helmet to Head bone (calibrated to fully enclose cranium without poke-through)
  let helmetGroup = null;
  if (helmet && bones.Head && assets.models[helmet]) {
    const { group } = prepareNormalizedModel(assets.models[helmet], 0.37);
    group.position.set(0, 0.12, 0.012);
    group.rotation.set(-0.08, 0, 0);
    applyPbrTint(group, helmetTint, 0.84, 0.24);
    bones.Head.add(group);
    helmetGroup = group;
  }

  // 2. Attach ShoulderPads to spine_03 (seated cleanly on top of shoulders)
  let shouldersGroup = null;
  if (shoulders && bones.spine_03 && assets.models[shoulders]) {
    const { group } = prepareNormalizedModel(assets.models[shoulders], 0.64);
    group.position.set(0, 0.175, -0.015);
    group.rotation.set(0, 0, 0);
    applyPbrTint(group, shouldersTint, 0.84, 0.25);
    bones.spine_03.add(group);
    shouldersGroup = group;
  }

  // 3. Attach Chest Armor to spine_02
  let armorGroup = null;
  if (armor && bones.spine_02 && assets.models[armor]) {
    const { group } = prepareNormalizedModel(assets.models[armor], 0.50);
    group.position.set(0, 0.09, 0.01);
    applyPbrTint(group, armorTint, 0.85, 0.24);
    bones.spine_02.add(group);
    armorGroup = group;
  }

  // 4. Optional flowing accent cape attached to spine_03
  let capeMesh = null;
  if (capeColor !== null && capeColor !== undefined && bones.spine_03) {
    const capeGeo = new THREE.PlaneGeometry(0.46, 0.96, 4, 8);
    capeGeo.translate(0, -0.48, 0);
    // Gentle outward drape curve
    const pos = capeGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const t = Math.abs(y) / 0.96;
      pos.setZ(i, -0.04 - t * 0.14 - Math.sin(t * Math.PI) * 0.04);
      pos.setX(i, pos.getX(i) * (0.82 + t * 0.36));
    }
    capeGeo.computeVertexNormals();
    const capeMat = new THREE.MeshStandardMaterial({
      color: capeColor,
      roughness: 0.72,
      metalness: 0.08,
      side: THREE.DoubleSide,
    });
    capeMesh = new THREE.Mesh(capeGeo, capeMat);
    capeMesh.position.set(0, 0.12, -0.11);
    capeMesh.castShadow = true;
    bones.spine_03.add(capeMesh);
  }

  // 5. Attach Weapon to hand_r with calibrated palm grip pivot + bladeBase/bladeTip trail anchors
  const weaponGroup = new THREE.Group();
  const bladeBase = new THREE.Object3D();
  const bladeTip = new THREE.Object3D();
  if (weapon && bones.hand_r && assets.models[weapon]) {
    const defaultLens = { Claymore: 1.52, Katana: 1.18, Sword: 1.06 };
    const targetLen = weaponLength || defaultLens[weapon] || 1.25;
    const gripRatios = { Claymore: 0.16, Katana: 0.15, Sword: 0.17 };
    const { group, length, gripOffset } = prepareNormalizedModel(assets.models[weapon], targetLen, {
      pivotMode: 'grip',
      gripRatio: gripRatios[weapon] || 0.16,
    });
    applyPbrTint(
      group,
      weaponTint,
      0.86,
      0.24,
      weaponEmissive,
      weaponEmissiveIntensity
    );
    weaponGroup.add(group);

    // Blade trail anchors along local +Y (the normalized blade axis)
    bladeBase.position.set(0, Math.max(0.14, gripOffset * 0.9), 0);
    bladeTip.position.set(0, length - gripOffset, 0);
    weaponGroup.add(bladeBase);
    weaponGroup.add(bladeTip);

    // Calibrated UAL hand_r socket: sword hilt sits solidly inside curled right palm
    weaponGroup.position.set(0.012, 0.078, 0.024);
    weaponGroup.rotation.set(Math.PI * 0.5, 0, -Math.PI * 0.05);
    bones.hand_r.add(weaponGroup);
  }

  root.scale.setScalar(scale);

  const runner = new ActionClipRunner(rig, assets.clipsByName);
  if (initialClip) {
    runner.play(initialClip, { fade: 0, loop: true });
    runner.update(0.016);
  }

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

  function setRimFlash(colorHex, intensity) {
    for (const entry of allStyledMats) {
      if (intensity > 0.01) {
        entry.mat.emissive.setHex(colorHex);
        entry.mat.emissiveIntensity = intensity;
      } else {
        entry.mat.emissive.setHex(entry.origHex);
        entry.mat.emissiveIntensity = entry.origInt;
      }
    }
  }

  return {
    root,
    rig,
    bones,
    skinnedMeshes,
    helmetGroup,
    shouldersGroup,
    armorGroup,
    capeMesh,
    weaponGroup,
    weaponAnchors: { base: bladeBase, tip: bladeTip },
    runner,
    accentColor,
    setRimFlash,
    setWeaponVisible(visible) {
      weaponGroup.visible = !!visible;
    },
    setScale(s) {
      root.scale.setScalar(s);
    },
  };
}

/**
 * SwordTrailRibbon - samples bladeBase & bladeTip world coords each frame and builds a smooth
 * Catmull-Rom subdivided additive ribbon mesh with tip-to-tail alpha/color fade.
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
    // Age existing samples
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

    // Catmull-Rom subdivide base and tip curves for silky arcs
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
 * GhostAfterimagePool - bakes the live SkinnedMesh pose into glowing translucent 3D human silhouettes
 * for dodges, 识破 (See-Through), and 缩地成寸 (Immortal Flash-Step).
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

/**
 * Show a clean, actionable banner if user opens an ES-Module + GLB 3D demo directly via file://.
 */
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
