import * as THREE from 'three';
import { groundHeightAt } from './ground';

export interface RitualAltarSystem {
  group: THREE.Group;
  update: (elapsed: number, lightningBoost: number) => void;
  dispose: () => void;
}

function buildFlatTriangleFrame(
  radius: number,
  thickness: number,
  height: number,
  invert: boolean
): THREE.BufferGeometry {
  const outer = new THREE.Shape();
  const inner = new THREE.Path();
  const innerR = radius - thickness;

  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + (invert ? -Math.PI / 2 : Math.PI / 2);
    const ox = Math.cos(a) * radius;
    const oy = Math.sin(a) * radius;
    const ix = Math.cos(a) * innerR;
    const iy = Math.sin(a) * innerR;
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
    bevelThickness: 0.04,
    bevelSize: 0.05,
    bevelSegments: 2,
  });
  geo.rotateX(-Math.PI / 2);
  return geo;
}

function createGroundSigilGlowTexture(): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const c = size / 2;

  ctx.clearRect(0, 0, size, size);

  // Scorched radial halo
  const bg = ctx.createRadialGradient(c, c, 40, c, c, 490);
  bg.addColorStop(0, 'rgba(255, 25, 12, 0.36)');
  bg.addColorStop(0.55, 'rgba(180, 10, 8, 0.2)');
  bg.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(255, 42, 24, 0.95)';
  ctx.shadowColor = 'rgba(255, 24, 12, 1)';
  ctx.shadowBlur = 18;

  // Concentric ritual rings
  [460, 430, 395, 240, 185].forEach((r, idx) => {
    ctx.lineWidth = idx === 0 || idx === 2 ? 5 : 2.5;
    ctx.beginPath();
    ctx.arc(c, c, r, 0, Math.PI * 2);
    ctx.stroke();
  });

  // Outer Star of David + Inner Star of David
  const strokeStar = (r: number, lw: number) => {
    [false, true].forEach((inv) => {
      ctx.beginPath();
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + (inv ? Math.PI / 2 : -Math.PI / 2);
        const x = c + Math.cos(a) * r;
        const y = c + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.lineWidth = lw;
      ctx.stroke();
    });
  };
  strokeStar(415, 7);
  strokeStar(235, 4);

  // Occult glyph ticks around perimeter
  ctx.lineWidth = 3;
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    const len = i % 3 === 0 ? 32 : 16;
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(a) * 430, c + Math.sin(a) * 430);
    ctx.lineTo(c + Math.cos(a) * (430 + len), c + Math.sin(a) * (430 + len));
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createRitualAltar(x = -2.2, z = -1.5): RitualAltarSystem {
  const group = new THREE.Group();
  const baseY = groundHeightAt(x, z);
  group.position.set(x, baseY, z);

  const disposables: { dispose: () => void }[] = [];

  // 1. Scorched Earth Glowing Sigil Base
  const sigilTex = createGroundSigilGlowTexture();
  const groundSigilGeo = new THREE.PlaneGeometry(14.5, 14.5);
  groundSigilGeo.rotateX(-Math.PI / 2);
  const groundSigilMat = new THREE.MeshBasicMaterial({
    map: sigilTex,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const groundSigil = new THREE.Mesh(groundSigilGeo, groundSigilMat);
  groundSigil.position.y = 0.05;
  group.add(groundSigil);
  disposables.push(sigilTex, groundSigilGeo, groundSigilMat);

  // 2. 3D Carved Obsidian Stone Outer & Inner Rings
  const obsidianMat = new THREE.MeshStandardMaterial({
    color: '#110d0f',
    roughness: 0.55,
    metalness: 0.35,
  });
  disposables.push(obsidianMat);

  const outerStoneRingGeo = new THREE.TorusGeometry(6.3, 0.24, 8, 48);
  outerStoneRingGeo.rotateX(Math.PI / 2);
  const outerStoneRing = new THREE.Mesh(outerStoneRingGeo, obsidianMat);
  outerStoneRing.position.y = 0.1;
  outerStoneRing.receiveShadow = true;
  outerStoneRing.castShadow = true;
  group.add(outerStoneRing);
  disposables.push(outerStoneRingGeo);

  const innerStoneRingGeo = new THREE.TorusGeometry(3.25, 0.16, 8, 36);
  innerStoneRingGeo.rotateX(Math.PI / 2);
  const innerStoneRing = new THREE.Mesh(innerStoneRingGeo, obsidianMat);
  innerStoneRing.position.y = 0.1;
  group.add(innerStoneRing);
  disposables.push(innerStoneRingGeo);

  // 3. 3D Beveled Obsidian Star of David + Molten Blood-Magma Channels
  const moltenMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uBoost: { value: 0 },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uBoost;
      varying vec3 vWorldPos;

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
        vec2 p = vWorldPos.xz * 1.4;
        float n = noise(p + vec2(uTime * 0.35, -uTime * 0.25)) * 0.6
                + noise(p * 2.5 - vec2(uTime * 0.5, uTime * 0.3)) * 0.4;
        float pulse = 0.78 + 0.28 * sin(uTime * 2.1 + length(vWorldPos.xz) * 0.6) + uBoost * 0.85;
        vec3 deepBlood = vec3(0.42, 0.02, 0.02);
        vec3 moltenCore = vec3(2.8, 0.38, 0.09);
        vec3 col = mix(deepBlood, moltenCore, smoothstep(0.32, 0.82, n)) * pulse;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  disposables.push(moltenMat);

  // Obsidian border triangles
  const stoneTri1 = buildFlatTriangleFrame(6.2, 0.52, 0.16, false);
  const stoneTri2 = buildFlatTriangleFrame(6.2, 0.52, 0.16, true);
  const stoneMesh1 = new THREE.Mesh(stoneTri1, obsidianMat);
  const stoneMesh2 = new THREE.Mesh(stoneTri2, obsidianMat);
  stoneMesh1.position.y = 0.04;
  stoneMesh2.position.y = 0.06;
  stoneMesh1.castShadow = stoneMesh2.castShadow = true;
  stoneMesh1.receiveShadow = stoneMesh2.receiveShadow = true;
  group.add(stoneMesh1, stoneMesh2);
  disposables.push(stoneTri1, stoneTri2);

  // Molten glowing blood-magma channels inlaid inside the obsidian triangles
  const magmaTri1 = buildFlatTriangleFrame(5.95, 0.16, 0.21, false);
  const magmaTri2 = buildFlatTriangleFrame(5.95, 0.16, 0.21, true);
  const magmaMesh1 = new THREE.Mesh(magmaTri1, moltenMat);
  const magmaMesh2 = new THREE.Mesh(magmaTri2, moltenMat);
  magmaMesh1.position.y = 0.05;
  magmaMesh2.position.y = 0.07;
  group.add(magmaMesh1, magmaMesh2);
  disposables.push(magmaTri1, magmaTri2);

  // Smaller inner 3D molten Star of David encircling the tree roots
  const innerMagmaTri1 = buildFlatTriangleFrame(3.15, 0.1, 0.14, false);
  const innerMagmaTri2 = buildFlatTriangleFrame(3.15, 0.1, 0.14, true);
  const innerMesh1 = new THREE.Mesh(innerMagmaTri1, moltenMat);
  const innerMesh2 = new THREE.Mesh(innerMagmaTri2, moltenMat);
  innerMesh1.position.y = 0.06;
  innerMesh2.position.y = 0.08;
  group.add(innerMesh1, innerMesh2);
  disposables.push(innerMagmaTri1, innerMagmaTri2);

  // 4. 6 Obsidian Monoliths + Hellfire Braziers + Rising Spirit Beams at all 6 Star of David points
  const flameMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uBoost: { value: 0 },
    },
    vertexShader: `
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 pos = position;
        float sway = sin(uTime * 7.5 + position.y * 5.0) * 0.08 * uv.y;
        pos.x += sway;
        pos.z += cos(uTime * 6.2 + position.y * 4.0) * 0.06 * uv.y;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uBoost;
      varying vec2 vUv;
      void main() {
        float flicker = 0.72 + 0.28 * sin(uTime * 14.0 + vUv.y * 9.0);
        float alpha = (1.0 - vUv.y) * smoothstep(0.0, 0.25, vUv.y) * 0.92;
        vec3 col = mix(vec3(2.4, 0.22, 0.05), vec3(3.2, 0.95, 0.22), 1.0 - vUv.y) * (flicker + uBoost);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  disposables.push(flameMat);

  const beamMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uBoost: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uBoost;
      varying vec2 vUv;
      void main() {
        float vert = smoothstep(0.0, 0.12, vUv.y) * smoothstep(1.0, 0.15, vUv.y);
        float pulse = 0.55 + 0.45 * sin(vUv.y * 12.0 - uTime * 3.2);
        float alpha = vert * pulse * (0.14 + uBoost * 0.22);
        gl_FragColor = vec4(1.2, 0.08, 0.06, alpha);
      }
    `,
  });
  disposables.push(beamMat);

  const obeliskGeo = new THREE.CylinderGeometry(0.18, 0.34, 1.75, 5);
  const runeBandGeo = new THREE.TorusGeometry(0.24, 0.025, 6, 16);
  runeBandGeo.rotateX(Math.PI / 2);
  const bowlGeo = new THREE.CylinderGeometry(0.32, 0.18, 0.22, 8);
  const flameGeo = new THREE.ConeGeometry(0.22, 0.95, 8, 6, true);
  flameGeo.translate(0, 0.45, 0);
  const pillarBeamGeo = new THREE.CylinderGeometry(0.05, 0.18, 13.5, 10, 1, true);
  pillarBeamGeo.translate(0, 6.75, 0);
  disposables.push(obeliskGeo, runeBandGeo, bowlGeo, flameGeo, pillarBeamGeo);

  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 - Math.PI / 2;
    const vx = Math.cos(a) * 6.0;
    const vz = Math.sin(a) * 6.0;

    const pillar = new THREE.Group();
    pillar.position.set(vx, 0.05, vz);
    // Lean subtly inward toward the dead tree
    pillar.lookAt(0, 0.05, 0);
    pillar.rotateX(0.09);

    const stone = new THREE.Mesh(obeliskGeo, obsidianMat);
    stone.position.y = 0.88;
    stone.castShadow = true;
    stone.receiveShadow = true;
    pillar.add(stone);

    const band = new THREE.Mesh(runeBandGeo, moltenMat);
    band.position.y = 1.25;
    pillar.add(band);

    const bowl = new THREE.Mesh(bowlGeo, obsidianMat);
    bowl.position.y = 1.82;
    pillar.add(bowl);

    const flame = new THREE.Mesh(flameGeo, flameMat);
    flame.position.y = 1.9;
    pillar.add(flame);

    const beam = new THREE.Mesh(pillarBeamGeo, beamMat);
    beam.position.y = 1.95;
    pillar.add(beam);

    group.add(pillar);
  }

  // Warm-crimson bounce light from the Star of David altar braziers onto the dead tree & goats
  const altarGlowLight = new THREE.PointLight('#ff2912', 9.5, 22, 1.5);
  altarGlowLight.position.set(0, 2.2, 0);
  group.add(altarGlowLight);

  // 5. Floating Levitating Arcane Rune Halo circling the dead tree trunk
  const floatingHalo = new THREE.Group();
  floatingHalo.position.set(0, 2.25, 0);
  const haloRingGeo = new THREE.TorusGeometry(2.85, 0.028, 6, 48);
  haloRingGeo.rotateX(Math.PI / 2);
  const haloRingMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#ff2414').multiplyScalar(2.4),
    transparent: true,
    opacity: 0.78,
  });
  const haloRing = new THREE.Mesh(haloRingGeo, haloRingMat);
  floatingHalo.add(haloRing);

  const shardGeo = new THREE.OctahedronGeometry(0.11, 0);
  shardGeo.scale(0.65, 1.75, 0.65);
  const shards: THREE.Mesh[] = [];
  for (let s = 0; s < 13; s++) {
    const a = (s / 13) * Math.PI * 2;
    const shard = new THREE.Mesh(shardGeo, moltenMat);
    shard.position.set(Math.cos(a) * 2.85, 0, Math.sin(a) * 2.85);
    floatingHalo.add(shard);
    shards.push(shard);
  }
  group.add(floatingHalo);
  disposables.push(haloRingGeo, haloRingMat, shardGeo);

  return {
    group,
    update(elapsed: number, lightningBoost: number) {
      moltenMat.uniforms.uTime.value = elapsed;
      moltenMat.uniforms.uBoost.value = lightningBoost;
      flameMat.uniforms.uTime.value = elapsed;
      flameMat.uniforms.uBoost.value = lightningBoost;
      beamMat.uniforms.uTime.value = elapsed;
      beamMat.uniforms.uBoost.value = lightningBoost;

      groundSigilMat.opacity = 0.78 + Math.sin(elapsed * 1.45) * 0.16 + lightningBoost * 0.25;
      altarGlowLight.intensity =
        8.5 + Math.sin(elapsed * 2.2) * 2.2 + Math.cos(elapsed * 7.3) * 0.8 + lightningBoost * 8.0;

      floatingHalo.rotation.y = elapsed * 0.22;
      floatingHalo.rotation.z = Math.sin(elapsed * 0.4) * 0.08;
      floatingHalo.position.y = 2.25 + Math.sin(elapsed * 0.9) * 0.15;

      shards.forEach((sh, idx) => {
        sh.position.y = Math.sin(elapsed * 2.1 + idx * 0.9) * 0.14;
        sh.rotation.y = elapsed * 1.4 + idx;
      });
    },
    dispose() {
      disposables.forEach((d) => d.dispose());
    },
  };
}
