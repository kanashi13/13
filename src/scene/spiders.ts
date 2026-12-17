import * as THREE from 'three';
import { groundHeightAt } from './ground';
import {
  animateEyePivots,
  cloneRiggedInstance,
  collectEyePivots,
  type LoadedAsset,
} from './models';

export interface SpiderSystem {
  group: THREE.Group;
  rebuild: (asset: LoadedAsset) => void;
  update: (delta: number, elapsed: number) => void;
  dispose: () => void;
}

interface CrawlingSpider {
  obj: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  originX: number;
  originZ: number;
  radius: number;
  speed: number;
  phase: number;
  prevX: number;
  prevZ: number;
  eyePivots: THREE.Group[];
}

interface HangingSpider {
  pivot: THREE.Group;
  obj: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  threadLine: THREE.Line;
  dropLen: number;
  phase: number;
  eyePivots: THREE.Group[];
}

export function createSpiders(
  initialAsset: LoadedAsset,
  hangPoints: THREE.Vector3[]
): SpiderSystem {
  const group = new THREE.Group();
  let crawlers: CrawlingSpider[] = [];
  let hangers: HangingSpider[] = [];
  const silkMat = new THREE.LineBasicMaterial({
    color: '#6b4d50',
    transparent: true,
    opacity: 0.45,
  });

  const clearExisting = () => {
    crawlers.forEach((c) => c.mixer.stopAllAction());
    hangers.forEach((h) => {
      h.mixer.stopAllAction();
      h.threadLine.geometry.dispose();
    });
    crawlers = [];
    hangers = [];
    while (group.children.length > 0) {
      group.remove(group.children[0]);
    }
  };

  const groundAnchors: [number, number, number][] = [
    [-2.5, -0.5, 1.8],
    [1.8, 2.2, 2.1],
    [4.6, 3.6, 1.6],
    [-4.8, 1.2, 2.4],
    [8.2, -9.8, 2.0],
    [-0.4, -3.6, 1.9],
    [3.1, -1.8, 2.2],
  ];

  const build = (asset: LoadedAsset) => {
    clearExisting();
    const scaleNorm = asset.isProcedural ? 1.15 : 0.45;

    // Ground crawling spiders
    groundAnchors.forEach(([ox, oz, rad], idx) => {
      const obj = cloneRiggedInstance(asset, 'spider');
      obj.scale.setScalar(scaleNorm * (0.85 + (idx % 3) * 0.16));
      group.add(obj);

      const mixer = new THREE.AnimationMixer(obj);
      const walkClip =
        asset.animations.find((c) => c.name.toLowerCase().includes('walk')) ??
        asset.animations[0];
      if (walkClip) {
        const action = mixer.clipAction(walkClip);
        action.time = idx * 0.13;
        action.timeScale = 1.1 + (idx % 3) * 0.25;
        action.play();
      }

      crawlers.push({
        obj,
        mixer,
        originX: ox,
        originZ: oz,
        radius: rad,
        speed: 0.55 + (idx % 4) * 0.16,
        phase: idx * 1.3,
        prevX: ox,
        prevZ: oz,
        eyePivots: collectEyePivots(obj),
      });
    });

    // Hanging spiders dangling from dead tree branches on swaying silk threads
    const hangCount = Math.min(7, hangPoints.length);
    for (let i = 0; i < hangCount; i++) {
      const anchor = hangPoints[Math.floor((i / hangCount) * hangPoints.length)];
      const pivot = new THREE.Group();
      pivot.position.copy(anchor);
      group.add(pivot);

      const dropLen = 1.1 + (i % 4) * 0.55;
      const lineGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0, -dropLen, 0),
      ]);
      const threadLine = new THREE.Line(lineGeo, silkMat);
      pivot.add(threadLine);

      const obj = cloneRiggedInstance(asset, 'spider');
      obj.scale.setScalar(scaleNorm * 0.92);
      obj.position.set(0, -dropLen, 0);
      obj.rotation.x = Math.PI / 2; // facing downward along thread
      pivot.add(obj);

      const mixer = new THREE.AnimationMixer(obj);
      const idleClip =
        asset.animations.find((c) => c.name.toLowerCase().includes('idle')) ??
        asset.animations[0];
      if (idleClip) {
        const action = mixer.clipAction(idleClip);
        action.time = i * 0.2;
        action.play();
      }

      hangers.push({
        pivot,
        obj,
        mixer,
        threadLine,
        dropLen,
        phase: i * 1.4,
        eyePivots: collectEyePivots(obj),
      });
    }
  };

  build(initialAsset);

  return {
    group,
    rebuild: build,
    update(delta: number, elapsed: number) {
      for (const c of crawlers) {
        c.mixer.update(delta);
        const t = c.phase + elapsed * c.speed;
        const x = c.originX + Math.cos(t) * c.radius;
        const z = c.originZ + Math.sin(t * 1.3) * c.radius;
        const y = groundHeightAt(x, z) + 0.02;

        const dx = x - c.prevX;
        const dz = z - c.prevZ;
        if (dx * dx + dz * dz > 1e-7) {
          c.obj.rotation.y = Math.atan2(dx, dz);
        }
        c.obj.position.set(x, y, z);
        c.prevX = x;
        c.prevZ = z;
        animateEyePivots(c.eyePivots, elapsed, c.phase);
      }

      for (const h of hangers) {
        h.mixer.update(delta);
        h.pivot.rotation.z = Math.sin(elapsed * 1.2 + h.phase) * 0.09;
        h.pivot.rotation.x = Math.cos(elapsed * 0.9 + h.phase) * 0.06;
        const bob = Math.sin(elapsed * 0.8 + h.phase) * 0.22;
        const curLen = h.dropLen + bob;
        h.obj.position.y = -curLen;
        h.obj.rotation.y = elapsed * 0.35 + h.phase;

        const posAttr = h.threadLine.geometry.attributes.position as THREE.BufferAttribute;
        posAttr.setY(1, -curLen);
        posAttr.needsUpdate = true;
        animateEyePivots(h.eyePivots, elapsed, h.phase);
      }
    },
    dispose() {
      clearExisting();
      silkMat.dispose();
    },
  };
}
