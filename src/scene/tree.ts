import * as THREE from 'three';
import { createBarkTextureSet } from './textures';
import { groundHeightAt } from './ground';

export interface PerchAnchor {
  position: THREE.Vector3;
  direction: THREE.Vector3;
}

export interface DeadTreeResult {
  group: THREE.Group;
  perchPoints: PerchAnchor[];
  hangPoints: THREE.Vector3[];
  update: (elapsed: number) => void;
  dispose: () => void;
}

function seeded(n: number): number {
  const s = Math.sin(n * 127.1 + 31.7) * 43758.5453;
  return s - Math.floor(s);
}

function buildTaperedBranchGeometry(
  curve: THREE.CatmullRomCurve3,
  segments: number,
  radialSegments: number,
  rStart: number,
  rEnd: number
): THREE.BufferGeometry {
  const frames = curve.computeFrenetFrames(segments, false);
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const P = new THREE.Vector3();
  const N = new THREE.Vector3();
  const vertex = new THREE.Vector3();

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    curve.getPointAt(t, P);
    const radius = THREE.MathUtils.lerp(rStart, rEnd, Math.pow(t, 0.85));
    const normal = frames.normals[i];
    const binormal = frames.binormals[i];

    for (let j = 0; j <= radialSegments; j++) {
      const v = (j / radialSegments) * Math.PI * 2;
      const sin = Math.sin(v);
      const cos = -Math.cos(v);

      const knurl = 1 + 0.08 * Math.sin(v * 3 + t * 10);
      N.x = cos * normal.x + sin * binormal.x;
      N.y = cos * normal.y + sin * binormal.y;
      N.z = cos * normal.z + sin * binormal.z;
      N.normalize();

      vertex.x = P.x + radius * knurl * N.x;
      vertex.y = P.y + radius * knurl * N.y;
      vertex.z = P.z + radius * knurl * N.z;

      positions.push(vertex.x, vertex.y, vertex.z);
      normals.push(N.x, N.y, N.z);
      uvs.push(j / radialSegments, t * 3);
    }
  }

  for (let j = 1; j <= segments; j++) {
    for (let i = 1; i <= radialSegments; i++) {
      const a = (radialSegments + 1) * (j - 1) + (i - 1);
      const b = (radialSegments + 1) * j + (i - 1);
      const c = (radialSegments + 1) * j + i;
      const d = (radialSegments + 1) * (j - 1) + i;
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setIndex(indices);
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return geo;
}

export function createDeadTree(anisotropy: number, x = -2.2, z = -1.5): DeadTreeResult {
  const group = new THREE.Group();
  const baseY = groundHeightAt(x, z);
  group.position.set(x, baseY - 0.15, z);

  const barkTex = createBarkTextureSet(anisotropy);
  const barkMat = new THREE.MeshStandardMaterial({
    map: barkTex.map,
    bumpMap: barkTex.bumpMap,
    bumpScale: 0.15,
    roughness: 0.94,
    metalness: 0.03,
  });
  const ironMat = new THREE.MeshStandardMaterial({
    color: '#1b1616',
    roughness: 0.5,
    metalness: 0.85,
  });
  const emberMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#ff2b12').multiplyScalar(2.6),
  });

  const disposables: { dispose: () => void }[] = [barkMat, ironMat, emberMat, barkTex.map, barkTex.bumpMap];
  const perchPoints: PerchAnchor[] = [];
  const hangPoints: THREE.Vector3[] = [];
  const lanternPivots: { pivot: THREE.Group; light: THREE.PointLight; phase: number }[] = [];

  // Gnarled trunk
  const trunkCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.18, 1.3, -0.08),
    new THREE.Vector3(-0.15, 2.7, 0.16),
    new THREE.Vector3(0.08, 4.1, -0.05),
    new THREE.Vector3(-0.08, 5.3, 0.12),
  ]);
  const trunkGeo = buildTaperedBranchGeometry(trunkCurve, 22, 12, 0.58, 0.22);
  disposables.push(trunkGeo);
  const trunkMesh = new THREE.Mesh(trunkGeo, barkMat);
  trunkMesh.castShadow = true;
  trunkMesh.receiveShadow = true;
  group.add(trunkMesh);

  // Gnarled exposed roots gripping the soil
  for (let r = 0; r < 6; r++) {
    const ang = (r / 6) * Math.PI * 2 + seeded(r + 1) * 0.45;
    const rootCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(Math.cos(ang) * 0.22, 0.65, Math.sin(ang) * 0.22),
      new THREE.Vector3(Math.cos(ang) * 0.95, 0.2, Math.sin(ang) * 0.95),
      new THREE.Vector3(Math.cos(ang + 0.25) * 1.95, -0.1, Math.sin(ang + 0.25) * 1.95),
    ]);
    const rootGeo = buildTaperedBranchGeometry(rootCurve, 10, 7, 0.22, 0.04);
    disposables.push(rootGeo);
    const rootMesh = new THREE.Mesh(rootGeo, barkMat);
    rootMesh.castShadow = true;
    rootMesh.receiveShadow = true;
    group.add(rootMesh);
  }

  let seedCounter = 100;
  const lanternAnchors: THREE.Vector3[] = [];

  function growBranch(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    length: number,
    radius: number,
    depth: number
  ) {
    seedCounter += 17;
    const mid = origin
      .clone()
      .addScaledVector(dir, length * 0.5)
      .add(
        new THREE.Vector3(
          (seeded(seedCounter + 1) - 0.5) * length * 0.28,
          (seeded(seedCounter + 2) - 0.25) * length * 0.22,
          (seeded(seedCounter + 3) - 0.5) * length * 0.28
        )
      );
    const end = origin
      .clone()
      .addScaledVector(dir, length)
      .add(
        new THREE.Vector3(
          (seeded(seedCounter + 4) - 0.5) * length * 0.35,
          (seeded(seedCounter + 5) - 0.2) * length * 0.24,
          (seeded(seedCounter + 6) - 0.5) * length * 0.35
        )
      );

    const curve = new THREE.CatmullRomCurve3([origin, mid, end]);
    const rEnd = radius * (depth === 1 ? 0.35 : 0.52);
    const geo = buildTaperedBranchGeometry(curve, depth > 1 ? 10 : 7, depth > 1 ? 8 : 5, radius, rEnd);
    disposables.push(geo);

    const mesh = new THREE.Mesh(geo, barkMat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);

    if (depth === 3) {
      lanternAnchors.push(mid.clone());
    }

    if (depth === 2 || depth === 1) {
      const worldMid = mid.clone().add(group.position);
      worldMid.y += rEnd * 0.9;
      perchPoints.push({
        position: worldMid,
        direction: dir.clone().normalize(),
      });
      if (depth === 2 && mid.y > 3.1) {
        hangPoints.push(mid.clone().add(group.position));
      }
    }

    if (depth <= 1) {
      const worldEnd = end.clone().add(group.position);
      perchPoints.push({
        position: worldEnd,
        direction: dir.clone().normalize(),
      });
      return;
    }

    const subCount = depth === 3 ? 2 : 2 + (seeded(seedCounter + 7) > 0.55 ? 1 : 0);
    for (let i = 0; i < subCount; i++) {
      seedCounter += 11;
      const startPt = i === 0 ? end : curve.getPointAt(0.55 + seeded(seedCounter) * 0.35);
      const yaw = (i - (subCount - 1) * 0.5) * 0.85 + (seeded(seedCounter + 1) - 0.5) * 0.5;
      const pitch = 0.15 + seeded(seedCounter + 2) * 0.45;
      const subDir = dir
        .clone()
        .applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw)
        .add(new THREE.Vector3(0, pitch, 0))
        .normalize();

      growBranch(
        startPt,
        subDir,
        length * (0.64 + seeded(seedCounter + 3) * 0.18),
        rEnd * 0.92,
        depth - 1
      );
    }
  }

  const mainBoughs = [
    { t: 0.62, ang: 0.3, up: 0.45, len: 3.1, rad: 0.24 },
    { t: 0.72, ang: 1.9, up: 0.52, len: 3.4, rad: 0.23 },
    { t: 0.82, ang: 3.5, up: 0.48, len: 3.2, rad: 0.21 },
    { t: 0.9, ang: 5.0, up: 0.6, len: 2.9, rad: 0.19 },
    { t: 0.99, ang: 0.9, up: 0.92, len: 2.4, rad: 0.16 },
  ];

  mainBoughs.forEach((b) => {
    const origin = trunkCurve.getPointAt(b.t);
    const dir = new THREE.Vector3(Math.cos(b.ang), b.up, Math.sin(b.ang)).normalize();
    growBranch(origin, dir, b.len, b.rad, 3);
  });

  // Swaying rusted iron ritual lanterns hanging from lower boughs
  const chainGeo = new THREE.CylinderGeometry(0.014, 0.014, 0.75, 5);
  const cageCapGeo = new THREE.ConeGeometry(0.18, 0.14, 6);
  const cageBaseGeo = new THREE.CylinderGeometry(0.14, 0.11, 0.06, 6);
  const cageStrutGeo = new THREE.CylinderGeometry(0.012, 0.012, 0.28, 4);
  const emberCoreGeo = new THREE.SphereGeometry(0.075, 8, 8);
  disposables.push(chainGeo, cageCapGeo, cageBaseGeo, cageStrutGeo, emberCoreGeo);

  lanternAnchors.slice(0, 2).forEach((anchor, idx) => {
    const pivot = new THREE.Group();
    pivot.position.copy(anchor);

    const chain = new THREE.Mesh(chainGeo, ironMat);
    chain.position.y = -0.375;
    pivot.add(chain);

    const lanternBody = new THREE.Group();
    lanternBody.position.y = -0.82;
    const cap = new THREE.Mesh(cageCapGeo, ironMat);
    cap.position.y = 0.15;
    const base = new THREE.Mesh(cageBaseGeo, ironMat);
    base.position.y = -0.14;
    lanternBody.add(cap, base);

    for (let s = 0; s < 4; s++) {
      const a = (s / 4) * Math.PI * 2;
      const strut = new THREE.Mesh(cageStrutGeo, ironMat);
      strut.position.set(Math.cos(a) * 0.12, 0, Math.sin(a) * 0.12);
      lanternBody.add(strut);
    }

    const core = new THREE.Mesh(emberCoreGeo, emberMat);
    lanternBody.add(core);

    const light = new THREE.PointLight('#ff2e12', 4.5, 9, 1.8);
    lanternBody.add(light);

    pivot.add(lanternBody);
    group.add(pivot);
    lanternPivots.push({ pivot, light, phase: idx * 2.1 });
  });

  return {
    group,
    perchPoints,
    hangPoints,
    update(elapsed: number) {
      lanternPivots.forEach((l) => {
        l.pivot.rotation.z = Math.sin(elapsed * 1.15 + l.phase) * 0.12;
        l.pivot.rotation.x = Math.cos(elapsed * 0.85 + l.phase) * 0.08;
        l.light.intensity = 3.8 + Math.sin(elapsed * 5.2 + l.phase) * 0.9 + Math.cos(elapsed * 11.7) * 0.4;
      });
    },
    dispose() {
      disposables.forEach((d) => d.dispose());
    },
  };
}
