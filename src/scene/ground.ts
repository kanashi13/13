import * as THREE from 'three';
import { createSoftParticleTexture, createSoilTextureSet } from './textures';

export function groundHeightAt(x: number, z: number): number {
  const dist = Math.hypot(x, z);
  const centralFlatten = THREE.MathUtils.smoothstep(dist, 5.2, 24);
  const rolling =
    (Math.sin(x * 0.065) * Math.cos(z * 0.055) * 0.7 +
      Math.sin(x * 0.14 + z * 0.11) * 0.25) *
    centralFlatten;

  const rim = Math.max(0, dist - 42);
  const hills = Math.pow(rim * 0.055, 1.55) * (0.7 + 0.5 * Math.sin(Math.atan2(z, x) * 5.0));

  return rolling + hills;
}

export interface GroundSystem {
  group: THREE.Group;
  triggerSigilSurge: () => void;
  update: (
    elapsed: number,
    delta: number,
    audioLevel?: number,
    audioBass?: number,
    ritualMix?: number
  ) => void;
  dispose: () => void;
}

function seededRand(seed: number): number {
  const x = Math.sin(seed * 91.3458) * 47453.5453;
  return x - Math.floor(x);
}

function createRitualSigilTexture(): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const c = size / 2;

  // Scorched charred halo beneath the sigil
  const scorch = ctx.createRadialGradient(c, c, 90, c, c, 495);
  scorch.addColorStop(0, 'rgba(18, 2, 2, 0.85)');
  scorch.addColorStop(0.65, 'rgba(10, 2, 2, 0.72)');
  scorch.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = scorch;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(255, 38, 18, 0.98)';
  ctx.shadowColor = 'rgba(255, 22, 10, 0.95)';
  ctx.shadowBlur = 18;

  // Concentric double rune rings
  [445, 392, 232, 192].forEach((r, idx) => {
    ctx.lineWidth = idx % 2 === 0 ? 6 : 3.5;
    ctx.beginPath();
    ctx.arc(c, c, r, 0, Math.PI * 2);
    ctx.stroke();
  });

  // Main Star of David carved geometry
  const drawHexTri = (radius: number, rot: number, lw: number) => {
    ctx.beginPath();
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + rot;
      const x = c + Math.cos(a) * radius;
      const y = c + Math.sin(a) * radius;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.lineWidth = lw;
    ctx.stroke();
  };
  drawHexTri(388, -Math.PI / 2, 10);
  drawHexTri(388, Math.PI / 2, 10);
  drawHexTri(228, -Math.PI / 2, 5);
  drawHexTri(228, Math.PI / 2, 5);

  // Inner radial cracks / blood-magma fissures
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(a) * 195, c + Math.sin(a) * 195);
    ctx.lineTo(c + Math.cos(a) * 392, c + Math.sin(a) * 392);
    ctx.stroke();
  }

  // Hebrew / Occult rune markings in outer ring
  const glyphs = ['א', 'י', 'ש', 'ת', 'ד', 'מ', 'כ', 'ע', 'ח', 'נ', 'ר', 'ק', '۱۳'];
  ctx.fillStyle = 'rgba(255, 82, 42, 0.96)';
  ctx.font = 'bold 34px serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    ctx.save();
    ctx.translate(c + Math.cos(a) * 418, c + Math.sin(a) * 418);
    ctx.rotate(a + Math.PI / 2);
    ctx.fillText(glyphs[i % glyphs.length], 0, 0);
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildGroundTriangleRing(radius: number, thickness: number, height: number, invert: boolean): THREE.BufferGeometry {
  const outer = new THREE.Shape();
  const inner = new THREE.Path();
  const innerR = radius - thickness;

  for (let i = 0; i < 3; i++) {
    const angle = (i / 3) * Math.PI * 2 + (invert ? -Math.PI / 2 : Math.PI / 2);
    const ox = Math.cos(angle) * radius;
    const oy = Math.sin(angle) * radius;
    const ix = Math.cos(angle) * innerR;
    const iy = Math.sin(angle) * innerR;
    if (i === 0) {
      outer.moveTo(ox, oy);
      inner.moveTo(ix, iy);
    } else {
      outer.lineTo(ox, oy);
      inner.lineTo(ix, iy);
    }
  }
  outer.closePath();
  inner.closePath();
  outer.holes.push(inner);

  const geo = new THREE.ExtrudeGeometry(outer, {
    depth: height,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.03,
    bevelSegments: 2,
  });
  geo.rotateX(-Math.PI / 2);
  return geo;
}

export function createGround(anisotropy: number): GroundSystem {
  const group = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];

  const soilTex = createSoilTextureSet(anisotropy);
  disposables.push(soilTex.map, soilTex.bumpMap);

  const terrainGeo = new THREE.PlaneGeometry(220, 220, 144, 144);
  terrainGeo.rotateX(-Math.PI / 2);

  const pos = terrainGeo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const baseCol = new THREE.Color('#2d2220');
  const ashCol = new THREE.Color('#110d0e');
  const bloodSoilCol = new THREE.Color('#261212');
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = groundHeightAt(x, z);
    pos.setY(i, y);

    const treeDist = Math.hypot(x + 2.2, z + 1.5);
    const ashMask = 1 - THREE.MathUtils.smoothstep(treeDist, 1.5, 10.5);
    const noise = 0.5 + 0.5 * Math.sin(x * 0.27) * Math.cos(z * 0.23);

    tmp.copy(baseCol).lerp(bloodSoilCol, noise * 0.55);
    tmp.lerp(ashCol, ashMask * 0.9);
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }

  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();

  const terrainMat = new THREE.MeshStandardMaterial({
    map: soilTex.map,
    bumpMap: soilTex.bumpMap,
    bumpScale: 0.18,
    vertexColors: true,
    roughness: 0.96,
    metalness: 0.02,
  });

  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);
  disposables.push(terrainGeo, terrainMat);

  // =========================================================
  // 3D STAR OF DAVID SANCTUARY UNDER THE DEAD TREE
  // =========================================================
  const treeCenter = new THREE.Vector3(-2.2, groundHeightAt(-2.2, -1.5), -1.5);
  const sanctuary = new THREE.Group();
  sanctuary.position.copy(treeCenter);

  // 1. Intricate 1024px Glowing Carved Ground Sigil Decal
  const sigilTex = createRitualSigilTexture();
  sigilTex.anisotropy = anisotropy;
  const sigilGeo = new THREE.PlaneGeometry(13.8, 13.8);
  sigilGeo.rotateX(-Math.PI / 2);
  const sigilMat = new THREE.MeshStandardMaterial({
    map: sigilTex,
    emissiveMap: sigilTex,
    emissive: new THREE.Color('#ff1c12'),
    emissiveIntensity: 2.6,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const sigilDecal = new THREE.Mesh(sigilGeo, sigilMat);
  sigilDecal.position.y = 0.035;
  sanctuary.add(sigilDecal);
  disposables.push(sigilTex, sigilGeo, sigilMat);

  // 2. Physical 3D Sunken Molten-Crimson Hexagram Bars & Outer Ring embedded in dirt
  const moltenGeoMat = new THREE.MeshStandardMaterial({
    color: '#3a0404',
    emissive: new THREE.Color('#ff1b0f'),
    emissiveIntensity: 3.2,
    roughness: 0.3,
    metalness: 0.4,
  });
  const basaltMat = new THREE.MeshStandardMaterial({
    color: '#181416',
    roughness: 0.85,
    metalness: 0.15,
  });
  disposables.push(moltenGeoMat, basaltMat);

  const gTriUp = buildGroundTriangleRing(5.1, 0.2, 0.08, false);
  const gTriDown = buildGroundTriangleRing(5.1, 0.2, 0.08, true);
  const gRingOuter = new THREE.TorusGeometry(5.35, 0.075, 8, 64);
  gRingOuter.rotateX(Math.PI / 2);
  disposables.push(gTriUp, gTriDown, gRingOuter);

  const mTriUp = new THREE.Mesh(gTriUp, moltenGeoMat);
  mTriUp.position.y = 0.015;
  const mTriDown = new THREE.Mesh(gTriDown, moltenGeoMat);
  mTriDown.position.y = 0.025;
  const mOuter = new THREE.Mesh(gRingOuter, moltenGeoMat);
  mOuter.position.y = 0.03;
  sanctuary.add(mTriUp, mTriDown, mOuter);

  // 3. Hovering Holographic Arcane Projection Ring above the roots
  const holoRingGeo = new THREE.RingGeometry(5.6, 6.2, 64);
  holoRingGeo.rotateX(-Math.PI / 2);
  const holoRingMat = new THREE.MeshBasicMaterial({
    map: sigilTex,
    color: '#ff2816',
    transparent: true,
    opacity: 0.35,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const holoRing = new THREE.Mesh(holoRingGeo, holoRingMat);
  holoRing.position.y = 0.22;
  sanctuary.add(holoRing);
  disposables.push(holoRingGeo, holoRingMat);

  // 4. Six Carved Basalt Monolith Altars & Sacrificial Braziers at the 6 Star of David Vertices
  const monoGeo = new THREE.CylinderGeometry(0.24, 0.36, 1.15, 6);
  const bowlGeo = new THREE.CylinderGeometry(0.26, 0.14, 0.16, 8);
  const emberPileGeo = new THREE.ConeGeometry(0.18, 0.28, 7);
  const runeFaceGeo = new THREE.PlaneGeometry(0.24, 0.42);
  const brazierFireMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#ff3412').multiplyScalar(2.8),
  });
  disposables.push(monoGeo, bowlGeo, emberPileGeo, runeFaceGeo, brazierFireMat);

  const brazierLights: {
    pillar: THREE.Group;
    baseY: number;
    baseRotZ: number;
    light: THREE.PointLight;
    flame: THREE.Mesh;
    phase: number;
  }[] = [];

  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    const vx = Math.cos(a) * 5.25;
    const vz = Math.sin(a) * 5.25;
    const worldVy = groundHeightAt(treeCenter.x + vx, treeCenter.z + vz) - treeCenter.y;
    const baseRotZ = (i % 2 === 0 ? 1 : -1) * 0.06;

    const pillar = new THREE.Group();
    pillar.position.set(vx, worldVy, vz);
    pillar.rotation.y = -a + Math.PI / 2;
    pillar.rotation.z = baseRotZ;

    const stone = new THREE.Mesh(monoGeo, basaltMat);
    stone.position.y = 0.52;
    stone.castShadow = true;
    stone.receiveShadow = true;
    pillar.add(stone);

    const bowl = new THREE.Mesh(bowlGeo, basaltMat);
    bowl.position.y = 1.15;
    pillar.add(bowl);

    const flame = new THREE.Mesh(emberPileGeo, brazierFireMat);
    flame.position.y = 1.32;
    pillar.add(flame);

    // Glowing rune slit facing inward toward the dead tree
    const runeSlit = new THREE.Mesh(runeFaceGeo, brazierFireMat);
    runeSlit.position.set(0, 0.68, -0.26);
    runeSlit.rotation.y = Math.PI;
    pillar.add(runeSlit);

    // Add flickering point lights on 3 alternating monoliths for dramatic crimson up-lighting
    if (i % 2 === 0) {
      const pLight = new THREE.PointLight('#ff2b12', 4.2, 8.5, 1.7);
      pLight.position.y = 1.45;
      pillar.add(pLight);
      brazierLights.push({
        pillar,
        baseY: worldVy,
        baseRotZ,
        light: pLight,
        flame,
        phase: i * 1.3,
      });
    } else {
      brazierLights.push({
        pillar,
        baseY: worldVy,
        baseRotZ,
        light: new THREE.PointLight('#ff2b12', 0, 1),
        flame,
        phase: i * 1.3,
      });
    }

    sanctuary.add(pillar);
  }

  // 4b. Levitating Shattered Basalt Altar Stones orbiting the ground Star of David
  const floatStoneGeo = new THREE.DodecahedronGeometry(0.24, 0);
  const floatStonePos = floatStoneGeo.attributes.position;
  for (let i = 0; i < floatStonePos.count; i++) {
    const jitter = 0.72 + seededRand(i * 19 + 3) * 0.52;
    floatStonePos.setXYZ(
      i,
      floatStonePos.getX(i) * jitter,
      floatStonePos.getY(i) * (1.25 * jitter),
      floatStonePos.getZ(i) * jitter
    );
  }
  floatStoneGeo.computeVertexNormals();
  disposables.push(floatStoneGeo);

  const floatStones: {
    mesh: THREE.Mesh;
    angle: number;
    radius: number;
    baseY: number;
    speed: number;
    phase: number;
  }[] = [];

  for (let i = 0; i < 12; i++) {
    const st = new THREE.Mesh(floatStoneGeo, basaltMat);
    const angle = (i / 12) * Math.PI * 2;
    const radius = 3.8 + (i % 3) * 1.35;
    const baseY = 0.12 + (i % 4) * 0.08;
    st.scale.setScalar(0.55 + (i % 4) * 0.22);
    st.castShadow = true;
    st.position.set(Math.cos(angle) * radius, baseY, Math.sin(angle) * radius);
    sanctuary.add(st);
    floatStones.push({
      mesh: st,
      angle,
      radius,
      baseY,
      speed: (0.24 + (i % 3) * 0.09) * (i % 2 === 0 ? 1 : -1),
      phase: i * 0.95,
    });
  }

  // 4c. Glowing Molten Earth Fissures radiating from the ground Star of David
  const fissureGeo = new THREE.PlaneGeometry(54, 54, 52, 52);
  fissureGeo.rotateX(-Math.PI / 2);
  const fPos = fissureGeo.attributes.position;
  for (let i = 0; i < fPos.count; i++) {
    const lx = fPos.getX(i);
    const lz = fPos.getZ(i);
    const worldY = groundHeightAt(treeCenter.x + lx, treeCenter.z + lz) - treeCenter.y;
    fPos.setY(i, worldY + 0.03);
  }
  fissureGeo.computeVertexNormals();

  const fissureMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    uniforms: {
      uTime: { value: 0 },
      uAudio: { value: 0 },
      uRitual: { value: 0 },
      uSurge: { value: 0 },
    },
    vertexShader: `
      varying vec2 vLocalXZ;
      void main() {
        vLocalXZ = position.xz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uAudio;
      uniform float uRitual;
      uniform float uSurge;
      varying vec2 vLocalXZ;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      void main() {
        float r = length(vLocalXZ);
        if (r < 2.2 || r > 26.5) discard;

        float ang = atan(vLocalXZ.y, vLocalXZ.x);
        float warp = noise(vLocalXZ * 0.45) * 0.42 + noise(vLocalXZ * 1.35) * 0.16;

        // 6 primary fault cracks aligned with the 6 Star of David points + 12 secondary fractures
        float primary = abs(sin((ang + warp * 0.35 - 0.5236) * 3.0));
        float secondary = abs(sin((ang - warp * 0.5) * 6.0 + r * 0.14));

        float widen = 0.028 + uRitual * 0.032 + uAudio * 0.038 + uSurge * 0.04;
        float crack1 = 1.0 - smoothstep(0.0, widen, primary);
        float crack2 = (1.0 - smoothstep(0.0, widen * 0.65, secondary)) * 0.65;

        // Ring fracture around the outer monoliths
        float ringCrack = 1.0 - smoothstep(0.0, 0.28 + uAudio * 0.25, abs(r - 7.1 + warp * 1.4));

        float radialFade = smoothstep(2.4, 4.8, r) * (1.0 - smoothstep(10.5, 25.5, r));
        float intensity = clamp((crack1 + crack2 + ringCrack * 0.55) * radialFade, 0.0, 1.0);
        if (intensity < 0.01) discard;

        float flow = 0.65 + 0.35 * sin(r * 1.4 - uTime * 3.6 + warp * 6.0);
        float power = (0.35 + uRitual * 0.9 + uAudio * 1.45 + uSurge * 1.5) * flow;

        vec3 magmaEdge = vec3(0.95, 0.08, 0.04);
        vec3 magmaHot = vec3(2.8, 0.52, 0.12);
        vec3 col = mix(magmaEdge, magmaHot, smoothstep(0.35, 0.9, intensity)) * power;
        gl_FragColor = vec4(col, intensity * (0.42 + uRitual * 0.55));
      }
    `,
  });
  const fissureMesh = new THREE.Mesh(fissureGeo, fissureMat);
  sanctuary.add(fissureMesh);
  disposables.push(fissureGeo, fissureMat);

  // 4d. Expanding Crimson Fog Shockwaves sweeping outward across the meadow
  const shockGeo = new THREE.PlaneGeometry(66, 66, 44, 44);
  shockGeo.rotateX(-Math.PI / 2);
  const shockPos = shockGeo.attributes.position;
  for (let i = 0; i < shockPos.count; i++) {
    const lx = shockPos.getX(i);
    const lz = shockPos.getZ(i);
    const worldY = groundHeightAt(treeCenter.x + lx, treeCenter.z + lz) - treeCenter.y;
    shockPos.setY(i, worldY + 0.16);
  }

  const shockMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uWaveProg: { value: 1.0 },
      uWaveAmp: { value: 0.0 },
    },
    vertexShader: `
      varying vec2 vXZ;
      void main() {
        vXZ = position.xz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uWaveProg;
      uniform float uWaveAmp;
      varying vec2 vXZ;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      void main() {
        if (uWaveAmp <= 0.01 || uWaveProg >= 1.0) discard;
        float r = length(vXZ);
        float front = mix(2.5, 32.0, uWaveProg);
        float width = 2.6 + uWaveProg * 2.5;
        float ring = exp(-pow((r - front) / width, 2.0));
        float mist = 0.55 + 0.45 * noise(vXZ * 0.35 - vec2(uTime * 0.6));
        float fadeOut = (1.0 - uWaveProg) * smoothstep(0.0, 0.12, uWaveProg);
        float alpha = ring * mist * fadeOut * uWaveAmp * 0.72;
        vec3 col = mix(vec3(1.1, 0.06, 0.05), vec3(2.2, 0.25, 0.08), ring);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  const shockMesh = new THREE.Mesh(shockGeo, shockMat);
  sanctuary.add(shockMesh);
  disposables.push(shockGeo, shockMat);

  // 4e. Spectral Shadow Wisps rising eerily from the ritual circle
  const wispPlaneGeo = new THREE.PlaneGeometry(1.9, 7.6, 1, 14);
  wispPlaneGeo.translate(0, 3.8, 0);
  const wispMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uAudio: { value: 0 },
      uRitual: { value: 0 },
    },
    vertexShader: `
      uniform float uTime;
      uniform float uAudio;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 pos = position;
        float sway = sin(uTime * 1.6 + pos.y * 0.85) * 0.38 * uv.y * (1.0 + uAudio * 0.6);
        pos.x += sway;
        pos.z += cos(uTime * 1.2 + pos.y * 0.7) * 0.28 * uv.y;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uAudio;
      uniform float uRitual;
      varying vec2 vUv;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      void main() {
        vec2 uv = vUv;
        float scroll = uTime * (0.45 + uAudio * 0.55);
        float n = noise(vec2(uv.x * 3.5, uv.y * 4.5 - scroll)) * 0.65
                + noise(vec2(uv.x * 7.0 - 0.5, uv.y * 8.0 - scroll * 1.4)) * 0.35;

        float horiz = 1.0 - pow(abs(uv.x - 0.5) * 2.0, 1.6);
        float vert = smoothstep(0.0, 0.16, uv.y) * (1.0 - smoothstep(0.45, 1.0, uv.y));
        float density = smoothstep(0.32, 0.85, n) * horiz * vert;

        float vis = (0.28 + uRitual * 0.55 + uAudio * 0.3) * density;
        if (vis < 0.01) discard;

        // Dark void core with eerie blood-crimson spectral rim
        float rim = smoothstep(0.15, 0.65, abs(uv.x - 0.5) * 2.0) * (1.0 - uv.y * 0.4);
        vec3 shadowCol = vec3(0.02, 0.0, 0.02);
        vec3 bloodRim = vec3(1.15, 0.07, 0.06) * (0.55 + uRitual * 0.7 + uAudio * 1.1);
        vec3 col = mix(shadowCol, bloodRim, rim * 0.85);
        gl_FragColor = vec4(col, clamp(vis, 0.0, 0.78));
      }
    `,
  });
  disposables.push(wispPlaneGeo, wispMat);

  const wisps: { group: THREE.Group; baseAngle: number; radius: number; phase: number }[] = [];
  for (let i = 0; i < 10; i++) {
    const wg = new THREE.Group();
    const p1 = new THREE.Mesh(wispPlaneGeo, wispMat);
    const p2 = new THREE.Mesh(wispPlaneGeo, wispMat);
    p2.rotation.y = Math.PI / 2;
    wg.add(p1, p2);

    const a = (i / 10) * Math.PI * 2;
    const rad = 2.6 + (i % 3) * 1.15;
    wg.position.set(Math.cos(a) * rad, 0.05, Math.sin(a) * rad);
    wg.scale.set(0.8 + (i % 3) * 0.22, 0.75 + (i % 4) * 0.22, 0.8 + (i % 3) * 0.22);
    sanctuary.add(wg);
    wisps.push({ group: wg, baseAngle: a, radius: rad, phase: i * 0.8 });
  }

  // 5. Upward-Spiraling Ritual Vortex Sparks connecting the Ground Star of David to the Dead Tree & Sky
  const vortexTex = createSoftParticleTexture();
  const vortexCount = 180;
  const vortexPos = new Float32Array(vortexCount * 3);
  const vortexData = new Float32Array(vortexCount * 3); // [angle, radius, height]
  for (let i = 0; i < vortexCount; i++) {
    const ang = (i / vortexCount) * Math.PI * 2 * 5;
    const rad = 1.8 + (i % 6) * 0.62;
    const h = Math.random() * 11.5;
    vortexData[i * 3] = ang;
    vortexData[i * 3 + 1] = rad;
    vortexData[i * 3 + 2] = h;
    vortexPos[i * 3] = Math.cos(ang) * rad;
    vortexPos[i * 3 + 1] = h;
    vortexPos[i * 3 + 2] = Math.sin(ang) * rad;
  }
  const vortexGeo = new THREE.BufferGeometry();
  vortexGeo.setAttribute('position', new THREE.BufferAttribute(vortexPos, 3));
  const vortexMat = new THREE.PointsMaterial({
    map: vortexTex,
    color: '#ff2b18',
    size: 0.24,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const vortexPoints = new THREE.Points(vortexGeo, vortexMat);
  sanctuary.add(vortexPoints);
  disposables.push(vortexTex, vortexGeo, vortexMat);

  group.add(sanctuary);

  // =========================================================
  // INSTANCED DRY DEAD GRASS & STONES
  // =========================================================
  const bladeCount = 7200;
  const bladeGeo = new THREE.BufferGeometry();
  const bladeVerts = new Float32Array([
    -0.032, 0.0, 0.0,
     0.032, 0.0, 0.0,
    -0.022, 0.22, 0.03,
     0.022, 0.22, 0.03,
     0.0,   0.48, 0.09,
  ]);
  const bladeIndices = [0, 1, 2, 1, 3, 2, 2, 3, 4];
  bladeGeo.setAttribute('position', new THREE.BufferAttribute(bladeVerts, 3));
  bladeGeo.setIndex(bladeIndices);
  bladeGeo.computeVertexNormals();

  const windUniform = { value: 0 };
  const grassMat = new THREE.MeshStandardMaterial({
    color: '#4e3f2d',
    roughness: 0.92,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });

  grassMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = windUniform;
    shader.vertexShader = 'uniform float uTime;\n' + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
      #include <begin_vertex>
      float hFactor = clamp(position.y / 0.48, 0.0, 1.0);
      vec4 instWorld = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
      float sway = sin(uTime * 1.55 + instWorld.x * 0.35 + instWorld.z * 0.25) * 0.16;
      float gust = cos(uTime * 0.75 - instWorld.x * 0.15) * 0.08;
      transformed.x += (sway + gust) * hFactor * hFactor;
      transformed.z += (sway * 0.5) * hFactor * hFactor;
      `
    );
  };

  const grassInst = new THREE.InstancedMesh(bladeGeo, grassMat, bladeCount);
  grassInst.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const grassColor = new THREE.Color();
  let placed = 0;
  let attempt = 0;
  while (placed < bladeCount && attempt < bladeCount * 3) {
    attempt++;
    const angle = seededRand(attempt * 3 + 1) * Math.PI * 2;
    const radius = 5.4 + Math.pow(seededRand(attempt * 3 + 2), 0.68) * 37;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;

    if (Math.hypot(x - 14, z + 18) < 6.8) continue;
    if (Math.hypot(x + 2.2, z + 1.5) < 5.6) continue;

    const y = groundHeightAt(x, z);
    dummy.position.set(x, y - 0.02, z);
    dummy.rotation.set(
      (seededRand(attempt * 7 + 1) - 0.5) * 0.25,
      seededRand(attempt * 7 + 2) * Math.PI * 2,
      (seededRand(attempt * 7 + 3) - 0.5) * 0.25
    );
    const s = 0.65 + seededRand(attempt * 7 + 4) * 1.15;
    dummy.scale.set(s, s * (0.8 + seededRand(attempt * 7 + 5) * 0.7), s);
    dummy.updateMatrix();
    grassInst.setMatrixAt(placed, dummy.matrix);

    const shade = 0.55 + seededRand(attempt * 7 + 6) * 0.55;
    grassColor.setRGB(0.28 * shade, 0.21 * shade, 0.14 * shade);
    grassInst.setColorAt(placed, grassColor);
    placed++;
  }
  grassInst.count = placed;
  grassInst.instanceMatrix.needsUpdate = true;
  if (grassInst.instanceColor) grassInst.instanceColor.needsUpdate = true;
  grassInst.computeBoundingSphere();
  group.add(grassInst);
  disposables.push(bladeGeo, grassMat);

  const stoneCount = 260;
  const stoneGeo = new THREE.DodecahedronGeometry(0.32, 1);
  const sPos = stoneGeo.attributes.position;
  for (let i = 0; i < sPos.count; i++) {
    const vx = sPos.getX(i);
    const vy = sPos.getY(i);
    const vz = sPos.getZ(i);
    const n = 0.82 + seededRand(i * 11) * 0.34;
    sPos.setXYZ(i, vx * n, vy * 0.68 * n, vz * n);
  }
  stoneGeo.computeVertexNormals();

  const stoneMat = new THREE.MeshStandardMaterial({
    color: '#2c292b',
    roughness: 0.9,
    metalness: 0.06,
  });

  const stoneInst = new THREE.InstancedMesh(stoneGeo, stoneMat, stoneCount);
  stoneInst.castShadow = true;
  stoneInst.receiveShadow = true;

  const stoneColor = new THREE.Color();
  let stonesPlaced = 0;
  for (let i = 0; i < stoneCount; i++) {
    const ang = seededRand(i * 17 + 1) * Math.PI * 2;
    const rad = 5.8 + seededRand(i * 17 + 2) * 36;
    const x = Math.cos(ang) * rad;
    const z = Math.sin(ang) * rad;
    if (Math.hypot(x - 14, z + 18) < 6.2) continue;

    const y = groundHeightAt(x, z);
    const sx = 0.5 + seededRand(i * 17 + 3) * 1.4;
    const sy = 0.4 + seededRand(i * 17 + 4) * 0.9;
    const sz = 0.5 + seededRand(i * 17 + 5) * 1.4;
    dummy.position.set(x, y + sy * 0.08, z);
    dummy.rotation.set(
      seededRand(i * 17 + 6) * 0.4,
      seededRand(i * 17 + 7) * Math.PI * 2,
      seededRand(i * 17 + 8) * 0.4
    );
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    stoneInst.setMatrixAt(stonesPlaced, dummy.matrix);

    const tint = 0.7 + seededRand(i * 17 + 9) * 0.45;
    stoneColor.setRGB(0.2 * tint, 0.18 * tint, 0.19 * tint);
    stoneInst.setColorAt(stonesPlaced, stoneColor);
    stonesPlaced++;
  }
  stoneInst.count = stonesPlaced;
  stoneInst.instanceMatrix.needsUpdate = true;
  if (stoneInst.instanceColor) stoneInst.instanceColor.needsUpdate = true;
  stoneInst.computeBoundingSphere();
  group.add(stoneInst);
  disposables.push(stoneGeo, stoneMat);

  let surge = 0;
  let waveProg = 1.0;
  let waveAmp = 0.0;
  let waveCooldown = 0;

  return {
    group,
    triggerSigilSurge() {
      surge = 1.0;
      waveProg = 0.0;
      waveAmp = 1.15;
      waveCooldown = 1.4;
    },
    update(
      elapsed: number,
      delta: number,
      audioLevel = 0,
      audioBass = 0,
      ritualMix = 0
    ) {
      windUniform.value = elapsed;
      if (surge > 0.001) {
        surge = Math.max(0, surge - delta * 1.1);
      }
      if (waveCooldown > 0) {
        waveCooldown -= delta;
      }

      // Trigger crimson fog shockwaves on strong vocal bass peaks during recitation
      if (ritualMix > 0.45 && audioBass > 0.56 && waveCooldown <= 0) {
        waveProg = 0.0;
        waveAmp = 0.65 + audioBass * 0.55;
        waveCooldown = 2.4;
      }

      if (waveProg < 1.0) {
        waveProg = Math.min(1.0, waveProg + delta * 0.52);
      }

      shockMat.uniforms.uTime.value = elapsed;
      shockMat.uniforms.uWaveProg.value = waveProg;
      shockMat.uniforms.uWaveAmp.value = waveAmp;

      fissureMat.uniforms.uTime.value = elapsed;
      fissureMat.uniforms.uAudio.value = audioLevel;
      fissureMat.uniforms.uRitual.value = ritualMix;
      fissureMat.uniforms.uSurge.value = surge;

      wispMat.uniforms.uTime.value = elapsed;
      wispMat.uniforms.uAudio.value = audioLevel;
      wispMat.uniforms.uRitual.value = ritualMix;

      const breath = Math.sin(elapsed * 1.45);
      sigilMat.emissiveIntensity =
        2.4 + breath * 0.75 + surge * 3.2 + ritualMix * 1.1 + audioLevel * 3.8;
      sigilMat.opacity = Math.min(1, 0.76 + breath * 0.12 + audioLevel * 0.18);

      moltenGeoMat.emissiveIntensity =
        2.8 + breath * 0.85 + surge * 3.8 + ritualMix * 1.3 + audioLevel * 4.4;
      holoRing.rotation.y = elapsed * (0.22 + ritualMix * 0.35);
      holoRing.position.y = 0.22 + ritualMix * 0.25 + audioBass * 0.35;
      holoRingMat.opacity = Math.min(
        0.95,
        0.24 + breath * 0.1 + surge * 0.35 + ritualMix * 0.22 + audioLevel * 0.35
      );

      // Levitating monolith pillars & flames
      brazierLights.forEach((b) => {
        const flicker =
          Math.sin(elapsed * 7.2 + b.phase) * 0.2 +
          Math.cos(elapsed * 13.5 + b.phase) * 0.12;
        const levitation =
          ritualMix * (0.48 + Math.sin(elapsed * 1.65 + b.phase) * 0.24) +
          audioBass * 0.42;
        b.pillar.position.y = b.baseY + levitation;
        b.pillar.rotation.z =
          b.baseRotZ + Math.sin(elapsed * 1.2 + b.phase) * 0.08 * ritualMix;

        b.flame.scale.set(
          1 + flicker * 0.15 + audioLevel * 0.25,
          1 + flicker * 0.45 + surge * 0.6 + audioLevel * 0.9,
          1 + flicker * 0.15 + audioLevel * 0.25
        );
        if (b.light.intensity > 0) {
          b.light.intensity = 3.6 + flicker * 2.2 + surge * 4.5 + audioLevel * 5.2;
        }
      });

      // Orbiting levitating obsidian altar shards
      for (const st of floatStones) {
        st.angle += delta * st.speed * (0.35 + ritualMix * 1.25 + audioLevel * 0.8);
        const lift =
          ritualMix * (1.25 + Math.sin(elapsed * 1.9 + st.phase) * 0.45) +
          audioLevel * 0.85;
        st.mesh.position.set(
          Math.cos(st.angle) * st.radius,
          st.baseY + lift,
          Math.sin(st.angle) * st.radius
        );
        st.mesh.rotation.x += delta * (0.4 + ritualMix * 1.1);
        st.mesh.rotation.y += delta * (0.6 + ritualMix * 1.3);
      }

      // Gently drift spectral shadow wisps around the circle
      for (const w of wisps) {
        const wa = w.baseAngle + elapsed * (0.08 + ritualMix * 0.16);
        w.group.position.set(
          Math.cos(wa) * w.radius,
          0.04,
          Math.sin(wa) * w.radius
        );
        w.group.rotation.y = -wa + Math.sin(elapsed * 0.5 + w.phase) * 0.35;
      }

      // Spiral ritual vortex embers upward around the tree
      const vAttr = vortexGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < vortexCount; i++) {
        const ang = vortexData[i * 3] + delta * (0.55 + surge * 1.4 + ritualMix * 0.9 + audioLevel * 1.5);
        const baseRad = vortexData[i * 3 + 1];
        let h = vortexData[i * 3 + 2] + delta * (1.25 + surge * 2.5 + ritualMix * 1.1 + audioLevel * 1.8);
        if (h > 11.5) h = 0.05;
        vortexData[i * 3] = ang;
        vortexData[i * 3 + 2] = h;
        const rad = baseRad * (1 - h * 0.048);
        vAttr.setXYZ(i, Math.cos(ang) * rad, h, Math.sin(ang) * rad);
      }
      vAttr.needsUpdate = true;
      vortexMat.size = 0.24 + audioLevel * 0.22 + ritualMix * 0.06;
    },
    dispose() {
      disposables.forEach((d) => d.dispose());
    },
  };
}
