import * as THREE from 'three';
import { createStrawTexture, createWoodTextureSet } from './textures';
import { groundHeightAt } from './ground';

export interface FarmPropsResult {
  group: THREE.Group;
  barnLight: THREE.PointLight;
  update: (elapsed: number) => void;
  dispose: () => void;
}

export function createFarmProps(anisotropy: number): FarmPropsResult {
  const group = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];

  const woodTex = createWoodTextureSet(anisotropy, 2, 2);
  const darkWoodTex = createWoodTextureSet(anisotropy, 1, 1);
  const strawTex = createStrawTexture(anisotropy);
  disposables.push(
    woodTex.map,
    woodTex.bumpMap,
    darkWoodTex.map,
    darkWoodTex.bumpMap,
    strawTex
  );

  const barnWoodMat = new THREE.MeshStandardMaterial({
    map: woodTex.map,
    bumpMap: woodTex.bumpMap,
    bumpScale: 0.12,
    roughness: 0.92,
    metalness: 0.04,
  });
  const charredWoodMat = new THREE.MeshStandardMaterial({
    map: darkWoodTex.map,
    bumpMap: darkWoodTex.bumpMap,
    bumpScale: 0.14,
    color: '#76605a',
    roughness: 0.95,
    metalness: 0.05,
  });
  const ironMat = new THREE.MeshStandardMaterial({
    color: '#231c1c',
    roughness: 0.55,
    metalness: 0.85,
  });
  const strawMat = new THREE.MeshStandardMaterial({
    map: strawTex,
    color: '#7a6240',
    roughness: 0.96,
    metalness: 0.0,
  });
  const stoneFoundMat = new THREE.MeshStandardMaterial({
    color: '#221f21',
    roughness: 0.9,
    metalness: 0.05,
  });
  disposables.push(barnWoodMat, charredWoodMat, ironMat, strawMat, stoneFoundMat);

  // =========================================================
  // 1. ROTTEN WOODEN BARN (x = 14, z = -18)
  // =========================================================
  const barnGroup = new THREE.Group();
  const bx = 14;
  const bz = -18;
  barnGroup.position.set(bx, groundHeightAt(bx, bz), bz);
  barnGroup.rotation.y = -0.58;

  const addBox = (
    parent: THREE.Object3D,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
    rx = 0,
    ry = 0,
    rz = 0
  ) => {
    const g = new THREE.BoxGeometry(w, h, d);
    disposables.push(g);
    const m = new THREE.Mesh(g, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };

  addBox(barnGroup, 8.8, 0.55, 11.4, 0, 0.25, 0, stoneFoundMat);
  addBox(barnGroup, 0.28, 4.4, 11.0, -4.15, 2.7, 0, barnWoodMat, 0, 0, 0.02);
  addBox(barnGroup, 0.28, 4.4, 11.0, 4.15, 2.7, 0, barnWoodMat, 0, 0, -0.025);
  addBox(barnGroup, 8.4, 4.4, 0.28, 0, 2.7, -5.4, barnWoodMat);

  addBox(barnGroup, 2.5, 4.4, 0.28, -2.95, 2.7, 5.4, barnWoodMat);
  addBox(barnGroup, 2.5, 4.4, 0.28, 2.95, 2.7, 5.4, barnWoodMat);
  addBox(barnGroup, 3.4, 1.3, 0.28, 0, 4.25, 5.4, barnWoodMat);

  const gableShape = new THREE.Shape();
  gableShape.moveTo(-4.3, 0);
  gableShape.lineTo(4.3, 0);
  gableShape.lineTo(0, 2.65);
  gableShape.closePath();
  const gableGeo = new THREE.ExtrudeGeometry(gableShape, { depth: 0.26, bevelEnabled: false });
  disposables.push(gableGeo);
  const frontGable = new THREE.Mesh(gableGeo, barnWoodMat);
  frontGable.position.set(0, 4.88, 5.26);
  frontGable.castShadow = true;
  barnGroup.add(frontGable);
  const backGable = new THREE.Mesh(gableGeo, barnWoodMat);
  backGable.position.set(0, 4.88, -5.52);
  backGable.castShadow = true;
  barnGroup.add(backGable);

  addBox(barnGroup, 1.15, 1.15, 0.35, 0, 5.75, 5.4, charredWoodMat);
  addBox(barnGroup, 5.25, 0.18, 11.9, -2.25, 6.15, 0, charredWoodMat, 0.015, 0, 0.56);
  addBox(barnGroup, 5.25, 0.18, 11.9, 2.25, 6.12, 0, charredWoodMat, -0.01, 0, -0.57);
  addBox(barnGroup, 0.24, 0.28, 12.1, 0, 7.52, 0, charredWoodMat);

  const leftDoor = new THREE.Group();
  leftDoor.position.set(-1.7, 2.1, 5.45);
  leftDoor.rotation.y = 0.68;
  leftDoor.rotation.z = 0.04;
  addBox(leftDoor, 1.68, 3.1, 0.14, 0.84, 0, 0, barnWoodMat);
  addBox(leftDoor, 1.6, 0.16, 0.18, 0.84, 0.85, 0.02, charredWoodMat, 0, 0, 0.35);
  addBox(leftDoor, 0.45, 0.1, 0.18, 0.22, 1.0, 0.02, ironMat);
  barnGroup.add(leftDoor);

  const rightDoor = new THREE.Group();
  rightDoor.position.set(1.7, 2.1, 5.45);
  rightDoor.rotation.y = -0.35;
  rightDoor.rotation.z = -0.03;
  addBox(rightDoor, 1.68, 3.1, 0.14, -0.84, 0, 0, barnWoodMat);
  addBox(rightDoor, 1.6, 0.16, 0.18, -0.84, -0.5, 0.02, charredWoodMat, 0, 0, -0.35);
  addBox(rightDoor, 0.45, 0.1, 0.18, -0.22, 1.0, 0.02, ironMat);
  barnGroup.add(rightDoor);

  // Glowing occult core inside barn + volumetric crimson light spill cone
  const innerGlowGeo = new THREE.PlaneGeometry(3.2, 3.0);
  const innerGlowMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#ff2e12').multiplyScalar(1.8),
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
  });
  const innerGlow = new THREE.Mesh(innerGlowGeo, innerGlowMat);
  innerGlow.position.set(0, 2.1, 2.2);
  barnGroup.add(innerGlow);
  disposables.push(innerGlowGeo, innerGlowMat);

  const loftGlowGeo = new THREE.PlaneGeometry(0.95, 0.95);
  const loftGlowMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#ff3412').multiplyScalar(2.2),
  });
  const loftGlow = new THREE.Mesh(loftGlowGeo, loftGlowMat);
  loftGlow.position.set(0, 5.75, 5.22);
  barnGroup.add(loftGlow);
  disposables.push(loftGlowGeo, loftGlowMat);

  // Volumetric doorway spill beam out onto the dirt
  const doorSpillGeo = new THREE.PlaneGeometry(4.2, 7.6);
  doorSpillGeo.rotateX(-Math.PI / 2);
  const doorSpillMat = new THREE.MeshBasicMaterial({
    color: '#ff280f',
    transparent: true,
    opacity: 0.13,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const doorSpill = new THREE.Mesh(doorSpillGeo, doorSpillMat);
  doorSpill.position.set(0.2, 0.08, 8.6);
  barnGroup.add(doorSpill);
  disposables.push(doorSpillGeo, doorSpillMat);

  const barnLight = new THREE.PointLight('#ff3012', 21, 28, 1.55);
  barnLight.position.set(0, 2.4, 3.2);
  barnGroup.add(barnLight);

  group.add(barnGroup);

  // =========================================================
  // 2. BROKEN WOODEN FENCE
  // =========================================================
  const fenceGroup = new THREE.Group();
  const fencePts = [
    [-18, 10],
    [-14, 13],
    [-9, 15],
    [-3, 15.8],
    [3, 15.2],
    [9, 14],
    [15, 11.5],
    [20, 7],
    [22, 1],
    [21, -5],
  ];

  for (let i = 0; i < fencePts.length; i++) {
    const [fx, fz] = fencePts[i];
    const fy = groundHeightAt(fx, fz);
    const leanX = Math.sin(i * 2.3) * 0.14;
    const leanZ = Math.cos(i * 1.7) * 0.16;
    addBox(fenceGroup, 0.16, 1.35, 0.16, fx, fy + 0.58, fz, charredWoodMat, leanX, 0, leanZ);

    if (i < fencePts.length - 1) {
      if (i === 3 || i === 6) continue;
      const [nx, nz] = fencePts[i + 1];
      const ny = groundHeightAt(nx, nz);
      const midX = (fx + nx) * 0.5;
      const midZ = (fz + nz) * 0.5;
      const midY = (fy + ny) * 0.5;
      const len = Math.hypot(nx - fx, nz - fz);
      const yaw = -Math.atan2(nz - fz, nx - fx);

      addBox(fenceGroup, len, 0.1, 0.06, midX, midY + 0.95, midZ, barnWoodMat, 0, yaw, i % 2 === 0 ? 0.04 : -0.06);
      if (i !== 1 && i !== 7) {
        addBox(fenceGroup, len, 0.1, 0.06, midX, midY + 0.52, midZ, barnWoodMat, 0, yaw, i % 2 === 0 ? -0.03 : 0.07);
      }
    }
  }
  group.add(fenceGroup);

  // =========================================================
  // 3. HAY BALES
  // =========================================================
  const roundBaleGeo = new THREE.CylinderGeometry(0.68, 0.68, 1.15, 14);
  roundBaleGeo.rotateZ(Math.PI / 2);
  disposables.push(roundBaleGeo);

  const balePositions: [number, number, number, number][] = [
    [8.2, -11.5, 0.4, 1],
    [9.4, -10.4, 1.1, 1],
    [8.8, -11.0, 0.7, 2.05],
    [-8.5, -7.2, 0.8, 1],
    [-9.7, -6.4, -0.3, 1],
  ];
  balePositions.forEach(([hx, hz, rotY, layer]) => {
    const m = new THREE.Mesh(roundBaleGeo, strawMat);
    m.position.set(hx, groundHeightAt(hx, hz) + (layer > 1 ? 1.85 : 0.64), hz);
    m.rotation.y = rotY;
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
  });

  // =========================================================
  // 4. WOODEN TROUGH WITH DARK VISCOUS LIQUID
  // =========================================================
  const troughGroup = new THREE.Group();
  const tx = 5.4;
  const tz = 4.2;
  troughGroup.position.set(tx, groundHeightAt(tx, tz), tz);
  troughGroup.rotation.y = 0.42;
  addBox(troughGroup, 2.4, 0.1, 0.9, 0, 0.25, 0, charredWoodMat);
  addBox(troughGroup, 2.4, 0.45, 0.1, 0, 0.48, 0.42, barnWoodMat);
  addBox(troughGroup, 2.4, 0.45, 0.1, 0, 0.48, -0.42, barnWoodMat);
  addBox(troughGroup, 0.1, 0.45, 0.84, -1.15, 0.48, 0, barnWoodMat);
  addBox(troughGroup, 0.1, 0.45, 0.84, 1.15, 0.48, 0, barnWoodMat);
  addBox(troughGroup, 0.14, 0.3, 0.85, -0.95, 0.15, 0, charredWoodMat);
  addBox(troughGroup, 0.14, 0.3, 0.85, 0.95, 0.15, 0, charredWoodMat);

  const liquidGeo = new THREE.PlaneGeometry(2.18, 0.72);
  liquidGeo.rotateX(-Math.PI / 2);
  const liquidMat = new THREE.MeshStandardMaterial({
    color: '#220305',
    roughness: 0.06,
    metalness: 0.42,
  });
  const liquidMesh = new THREE.Mesh(liquidGeo, liquidMat);
  liquidMesh.position.y = 0.62;
  troughGroup.add(liquidMesh);
  disposables.push(liquidGeo, liquidMat);
  group.add(troughGroup);

  // =========================================================
  // 5. EERIE SCARECROW CRUCIFIX IN THE DEAD CROPS
  // =========================================================
  const scarecrow = new THREE.Group();
  const sx = -12.5;
  const sz = -16.5;
  scarecrow.position.set(sx, groundHeightAt(sx, sz), sz);
  scarecrow.rotation.y = 0.42;
  scarecrow.rotation.z = 0.07;

  addBox(scarecrow, 0.14, 3.2, 0.14, 0, 1.6, 0, charredWoodMat);
  addBox(scarecrow, 2.1, 0.12, 0.12, 0, 2.55, 0, charredWoodMat, 0, 0, -0.06);

  const coatMat = new THREE.MeshStandardMaterial({
    color: '#191211',
    roughness: 0.95,
    side: THREE.DoubleSide,
  });
  const sackHeadGeo = new THREE.SphereGeometry(0.24, 10, 10);
  sackHeadGeo.scale(0.88, 1.15, 0.92);
  const cloakGeo = new THREE.ConeGeometry(0.58, 1.55, 8, 1, true);
  const eyeGeo = new THREE.SphereGeometry(0.025, 6, 6);
  const scareEyeMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#ff1c14').multiplyScalar(2.6),
  });
  disposables.push(coatMat, sackHeadGeo, cloakGeo, eyeGeo, scareEyeMat);

  const sackHead = new THREE.Mesh(sackHeadGeo, strawMat);
  sackHead.position.set(0, 2.95, 0);
  sackHead.rotation.z = -0.15;
  sackHead.castShadow = true;
  scarecrow.add(sackHead);

  const sEyeL = new THREE.Mesh(eyeGeo, scareEyeMat);
  sEyeL.position.set(0.08, 0.03, 0.21);
  const sEyeR = new THREE.Mesh(eyeGeo, scareEyeMat);
  sEyeR.position.set(-0.08, 0.03, 0.21);
  sackHead.add(sEyeL, sEyeR);

  const cloak = new THREE.Mesh(cloakGeo, coatMat);
  cloak.position.set(0, 1.85, 0);
  cloak.castShadow = true;
  scarecrow.add(cloak);
  group.add(scarecrow);

  // =========================================================
  // 6. FAR BACKGROUND: BROKEN WAGON & DEAD CROP ROWS
  // =========================================================
  const wagonGroup = new THREE.Group();
  const wx = -21;
  const wz = -22;
  wagonGroup.position.set(wx, groundHeightAt(wx, wz), wz);
  wagonGroup.rotation.set(0.08, 0.75, -0.18);
  addBox(wagonGroup, 3.2, 0.15, 1.65, 0, 0.75, 0, charredWoodMat);
  addBox(wagonGroup, 3.2, 0.65, 0.1, 0, 1.1, 0.78, barnWoodMat);
  addBox(wagonGroup, 3.2, 0.65, 0.1, 0, 1.1, -0.78, barnWoodMat);
  addBox(wagonGroup, 0.1, 0.65, 1.56, -1.55, 1.1, 0, barnWoodMat);
  addBox(wagonGroup, 2.1, 0.1, 0.12, 2.3, 0.52, 0, charredWoodMat, 0, 0, -0.22);

  const wheelRimGeo = new THREE.TorusGeometry(0.55, 0.06, 8, 16);
  const spokeGeo = new THREE.CylinderGeometry(0.03, 0.03, 1.05, 6);
  disposables.push(wheelRimGeo, spokeGeo);

  const makeWheel = (px: number, py: number, pz: number, rx = 0, ry = 0, rz = 0) => {
    const wg = new THREE.Group();
    wg.position.set(px, py, pz);
    wg.rotation.set(rx, ry, rz);
    const rim = new THREE.Mesh(wheelRimGeo, charredWoodMat);
    rim.castShadow = true;
    wg.add(rim);
    for (let s = 0; s < 4; s++) {
      const sp = new THREE.Mesh(spokeGeo, barnWoodMat);
      sp.rotation.z = (s / 4) * Math.PI;
      wg.add(sp);
    }
    wagonGroup.add(wg);
  };
  makeWheel(-1.05, 0.55, 0.92);
  makeWheel(1.05, 0.55, 0.92);
  makeWheel(-1.05, 0.55, -0.92);
  makeWheel(1.75, 0.12, -1.45, Math.PI / 2 - 0.15, 0.2, 0.3);
  group.add(wagonGroup);

  const stalkCount = 520;
  const stalkGeo = new THREE.ConeGeometry(0.055, 0.85, 5);
  stalkGeo.translate(0, 0.42, 0);
  const stalkMat = new THREE.MeshStandardMaterial({
    color: '#2a1f16',
    roughness: 0.95,
  });
  const stalkInst = new THREE.InstancedMesh(stalkGeo, stalkMat, stalkCount);
  const dummy = new THREE.Object3D();
  let sIdx = 0;
  for (let row = 0; row < 13; row++) {
    const rowZ = -26 - row * 1.45;
    for (let col = 0; col < 40; col++) {
      const colX = -32 + col * 1.15 + Math.sin(row + col) * 0.25;
      const y = groundHeightAt(colX, rowZ);
      dummy.position.set(colX, y - 0.03, rowZ);
      dummy.rotation.set(
        Math.sin(col * 3.1 + row) * 0.38,
        col * 1.7,
        Math.cos(row * 2.3 + col) * 0.42
      );
      const scale = 0.6 + ((row * 7 + col * 13) % 10) * 0.08;
      dummy.scale.set(scale, scale, scale);
      dummy.updateMatrix();
      stalkInst.setMatrixAt(sIdx++, dummy.matrix);
    }
  }
  stalkInst.count = sIdx;
  stalkInst.instanceMatrix.needsUpdate = true;
  stalkInst.computeBoundingSphere();
  group.add(stalkInst);
  disposables.push(stalkGeo, stalkMat);

  return {
    group,
    barnLight,
    update(elapsed: number) {
      const pulse =
        19 +
        Math.sin(elapsed * 2.3) * 3.2 +
        Math.sin(elapsed * 7.1) * 1.4 +
        Math.cos(elapsed * 13.3) * 0.6;
      barnLight.intensity = pulse;
      innerGlowMat.opacity = 0.56 + Math.sin(elapsed * 3.1) * 0.16;
      doorSpillMat.opacity = 0.1 + Math.sin(elapsed * 2.3) * 0.035;
      scarecrow.rotation.z = 0.06 + Math.sin(elapsed * 1.4) * 0.035;
      sackHead.rotation.y = Math.sin(elapsed * 0.7) * 0.22;

      const eyeDart = Math.sin(Math.floor(elapsed * 1.5) * 9.3) * 0.018;
      const eyeBlink = (elapsed % 4.8) > 4.65 ? 0.12 : 1.0;
      sEyeL.position.x = 0.08 + eyeDart;
      sEyeR.position.x = -0.08 + eyeDart;
      sEyeL.scale.y = eyeBlink;
      sEyeR.scale.y = eyeBlink;
    },
    dispose() {
      disposables.forEach((d) => d.dispose());
    },
  };
}
