/**
 * three_pixel_rig.js - Three.js r147 斜 45° 侧面实时像素化渲染管线 + 21 关节两骨 IK 生物力学角色系统
 *
 * 零外部依赖（经典 UMD <script src="./vendor/three.min.js">，100% file:// 离线零 CORS 报错）：
 *  1. 像素化后处理管线（Dead Cells / 3D-to-Pixel）：
 *     - WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true }), pixelRatio = 1
 *     - LOW_W = 384, LOW_H = 216 (NearestFilter) -> 整数 3x 输出至 1152x648 画布
 *     - rtColor: 4 阶 NearestFilter Toon 色带场景 + 暖主光/冷侧光 + 石板像素地面 + 8 向罗盘/脚印
 *     - rtNormalDepth: 自定义 NormalLinearDepthMaterial（RGB 视空间法线，A 线性深度 0.02..0.99，背景 alpha=0）
 *     - PixelArtCompositeShader: 1px 锐利暗色外描边 + 内部法线折角 1px 甲片棱线 + 有序 Bayer 暗角 + 相机纹素对齐防抖
 *  2. 21 关节生物力学人形骨骼 + 解析两骨 IK + 4 种武器构型：
 *     - root -> pelvis -> lumbar -> thorax -> neck -> head (6)
 *     - 左/右腿 hip -> knee -> ankle -> toe（支撑脚世界坐标锁定两骨 IK 零滑步）(8)
 *     - 左/右臂 clavicle/shoulder -> elbow -> wrist（双手握把/持盾两骨 IK）(6)
 *     - weaponGrip（+ 4 节动态随动战裙/围巾）(1+4)
 *     - 4 武器：dual_daggers(0.55x) / dueling_sword(0.85x) / sword_shield(1.05x) / greatsword(1.65x)
 *     - 严格落地：左脚在前 ↔ 左手握前段；右脚在前 ↔ 右手握前段
 *  3. 子帧采样 3D Bayer 半透像素刀轨（VFX < 8%，零全屏白闪）+ 火球术爆燃 AOE + 闪电链传导 AOE + 3D 像素火星
 */
(function (root) {
  'use strict';

  const THREE = root.THREE;
  if (!THREE) throw new Error('three_pixel_rig.js 需要先加载 ./vendor/three.min.js');

  const LOW_W = 384;
  const LOW_H = 216;
  const OUT_SCALE = 3; // 1152 x 648

  const WEAPONS = {
    dual_daggers: {
      id: 'dual_daggers',
      name: '双持短刃',
      weight: 0.55,
      twoHanded: false,
      offShield: false,
      offDagger: true,
      reach: 1.55,
      bladeLen: 0.68,
      bladeWidth: 0.065,
      guardWidth: 0.16,
      gripLen: 0.18,
      trailColor: 0xa6ecff,
      trailHi: 0xffffff,
    },
    dueling_sword: {
      id: 'dueling_sword',
      name: '单手决斗剑',
      weight: 0.85,
      twoHanded: false,
      offShield: false,
      offDagger: false,
      reach: 1.92,
      bladeLen: 1.06,
      bladeWidth: 0.075,
      guardWidth: 0.24,
      gripLen: 0.22,
      trailColor: 0xffe49c,
      trailHi: 0xffffff,
    },
    sword_shield: {
      id: 'sword_shield',
      name: '单手剑+圆盾',
      weight: 1.05,
      twoHanded: false,
      offShield: true,
      offDagger: false,
      reach: 1.88,
      bladeLen: 0.96,
      bladeWidth: 0.085,
      guardWidth: 0.24,
      gripLen: 0.22,
      trailColor: 0xf4c867,
      trailHi: 0xfff8dc,
    },
    greatsword: {
      id: 'greatsword',
      name: '双手大剑',
      weight: 1.65,
      twoHanded: true,
      offShield: false,
      offDagger: false,
      reach: 2.65,
      bladeLen: 1.54,
      bladeWidth: 0.135,
      guardWidth: 0.40,
      gripLen: 0.44,
      trailColor: 0xffb347,
      trailHi: 0xfff4c8,
    },
  };

  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function lerpAngle(a, b, t) {
    let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (d < -Math.PI) d += Math.PI * 2;
    return a + d * t;
  }

  // 4 阶 NearestFilter Toon 渐变贴图（硬朗像素色阶）
  function createToonGradientTexture() {
    const data = new Uint8Array([
      48, 52, 68, 255,
      112, 120, 140, 255,
      192, 200, 218, 255,
      255, 252, 245, 255,
    ]);
    const tex = new THREE.DataTexture(data, 4, 1, THREE.RGBAFormat);
    tex.minFilter = THREE.NearestFilter;
    tex.magFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    return tex;
  }

  // 程序化像素石板地面纹理（NearestFilter）
  function createStoneFloorTexture() {
    const S = 128;
    const cv = document.createElement('canvas');
    cv.width = S; cv.height = S;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#1b1f2a';
    ctx.fillRect(0, 0, S, S);
    const step = 32;
    for (let gy = 0; gy < 4; gy++) {
      for (let gx = 0; gx < 4; gx++) {
        const dark = (gx + gy) % 2 === 0;
        ctx.fillStyle = dark ? '#222836' : '#2a3142';
        ctx.fillRect(gx * step + 1, gy * step + 1, step - 2, step - 2);
        ctx.fillStyle = dark ? '#2b3244' : '#353e52';
        ctx.fillRect(gx * step + 1, gy * step + 1, step - 2, 2);
        ctx.fillRect(gx * step + 1, gy * step + 1, 2, step - 2);
        // 像素风石纹微斑
        ctx.fillStyle = dark ? '#1a1f2b' : '#242a39';
        ctx.fillRect(gx * step + 8 + ((gx * 7 + gy * 13) % 12), gy * step + 10 + ((gx * 11 + gy * 5) % 10), 4, 2);
      }
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(9, 9);
    tex.minFilter = THREE.NearestFilter;
    tex.magFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    return tex;
  }

  // 自定义法线 + 线性深度材质（仅角色/武器写入 rtNormalDepth，背景 alpha=0，跨一切 GPU 零 DepthTexture 坑）
  function createNormalDepthMaterial() {
    return new THREE.ShaderMaterial({
      uniforms: {
        uNear: { value: -20.0 },
        uFar: { value: 30.0 },
      },
      vertexShader: [
        'varying vec3 vNormalView;',
        'varying float vViewZ;',
        'void main() {',
        '  vec4 mvPos = modelViewMatrix * vec4(position, 1.0);',
        '  vNormalView = normalize(normalMatrix * normal);',
        '  vViewZ = -mvPos.z;',
        '  gl_Position = projectionMatrix * mvPos;',
        '}',
      ].join('\n'),
      fragmentShader: [
        'uniform float uNear;',
        'uniform float uFar;',
        'varying vec3 vNormalView;',
        'varying float vViewZ;',
        'void main() {',
        '  vec3 n = normalize(vNormalView) * 0.5 + 0.5;',
        '  float linDepth = clamp((vViewZ - uNear) / max(0.001, (uFar - uNear)), 0.02, 0.99);',
        '  gl_FragColor = vec4(n, linDepth);',
        '}',
      ].join('\n'),
    });
  }

  // 全屏 1px 像素描边 + 甲片折角内线 + 有序 Bayer 暗角合成 Shader
  function createCompositeMaterial(tColor, tNormDepth) {
    return new THREE.ShaderMaterial({
      uniforms: {
        tColor: { value: tColor },
        tNormDepth: { value: tNormDepth },
        uTexel: { value: new THREE.Vector2(1 / LOW_W, 1 / LOW_H) },
        uRes: { value: new THREE.Vector2(LOW_W, LOW_H) },
        uEdgeStrength: { value: 1.0 },
        uDimBg: { value: 1.0 },
        uFlashWhite: { value: 0.0 },
      },
      depthTest: false,
      depthWrite: false,
      vertexShader: [
        'varying vec2 vUv;',
        'void main() {',
        '  vUv = uv;',
        '  gl_Position = vec4(position.xy, 0.0, 1.0);',
        '}',
      ].join('\n'),
      fragmentShader: [
        'uniform sampler2D tColor;',
        'uniform sampler2D tNormDepth;',
        'uniform vec2 uTexel;',
        'uniform vec2 uRes;',
        'uniform float uEdgeStrength;',
        'uniform float uDimBg;',
        'uniform float uFlashWhite;',
        'varying vec2 vUv;',
        '',
        'float bayer4(vec2 p) {',
        '  int x = int(mod(p.x, 4.0));',
        '  int y = int(mod(p.y, 4.0));',
        '  int idx = y * 4 + x;',
        '  if (idx == 0) return 0.0/16.0; if (idx == 1) return 8.0/16.0; if (idx == 2) return 2.0/16.0; if (idx == 3) return 10.0/16.0;',
        '  if (idx == 4) return 12.0/16.0; if (idx == 5) return 4.0/16.0; if (idx == 6) return 14.0/16.0; if (idx == 7) return 6.0/16.0;',
        '  if (idx == 8) return 3.0/16.0; if (idx == 9) return 11.0/16.0; if (idx == 10) return 1.0/16.0; if (idx == 11) return 9.0/16.0;',
        '  if (idx == 12) return 15.0/16.0; if (idx == 13) return 7.0/16.0; if (idx == 14) return 13.0/16.0; return 5.0/16.0;',
        '}',
        '',
        'void main() {',
        '  vec2 pxCoord = floor(vUv * uRes) + 0.5;',
        '  vec2 uvC = pxCoord * uTexel;',
        '  vec4 col = texture2D(tColor, uvC);',
        '  vec4 ndC = texture2D(tNormDepth, uvC);',
        '',
        '  vec4 ndL = texture2D(tNormDepth, uvC + vec2(-uTexel.x, 0.0));',
        '  vec4 ndR = texture2D(tNormDepth, uvC + vec2( uTexel.x, 0.0));',
        '  vec4 ndU = texture2D(tNormDepth, uvC + vec2(0.0,  uTexel.y));',
        '  vec4 ndD = texture2D(tNormDepth, uvC + vec2(0.0, -uTexel.y));',
        '',
        '  float onSil = 0.0;',
        '  float onCrease = 0.0;',
        '  float onHighlight = 0.0;',
        '  if (ndC.a < 0.01) {',
        '    if (ndL.a > 0.01 || ndR.a > 0.01 || ndU.a > 0.01 || ndD.a > 0.01) onSil = 1.0;',
        '  } else {',
        '    float maxD = 0.0;',
        '    if (ndL.a > 0.01) maxD = max(maxD, ndC.a - ndL.a);',
        '    if (ndR.a > 0.01) maxD = max(maxD, ndC.a - ndR.a);',
        '    if (ndU.a > 0.01) maxD = max(maxD, ndC.a - ndU.a);',
        '    if (ndD.a > 0.01) maxD = max(maxD, ndC.a - ndD.a);',
        '    if (maxD > 0.032) onCrease = 1.0;',
        '    vec3 nC = ndC.rgb * 2.0 - 1.0;',
        '    float nDiff = max(',
        '      max(1.0 - dot(nC, ndL.rgb * 2.0 - 1.0), 1.0 - dot(nC, ndR.rgb * 2.0 - 1.0)),',
        '      max(1.0 - dot(nC, ndU.rgb * 2.0 - 1.0), 1.0 - dot(nC, ndD.rgb * 2.0 - 1.0))',
        '    );',
        '    if (nDiff > 0.42 && onCrease < 0.5) onHighlight = 1.0;',
        '  }',
        '',
        '  vec3 outCol = col.rgb;',
        '  if (ndC.a < 0.01) {',
        '    outCol *= uDimBg;',
        '    vec2 d = (vUv - 0.5) * 2.0;',
        '    float vig = clamp((dot(d, d) - 0.72) * 0.48, 0.0, 0.42);',
        '    if (vig > bayer4(pxCoord)) outCol *= 0.68;',
        '  }',
        '  if (onSil > 0.5) {',
        '    outCol = mix(outCol, vec3(0.035, 0.04, 0.075), 0.92 * uEdgeStrength);',
        '  } else if (onCrease > 0.5) {',
        '    outCol *= mix(1.0, 0.48, uEdgeStrength);',
        '  } else if (onHighlight > 0.5) {',
        '    outCol = min(vec3(1.0), outCol * 1.16 + 0.03);',
        '  }',
        '  outCol = mix(outCol, vec3(1.0), uFlashWhite * 0.12);',
        '  gl_FragColor = vec4(outCol, 1.0);',
        '}',
      ].join('\n'),
    });
  }

  // 解析两骨 IK 求解（保证骨长恒定、无折肘/滑步）
  const _ikD = new THREE.Vector3();
  const _ikN = new THREE.Vector3();
  const _ikPP = new THREE.Vector3();
  const _ikE = new THREE.Vector3();
  const _ikT = new THREE.Vector3();

  function solveTwoBoneWorld(rootPos, targetPos, l1, l2, poleDir, outElbow, outEnd) {
    _ikD.subVectors(targetPos, rootPos);
    let dist = _ikD.length();
    if (dist < 1e-4) _ikN.set(0, -1, 0);
    else _ikN.copy(_ikD).multiplyScalar(1 / dist);
    const minD = Math.abs(l1 - l2) + 0.03;
    const maxD = l1 + l2 - 0.015;
    dist = clamp(dist, minD, maxD);
    const a = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist);
    const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
    _ikPP.copy(poleDir).addScaledVector(_ikN, -poleDir.dot(_ikN));
    if (_ikPP.lengthSq() < 1e-5) _ikPP.set(0, 0, 1);
    else _ikPP.normalize();
    _ikE.copy(rootPos).addScaledVector(_ikN, a).addScaledVector(_ikPP, h);
    _ikT.copy(rootPos).addScaledVector(_ikN, dist);
    outElbow.copy(_ikE);
    outEnd.copy(_ikT);
  }

  // 将圆柱/棱柱骨段定位到两个世界点之间
  const _segDir = new THREE.Vector3();
  const _segUp = new THREE.Vector3(0, 1, 0);
  const _segMid = new THREE.Vector3();
  function placeBoneSegment(mesh, pA, pB, radiusScale) {
    _segMid.addVectors(pA, pB).multiplyScalar(0.5);
    _segDir.subVectors(pB, pA);
    const len = _segDir.length();
    mesh.position.copy(_segMid);
    if (len > 1e-4) {
      _segDir.multiplyScalar(1 / len);
      mesh.quaternion.setFromUnitVectors(_segUp, _segDir);
    }
    mesh.scale.set(radiusScale || 1, Math.max(0.01, len), radiusScale || 1);
  }

  // =========================================================================
  // 21 关节生物力学人形武者（FighterRig）
  // =========================================================================
  class FighterRig {
    constructor(scene, toonTex, palette) {
      this.scene = scene;
      this.toonTex = toonTex;
      this.pal = palette;
      this.group = new THREE.Group();
      scene.add(this.group);

      this.depthMeshes = [];
      this.flashMats = [];

      const mkMat = (hex, emissiveHex) => {
        const m = new THREE.MeshToonMaterial({
          color: hex,
          gradientMap: toonTex,
          emissive: emissiveHex || 0x000000,
          emissiveIntensity: emissiveHex ? 0.25 : 0,
        });
        this.flashMats.push({ mat: m, origEmissive: m.emissive.getHex(), origInt: m.emissiveIntensity });
        return m;
      };

      this.mats = {
        armor: mkMat(palette.armor),
        armorHi: mkMat(palette.armorHi),
        cloth: mkMat(palette.cloth),
        trim: mkMat(palette.trim),
        skin: mkMat(palette.skin),
        steel: mkMat(0xd6e0f0),
        steelDark: mkMat(0x525d73),
        cape: mkMat(palette.cape),
        shield: mkMat(palette.shield || 0x3b4d6e),
      };

      const addMesh = (geo, mat, parent) => {
        const mesh = new THREE.Mesh(geo, mat);
        (parent || this.group).add(mesh);
        this.depthMeshes.push(mesh);
        return mesh;
      };

      // 骨长参数（真实 1.75m 成年比例）
      this.L = {
        thigh: 0.44,
        shin: 0.44,
        upperArm: 0.30,
        forearm: 0.28,
        lumbar: 0.22,
        thorax: 0.28,
        neck: 0.11,
        hipHalf: 0.13,
        shoulderHalf: 0.22,
      };

      // --- 躯干骨骼节点 ---
      this.pelvisNode = new THREE.Group();
      this.lumbarNode = new THREE.Group();
      this.thoraxNode = new THREE.Group();
      this.neckNode = new THREE.Group();
      this.headNode = new THREE.Group();
      this.group.add(this.pelvisNode);
      this.pelvisNode.add(this.lumbarNode);
      this.lumbarNode.add(this.thoraxNode);
      this.thoraxNode.add(this.neckNode);
      this.neckNode.add(this.headNode);

      // 骨盆 + 腰带 + 战裙底座
      addMesh(new THREE.BoxGeometry(0.24, 0.15, 0.28), this.mats.cloth, this.pelvisNode);
      addMesh(new THREE.BoxGeometry(0.26, 0.055, 0.30), this.mats.trim, this.pelvisNode).position.y = 0.04;
      // 腹腰段（lumbar）
      addMesh(new THREE.CylinderGeometry(0.115, 0.125, 0.24, 8), this.mats.cloth, this.lumbarNode).position.y = 0.11;
      // 胸甲 + 背板 + 护领（thorax）
      const chest = addMesh(new THREE.BoxGeometry(0.28, 0.30, 0.36), this.mats.armor, this.thoraxNode);
      chest.position.y = 0.15;
      const chestPlate = addMesh(new THREE.BoxGeometry(0.30, 0.16, 0.26), this.mats.armorHi, this.thoraxNode);
      chestPlate.position.set(0.01, 0.19, 0);
      const crest = addMesh(new THREE.BoxGeometry(0.31, 0.045, 0.18), this.mats.trim, this.thoraxNode);
      crest.position.set(0, 0.21, 0);
      // 左/右肩甲
      this.shoulderPadL = addMesh(new THREE.SphereGeometry(0.105, 8, 6), this.mats.armorHi, this.thoraxNode);
      this.shoulderPadL.position.set(0, 0.27, -0.23);
      this.shoulderPadL.scale.set(1.05, 0.78, 1.0);
      this.shoulderPadR = addMesh(new THREE.SphereGeometry(0.105, 8, 6), this.mats.armorHi, this.thoraxNode);
      this.shoulderPadR.position.set(0, 0.27, 0.23);
      this.shoulderPadR.scale.set(1.05, 0.78, 1.0);

      // 颈 + 头盔 + 面甲 + 头饰（明确朝向 +X）
      addMesh(new THREE.CylinderGeometry(0.055, 0.068, 0.12, 8), this.mats.skin, this.neckNode).position.y = 0.05;
      const helm = addMesh(new THREE.BoxGeometry(0.22, 0.23, 0.20), this.mats.armorHi, this.headNode);
      helm.position.set(0.01, 0.11, 0);
      const visor = addMesh(new THREE.BoxGeometry(0.05, 0.055, 0.16), this.mats.trim, this.headNode);
      visor.position.set(0.115, 0.115, 0); // 面朝 +X
      const plume = addMesh(new THREE.BoxGeometry(0.20, 0.08, 0.055), this.mats.cape, this.headNode);
      plume.position.set(-0.04, 0.24, 0);

      // 4 节动态随动战裙/披风条
      this.capeNodes = [];
      for (let i = 0; i < 4; i++) {
        const seg = addMesh(new THREE.BoxGeometry(0.045, 0.20, 0.26 - i * 0.02), this.mats.cape);
        this.capeNodes.push({ mesh: seg, pos: new THREE.Vector3(), prev: new THREE.Vector3() });
      }

      // --- 肢体骨段（由世界两骨 IK 驱动，单位长度圆柱） ---
      const unitCyl = new THREE.CylinderGeometry(0.072, 0.062, 1.0, 8);
      const unitArm = new THREE.CylinderGeometry(0.050, 0.044, 1.0, 8);
      this.thighL = addMesh(unitCyl, this.mats.cloth);
      this.shinL = addMesh(unitCyl, this.mats.armor);
      this.thighR = addMesh(unitCyl, this.mats.cloth);
      this.shinR = addMesh(unitCyl, this.mats.armor);

      const footGeo = new THREE.BoxGeometry(0.22, 0.075, 0.115);
      this.footL = addMesh(footGeo, this.mats.armorHi);
      this.footR = addMesh(footGeo, this.mats.armorHi);
      const toeGeo = new THREE.BoxGeometry(0.09, 0.055, 0.105);
      this.toeL = addMesh(toeGeo, this.mats.trim);
      this.toeR = addMesh(toeGeo, this.mats.trim);

      // 接地软阴影椭圆盘（不进法线轮廓Pass）
      this.shadowMesh = new THREE.Mesh(
        new THREE.CircleGeometry(0.32, 16),
        new THREE.MeshBasicMaterial({ color: 0x090c14, transparent: true, opacity: 0.48, depthWrite: false })
      );
      this.shadowMesh.rotation.x = -Math.PI / 2;
      this.shadowMesh.position.y = 0.005;
      this.scene.add(this.shadowMesh);

      this.upperArmL = addMesh(unitArm, this.mats.armor);
      this.forearmL = addMesh(unitArm, this.mats.armorHi);
      this.upperArmR = addMesh(unitArm, this.mats.armor);
      this.forearmR = addMesh(unitArm, this.mats.armorHi);
      const handGeo = new THREE.SphereGeometry(0.056, 7, 6);
      this.handL = addMesh(handGeo, this.mats.skin);
      this.handR = addMesh(handGeo, this.mats.skin);

      // --- 武器系统（4 种构型实时切换） ---
      this.weaponRoot = new THREE.Group();
      this.scene.add(this.weaponRoot);
      this.mainWeaponMesh = new THREE.Group();
      this.weaponRoot.add(this.mainWeaponMesh);
      this.offWeaponRoot = new THREE.Group();
      this.scene.add(this.offWeaponRoot);

      // 主武器几何（握把原点在 (0,0,0)，刃沿 +Y 向上延伸，剑尖旋转 45° 对齐轴向使厚度完全贴合刃身）
      this.wGripMesh = addMesh(new THREE.CylinderGeometry(0.026, 0.028, 1.0, 7), this.mats.trim, this.mainWeaponMesh);
      this.wGuardMesh = addMesh(new THREE.BoxGeometry(1.0, 0.055, 0.075), this.mats.trim, this.mainWeaponMesh);
      this.wBladeMesh = addMesh(new THREE.BoxGeometry(1.0, 1.0, 0.036), this.mats.steel, this.mainWeaponMesh);
      this.wTipMesh = addMesh(new THREE.ConeGeometry(Math.SQRT1_2, 0.22, 4), this.mats.steel, this.mainWeaponMesh);
      this.wTipMesh.rotation.y = Math.PI / 4;
      this.wPommelMesh = addMesh(new THREE.SphereGeometry(0.044, 7, 6), this.mats.trim, this.mainWeaponMesh);

      // 副手（圆盾 / 短匕）
      this.shieldGroup = new THREE.Group();
      this.offWeaponRoot.add(this.shieldGroup);
      const shRim = addMesh(new THREE.CylinderGeometry(0.32, 0.32, 0.045, 14), this.mats.trim, this.shieldGroup);
      shRim.rotation.z = Math.PI / 2;
      const shFace = addMesh(new THREE.CylinderGeometry(0.27, 0.27, 0.055, 14), this.mats.shield, this.shieldGroup);
      shFace.rotation.z = Math.PI / 2;
      const shBoss = addMesh(new THREE.SphereGeometry(0.07, 8, 6), this.mats.steel, this.shieldGroup);
      shBoss.position.x = 0.03;

      this.daggerGroup = new THREE.Group();
      this.offWeaponRoot.add(this.daggerGroup);
      addMesh(new THREE.CylinderGeometry(0.022, 0.024, 0.22, 7), this.mats.trim, this.daggerGroup).position.y = -0.02;
      addMesh(new THREE.BoxGeometry(0.15, 0.04, 0.05), this.mats.trim, this.daggerGroup).position.y = 0.08;
      addMesh(new THREE.BoxGeometry(0.06, 0.56, 0.025), this.mats.steel, this.daggerGroup).position.y = 0.36;

      this.weaponId = 'greatsword';
      this.setWeapon('greatsword');

      // 世界坐标关节缓存（供刀轨采样、脚印与防滑步脚锁使用）
      this.joints = {
        pelvis: new THREE.Vector3(),
        thorax: new THREE.Vector3(),
        head: new THREE.Vector3(),
        footL: new THREE.Vector3(),
        footR: new THREE.Vector3(),
        handL: new THREE.Vector3(),
        handR: new THREE.Vector3(),
        weaponBase: new THREE.Vector3(),
        weaponTip: new THREE.Vector3(),
        offBase: new THREE.Vector3(),
        offTip: new THREE.Vector3(),
      };
      this.capeInit = false;
    }

    setWeapon(weaponId) {
      const cfg = WEAPONS[weaponId] || WEAPONS.greatsword;
      this.weaponId = cfg.id;
      this.weaponCfg = cfg;
      // 更新主武器尺寸：握把重心在 (0,0,0) 附近
      const gLen = cfg.gripLen;
      this.wGripMesh.scale.set(1, gLen, 1);
      this.wGripMesh.position.y = -gLen * 0.25;
      this.wPommelMesh.position.y = -gLen * 0.78;
      const guardY = gLen * 0.28;
      this.wGuardMesh.position.y = guardY;
      this.wGuardMesh.scale.set(cfg.guardWidth, 1, 1);
      this.wBladeMesh.scale.set(cfg.bladeWidth, cfg.bladeLen - 0.16, 1);
      this.wBladeMesh.position.y = guardY + (cfg.bladeLen - 0.16) * 0.5;
      this.wTipMesh.scale.set(cfg.bladeWidth, 1, 0.036);
      this.wTipMesh.position.y = guardY + (cfg.bladeLen - 0.16) + 0.105;

      this.shieldGroup.visible = !!cfg.offShield;
      this.daggerGroup.visible = !!cfg.offDagger;
    }

    setRimOrFlash(flashMode, colorHex) {
      for (let i = 0; i < this.flashMats.length; i++) {
        const e = this.flashMats[i];
        if (flashMode > 0) {
          e.mat.emissive.setHex(colorHex || 0xffffff);
          e.mat.emissiveIntensity = flashMode;
        } else {
          e.mat.emissive.setHex(e.origEmissive);
          e.mat.emissiveIntensity = e.origInt;
        }
      }
    }

    /**
     * 根据动作仿真输出驱动 21 关节骨架 + 世界脚锁两骨 IK + 双手握把 IK
     * pose: {
     *   x, z, yaw, squashY,
     *   pelvisDrop, pelvisFwd, lumbarFlex, thoracicFlex, torsoTwist, torsoSideBend, headYaw,
     *   footLWorld: [x,y,z], footRWorld: [x,y,z], toeLiftL, toeLiftR,
     *   frontGripSide: 'L'|'R', weaponAnchorLocal: [f,r,u], weaponDirLocal: [f,r,u],
     *   offHandLocal: [f,r,u], offDirLocal: [f,r,u], weaponReachBonus
     * }
     */
    applyPose(pose, rawDt) {
      const L = this.L;
      const cfg = this.weaponCfg;
      const cosY = Math.cos(pose.yaw);
      const sinY = Math.sin(pose.yaw);
      // 本地坐标 (forward=+X, right=+Z, up=+Y) 转世界坐标
      // yaw=0 时面朝 +X: fwd=(cosY, 0, -sinY), right=(sinY, 0, cosY)
      const toWorld = (f, r, u, baseX, baseY, baseZ) => new THREE.Vector3(
        (baseX || 0) + f * cosY + r * sinY,
        (baseY || 0) + u,
        (baseZ || 0) - f * sinY + r * cosY
      );
      const dirToWorld = (f, r, u) => new THREE.Vector3(
        f * cosY + r * sinY,
        u,
        -f * sinY + r * cosY
      ).normalize();

      const squashY = pose.squashY || 1;
      const pelvisY = Math.max(0.45, (0.90 - (pose.pelvisDrop || 0)) * squashY);
      const pelvisPos = toWorld(pose.pelvisFwd || 0, pose.pelvisSide || 0, pelvisY, pose.x, 0, pose.z);
      if (this.shadowMesh) this.shadowMesh.position.set(pelvisPos.x, 0.005, pelvisPos.z);

      this.group.position.set(0, 0, 0);
      this.group.rotation.set(0, 0, 0);

      this.pelvisNode.position.copy(pelvisPos);
      this.pelvisNode.rotation.set(0, pose.yaw + (pose.pelvisTwist || 0), 0);

      // 腰部（lumbar）与胸椎（thorax）动力链弯曲扭转
      this.lumbarNode.position.set(0, 0.06, 0);
      this.lumbarNode.rotation.set(
        pose.torsoSideBend || 0,
        pose.torsoTwist ? pose.torsoTwist * 0.45 : 0,
        -(pose.lumbarFlex || 0)
      );

      this.thoraxNode.position.set(0, L.lumbar, 0);
      this.thoraxNode.rotation.set(
        (pose.torsoSideBend || 0) * 0.6,
        pose.torsoTwist ? pose.torsoTwist * 0.55 : 0,
        -(pose.thoraxFlex || 0)
      );

      this.neckNode.position.set(0, L.thorax, 0);
      this.neckNode.rotation.set(0, pose.headYaw || 0, (pose.lumbarFlex || 0) * 0.45);
      this.headNode.position.set(0, L.neck, 0);

      this.group.updateMatrixWorld(true);

      // 读取世界坐标中的肩/髋中心
      const shLWorld = new THREE.Vector3(0, 0.25, -L.shoulderHalf).applyMatrix4(this.thoraxNode.matrixWorld);
      const shRWorld = new THREE.Vector3(0, 0.25, L.shoulderHalf).applyMatrix4(this.thoraxNode.matrixWorld);
      const hipLWorld = new THREE.Vector3(0, -0.02, -L.hipHalf).applyMatrix4(this.pelvisNode.matrixWorld);
      const hipRWorld = new THREE.Vector3(0, -0.02, L.hipHalf).applyMatrix4(this.pelvisNode.matrixWorld);

      // --- 1. 双腿世界脚锁两骨 IK（零滑步） ---
      const fL = new THREE.Vector3(pose.footLWorld[0], Math.max(0.038, pose.footLWorld[1]), pose.footLWorld[2]);
      const fR = new THREE.Vector3(pose.footRWorld[0], Math.max(0.038, pose.footRWorld[1]), pose.footRWorld[2]);
      const kneePoleL = dirToWorld(1.0, -0.22, 0.25);
      const kneePoleR = dirToWorld(1.0, 0.22, 0.25);
      const kL = new THREE.Vector3(), endL = new THREE.Vector3();
      const kR = new THREE.Vector3(), endR = new THREE.Vector3();
      solveTwoBoneWorld(hipLWorld, fL, L.thigh, L.shin, kneePoleL, kL, endL);
      solveTwoBoneWorld(hipRWorld, fR, L.thigh, L.shin, kneePoleR, kR, endR);

      placeBoneSegment(this.thighL, hipLWorld, kL, 1.0);
      placeBoneSegment(this.shinL, kL, endL, 0.88);
      placeBoneSegment(this.thighR, hipRWorld, kR, 1.0);
      placeBoneSegment(this.shinR, kR, endR, 0.88);

      const footYaw = pose.footYaw !== undefined ? pose.footYaw : pose.yaw;
      this.footL.position.copy(endL);
      this.footL.rotation.set(0, footYaw, pose.toeLiftL || 0);
      this.toeL.position.copy(endL).add(new THREE.Vector3(Math.cos(footYaw) * 0.13, -0.008 + Math.max(0, (pose.toeLiftL || 0) * 0.08), -Math.sin(footYaw) * 0.13));
      this.toeL.rotation.set(0, footYaw, pose.toeLiftL || 0);

      this.footR.position.copy(endR);
      this.footR.rotation.set(0, footYaw, pose.toeLiftR || 0);
      this.toeR.position.copy(endR).add(new THREE.Vector3(Math.cos(footYaw) * 0.13, -0.008 + Math.max(0, (pose.toeLiftR || 0) * 0.08), -Math.sin(footYaw) * 0.13));
      this.toeR.rotation.set(0, footYaw, pose.toeLiftR || 0);

      // --- 2. 武器定位 + 左手前/右手前站姿对称握把两骨 IK ---
      // 胸口世界基准
      const thoraxPivot = new THREE.Vector3(0, 0.18, 0).applyMatrix4(this.thoraxNode.matrixWorld);
      const reachBoost = pose.weaponReachBonus || 0;
      const wBase = toWorld(
        pose.weaponAnchorLocal[0] + reachBoost,
        pose.weaponAnchorLocal[1],
        pose.weaponAnchorLocal[2],
        thoraxPivot.x, thoraxPivot.y, thoraxPivot.z
      );
      const wDir = dirToWorld(pose.weaponDirLocal[0], pose.weaponDirLocal[1], pose.weaponDirLocal[2]);

      let targetL, targetR;
      const gripQuat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), wDir);

      if (cfg.twoHanded) {
        // 双手大剑：左脚在前 ↔ 左手握把前段、右手握把尾（触达更远）；右脚在前 ↔ 右手前、左手后
        const leadAtFront = wBase.clone().addScaledVector(wDir, 0.10);
        const trailAtRear = wBase.clone().addScaledVector(wDir, -0.22);
        if (pose.frontGripSide === 'L') {
          targetL = leadAtFront;
          targetR = trailAtRear;
        } else {
          targetR = leadAtFront;
          targetL = trailAtRear;
        }
        this.weaponRoot.position.copy(wBase.clone().addScaledVector(wDir, 0.02));
        this.weaponRoot.quaternion.copy(gripQuat);
      } else {
        // 单手武器 / 双持：左脚在前则左手持主武器前段、右手持副手；右脚在前反之
        const offBase = toWorld(
          pose.offHandLocal[0], pose.offHandLocal[1], pose.offHandLocal[2],
          thoraxPivot.x, thoraxPivot.y, thoraxPivot.z
        );
        const offDir = dirToWorld(pose.offDirLocal[0], pose.offDirLocal[1], pose.offDirLocal[2]);
        const offQuat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), offDir);
        if (pose.frontGripSide === 'L') {
          targetL = wBase;
          targetR = offBase;
        } else {
          targetR = wBase;
          targetL = offBase;
        }
        this.weaponRoot.position.copy(wBase);
        this.weaponRoot.quaternion.copy(gripQuat);
        this.offWeaponRoot.position.copy(offBase);
        this.offWeaponRoot.quaternion.copy(cfg.offShield ? new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), pose.yaw + (pose.frontGripSide === 'L' ? -0.4 : 0.4)) : offQuat);
      }

      const armPoleL = dirToWorld(-0.45, -0.85, -0.55);
      const armPoleR = dirToWorld(-0.45, 0.85, -0.55);
      const elL = new THREE.Vector3(), hdL = new THREE.Vector3();
      const elR = new THREE.Vector3(), hdR = new THREE.Vector3();
      solveTwoBoneWorld(shLWorld, targetL, L.upperArm, L.forearm, armPoleL, elL, hdL);
      solveTwoBoneWorld(shRWorld, targetR, L.upperArm, L.forearm, armPoleR, elR, hdR);

      placeBoneSegment(this.upperArmL, shLWorld, elL, 0.92);
      placeBoneSegment(this.forearmL, elL, hdL, 0.84);
      placeBoneSegment(this.upperArmR, shRWorld, elR, 0.92);
      placeBoneSegment(this.forearmR, elR, hdR, 0.84);
      this.handL.position.copy(hdL);
      this.handR.position.copy(hdR);

      // 若使用单手武器，吸附武器到实算腕掌（保证手永不脱柄）
      if (!cfg.twoHanded) {
        const palm = pose.frontGripSide === 'L' ? hdL : hdR;
        const offPalm = pose.frontGripSide === 'L' ? hdR : hdL;
        this.weaponRoot.position.copy(palm);
        this.offWeaponRoot.position.copy(offPalm);
      } else {
        const frontPalm = pose.frontGripSide === 'L' ? hdL : hdR;
        this.weaponRoot.position.copy(frontPalm.clone().addScaledVector(wDir, -0.06));
      }

      // --- 3. Verlet 战裙/披风条（即使顿帧也按未冻结 rawDt 摆动） ---
      const capeAnchor = new THREE.Vector3(-0.14, 0.24, 0).applyMatrix4(this.thoraxNode.matrixWorld);
      const dtCape = clamp(rawDt || (1 / 60), 0.004, 0.04);
      if (!this.capeInit) {
        for (let i = 0; i < this.capeNodes.length; i++) {
          const c = this.capeNodes[i];
          c.pos.set(capeAnchor.x - Math.cos(pose.yaw) * (0.06 * i), capeAnchor.y - 0.16 * i, capeAnchor.z + Math.sin(pose.yaw) * (0.06 * i));
          c.prev.copy(c.pos);
        }
        this.capeInit = true;
      }
      const nC = this.capeNodes;
      nC[0].pos.copy(capeAnchor);
      nC[0].prev.copy(capeAnchor);
      for (let i = 1; i < nC.length; i++) {
        const vx = (nC[i].pos.x - nC[i].prev.x) * 0.86;
        const vy = (nC[i].pos.y - nC[i].prev.y) * 0.86;
        const vz = (nC[i].pos.z - nC[i].prev.z) * 0.86;
        nC[i].prev.copy(nC[i].pos);
        nC[i].pos.x += vx - Math.cos(pose.yaw) * 0.35 * dtCape;
        nC[i].pos.y += vy - 9.2 * dtCape * dtCape;
        nC[i].pos.z += vz + Math.sin(pose.yaw) * 0.35 * dtCape;
      }
      for (let it = 0; it < 3; it++) {
        nC[0].pos.copy(capeAnchor);
        for (let i = 1; i < nC.length; i++) {
          const d = nC[i].pos.clone().sub(nC[i - 1].pos);
          const len = d.length() || 0.001;
          const k = (len - 0.18) / len;
          nC[i].pos.addScaledVector(d, -k);
          if (nC[i].pos.y < 0.08) nC[i].pos.y = 0.08;
        }
      }
      for (let i = 0; i < nC.length; i++) {
        const ref = i === 0 ? capeAnchor : nC[i - 1].pos;
        const mid = ref.clone().lerp(nC[i].pos, 0.5);
        nC[i].mesh.position.copy(mid);
        const dir = nC[i].pos.clone().sub(ref);
        if (dir.lengthSq() > 1e-5) {
          nC[i].mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir.normalize());
        } else {
          nC[i].mesh.rotation.set(0, pose.yaw, 0);
        }
      }

      // 更新关节点世界坐标缓存
      this.joints.pelvis.copy(pelvisPos);
      this.joints.thorax.copy(thoraxPivot);
      this.joints.head.set(0, 0.12, 0).applyMatrix4(this.headNode.matrixWorld);
      this.joints.footL.copy(endL);
      this.joints.footR.copy(endR);
      this.joints.handL.copy(hdL);
      this.joints.handR.copy(hdR);
      this.joints.weaponBase.copy(this.weaponRoot.position).addScaledVector(wDir, cfg.gripLen * 0.25);
      this.joints.weaponTip.copy(this.weaponRoot.position).addScaledVector(wDir, cfg.gripLen * 0.25 + cfg.bladeLen);
    }
  }

  // =========================================================================
  // 3D 子帧像素刀轨 + 火星 + 脚步足印 + 火球术/闪电链 AOE 特效池
  // =========================================================================
  class SubframeTrail {
    constructor(scene, maxSegs) {
      this.maxSegs = maxSegs || 12;
      this.samples = [];
      const maxVerts = this.maxSegs * 6;
      this.geo = new THREE.BufferGeometry();
      this.posAttr = new THREE.BufferAttribute(new Float32Array(maxVerts * 3), 3);
      this.posAttr.setUsage(THREE.DynamicDrawUsage);
      this.geo.setAttribute('position', this.posAttr);
      this.geo.setDrawRange(0, 0);
      this.mat = new THREE.MeshBasicMaterial({
        color: 0xffd95e,
        transparent: true,
        opacity: 0.62,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      this.mesh = new THREE.Mesh(this.geo, this.mat);
      this.mesh.frustumCulled = false;
      scene.add(this.mesh);
    }

    push(base, tip, colorHex) {
      if (colorHex) this.mat.color.setHex(colorHex);
      this.samples.push({ b: base.clone(), t: tip.clone(), age: 0 });
      if (this.samples.length > this.maxSegs) this.samples.shift();
      this._rebuild();
    }

    decay(dt) {
      for (let i = this.samples.length - 1; i >= 0; i--) {
        this.samples[i].age += dt;
        if (this.samples[i].age > 0.18) this.samples.splice(i, 1);
      }
      this._rebuild();
    }

    clear() {
      this.samples.length = 0;
      this.geo.setDrawRange(0, 0);
    }

    _rebuild() {
      const n = this.samples.length;
      if (n < 2) {
        this.geo.setDrawRange(0, 0);
        return;
      }
      const arr = this.posAttr.array;
      let idx = 0;
      for (let i = 1; i < n; i++) {
        const s0 = this.samples[i - 1];
        const s1 = this.samples[i];
        // 收窄尾部使其如锋利像素刃轨
        const b0 = s0.b.clone().lerp(s0.t, 0.24);
        const b1 = s1.b.clone().lerp(s1.t, 0.24);
        arr[idx++] = b0.x; arr[idx++] = b0.y; arr[idx++] = b0.z;
        arr[idx++] = s0.t.x; arr[idx++] = s0.t.y; arr[idx++] = s0.t.z;
        arr[idx++] = s1.t.x; arr[idx++] = s1.t.y; arr[idx++] = s1.t.z;
        arr[idx++] = b0.x; arr[idx++] = b0.y; arr[idx++] = b0.z;
        arr[idx++] = s1.t.x; arr[idx++] = s1.t.y; arr[idx++] = s1.t.z;
        arr[idx++] = b1.x; arr[idx++] = b1.y; arr[idx++] = b1.z;
      }
      this.posAttr.needsUpdate = true;
      this.geo.setDrawRange(0, (n - 1) * 6);
    }
  }

  class PixelVfxPool {
    constructor(scene) {
      this.scene = scene;
      this.sparks = [];
      const sparkGeo = new THREE.BoxGeometry(0.055, 0.055, 0.055);
      for (let i = 0; i < 48; i++) {
        const mat = new THREE.MeshBasicMaterial({ color: 0xffd95e });
        const mesh = new THREE.Mesh(sparkGeo, mat);
        mesh.visible = false;
        scene.add(mesh);
        this.sparks.push({ mesh, mat, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.2 });
      }
      this.sparkCursor = 0;

      // 脚印圆斑池（直观展示走动渐转 vs 跑动踩地转！）
      this.footprints = [];
      const fpGeo = new THREE.RingGeometry(0.03, 0.08, 8);
      for (let i = 0; i < 40; i++) {
        const mat = new THREE.MeshBasicMaterial({ color: 0x5ce1e6, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false });
        const mesh = new THREE.Mesh(fpGeo, mat);
        mesh.rotation.x = -Math.PI / 2;
        mesh.position.y = 0.015;
        mesh.visible = false;
        scene.add(mesh);
        this.footprints.push({ mesh, mat, life: 0, maxLife: 2.2 });
      }
      this.fpCursor = 0;

      // 火球术（AOE：外焰 + 内核双层像素球）
      this.fireballs = [];
      const fbGeo = new THREE.SphereGeometry(0.24, 8, 6);
      const fbCoreGeo = new THREE.SphereGeometry(0.14, 8, 6);
      const aoeRingGeo = new THREE.RingGeometry(0.95, 1.18, 20);
      for (let i = 0; i < 4; i++) {
        const fMat = new THREE.MeshBasicMaterial({ color: 0xff5a1f, transparent: true, opacity: 0.88 });
        const orb = new THREE.Mesh(fbGeo, fMat);
        const core = new THREE.Mesh(fbCoreGeo, new THREE.MeshBasicMaterial({ color: 0xffe46b }));
        orb.add(core);
        orb.visible = false;
        scene.add(orb);
        const rMat = new THREE.MeshBasicMaterial({ color: 0xff4b38, transparent: true, opacity: 0.65, side: THREE.DoubleSide, depthWrite: false });
        const ring = new THREE.Mesh(aoeRingGeo, rMat);
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.03;
        ring.visible = false;
        scene.add(ring);
        this.fireballs.push({ orb, ring, rMat, active: false, phase: 'fly', x: 0, y: 1.0, z: 0, vx: 0, vz: 0, life: 0, hit: false });
      }

      // 闪电链（AOE）
      this.bolts = [];
      for (let i = 0; i < 4; i++) {
        const bMat = new THREE.LineBasicMaterial({ color: 0x6be0ff });
        const bGeo = new THREE.BufferGeometry().setFromPoints(new Array(9).fill(0).map(() => new THREE.Vector3()));
        const line = new THREE.Line(bGeo, bMat);
        line.visible = false;
        scene.add(line);
        this.bolts.push({ line, bGeo, life: 0 });
      }
    }

    burstSparks(pos, count, colorHex, speed) {
      const n = Math.min(count || 6, 12);
      for (let i = 0; i < n; i++) {
        const s = this.sparks[this.sparkCursor];
        this.sparkCursor = (this.sparkCursor + 1) % this.sparks.length;
        const a = (i / n) * Math.PI * 2 + (pos.x * 3.1 + i * 1.7);
        const sp = (speed || 3.4) * (0.55 + (i % 3) * 0.25);
        s.mesh.position.set(pos.x, Math.max(0.1, pos.y), pos.z);
        s.vx = Math.cos(a) * sp;
        s.vy = 1.4 + (i % 4) * 0.6;
        s.vz = Math.sin(a) * sp;
        s.life = 0.18 + (i % 3) * 0.04;
        s.maxLife = s.life;
        s.mat.color.setHex(colorHex || 0xffd95e);
        s.mesh.visible = true;
      }
    }

    spawnFootprint(x, z, isPlantTurn) {
      const f = this.footprints[this.fpCursor];
      this.fpCursor = (this.fpCursor + 1) % this.footprints.length;
      f.mesh.position.set(x, 0.015, z);
      f.mat.color.setHex(isPlantTurn ? 0xf4c867 : 0x5ce1e6);
      f.mat.opacity = 0.85;
      f.life = f.maxLife;
      f.mesh.visible = true;
    }

    spawnFireball(fromX, fromZ, targetX, targetZ) {
      const fb = this.fireballs.find((it) => !it.active) || this.fireballs[0];
      fb.active = true;
      fb.phase = 'fly';
      fb.x = fromX; fb.y = 1.15; fb.z = fromZ;
      const dx = targetX - fromX, dz = targetZ - fromZ;
      const dist = Math.hypot(dx, dz) || 1;
      fb.vx = (dx / dist) * 14.5;
      fb.vz = (dz / dist) * 14.5;
      fb.targetX = targetX;
      fb.targetZ = targetZ;
      fb.life = 0.72;
      fb.hit = false;
      fb.orb.visible = true;
      fb.orb.scale.setScalar(1);
      fb.ring.visible = true;
      fb.ring.position.set(targetX, 0.03, targetZ);
      fb.ring.scale.setScalar(1.0);
      fb.rMat.opacity = 0.55;
      return fb;
    }

    spawnLightning(fromPos, toPos) {
      const b = this.bolts.find((it) => it.life <= 0) || this.bolts[0];
      const posArr = b.bGeo.attributes.position.array;
      for (let i = 0; i < 9; i++) {
        const u = i / 8;
        const jx = (i === 0 || i === 8) ? 0 : Math.sin(i * 7.3 + fromPos.x) * 0.22;
        const jy = (i === 0 || i === 8) ? 0 : Math.cos(i * 5.1) * 0.20 + Math.sin(u * Math.PI) * 0.35;
        const jz = (i === 0 || i === 8) ? 0 : Math.sin(i * 11.7) * 0.22;
        posArr[i * 3] = lerp(fromPos.x, toPos.x, u) + jx;
        posArr[i * 3 + 1] = lerp(fromPos.y, toPos.y, u) + jy;
        posArr[i * 3 + 2] = lerp(fromPos.z, toPos.z, u) + jz;
      }
      b.bGeo.attributes.position.needsUpdate = true;
      b.life = 0.24;
      b.line.visible = true;
      this.burstSparks(toPos, 8, 0x6be0ff, 3.8);
    }

    update(dt, onAoeDetonate) {
      for (let i = 0; i < this.sparks.length; i++) {
        const s = this.sparks[i];
        if (s.life <= 0) continue;
        s.life -= dt;
        if (s.life <= 0) { s.mesh.visible = false; continue; }
        s.vy -= 12 * dt;
        s.mesh.position.x += s.vx * dt;
        s.mesh.position.y += s.vy * dt;
        s.mesh.position.z += s.vz * dt;
        if (s.mesh.position.y < 0.04) { s.mesh.position.y = 0.04; s.vy *= -0.4; }
        const sc = 0.4 + (s.life / s.maxLife) * 0.8;
        s.mesh.scale.setScalar(sc);
      }
      for (let i = 0; i < this.footprints.length; i++) {
        const f = this.footprints[i];
        if (f.life <= 0) continue;
        f.life -= dt;
        if (f.life <= 0) { f.mesh.visible = false; continue; }
        f.mat.opacity = 0.85 * (f.life / f.maxLife);
      }
      for (let i = 0; i < this.fireballs.length; i++) {
        const fb = this.fireballs[i];
        if (!fb.active) continue;
        fb.life -= dt;
        if (fb.phase === 'fly') {
          fb.x += fb.vx * dt;
          fb.z += fb.vz * dt;
          fb.orb.position.set(fb.x, fb.y, fb.z);
          const d = Math.hypot(fb.x - fb.targetX, fb.z - fb.targetZ);
          if (d < 0.35 || fb.life <= 0.32) {
            fb.phase = 'boom';
            fb.life = 0.28;
            fb.orb.scale.setScalar(1.65);
            fb.ring.scale.setScalar(1.25);
            fb.rMat.opacity = 0.85;
            this.burstSparks(new THREE.Vector3(fb.x, 0.8, fb.z), 10, 0xff7b28, 4.5);
            if (!fb.hit && onAoeDetonate) {
              fb.hit = true;
              onAoeDetonate(fb.x, fb.z, 1.55);
            }
          }
        } else {
          const u = 1 - Math.max(0, fb.life / 0.28);
          fb.orb.scale.setScalar(1.65 * (1 - u * 0.6));
          fb.ring.scale.setScalar(1.25 + u * 0.35);
          fb.rMat.opacity = 0.85 * (1 - u);
          if (fb.life <= 0) {
            fb.active = false;
            fb.orb.visible = false;
            fb.ring.visible = false;
          }
        }
      }
      for (let i = 0; i < this.bolts.length; i++) {
        const b = this.bolts[i];
        if (b.life <= 0) continue;
        b.life -= dt;
        if (b.life <= 0) b.line.visible = false;
      }
    }

    clear() {
      this.sparks.forEach((s) => { s.life = 0; s.mesh.visible = false; });
      this.footprints.forEach((f) => { f.life = 0; f.mesh.visible = false; });
      this.fireballs.forEach((fb) => { fb.active = false; fb.orb.visible = false; fb.ring.visible = false; });
      this.bolts.forEach((b) => { b.life = 0; b.line.visible = false; });
    }
  }

  // =========================================================================
  // 主像素舞台封装 PixelStage（管理 WebGLRenderer + 双 RenderTarget + 相机预设）
  // =========================================================================
  const VIEW_PRESETS = {
    oblique_side: { name: '斜 45° 偏侧面（默认）', azDeg: 38, elDeg: 26, orthoSize: 2.38 },
    true_side: { name: '正侧视 12°', azDeg: 12, elDeg: 18, orthoSize: 2.28 },
    high_iso: { name: '斜俯视 42°', azDeg: 45, elDeg: 42, orthoSize: 2.58 },
  };

  class PixelStage {
    constructor(canvas) {
      this.canvas = canvas;
      this.renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: false,
        preserveDrawingBuffer: true,
        powerPreference: 'high-performance',
      });
      this.renderer.setPixelRatio(1);
      this.renderer.setSize(LOW_W * OUT_SCALE, LOW_H * OUT_SCALE, false);

      this.rtColor = new THREE.WebGLRenderTarget(LOW_W, LOW_H, {
        minFilter: THREE.NearestFilter,
        magFilter: THREE.NearestFilter,
        depthBuffer: true,
      });
      this.rtNormDepth = new THREE.WebGLRenderTarget(LOW_W, LOW_H, {
        minFilter: THREE.NearestFilter,
        magFilter: THREE.NearestFilter,
        depthBuffer: true,
      });

      this.scene = new THREE.Scene();
      this.scene.background = new THREE.Color(0x111522);

      this.normalDepthMat = createNormalDepthMaterial();
      this.toonTex = createToonGradientTexture();

      // 正交相机（像素艺术标配：物体远近尺寸恒定，纹素对齐零抖动）
      const aspect = LOW_W / LOW_H;
      const hs = VIEW_PRESETS.oblique_side.orthoSize;
      this.camera = new THREE.OrthographicCamera(-hs * aspect, hs * aspect, hs, -hs, -20, 30);
      this.viewPreset = 'oblique_side';
      this.azOffsetDeg = 0;

      // 暖主光 + 冷侧光 + 半球补光
      this.scene.add(new THREE.HemisphereLight(0x8aa8e8, 0x262030, 0.85));
      const keyLight = new THREE.DirectionalLight(0xffe2b8, 1.35);
      keyLight.position.set(4.5, 7.5, 3.5);
      this.scene.add(keyLight);
      const rimLight = new THREE.DirectionalLight(0x6eb8ff, 0.72);
      rimLight.position.set(-5.0, 3.8, -4.5);
      this.scene.add(rimLight);

      // 竞技场石板地面 + 方向罗盘环（标注 8 向/前后左右）
      this.envGroup = new THREE.Group();
      this.scene.add(this.envGroup);
      const floorGeo = new THREE.PlaneGeometry(24, 24);
      const floorMat = new THREE.MeshToonMaterial({
        map: createStoneFloorTexture(),
        gradientMap: this.toonTex,
      });
      const floor = new THREE.Mesh(floorGeo, floorMat);
      floor.rotation.x = -Math.PI / 2;
      this.envGroup.add(floor);

      const arenaRing = new THREE.Mesh(
        new THREE.RingGeometry(3.85, 3.98, 48),
        new THREE.MeshBasicMaterial({ color: 0x48587a, side: THREE.DoubleSide })
      );
      arenaRing.rotation.x = -Math.PI / 2;
      arenaRing.position.y = 0.008;
      this.envGroup.add(arenaRing);

      // 四根外围低对比像素石柱做透视参照（避开双武者腿脚前景遮挡）
      const pilGeo = new THREE.BoxGeometry(0.42, 2.2, 0.42);
      const pilMat = new THREE.MeshToonMaterial({ color: 0x2a3142, gradientMap: this.toonTex });
      [[-4.5, -2.8], [4.5, -2.8], [-5.2, 3.8], [5.2, 3.8]].forEach(([px, pz]) => {
        const m = new THREE.Mesh(pilGeo, pilMat);
        m.position.set(px, 1.1, pz);
        this.envGroup.add(m);
      });

      // 玩家 8 向脚下站姿罗盘（直观显示当前站立朝向与前脚方向）
      this.compassGroup = new THREE.Group();
      this.compassGroup.position.y = 0.012;
      this.scene.add(this.compassGroup);
      this.compassRing = new THREE.Mesh(
        new THREE.RingGeometry(0.44, 0.49, 24),
        new THREE.MeshBasicMaterial({ color: 0x5ce1e6, transparent: true, opacity: 0.55, side: THREE.DoubleSide })
      );
      this.compassRing.rotation.x = -Math.PI / 2;
      this.compassGroup.add(this.compassRing);
      const arrow = new THREE.Mesh(
        new THREE.ConeGeometry(0.08, 0.22, 4),
        new THREE.MeshBasicMaterial({ color: 0xf4c867 })
      );
      arrow.rotation.z = -Math.PI / 2;
      arrow.position.set(0.56, 0.01, 0);
      this.compassGroup.add(arrow);

      // 双武者：左蓝金主角 vs 右赤铁陪练
      this.playerRig = new FighterRig(this.scene, this.toonTex, {
        armor: 0x46638f,
        armorHi: 0x7ca2d6,
        cloth: 0x26324a,
        trim: 0xf4c867,
        skin: 0xe6b898,
        cape: 0xb8283e,
        shield: 0x32507a,
      });
      this.enemyRig = new FighterRig(this.scene, this.toonTex, {
        armor: 0x6b282e,
        armorHi: 0xa6424a,
        cloth: 0x2c1b22,
        trim: 0xd9924c,
        skin: 0xc89578,
        cape: 0x361822,
        shield: 0x4a242c,
      });

      this.playerTrail = new SubframeTrail(this.scene, 11);
      this.enemyTrail = new SubframeTrail(this.scene, 11);
      this.vfx = new PixelVfxPool(this.scene);

      // 全屏像素合成后处理场景
      this.compScene = new THREE.Scene();
      this.compCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
      this.compMat = createCompositeMaterial(this.rtColor.texture, this.rtNormDepth.texture);
      this.compScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.compMat));
    }

    setViewPreset(presetId, azOffsetDeg) {
      if (presetId && VIEW_PRESETS[presetId]) this.viewPreset = presetId;
      if (azOffsetDeg !== undefined) this.azOffsetDeg = clamp(azOffsetDeg, -55, 55);
      return this.viewPreset;
    }

    updateCamera(focusX, focusZ, shakeX, shakeY) {
      const p = VIEW_PRESETS[this.viewPreset] || VIEW_PRESETS.oblique_side;
      const aspect = LOW_W / LOW_H;
      const hs = p.orthoSize;
      this.camera.left = -hs * aspect;
      this.camera.right = hs * aspect;
      this.camera.top = hs;
      this.camera.bottom = -hs;
      this.camera.updateProjectionMatrix();

      const az = THREE.MathUtils.degToRad(p.azDeg + this.azOffsetDeg);
      const el = THREE.MathUtils.degToRad(p.elDeg);
      const dist = 10.5;
      // 正面默认围绕 +Z 斜 38° 朝向对决中心，使水平 X 轴左右对立清晰可读
      const camX = focusX + Math.sin(az) * Math.cos(el) * dist + (shakeX || 0);
      const camY = 0.88 + Math.sin(el) * dist + (shakeY || 0);
      const camZ = focusZ + Math.cos(az) * Math.cos(el) * dist;

      // 纹素对齐（Texel Snapping）：消减像素边缘随相机微移的泳动闪烁
      const texelWorld = (hs * 2) / LOW_H;
      this.camera.position.set(
        Math.round(camX / texelWorld) * texelWorld,
        Math.round(camY / texelWorld) * texelWorld,
        Math.round(camZ / texelWorld) * texelWorld
      );
      this.camera.lookAt(focusX, 0.88, focusZ);
    }

    render(dimBg, flashWhite) {
      this.compMat.uniforms.uDimBg.value = dimBg === undefined ? 1.0 : dimBg;
      this.compMat.uniforms.uFlashWhite.value = flashWhite || 0.0;

      // Pass 1: 渲染全场景彩色 Toon 目标 (384x216 NearestFilter)
      this.renderer.setRenderTarget(this.rtColor);
      this.renderer.setClearColor(0x111522, 1);
      this.renderer.clear();
      this.renderer.render(this.scene, this.camera);

      // Pass 2: 仅渲染角色/武器法线+线性深度（隐藏地面/立柱/特效，背景 alpha=0）
      this.envGroup.visible = false;
      this.compassGroup.visible = false;
      this.playerRig.shadowMesh.visible = false;
      this.enemyRig.shadowMesh.visible = false;
      this.playerTrail.mesh.visible = false;
      this.enemyTrail.mesh.visible = false;
      const prevVis = [];
      this.vfx.footprints.forEach((f) => { prevVis.push(f.mesh.visible); f.mesh.visible = false; });
      const prevFire = this.vfx.fireballs.map((fb) => fb.ring.visible);
      this.vfx.fireballs.forEach((fb) => { fb.ring.visible = false; });

      this.scene.overrideMaterial = this.normalDepthMat;
      this.renderer.setRenderTarget(this.rtNormDepth);
      this.renderer.setClearColor(0x000000, 0);
      this.renderer.clear();
      this.renderer.render(this.scene, this.camera);
      this.scene.overrideMaterial = null;

      this.envGroup.visible = true;
      this.compassGroup.visible = true;
      this.playerRig.shadowMesh.visible = true;
      this.enemyRig.shadowMesh.visible = true;
      this.playerTrail.mesh.visible = true;
      this.enemyTrail.mesh.visible = true;
      this.vfx.footprints.forEach((f, idx) => { f.mesh.visible = prevVis[idx]; });
      this.vfx.fireballs.forEach((fb, idx) => { fb.ring.visible = prevFire[idx]; });

      // Pass 3: 屏幕合成（3x 整数像素化输出到 1152x648）
      this.renderer.setRenderTarget(null);
      this.renderer.render(this.compScene, this.compCam);
    }
  }

  root.ThreePixelRig = {
    LOW_W,
    LOW_H,
    OUT_SCALE,
    WEAPONS,
    VIEW_PRESETS,
    PixelStage,
    clamp,
    lerp,
    lerpAngle,
  };
})(typeof window !== 'undefined' ? window : globalThis);
