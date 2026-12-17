import * as THREE from 'three';

function hash2D(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

export interface MaterialTextureSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap?: THREE.CanvasTexture;
}

export function createSoilTextureSet(anisotropy: number): MaterialTextureSet {
  const size = 512;
  const [albedoCanvas, aCtx] = makeCanvas(size);
  const [bumpCanvas, bCtx] = makeCanvas(size);

  // Dark dry earth base
  aCtx.fillStyle = '#1b1412';
  aCtx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Organic soil grain & ash patches
  for (let i = 0; i < 4200; i++) {
    const x = hash2D(i, 1) * size;
    const y = hash2D(i, 2) * size;
    const r = 1 + hash2D(i, 3) * 6;
    const isAsh = hash2D(i, 4) > 0.72;
    aCtx.fillStyle = isAsh
      ? `rgba(38, 34, 34, ${0.12 + hash2D(i, 5) * 0.16})`
      : `rgba(18, 11, 9, ${0.18 + hash2D(i, 5) * 0.25})`;
    aCtx.beginPath();
    aCtx.arc(x, y, r, 0, Math.PI * 2);
    aCtx.fill();

    const g = Math.floor(110 + hash2D(i, 6) * 55);
    bCtx.fillStyle = `rgba(${g},${g},${g},0.25)`;
    bCtx.beginPath();
    bCtx.arc(x, y, r * 0.8, 0, Math.PI * 2);
    bCtx.fill();
  }

  // Cracked mud / dry earth fissures
  aCtx.strokeStyle = 'rgba(7, 4, 4, 0.78)';
  bCtx.strokeStyle = 'rgba(20, 20, 20, 0.85)';
  for (let c = 0; c < 85; c++) {
    let cx = hash2D(c, 10) * size;
    let cy = hash2D(c, 11) * size;
    let angle = hash2D(c, 12) * Math.PI * 2;
    const steps = 6 + Math.floor(hash2D(c, 13) * 9);
    aCtx.lineWidth = 0.8 + hash2D(c, 14) * 1.8;
    bCtx.lineWidth = aCtx.lineWidth * 1.3;
    aCtx.beginPath();
    bCtx.beginPath();
    aCtx.moveTo(cx, cy);
    bCtx.moveTo(cx, cy);
    for (let s = 0; s < steps; s++) {
      angle += (hash2D(c * 13 + s, 15) - 0.5) * 1.3;
      const len = 8 + hash2D(c * 13 + s, 16) * 16;
      cx += Math.cos(angle) * len;
      cy += Math.sin(angle) * len;
      aCtx.lineTo(cx, cy);
      bCtx.lineTo(cx, cy);
    }
    aCtx.stroke();
    bCtx.stroke();
  }

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(18, 18);
  map.anisotropy = anisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(18, 18);
  bumpMap.anisotropy = anisotropy;

  return { map, bumpMap };
}

export function createWoodTextureSet(anisotropy: number, repeatX = 2, repeatY = 2): MaterialTextureSet {
  const size = 512;
  const [aCanvas, aCtx] = makeCanvas(size);
  const [bCanvas, bCtx] = makeCanvas(size);

  aCtx.fillStyle = '#241813';
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#909090';
  bCtx.fillRect(0, 0, size, size);

  const planks = 6;
  const plankW = size / planks;
  for (let p = 0; p < planks; p++) {
    const px = p * plankW;
    const tone = Math.floor(24 + hash2D(p, 21) * 18);
    aCtx.fillStyle = `rgb(${tone + 10}, ${tone + 2}, ${tone - 3})`;
    aCtx.fillRect(px + 2, 0, plankW - 4, size);

    // Wood grain streaks
    for (let g = 0; g < 45; g++) {
      const gx = px + 3 + hash2D(p * 100 + g, 22) * (plankW - 6);
      const alpha = 0.08 + hash2D(p * 100 + g, 23) * 0.2;
      aCtx.fillStyle = hash2D(p * 100 + g, 24) > 0.5
        ? `rgba(8, 5, 4, ${alpha})`
        : `rgba(56, 39, 29, ${alpha * 0.8})`;
      aCtx.fillRect(gx, 0, 1 + hash2D(g, 25) * 2.5, size);

      const bv = Math.floor(100 + hash2D(p * 100 + g, 26) * 60);
      bCtx.fillStyle = `rgba(${bv},${bv},${bv},0.3)`;
      bCtx.fillRect(gx, 0, 1.5, size);
    }

    // Plank seam
    aCtx.fillStyle = '#070404';
    aCtx.fillRect(px, 0, 3, size);
    bCtx.fillStyle = '#141414';
    bCtx.fillRect(px, 0, 4, size);
  }

  // Rot / damp grime near bottom
  const rotGrad = aCtx.createLinearGradient(0, size * 0.55, 0, size);
  rotGrad.addColorStop(0, 'rgba(10, 6, 6, 0)');
  rotGrad.addColorStop(1, 'rgba(8, 5, 5, 0.72)');
  aCtx.fillStyle = rotGrad;
  aCtx.fillRect(0, 0, size, size);

  const map = new THREE.CanvasTexture(aCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(repeatX, repeatY);
  map.anisotropy = anisotropy;

  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(repeatX, repeatY);
  bumpMap.anisotropy = anisotropy;

  return { map, bumpMap };
}

export function createBarkTextureSet(anisotropy: number): MaterialTextureSet {
  const size = 512;
  const [aCanvas, aCtx] = makeCanvas(size);
  const [bCanvas, bCtx] = makeCanvas(size);

  aCtx.fillStyle = '#161110';
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#7c7c7c';
  bCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 240; i++) {
    const x = hash2D(i, 41) * size;
    const y = hash2D(i, 42) * size;
    const h = 30 + hash2D(i, 43) * 140;
    const w = 2 + hash2D(i, 44) * 7;
    const dark = hash2D(i, 45) > 0.35;
    aCtx.fillStyle = dark ? 'rgba(6, 4, 4, 0.65)' : 'rgba(46, 36, 34, 0.35)';
    aCtx.fillRect(x, y, w, h);

    bCtx.fillStyle = dark ? 'rgba(25, 25, 25, 0.7)' : 'rgba(205, 205, 205, 0.45)';
    bCtx.fillRect(x, y, w, h);
  }

  const map = new THREE.CanvasTexture(aCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 5);
  map.anisotropy = anisotropy;

  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(2, 5);
  bumpMap.anisotropy = anisotropy;

  return { map, bumpMap };
}

export function createStrawTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  ctx.fillStyle = '#332818';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 1400; i++) {
    const x = hash2D(i, 61) * size;
    const y = hash2D(i, 62) * size;
    const ang = hash2D(i, 63) * Math.PI;
    const len = 8 + hash2D(i, 64) * 20;
    ctx.strokeStyle =
      hash2D(i, 65) > 0.5 ? 'rgba(84, 65, 36, 0.55)' : 'rgba(24, 18, 12, 0.65)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.anisotropy = anisotropy;
  return tex;
}

export function createSoftParticleTexture(): THREE.CanvasTexture {
  const size = 128;
  const [canvas, ctx] = makeCanvas(size);
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.35, 'rgba(255, 220, 210, 0.55)');
  grad.addColorStop(1, 'rgba(255, 180, 180, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
