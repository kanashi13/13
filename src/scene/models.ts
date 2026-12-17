import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

export type SpeciesType = 'crow' | 'goat' | 'bat' | 'spider';

export interface LoadedAsset {
  scene: THREE.Object3D;
  animations: THREE.AnimationClip[];
  isProcedural: boolean;
}

export interface AssetManifest {
  models: Record<SpeciesType, string | null>;
  hdri: string | null;
  audio: {
    qariAh: string | null;
    jinn: string | null;
    nas: string | null;
  };
}

const gltfLoader = new GLTFLoader();

export async function fetchManifest(): Promise<AssetManifest> {
  try {
    const res = await fetch('/assets.json');
    if (res.ok) {
      return (await res.json()) as AssetManifest;
    }
  } catch {
    // Fallback to empty manifest
  }
  return {
    models: { crow: null, goat: null, bat: null, spider: null },
    hdri: null,
    audio: { qariAh: null, jinn: null, nas: null },
  };
}

function createHornGeometry(
  length: number,
  radius: number,
  curveOut: number,
  curveBack: number,
  spiral = false
): THREE.BufferGeometry {
  const pts = spiral
    ? [
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(curveOut * 0.4, length * 0.35, -curveBack * 0.25),
        new THREE.Vector3(curveOut * 1.15, length * 0.65, -curveBack * 0.72),
        new THREE.Vector3(curveOut * 1.35, length * 0.88, -curveBack * 0.45),
        new THREE.Vector3(curveOut * 0.85, length * 1.05, 0.05),
      ]
    : [
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(curveOut * 0.45, length * 0.38, -curveBack * 0.15),
        new THREE.Vector3(curveOut * 0.9, length * 0.72, -curveBack * 0.55),
        new THREE.Vector3(curveOut * 0.65, length, -curveBack),
      ];
  const curve = new THREE.CatmullRomCurve3(pts);
  const segs = 14;
  const radSegs = 7;
  const frames = curve.computeFrenetFrames(segs, false);
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    curve.getPointAt(t, p);
    // Ridged demonic horn rings
    const ridge = 1 + 0.14 * Math.sin(t * Math.PI * 10);
    const r = radius * (1 - t * 0.88) * ridge;
    const norm = frames.normals[i];
    const bin = frames.binormals[i];
    for (let j = 0; j <= radSegs; j++) {
      const a = (j / radSegs) * Math.PI * 2;
      const c = -Math.cos(a);
      const s = Math.sin(a);
      n.set(
        c * norm.x + s * bin.x,
        c * norm.y + s * bin.y,
        c * norm.z + s * bin.z
      ).normalize();
      positions.push(p.x + r * n.x, p.y + r * n.y, p.z + r * n.z);
      normals.push(n.x, n.y, n.z);
    }
  }
  for (let j = 1; j <= segs; j++) {
    for (let i = 1; i <= radSegs; i++) {
      const a = (radSegs + 1) * (j - 1) + (i - 1);
      const b = (radSegs + 1) * j + (i - 1);
      const c = (radSegs + 1) * j + i;
      const d = (radSegs + 1) * (j - 1) + i;
      indices.push(a, b, d, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setIndex(indices);
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  return geo;
}

const hornGlowMat = new THREE.MeshStandardMaterial({
  color: '#520505',
  emissive: new THREE.Color('#ff1510'),
  emissiveIntensity: 3.4,
  roughness: 0.28,
  metalness: 0.22,
});

const eyeGlowMat = new THREE.MeshBasicMaterial({
  color: new THREE.Color('#ff2418').multiplyScalar(2.8),
});

const eyePupilMat = new THREE.MeshBasicMaterial({
  color: '#020000',
});

export function updateDemonicTraitsPulse(
  audioLevel: number,
  ritualMix: number,
  lightningBoost = 0
): void {
  hornGlowMat.emissiveIntensity =
    3.1 + ritualMix * 1.5 + audioLevel * 4.8 + lightningBoost * 2.4;
  const eyeScale = 2.6 + ritualMix * 1.2 + audioLevel * 4.2 + lightningBoost * 2.2;
  eyeGlowMat.color.setRGB(1.0 * eyeScale, 0.14 * eyeScale, 0.09 * eyeScale);
}

export function collectEyePivots(root: THREE.Object3D): THREE.Group[] {
  const pivots: THREE.Group[] = [];
  root.traverse((obj) => {
    if (obj.name.startsWith('DemonicEyePivot')) {
      pivots.push(obj as THREE.Group);
    }
  });
  return pivots;
}

export function animateEyePivots(
  pivots: THREE.Group[],
  elapsed: number,
  seed: number,
  ritualMix = 0,
  audioLevel = 0
): void {
  if (pivots.length === 0) return;
  const step = Math.floor(elapsed * 1.65 + seed);
  const dartX = Math.sin(step * 17.3 + seed) * 0.42 + Math.sin(elapsed * 2.3 + seed) * 0.16;
  const dartY =
    Math.cos(step * 11.9 + seed) * 0.24 - ritualMix * 0.28 - audioLevel * 0.14;
  const blinkCycle = (elapsed + seed * 1.7) % 4.4;
  const blink =
    blinkCycle > 4.22 ? 1.0 - Math.abs(Math.sin(((blinkCycle - 4.22) / 0.18) * Math.PI)) * 0.92 : 1.0;

  for (const p of pivots) {
    p.rotation.y += (dartX - p.rotation.y) * 0.18;
    p.rotation.x += (dartY - p.rotation.x) * 0.18;
    p.scale.y = Math.max(0.08, blink);
  }
}

export function relightCursedMaterial(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    if (mesh.name.startsWith('Demonic')) return;

    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    mats.forEach((m) => {
      if (m && 'color' in m && m instanceof THREE.MeshStandardMaterial) {
        m.color.multiply(new THREE.Color(0x886868));
        m.roughness = Math.max(m.roughness, 0.72);
        m.envMapIntensity = 0.65;
      }
    });
  });
}

function findHeadBone(root: THREE.Object3D): THREE.Object3D {
  let found: THREE.Object3D | null = null;
  root.traverse((obj) => {
    if (found) return;
    const n = obj.name.toLowerCase();
    if (n === 'head' || n.includes('head') || n.includes('skull')) {
      found = obj;
    }
  });
  return found ?? root;
}

export function attachDemonicTraits(root: THREE.Object3D, species: SpeciesType): void {
  const head = findHeadBone(root);
  const existing = head.getObjectByName('DemonicTraits');
  if (existing) head.remove(existing);

  const traits = new THREE.Group();
  traits.name = 'DemonicTraits';

  const configs: Record<
    SpeciesType,
    {
      hornLen: number;
      hornRad: number;
      curveOut: number;
      curveBack: number;
      hornOffset: [number, number, number];
      eyeRad: number;
      eyeOffset: [number, number, number];
      spiral: boolean;
    }
  > = {
    crow: {
      hornLen: 0.16,
      hornRad: 0.019,
      curveOut: 0.06,
      curveBack: 0.09,
      hornOffset: [0.03, 0.06, -0.01],
      eyeRad: 0.017,
      eyeOffset: [0.044, 0.02, 0.048],
      spiral: false,
    },
    goat: {
      hornLen: 0.66,
      hornRad: 0.052,
      curveOut: 0.24,
      curveBack: 0.42,
      hornOffset: [0.08, 0.16, -0.04],
      eyeRad: 0.036,
      eyeOffset: [0.105, 0.045, 0.165],
      spiral: true,
    },
    bat: {
      hornLen: 0.18,
      hornRad: 0.021,
      curveOut: 0.065,
      curveBack: 0.1,
      hornOffset: [0.045, 0.07, -0.01],
      eyeRad: 0.021,
      eyeOffset: [0.046, 0.02, 0.078],
      spiral: false,
    },
    spider: {
      hornLen: 0.12,
      hornRad: 0.015,
      curveOut: 0.048,
      curveBack: 0.065,
      hornOffset: [0.035, 0.05, 0.01],
      eyeRad: 0.019,
      eyeOffset: [0.035, 0.025, 0.076],
      spiral: false,
    },
  };

  const cfg = configs[species];
  const hornGeoL = createHornGeometry(cfg.hornLen, cfg.hornRad, cfg.curveOut, cfg.curveBack, cfg.spiral);
  const hornGeoR = createHornGeometry(cfg.hornLen, cfg.hornRad, -cfg.curveOut, cfg.curveBack, cfg.spiral);

  const hornL = new THREE.Mesh(hornGeoL, hornGlowMat);
  hornL.name = 'DemonicHornL';
  hornL.position.set(cfg.hornOffset[0], cfg.hornOffset[1], cfg.hornOffset[2]);

  const hornR = new THREE.Mesh(hornGeoR, hornGlowMat);
  hornR.name = 'DemonicHornR';
  hornR.position.set(-cfg.hornOffset[0], cfg.hornOffset[1], cfg.hornOffset[2]);

  traits.add(hornL, hornR);

  const eyeGeo = new THREE.SphereGeometry(cfg.eyeRad, 8, 8);
  const pupilGeo = new THREE.BoxGeometry(
    cfg.eyeRad * 0.36,
    cfg.eyeRad * 1.45,
    cfg.eyeRad * 0.45
  );

  const makeEyeSocket = (name: string, x: number, y: number, z: number, scale = 1) => {
    const pivot = new THREE.Group();
    pivot.name = name;
    pivot.position.set(x, y, z);

    const glowBall = new THREE.Mesh(eyeGeo, eyeGlowMat);
    glowBall.scale.setScalar(scale);
    const pupil = new THREE.Mesh(pupilGeo, eyePupilMat);
    pupil.scale.setScalar(scale);
    pupil.position.z = cfg.eyeRad * 0.86 * scale;
    pivot.add(glowBall, pupil);
    return pivot;
  };

  traits.add(
    makeEyeSocket('DemonicEyePivotL', cfg.eyeOffset[0], cfg.eyeOffset[1], cfg.eyeOffset[2]),
    makeEyeSocket('DemonicEyePivotR', -cfg.eyeOffset[0], cfg.eyeOffset[1], cfg.eyeOffset[2])
  );

  if (species === 'spider') {
    traits.add(
      makeEyeSocket(
        'DemonicEyePivot3',
        cfg.eyeOffset[0] * 1.65,
        cfg.eyeOffset[1] + 0.015,
        cfg.eyeOffset[2] - 0.01,
        0.65
      ),
      makeEyeSocket(
        'DemonicEyePivot4',
        -cfg.eyeOffset[0] * 1.65,
        cfg.eyeOffset[1] + 0.015,
        cfg.eyeOffset[2] - 0.01,
        0.65
      )
    );
  }

  head.add(traits);
}

// =========================================================
// SCULPTED RIGGED PROCEDURAL MODELS
// =========================================================

function buildProceduralCrow(): LoadedAsset {
  const root = new THREE.Group();
  root.name = 'CrowRoot';

  const featherMat = new THREE.MeshStandardMaterial({
    color: '#100f14',
    roughness: 0.72,
    metalness: 0.18,
  });
  const beakMat = new THREE.MeshStandardMaterial({
    color: '#1c1819',
    roughness: 0.42,
    metalness: 0.25,
  });

  const bodyBone = new THREE.Group();
  bodyBone.name = 'Body';
  bodyBone.position.set(0, 0.22, 0);
  root.add(bodyBone);

  const torsoGeo = new THREE.SphereGeometry(0.115, 10, 10);
  torsoGeo.scale(0.84, 0.92, 1.52);
  const torso = new THREE.Mesh(torsoGeo, featherMat);
  torso.rotation.x = -0.35;
  torso.castShadow = true;
  bodyBone.add(torso);

  // Fanned tail feathers (5 layered blades)
  const tailBone = new THREE.Group();
  tailBone.name = 'Tail';
  tailBone.position.set(0, -0.05, -0.15);
  const featherBladeGeo = new THREE.BoxGeometry(0.038, 0.008, 0.24);
  for (let f = -2; f <= 2; f++) {
    const blade = new THREE.Mesh(featherBladeGeo, featherMat);
    blade.position.set(f * 0.02, 0, -0.1);
    blade.rotation.y = -f * 0.16;
    blade.rotation.x = 0.08;
    tailBone.add(blade);
  }
  bodyBone.add(tailBone);

  // Head bone + hooked raven beak
  const headBone = new THREE.Group();
  headBone.name = 'Head';
  headBone.position.set(0, 0.11, 0.13);
  bodyBone.add(headBone);

  const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.072, 9, 9), featherMat);
  headMesh.castShadow = true;
  headBone.add(headMesh);

  const beakUpper = new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.12, 6), beakMat);
  beakUpper.rotation.x = Math.PI / 2 + 0.12;
  beakUpper.position.set(0, -0.006, 0.095);
  const beakLower = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.09, 5), beakMat);
  beakLower.rotation.x = Math.PI / 2 - 0.05;
  beakLower.position.set(0, -0.022, 0.082);
  headBone.add(beakUpper, beakLower);

  // Articulated feathered wings (layered primary feathers)
  const buildWing = (side: number) => {
    const wing = new THREE.Group();
    wing.name = side > 0 ? 'WingL' : 'WingR';
    wing.position.set(side * 0.075, 0.045, 0.02);

    const covert = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.022, 0.13), featherMat);
    covert.position.set(side * 0.12, 0, -0.01);
    wing.add(covert);

    const primaryGeo = new THREE.BoxGeometry(0.22, 0.01, 0.048);
    for (let p = 0; p < 5; p++) {
      const f = new THREE.Mesh(primaryGeo, featherMat);
      f.position.set(side * (0.24 + p * 0.032), -0.004, 0.02 - p * 0.036);
      f.rotation.y = side * (-0.12 - p * 0.11);
      wing.add(f);
    }
    bodyBone.add(wing);
  };
  buildWing(1);
  buildWing(-1);

  const legGeo = new THREE.CylinderGeometry(0.011, 0.008, 0.17, 5);
  [-0.045, 0.045].forEach((lx) => {
    const leg = new THREE.Mesh(legGeo, beakMat);
    leg.position.set(lx, -0.14, 0.01);
    bodyBone.add(leg);
  });

  const idleClip = new THREE.AnimationClip('idle', 2.4, [
    new THREE.NumberKeyframeTrack('Head.rotation[y]', [0, 0.7, 1.3, 1.9, 2.4], [0, 0.48, 0.42, -0.4, 0]),
    new THREE.NumberKeyframeTrack('Head.rotation[x]', [0, 1.1, 2.4], [0, 0.16, 0]),
    new THREE.NumberKeyframeTrack('WingL.rotation[z]', [0, 1.2, 2.4], [-1.05, -0.94, -1.05]),
    new THREE.NumberKeyframeTrack('WingR.rotation[z]', [0, 1.2, 2.4], [1.05, 0.94, 1.05]),
  ]);

  const peckClip = new THREE.AnimationClip('peck', 1.5, [
    new THREE.NumberKeyframeTrack('Body.rotation[x]', [0, 0.35, 0.55, 0.85, 1.5], [0, 0.65, 0.75, 0.05, 0]),
    new THREE.NumberKeyframeTrack('Head.rotation[x]', [0, 0.35, 0.55, 1.0, 1.5], [0, 0.55, 0.25, 0.05, 0]),
    new THREE.NumberKeyframeTrack('WingL.rotation[z]', [0, 0.75, 1.5], [-1.0, -0.88, -1.0]),
    new THREE.NumberKeyframeTrack('WingR.rotation[z]', [0, 0.75, 1.5], [1.0, 0.88, 1.0]),
  ]);

  const flyClip = new THREE.AnimationClip('fly', 0.46, [
    new THREE.NumberKeyframeTrack('WingL.rotation[z]', [0, 0.21, 0.46], [-0.58, 0.72, -0.58]),
    new THREE.NumberKeyframeTrack('WingR.rotation[z]', [0, 0.21, 0.46], [0.58, -0.72, 0.58]),
    new THREE.NumberKeyframeTrack('Body.position[y]', [0, 0.23, 0.46], [0.22, 0.28, 0.22]),
    new THREE.NumberKeyframeTrack('Body.rotation[x]', [0, 0.23, 0.46], [0.14, 0.22, 0.14]),
  ]);

  const standClip = new THREE.AnimationClip('stand', 3.0, [
    new THREE.NumberKeyframeTrack('Head.rotation[y]', [0, 1.5, 3.0], [-0.28, 0.3, -0.28]),
    new THREE.NumberKeyframeTrack('Tail.rotation[x]', [0, 1.5, 3.0], [0.12, -0.06, 0.12]),
    new THREE.NumberKeyframeTrack('WingL.rotation[z]', [0, 3.0], [-1.08, -1.08]),
    new THREE.NumberKeyframeTrack('WingR.rotation[z]', [0, 3.0], [1.08, 1.08]),
  ]);

  return {
    scene: root,
    animations: [idleClip, peckClip, flyClip, standClip],
    isProcedural: true,
  };
}

function buildProceduralGoat(): LoadedAsset {
  const root = new THREE.Group();
  root.name = 'GoatRoot';

  const coatMat = new THREE.MeshStandardMaterial({
    color: '#171313',
    roughness: 0.88,
    metalness: 0.06,
  });
  const hoofMat = new THREE.MeshStandardMaterial({
    color: '#0c0909',
    roughness: 0.48,
    metalness: 0.24,
  });
  const brandMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#ff1c14').multiplyScalar(2.1),
    side: THREE.DoubleSide,
  });

  const bodyBone = new THREE.Group();
  bodyBone.name = 'Body';
  bodyBone.position.set(0, 0.8, 0);
  root.add(bodyBone);

  // Muscular barrel + sculpted shoulders & haunches
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.64, 6, 10), coatMat);
  torso.rotation.x = Math.PI / 2;
  torso.castShadow = true;
  torso.receiveShadow = true;
  bodyBone.add(torso);

  const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.25, 10, 8), coatMat);
  shoulder.scale.set(0.92, 1.08, 0.95);
  shoulder.position.set(0, 0.03, 0.24);
  shoulder.castShadow = true;
  bodyBone.add(shoulder);

  const haunch = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), coatMat);
  haunch.scale.set(0.94, 1.05, 1.02);
  haunch.position.set(0, 0.02, -0.28);
  haunch.castShadow = true;
  bodyBone.add(haunch);

  // Faint glowing occult brand ring on flank
  const brand = new THREE.Mesh(new THREE.RingGeometry(0.06, 0.075, 16), brandMat);
  brand.position.set(0.235, 0.03, -0.08);
  brand.rotation.y = Math.PI / 2;
  bodyBone.add(brand);

  // Shaggy chest ruff
  const ruff = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.44, 7), coatMat);
  ruff.rotation.x = Math.PI;
  ruff.position.set(0, -0.1, 0.3);
  bodyBone.add(ruff);

  // Neck + Angular Demonic Goat Head
  const neckBone = new THREE.Group();
  neckBone.name = 'Neck';
  neckBone.position.set(0, 0.14, 0.37);
  bodyBone.add(neckBone);

  const neckMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 0.4, 8), coatMat);
  neckMesh.position.set(0, 0.16, 0.06);
  neckMesh.rotation.x = 0.42;
  neckMesh.castShadow = true;
  neckBone.add(neckMesh);

  const headBone = new THREE.Group();
  headBone.name = 'Head';
  headBone.position.set(0, 0.32, 0.15);
  neckBone.add(headBone);

  const skull = new THREE.Mesh(new THREE.BoxGeometry(0.175, 0.175, 0.25), coatMat);
  skull.castShadow = true;
  headBone.add(skull);

  const snout = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.095, 0.19), coatMat);
  snout.position.set(0, -0.03, 0.165);
  snout.rotation.x = 0.22;
  headBone.add(snout);

  const beard = new THREE.Mesh(new THREE.ConeGeometry(0.048, 0.18, 5), coatMat);
  beard.rotation.x = Math.PI;
  beard.position.set(0, -0.14, 0.17);
  headBone.add(beard);

  const earGeo = new THREE.BoxGeometry(0.15, 0.03, 0.058);
  [-1, 1].forEach((side) => {
    const ear = new THREE.Mesh(earGeo, coatMat);
    ear.position.set(side * 0.125, 0.02, -0.02);
    ear.rotation.z = side * -0.58;
    headBone.add(ear);
  });

  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.2, 5), coatMat);
  tail.position.set(0, 0.17, -0.45);
  tail.rotation.x = -0.45;
  bodyBone.add(tail);

  const makeLeg = (name: string, x: number, z: number) => {
    const legGroup = new THREE.Group();
    legGroup.name = name;
    legGroup.position.set(x, -0.1, z);
    const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.042, 0.37, 6), coatMat);
    upper.position.y = -0.18;
    upper.castShadow = true;
    const lower = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.032, 0.35, 6), coatMat);
    lower.position.y = -0.51;
    lower.castShadow = true;
    const hoof = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.046, 0.075, 6), hoofMat);
    hoof.position.y = -0.69;
    legGroup.add(upper, lower, hoof);
    bodyBone.add(legGroup);
  };

  makeLeg('LegFL', 0.14, 0.31);
  makeLeg('LegFR', -0.14, 0.31);
  makeLeg('LegBL', 0.15, -0.32);
  makeLeg('LegBR', -0.15, -0.32);

  const walkClip = new THREE.AnimationClip('walk', 1.2, [
    new THREE.NumberKeyframeTrack('LegFL.rotation[x]', [0, 0.3, 0.6, 0.9, 1.2], [0.42, 0, -0.42, 0, 0.42]),
    new THREE.NumberKeyframeTrack('LegBR.rotation[x]', [0, 0.3, 0.6, 0.9, 1.2], [0.42, 0, -0.42, 0, 0.42]),
    new THREE.NumberKeyframeTrack('LegFR.rotation[x]', [0, 0.3, 0.6, 0.9, 1.2], [-0.42, 0, 0.42, 0, -0.42]),
    new THREE.NumberKeyframeTrack('LegBL.rotation[x]', [0, 0.3, 0.6, 0.9, 1.2], [-0.42, 0, 0.42, 0, -0.42]),
    new THREE.NumberKeyframeTrack('Body.position[y]', [0, 0.3, 0.6, 0.9, 1.2], [0.8, 0.83, 0.8, 0.83, 0.8]),
    new THREE.NumberKeyframeTrack('Head.rotation[y]', [0, 0.6, 1.2], [-0.14, 0.14, -0.14]),
  ]);

  const idleClip = new THREE.AnimationClip('idle', 4.0, [
    new THREE.NumberKeyframeTrack('Neck.rotation[x]', [0, 1.2, 2.5, 4.0], [0, 0.65, 0.72, 0]),
    new THREE.NumberKeyframeTrack('Head.rotation[x]', [0, 1.2, 2.5, 4.0], [0, 0.3, 0.25, 0]),
    new THREE.NumberKeyframeTrack('Head.rotation[y]', [0, 1.0, 2.2, 3.2, 4.0], [0, -0.25, 0.28, -0.18, 0]),
  ]);

  return {
    scene: root,
    animations: [idleClip, walkClip],
    isProcedural: true,
  };
}

function buildProceduralBat(): LoadedAsset {
  const root = new THREE.Group();
  root.name = 'BatRoot';

  const bodyMat = new THREE.MeshStandardMaterial({
    color: '#140f12',
    roughness: 0.75,
    metalness: 0.12,
  });
  const membraneMat = new THREE.MeshStandardMaterial({
    color: '#251015',
    roughness: 0.6,
    metalness: 0.08,
    side: THREE.DoubleSide,
  });

  const bodyBone = new THREE.Group();
  bodyBone.name = 'Body';
  root.add(bodyBone);

  const torsoGeo = new THREE.CapsuleGeometry(0.082, 0.19, 5, 8);
  torsoGeo.rotateX(Math.PI / 2);
  bodyBone.add(new THREE.Mesh(torsoGeo, bodyMat));

  const headBone = new THREE.Group();
  headBone.name = 'Head';
  headBone.position.set(0, 0.03, 0.14);
  bodyBone.add(headBone);

  headBone.add(new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 8), bodyMat));

  const earGeo = new THREE.ConeGeometry(0.028, 0.1, 4);
  [-0.04, 0.04].forEach((ex) => {
    const ear = new THREE.Mesh(earGeo, bodyMat);
    ear.position.set(ex, 0.075, -0.01);
    headBone.add(ear);
  });

  // Scalloped bat wings with visible finger bone struts
  const strutGeo = new THREE.CylinderGeometry(0.008, 0.006, 0.62, 4);
  const makeWing = (side: number) => {
    const wing = new THREE.Group();
    wing.name = side > 0 ? 'WingL' : 'WingR';
    wing.position.set(side * 0.06, 0.02, 0.04);

    const shape = new THREE.Shape();
    shape.moveTo(0, 0.04);
    shape.lineTo(side * 0.44, 0.12);
    shape.lineTo(side * 0.66, -0.04);
    shape.lineTo(side * 0.44, -0.19);
    shape.lineTo(side * 0.25, -0.12);
    shape.lineTo(side * 0.1, -0.18);
    shape.lineTo(0, -0.08);
    shape.closePath();

    const geo = new THREE.ShapeGeometry(shape);
    geo.rotateX(-Math.PI / 2);
    wing.add(new THREE.Mesh(geo, membraneMat));

    const arm = new THREE.Mesh(strutGeo, bodyMat);
    arm.rotation.z = side * (Math.PI / 2 - 0.14);
    arm.position.set(side * 0.31, 0, -0.02);
    wing.add(arm);

    bodyBone.add(wing);
  };
  makeWing(1);
  makeWing(-1);

  const flyClip = new THREE.AnimationClip('fly', 0.34, [
    new THREE.NumberKeyframeTrack('WingL.rotation[z]', [0, 0.15, 0.34], [-0.74, 0.82, -0.74]),
    new THREE.NumberKeyframeTrack('WingR.rotation[z]', [0, 0.15, 0.34], [0.74, -0.82, 0.74]),
    new THREE.NumberKeyframeTrack('Body.position[y]', [0, 0.17, 0.34], [0, 0.065, 0]),
  ]);

  return {
    scene: root,
    animations: [flyClip],
    isProcedural: true,
  };
}

function buildProceduralSpider(): LoadedAsset {
  const root = new THREE.Group();
  root.name = 'SpiderRoot';

  const chitinMat = new THREE.MeshStandardMaterial({
    color: '#100c0e',
    roughness: 0.4,
    metalness: 0.38,
  });
  const markMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#ff1c14').multiplyScalar(1.9),
  });

  const bodyBone = new THREE.Group();
  bodyBone.name = 'Body';
  bodyBone.position.set(0, 0.09, 0);
  root.add(bodyBone);

  const abdomen = new THREE.Mesh(new THREE.SphereGeometry(0.115, 8, 8), chitinMat);
  abdomen.scale.set(1, 0.85, 1.28);
  abdomen.position.set(0, 0.02, -0.135);
  abdomen.castShadow = true;
  bodyBone.add(abdomen);

  // Glowing crimson hourglass dorsal mark
  const mark = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.055, 3), markMat);
  mark.position.set(0, 0.115, -0.13);
  mark.rotation.x = Math.PI / 2;
  bodyBone.add(mark);

  const headBone = new THREE.Group();
  headBone.name = 'Head';
  headBone.position.set(0, 0.01, 0.05);
  bodyBone.add(headBone);

  const thorax = new THREE.Mesh(new THREE.SphereGeometry(0.068, 8, 8), chitinMat);
  thorax.castShadow = true;
  headBone.add(thorax);

  // Fangs / mandibles
  const fangGeo = new THREE.ConeGeometry(0.012, 0.045, 5);
  [-0.022, 0.022].forEach((fx) => {
    const fang = new THREE.Mesh(fangGeo, chitinMat);
    fang.position.set(fx, -0.025, 0.072);
    fang.rotation.x = Math.PI * 0.72;
    headBone.add(fang);
  });

  const legUpperGeo = new THREE.CylinderGeometry(0.013, 0.009, 0.19, 5);
  const legLowerGeo = new THREE.CylinderGeometry(0.009, 0.004, 0.25, 5);

  const tracks: THREE.KeyframeTrack[] = [];

  for (let i = 0; i < 8; i++) {
    const side = i < 4 ? 1 : -1;
    const idx = i % 4;
    const leg = new THREE.Group();
    leg.name = `Leg${i}`;
    const zOff = 0.05 - idx * 0.045;
    leg.position.set(side * 0.05, 0, zOff);
    leg.rotation.y = side * (0.55 - idx * 0.38);

    const upper = new THREE.Mesh(legUpperGeo, chitinMat);
    upper.rotation.z = side * -1.05;
    upper.position.set(side * 0.075, 0.045, 0);
    const lower = new THREE.Mesh(legLowerGeo, chitinMat);
    lower.rotation.z = side * 0.28;
    lower.position.set(side * 0.175, -0.02, 0);

    leg.add(upper, lower);
    bodyBone.add(leg);

    const phase = (idx % 2 === 0 ? 1 : -1) * side * 0.3;
    tracks.push(
      new THREE.NumberKeyframeTrack(
        `Leg${i}.rotation[y]`,
        [0, 0.2, 0.4],
        [leg.rotation.y + phase, leg.rotation.y - phase, leg.rotation.y + phase]
      )
    );
    tracks.push(
      new THREE.NumberKeyframeTrack(
        `Leg${i}.rotation[z]`,
        [0, 0.2, 0.4],
        [0, phase * 0.45, 0]
      )
    );
  }

  const walkClip = new THREE.AnimationClip('walk', 0.4, tracks);
  const idleClip = new THREE.AnimationClip('idle', 1.6, [
    new THREE.NumberKeyframeTrack('Body.position[y]', [0, 0.8, 1.6], [0.09, 0.115, 0.09]),
  ]);

  return {
    scene: root,
    animations: [walkClip, idleClip],
    isProcedural: true,
  };
}

const proceduralBuilders: Record<SpeciesType, () => LoadedAsset> = {
  crow: buildProceduralCrow,
  goat: buildProceduralGoat,
  bat: buildProceduralBat,
  spider: buildProceduralSpider,
};

export async function loadSpeciesAsset(
  species: SpeciesType,
  url: string | null
): Promise<LoadedAsset> {
  if (url) {
    try {
      const gltf = await new Promise<GLTF>((resolve, reject) => {
        gltfLoader.load(url, resolve, undefined, reject);
      });
      relightCursedMaterial(gltf.scene);
      return {
        scene: gltf.scene,
        animations: gltf.animations,
        isProcedural: false,
      };
    } catch (err) {
      console.warn(
        `[13] Failed to load "${url}" for ${species}; falling back to procedural rigged model.`,
        err
      );
    }
  } else {
    console.warn(
      `[13] Optional model "models/${species}.glb" not configured in assets.json — using built-in rigged procedural ${species}.`
    );
  }

  return proceduralBuilders[species]();
}

export async function parseGlbFromFile(file: File): Promise<LoadedAsset> {
  const buffer = await file.arrayBuffer();
  const gltf = await new Promise<GLTF>((resolve, reject) => {
    gltfLoader.parse(buffer, '', resolve, reject);
  });
  relightCursedMaterial(gltf.scene);
  return {
    scene: gltf.scene,
    animations: gltf.animations,
    isProcedural: false,
  };
}

export function cloneRiggedInstance(asset: LoadedAsset, species: SpeciesType): THREE.Object3D {
  const cloned = SkeletonUtils.clone(asset.scene);
  attachDemonicTraits(cloned, species);
  return cloned;
}
