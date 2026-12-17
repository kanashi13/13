import * as THREE from 'three';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { createSoftParticleTexture } from './textures';

export interface SkySystem {
  group: THREE.Group;
  starGroup: THREE.Group;
  lightningLight: THREE.DirectionalLight;
  triggerLightning: () => void;
  applyProceduralHdri: (renderer: THREE.WebGLRenderer, scene: THREE.Scene) => void;
  applyCustomHdri: (urlOrFile: string | File, renderer: THREE.WebGLRenderer, scene: THREE.Scene) => Promise<void>;
  update: (
    elapsed: number,
    delta: number,
    audioLevel?: number,
    audioBass?: number,
    ritualMix?: number
  ) => void;
  dispose: () => void;
}

function createProceduralNightEquirectTexture(): THREE.DataTexture {
  const width = 512;
  const height = 256;
  const data = new Uint8Array(width * height * 4);

  for (let y = 0; y < height; y++) {
    const v = y / (height - 1);
    const horizon = Math.pow(Math.max(0, 1 - Math.abs(v - 0.5) * 3.0), 2.1);
    const upperSky = THREE.MathUtils.smoothstep(v, 0.5, 1.0);

    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const hash = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
      const rand = hash - Math.floor(hash);

      let r = 5 + horizon * 48 + (1 - upperSky) * 4;
      let g = 1 + horizon * 4;
      let b = 3 + upperSky * 9;

      if (v > 0.53 && rand > 0.9965) {
        const starBoost = 135 + (rand - 0.9965) * 36000;
        r += starBoost;
        g += starBoost * 0.65;
        b += starBoost * 0.72;
      }

      data[idx] = Math.min(255, Math.floor(r));
      data[idx + 1] = Math.min(255, Math.floor(g));
      data[idx + 2] = Math.min(255, Math.floor(b));
      data[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildTriangleRing(radius: number, thickness: number, depth: number, invert: boolean): THREE.BufferGeometry {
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
    depth,
    bevelEnabled: true,
    bevelThickness: 0.11,
    bevelSize: 0.11,
    bevelSegments: 2,
  });
  geo.center();
  return geo;
}

function createSkyRuneRingTexture(): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const c = size / 2;
  ctx.strokeStyle = 'rgba(255, 55, 32, 0.95)';
  ctx.shadowColor = 'rgba(255, 20, 10, 0.95)';
  ctx.shadowBlur = 12;

  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(c, c, 470, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(c, c, 412, 0, Math.PI * 2);
  ctx.stroke();

  // Occult radial glyph ticks around the celestial seal
  const glyphs = ['א', 'י', 'ש', 'ת', 'ד', 'מ', 'כ', 'ע', 'ח', 'נ', 'ר', 'ק', 'XIII'];
  ctx.fillStyle = 'rgba(255, 75, 42, 0.95)';
  ctx.font = 'bold 34px serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    ctx.save();
    ctx.translate(c + Math.cos(a) * 441, c + Math.sin(a) * 441);
    ctx.rotate(a + Math.PI / 2);
    if (i % 2 === 0) {
      ctx.fillText(glyphs[(i / 2) % glyphs.length], 0, 0);
    } else {
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, -16);
      ctx.lineTo(0, 16);
      ctx.stroke();
    }
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSkyAndParticles(
  hdriUrl: string | null,
  onThunderCallback?: () => void
): SkySystem {
  const group = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];

  let activeEnvTex: THREE.Texture | null = null;
  let lightningTimer = 8.5;
  let lightningFlash = 0;

  // 1. Animated Blood-Storm Sky Dome
  const skyCloudGeo = new THREE.SphereGeometry(118, 36, 24);
  const skyCloudMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uFlash: { value: 0 },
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
      uniform float uFlash;
      varying vec3 vWorldPos;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }
      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p *= 2.05;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vWorldPos);
        float elev = clamp(dir.y, 0.0, 1.0);
        vec2 uv = dir.xz / (elev + 0.22) * 1.15;
        float n1 = fbm(uv + vec2(uTime * 0.025, -uTime * 0.015));
        float n2 = fbm(uv * 1.8 - vec2(uTime * 0.018, uTime * 0.022));
        float cloud = smoothstep(0.32, 0.85, n1 * 0.65 + n2 * 0.35);

        float sigilAlign = max(0.0, dot(dir, normalize(vec3(0.0, 0.58, -0.8))));
        float sigilGlow = pow(sigilAlign, 3.0);

        vec3 baseCol = vec3(0.18, 0.015, 0.02) * cloud * (0.35 + sigilGlow * 2.6);
        vec3 flashCol = vec3(0.92, 0.16, 0.12) * uFlash * cloud * 1.8;
        float alpha = clamp(cloud * 0.64 * smoothstep(0.0, 0.28, elev) + uFlash * 0.35, 0.0, 0.9);
        gl_FragColor = vec4(baseCol + flashCol, alpha);
      }
    `,
  });
  const skyCloudDome = new THREE.Mesh(skyCloudGeo, skyCloudMat);
  group.add(skyCloudDome);
  disposables.push(skyCloudGeo, skyCloudMat);

  // 2. APOCALYPTIC CELESTIAL STAR OF DAVID MEGA-SIGIL
  const starGroup = new THREE.Group();
  starGroup.position.set(0, 29, -25);
  starGroup.rotation.x = 0.36;

  const sigilCoreMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#ff1b14').multiplyScalar(2.9),
  });
  const sigilHotMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#ff5522').multiplyScalar(2.4),
  });
  const sigilObsidianMat = new THREE.MeshStandardMaterial({
    color: '#0e0405',
    emissive: new THREE.Color('#420303'),
    emissiveIntensity: 0.9,
    roughness: 0.28,
    metalness: 0.85,
  });
  const sigilHaloMat = new THREE.MeshBasicMaterial({
    color: '#9e0606',
    transparent: true,
    opacity: 0.35,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  // Outer obsidian frame + glowing inner core interlocking triangles
  const triUpObsidianGeo = buildTriangleRing(13.1, 1.05, 0.55, false);
  const triDownObsidianGeo = buildTriangleRing(13.1, 1.05, 0.55, true);
  const triUpGlowGeo = buildTriangleRing(12.4, 0.42, 0.62, false);
  const triDownGlowGeo = buildTriangleRing(12.4, 0.42, 0.62, true);

  // Inner smaller inverted hexagram filigree
  const triUpInnerGeo = buildTriangleRing(7.4, 0.22, 0.35, false);
  const triDownInnerGeo = buildTriangleRing(7.4, 0.22, 0.35, true);

  const triUpObs = new THREE.Mesh(triUpObsidianGeo, sigilObsidianMat);
  const triDownObs = new THREE.Mesh(triDownObsidianGeo, sigilObsidianMat);
  triDownObs.position.z = 0.14;

  const triUpGlow = new THREE.Mesh(triUpGlowGeo, sigilCoreMat);
  const triDownGlow = new THREE.Mesh(triDownGlowGeo, sigilCoreMat);
  triDownGlow.position.z = 0.18;

  const innerHexGroup = new THREE.Group();
  innerHexGroup.position.z = 0.25;
  innerHexGroup.add(
    new THREE.Mesh(triUpInnerGeo, sigilHotMat),
    new THREE.Mesh(triDownInnerGeo, sigilHotMat)
  );

  // 6 Protruding Crimson Spire Obelisks at the 6 vertices of the Star of David
  const spireGeo = new THREE.ConeGeometry(0.48, 3.4, 4);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    const spire = new THREE.Mesh(spireGeo, sigilCoreMat);
    spire.position.set(Math.cos(a) * 14.3, Math.sin(a) * 14.3, 0.1);
    spire.rotation.z = a - Math.PI / 2;
    starGroup.add(spire);
  }

  // Concentric Arcane Rune Ring (CanvasTexture)
  const runeTex = createSkyRuneRingTexture();
  const runePlaneGeo = new THREE.PlaneGeometry(31.5, 31.5);
  const runePlaneMat = new THREE.MeshBasicMaterial({
    map: runeTex,
    transparent: true,
    opacity: 0.88,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const runeRingMesh = new THREE.Mesh(runePlaneGeo, runePlaneMat);
  runeRingMesh.position.z = -0.15;

  // Counter-rotating mechanical outer ring with 24 ritual teeth
  const outerCircleGeo = new THREE.TorusGeometry(13.6, 0.18, 10, 72);
  const outerCircle = new THREE.Mesh(outerCircleGeo, sigilCoreMat);
  const arcaneGroup = new THREE.Group();
  const notchGeo = new THREE.BoxGeometry(0.2, 1.1, 0.14);
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const m = new THREE.Mesh(notchGeo, sigilHotMat);
    m.position.set(Math.cos(a) * 15.3, Math.sin(a) * 15.3, 0);
    m.rotation.z = a + Math.PI / 2;
    arcaneGroup.add(m);
  }

  // Central Blood-Moon Eclipse Core -> Living Watching Crimson Eye inside the Star of David
  const eclipseCoreGeo = new THREE.SphereGeometry(2.65, 24, 24);
  const eclipseCoreMat = new THREE.MeshBasicMaterial({ color: '#030001' });
  const eclipseCore = new THREE.Mesh(eclipseCoreGeo, eclipseCoreMat);
  eclipseCore.position.z = 0.35;

  const skyEyePivot = new THREE.Group();
  skyEyePivot.position.z = 0.35;

  const skyIrisGeo = new THREE.CircleGeometry(1.55, 32);
  const skyIrisMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#ff1c12').multiplyScalar(2.2),
  });
  const skyIris = new THREE.Mesh(skyIrisGeo, skyIrisMat);
  skyIris.position.z = 2.62;

  const skyIrisRingGeo = new THREE.RingGeometry(1.42, 1.62, 32);
  const skyIrisRing = new THREE.Mesh(skyIrisRingGeo, sigilHotMat);
  skyIrisRing.position.z = 2.64;

  // Vertical abyssal slit pupil
  const skyPupilShape = new THREE.Shape();
  skyPupilShape.moveTo(0, 1.25);
  skyPupilShape.quadraticCurveTo(0.42, 0, 0, -1.25);
  skyPupilShape.quadraticCurveTo(-0.42, 0, 0, 1.25);
  const skyPupilGeo = new THREE.ShapeGeometry(skyPupilShape, 16);
  const skyPupilMat = new THREE.MeshBasicMaterial({ color: '#010000' });
  const skyPupil = new THREE.Mesh(skyPupilGeo, skyPupilMat);
  skyPupil.position.z = 2.68;

  skyEyePivot.add(skyIris, skyIrisRing, skyPupil);

  // Eyelid shutter wrapper so the central eye can blink creepily
  const skyEyeLids = new THREE.Group();
  skyEyeLids.add(skyEyePivot);

  const coronaGeo = new THREE.TorusGeometry(2.75, 0.22, 12, 48);
  const corona = new THREE.Mesh(coronaGeo, sigilHotMat);
  corona.position.z = 0.35;

  const haloDiscGeo = new THREE.CircleGeometry(21, 48);
  const haloDisc = new THREE.Mesh(haloDiscGeo, sigilHaloMat);
  haloDisc.position.z = -0.5;

  starGroup.add(
    triUpObs,
    triDownObs,
    triUpGlow,
    triDownGlow,
    innerHexGroup,
    outerCircle,
    runeRingMesh,
    arcaneGroup,
    eclipseCore,
    skyEyeLids,
    corona,
    haloDisc
  );
  group.add(starGroup);

  disposables.push(
    sigilCoreMat,
    sigilHotMat,
    sigilObsidianMat,
    sigilHaloMat,
    triUpObsidianGeo,
    triDownObsidianGeo,
    triUpGlowGeo,
    triDownGlowGeo,
    triUpInnerGeo,
    triDownInnerGeo,
    spireGeo,
    runeTex,
    runePlaneGeo,
    runePlaneMat,
    outerCircleGeo,
    notchGeo,
    eclipseCoreGeo,
    eclipseCoreMat,
    skyIrisGeo,
    skyIrisMat,
    skyIrisRingGeo,
    skyPupilGeo,
    skyPupilMat,
    coronaGeo,
    haloDiscGeo
  );

  // 3. Volumetric Crimson God-Ray Shafts pouring down from the Star of David onto the Dead Tree
  const rayGeo = new THREE.CylinderGeometry(9.0, 26.0, 44, 28, 1, true);
  const rayMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uFlash: { value: 0 },
      uAudio: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uFlash;
      uniform float uAudio;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewDir;

      void main() {
        float verticalFade = smoothstep(0.0, 0.42, vUv.y) * smoothstep(1.0, 0.65, vUv.y);
        float streaks = 0.5 + 0.5 * sin(vUv.x * 37.7 + uTime * 0.45) * cos(vUv.x * 18.8 - uTime * 0.28);
        float fresnel = pow(abs(dot(vNormal, vViewDir)), 1.65);
        float alpha = verticalFade * (0.055 + streaks * 0.048 + uFlash * 0.09 + uAudio * 0.085) * fresnel;
        gl_FragColor = vec4(0.95, 0.06, 0.05, alpha);
      }
    `,
  });
  const godRayMesh = new THREE.Mesh(rayGeo, rayMat);
  godRayMesh.position.set(-1.1, 14.5, -13);
  godRayMesh.rotation.x = 0.48;
  group.add(godRayMesh);
  disposables.push(rayGeo, rayMat);

  // 4. Lightning Directional Light
  const lightningLight = new THREE.DirectionalLight('#ff5447', 0);
  lightningLight.position.set(6, 36, -22);
  group.add(lightningLight);

  // 5. Floating Crimson Embers & Ash Particles
  const particleTex = createSoftParticleTexture();
  disposables.push(particleTex);

  const emberCount = 780;
  const emberPos = new Float32Array(emberCount * 3);
  const emberSeeds = new Float32Array(emberCount);
  for (let i = 0; i < emberCount; i++) {
    emberPos[i * 3] = (Math.random() - 0.5) * 52;
    emberPos[i * 3 + 1] = Math.random() * 19;
    emberPos[i * 3 + 2] = (Math.random() - 0.5) * 52;
    emberSeeds[i] = Math.random() * Math.PI * 2;
  }
  const emberGeo = new THREE.BufferGeometry();
  emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPos, 3));

  const emberMat = new THREE.PointsMaterial({
    map: particleTex,
    color: '#ff341f',
    size: 0.26,
    transparent: true,
    opacity: 0.8,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const embers = new THREE.Points(emberGeo, emberMat);
  group.add(embers);
  disposables.push(emberGeo, emberMat);

  // 6. Swirling Low-Lying Volumetric Mist Layer
  const mistGeo = new THREE.PlaneGeometry(82, 82);
  mistGeo.rotateX(-Math.PI / 2);
  const mistMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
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
      varying vec2 vUv;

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
        vec2 p = (vUv - 0.5) * 8.5;
        float n = noise(p + vec2(uTime * 0.08, -uTime * 0.05)) * 0.65
                + noise(p * 2.1 - vec2(uTime * 0.12, uTime * 0.07)) * 0.35;
        float dist = length(vUv - 0.5) * 2.0;
        float edge = 1.0 - smoothstep(0.35, 0.98, dist);
        float alpha = smoothstep(0.38, 0.85, n) * edge * 0.24;
        gl_FragColor = vec4(0.18, 0.025, 0.03, alpha);
      }
    `,
  });
  const mistLayer = new THREE.Mesh(mistGeo, mistMat);
  mistLayer.position.y = 0.65;
  group.add(mistLayer);
  disposables.push(mistGeo, mistMat);

  // 7. GPU-Animated Diagonal Blood Rain Droplets
  const rainCount = 1400;
  const dropGeo = new THREE.BoxGeometry(0.015, 0.78, 0.015);
  const rainSeeds = new Float32Array(rainCount * 4); // [x, yOffset, z, speedScale]
  for (let i = 0; i < rainCount; i++) {
    const h1 = Math.sin(i * 12.9898) * 43758.5453;
    const h2 = Math.sin(i * 78.233) * 43758.5453;
    const h3 = Math.sin(i * 39.425) * 43758.5453;
    const h4 = Math.sin(i * 93.117) * 43758.5453;
    rainSeeds[i * 4] = ((h1 - Math.floor(h1)) - 0.5) * 66;
    rainSeeds[i * 4 + 1] = (h2 - Math.floor(h2)) * 28;
    rainSeeds[i * 4 + 2] = ((h3 - Math.floor(h3)) - 0.5) * 66;
    rainSeeds[i * 4 + 3] = 0.78 + (h4 - Math.floor(h4)) * 0.52;
  }
  dropGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(rainSeeds, 4));

  const rainMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0.25 },
      uFlash: { value: 0 },
    },
    vertexShader: `
      attribute vec4 aSeed;
      uniform float uTime;
      varying float vHeightFade;
      void main() {
        vec3 p = position;
        // Slant blood rain with wind
        p.x += position.y * 0.14;
        p.z += position.y * 0.06;

        float fall = mod(aSeed.y - uTime * 19.5 * aSeed.w, 28.0);
        vec3 worldOffset = vec3(aSeed.x + sin(uTime * 0.35 + aSeed.z * 0.1) * 0.8, fall, aSeed.z);
        vHeightFade = smoothstep(0.0, 2.5, fall) * (1.0 - smoothstep(23.0, 28.0, fall));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p + worldOffset, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uIntensity;
      uniform float uFlash;
      varying float vHeightFade;
      void main() {
        float alpha = vHeightFade * (uIntensity + uFlash * 0.35);
        vec3 col = mix(vec3(0.9, 0.05, 0.05), vec3(1.8, 0.24, 0.15), uFlash);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  const rainInst = new THREE.InstancedMesh(dropGeo, rainMat, rainCount);
  const identity = new THREE.Matrix4();
  for (let i = 0; i < rainCount; i++) {
    rainInst.setMatrixAt(i, identity);
  }
  rainInst.instanceMatrix.needsUpdate = true;
  rainInst.frustumCulled = false;
  group.add(rainInst);
  disposables.push(dropGeo, rainMat);

  const triggerLightning = () => {
    lightningFlash = 1.0;
    onThunderCallback?.();
  };

  const applyProceduralHdri = (renderer: THREE.WebGLRenderer, scene: THREE.Scene) => {
    if (!hdriUrl) {
      console.warn(
        '[13] Optional HDRI "hdri/night.hdr" not configured in assets.json — generating procedural nocturnal starfield HDRI.'
      );
    }
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const rawTex = createProceduralNightEquirectTexture();
    const envTarget = pmrem.fromEquirectangular(rawTex);
    if (activeEnvTex) activeEnvTex.dispose();
    activeEnvTex = envTarget.texture;
    scene.environment = activeEnvTex;
    scene.background = rawTex;
    scene.backgroundIntensity = 0.72;
    pmrem.dispose();
  };

  const applyCustomHdri = async (
    urlOrFile: string | File,
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene
  ) => {
    const loader = new RGBELoader();
    let blobUrl: string | null = null;
    try {
      const targetUrl =
        typeof urlOrFile === 'string' ? urlOrFile : (blobUrl = URL.createObjectURL(urlOrFile));
      const hdrTex = await new Promise<THREE.DataTexture>((resolve, reject) => {
        loader.load(targetUrl, resolve, undefined, reject);
      });
      hdrTex.mapping = THREE.EquirectangularReflectionMapping;
      const pmrem = new THREE.PMREMGenerator(renderer);
      pmrem.compileEquirectangularShader();
      const env = pmrem.fromEquirectangular(hdrTex).texture;
      if (activeEnvTex) activeEnvTex.dispose();
      activeEnvTex = env;
      scene.environment = env;
      scene.background = hdrTex;
      scene.backgroundIntensity = 0.55;
      pmrem.dispose();
    } catch (err) {
      console.warn('[13] Failed to load custom HDRI; keeping procedural night sky.', err);
      applyProceduralHdri(renderer, scene);
    } finally {
      if (blobUrl) URL.revokeObjectURL(blobUrl);
    }
  };

  return {
    group,
    starGroup,
    lightningLight,
    triggerLightning,
    applyProceduralHdri,
    applyCustomHdri,
    update(
      elapsed: number,
      delta: number,
      audioLevel = 0,
      audioBass = 0,
      ritualMix = 0
    ) {
      lightningTimer -= delta;
      if (lightningTimer <= 0) {
        triggerLightning();
        lightningTimer = 10 + Math.random() * 7;
      }
      if (lightningFlash > 0.001) {
        lightningFlash = Math.max(0, lightningFlash - delta * 2.5);
      }
      const doublePulse =
        lightningFlash > 0.05
          ? lightningFlash * (0.55 + 0.45 * Math.sin(elapsed * 48))
          : 0;

      lightningLight.intensity = doublePulse * 6.8;
      skyCloudMat.uniforms.uTime.value = elapsed;
      skyCloudMat.uniforms.uFlash.value = doublePulse;
      rayMat.uniforms.uTime.value = elapsed;
      rayMat.uniforms.uFlash.value = doublePulse;
      rayMat.uniforms.uAudio.value = audioLevel + ritualMix * 0.35;
      mistMat.uniforms.uTime.value = elapsed;

      rainMat.uniforms.uTime.value = elapsed;
      rainMat.uniforms.uFlash.value = doublePulse;
      rainMat.uniforms.uIntensity.value =
        0.16 + ritualMix * 0.34 + audioLevel * 0.36;

      // Multi-layered counter-rotation + Quran voice-reactive pulse on the celestial Star of David
      starGroup.rotation.z = Math.sin(elapsed * 0.14) * 0.07;
      runeRingMesh.rotation.z = elapsed * (0.09 + ritualMix * 0.14);
      arcaneGroup.rotation.z = -elapsed * (0.065 + ritualMix * 0.11);
      innerHexGroup.rotation.z = -elapsed * (0.13 + ritualMix * 0.18);
      const pulse =
        1 +
        Math.sin(elapsed * 1.45) * 0.03 +
        doublePulse * 0.06 +
        audioBass * 0.075 +
        ritualMix * 0.025;
      starGroup.scale.setScalar(pulse);

      const coreBoost = 2.9 + ritualMix * 0.9 + audioLevel * 2.6 + doublePulse * 1.5;
      sigilCoreMat.color.setRGB(1.0 * coreBoost, 0.105 * coreBoost, 0.078 * coreBoost);
      const hotBoost = 2.4 + ritualMix * 0.8 + audioBass * 2.2 + doublePulse * 1.3;
      sigilHotMat.color.setRGB(1.0 * hotBoost, 0.33 * hotBoost, 0.13 * hotBoost);

      // Eerie moving All-Seeing Crimson Eye inside the celestial Star of David
      const saccadePhase = Math.floor(elapsed * 0.95);
      const saccadeX = Math.sin(saccadePhase * 12.7) * 0.34;
      const saccadeY = Math.cos(saccadePhase * 7.3) * 0.22 - 0.12;
      const targetEyeY = saccadeX + Math.sin(elapsed * 0.6) * 0.14;
      const targetEyeX = -saccadeY + Math.cos(elapsed * 0.48) * 0.09;
      skyEyePivot.rotation.y += (targetEyeY - skyEyePivot.rotation.y) * Math.min(1, delta * 5.5);
      skyEyePivot.rotation.x += (targetEyeX - skyEyePivot.rotation.x) * Math.min(1, delta * 5.5);

      // Blink periodically every ~5.2s + dilate iris/pupil with Quran audio
      const blinkCycle = elapsed % 5.2;
      const blinkVal =
        blinkCycle > 4.94 ? Math.abs(Math.sin(((blinkCycle - 4.94) / 0.26) * Math.PI)) : 0;
      skyEyeLids.scale.y = Math.max(0.06, 1.0 - blinkVal * 0.94);

      const pupilScaleX = 0.85 + audioLevel * 0.95 + doublePulse * 0.5;
      skyPupil.scale.set(pupilScaleX, 1.0 + audioBass * 0.15, 1.0);
      const irisBoost = 2.2 + ritualMix * 0.9 + audioLevel * 2.5 + doublePulse * 1.4;
      skyIrisMat.color.setRGB(1.0 * irisBoost, 0.11 * irisBoost, 0.07 * irisBoost);

      sigilHaloMat.opacity = Math.min(
        0.85,
        0.28 + Math.sin(elapsed * 1.45) * 0.08 + doublePulse * 0.28 + audioLevel * 0.32
      );

      emberMat.size = 0.26 + audioLevel * 0.18 + ritualMix * 0.06;
      const emberSpeedMult = 1 + ritualMix * 0.75 + audioLevel * 1.35;

      const arr = emberGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < emberCount; i++) {
        let x = arr.getX(i);
        let y = arr.getY(i);
        let z = arr.getZ(i);
        const s = emberSeeds[i];

        y += (0.017 + (i % 5) * 0.0035) * emberSpeedMult;
        x += Math.sin(elapsed * 0.65 + s) * 0.014;
        z += Math.cos(elapsed * 0.55 + s) * 0.011;

        if (y > 18.8) {
          y = 0.1;
          x = ((Math.sin(i * 19.3 + elapsed) + 1) * 0.5 - 0.5) * 50;
          z = ((Math.cos(i * 23.7 + elapsed) + 1) * 0.5 - 0.5) * 50;
        }
        arr.setXYZ(i, x, y, z);
      }
      arr.needsUpdate = true;
    },
    dispose() {
      if (activeEnvTex) activeEnvTex.dispose();
      disposables.forEach((d) => d.dispose());
    },
  };
}
