import * as THREE from 'three';
import {
  animateEyePivots,
  cloneRiggedInstance,
  collectEyePivots,
  type LoadedAsset,
} from './models';
import type { PerchAnchor } from './tree';

export interface FlockSystem {
  group: THREE.Group;
  rebuild: (asset: LoadedAsset) => void;
  update: (delta: number, elapsed: number, ritualMix?: number, audioLevel?: number) => void;
  dispose: () => void;
}

interface CirclingCrow {
  obj: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  radius: number;
  speed: number;
  phase: number;
  baseY: number;
  bobAmp: number;
  clockwise: number;
  skyOrbitRadius: number;
  skyOrbitY: number;
  prevPos: THREE.Vector3;
  eyePivots: THREE.Group[];
  idx: number;
}

interface PerchedCrow {
  obj: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  baseYaw: number;
  phase: number;
  eyePivots: THREE.Group[];
}

const SKY_STAR_CENTER = new THREE.Vector3(0, 29, -25);

function pickClip(
  clips: THREE.AnimationClip[],
  preferredNames: string[]
): THREE.AnimationClip | null {
  for (const name of preferredNames) {
    const found = clips.find((c) => c.name.toLowerCase().includes(name));
    if (found) return found;
  }
  return clips[0] ?? null;
}

export function createCrowFlock(
  initialAsset: LoadedAsset,
  perchPoints: PerchAnchor[],
  treeCenter = new THREE.Vector3(-2.2, 0, -1.5)
): FlockSystem {
  const group = new THREE.Group();
  let circling: CirclingCrow[] = [];
  let perched: PerchedCrow[] = [];

  const clearExisting = () => {
    circling.forEach((c) => c.mixer.stopAllAction());
    perched.forEach((p) => p.mixer.stopAllAction());
    circling = [];
    perched = [];
    while (group.children.length > 0) {
      group.remove(group.children[0]);
    }
  };

  const build = (asset: LoadedAsset) => {
    clearExisting();
    const scaleNorm = asset.isProcedural ? 1.15 : 0.65;

    // 13 circling crows
    for (let i = 0; i < 13; i++) {
      const obj = cloneRiggedInstance(asset, 'crow');
      obj.scale.setScalar(scaleNorm * (0.9 + (i % 4) * 0.08));
      group.add(obj);

      const mixer = new THREE.AnimationMixer(obj);
      const flyClip = pickClip(asset.animations, ['fly', 'flap', 'glide']);
      if (flyClip) {
        const action = mixer.clipAction(flyClip);
        action.time = (i * 0.17) % Math.max(flyClip.duration, 0.1);
        action.timeScale = 0.85 + (i % 5) * 0.09;
        action.play();
      }

      const radius = 6.5 + (i % 5) * 2.6;
      const phase = (i / 13) * Math.PI * 2;
      const baseY = 6.8 + (i % 6) * 1.45;
      const initPos = new THREE.Vector3(
        treeCenter.x + Math.cos(phase) * radius,
        baseY,
        treeCenter.z + Math.sin(phase) * radius
      );
      obj.position.copy(initPos);

      circling.push({
        obj,
        mixer,
        radius,
        speed: (0.28 + (i % 4) * 0.07) * (i % 2 === 0 ? 1 : -1),
        phase,
        baseY,
        bobAmp: 0.45 + (i % 3) * 0.25,
        clockwise: i % 2 === 0 ? 1 : -1,
        skyOrbitRadius: 9.2 + (i % 5) * 2.0,
        skyOrbitY: SKY_STAR_CENTER.y - 2.2 + (i % 5) * 1.65,
        prevPos: initPos.clone(),
        eyePivots: collectEyePivots(obj),
        idx: i,
      });
    }

    // Roosting crows perched on the dead tree branches
    const roostCount = Math.min(9, perchPoints.length);
    for (let i = 0; i < roostCount; i++) {
      const anchor = perchPoints[Math.floor((i / roostCount) * perchPoints.length)];
      const obj = cloneRiggedInstance(asset, 'crow');
      obj.scale.setScalar(scaleNorm * (0.92 + (i % 3) * 0.06));
      obj.position.copy(anchor.position);
      const yaw = Math.atan2(anchor.direction.x, anchor.direction.z) + (i % 2 === 0 ? 0.5 : -0.6);
      obj.rotation.y = yaw;
      group.add(obj);

      const mixer = new THREE.AnimationMixer(obj);
      const prefs = i % 3 === 0 ? ['peck', 'idle'] : i % 3 === 1 ? ['idle', 'stand'] : ['stand', 'idle'];
      const clip = pickClip(asset.animations, prefs);
      if (clip) {
        const action = mixer.clipAction(clip);
        action.time = (i * 0.43) % Math.max(clip.duration, 0.1);
        action.timeScale = 0.75 + (i % 4) * 0.12;
        action.play();
      }

      perched.push({
        obj,
        mixer,
        baseYaw: yaw,
        phase: i * 1.1,
        eyePivots: collectEyePivots(obj),
      });
    }
  };

  build(initialAsset);

  const _target = new THREE.Vector3();

  return {
    group,
    rebuild: build,
    update(delta: number, elapsed: number, ritualMix = 0, audioLevel = 0) {
      const speedBoost = 1 + ritualMix * 0.72 + audioLevel * 0.35;

      for (const c of circling) {
        c.mixer.update(delta * (1 + ritualMix * 0.3 + audioLevel * 0.25));
        c.phase += delta * c.speed * speedBoost;

        const r = THREE.MathUtils.lerp(c.radius, c.skyOrbitRadius, ritualMix);
        const cx = THREE.MathUtils.lerp(treeCenter.x, SKY_STAR_CENTER.x, ritualMix);
        const cz = THREE.MathUtils.lerp(treeCenter.z, SKY_STAR_CENTER.z, ritualMix);
        const baseAlt = THREE.MathUtils.lerp(c.baseY, c.skyOrbitY, ritualMix);
        const spiralTilt = Math.sin(c.phase) * 3.4 * ritualMix;

        const tx = cx + Math.cos(c.phase) * r;
        const tz = cz + Math.sin(c.phase) * r;
        const ty = baseAlt + spiralTilt + Math.sin(elapsed * 1.45 + c.phase) * (c.bobAmp + ritualMix * 0.6);

        _target.set(tx, ty, tz);
        c.obj.position.lerp(_target, 1 - Math.exp(-delta * 3.8));

        const dx = c.obj.position.x - c.prevPos.x;
        const dy = c.obj.position.y - c.prevPos.y;
        const dz = c.obj.position.z - c.prevPos.z;
        if (dx * dx + dz * dz > 1e-6) {
          c.obj.rotation.y = Math.atan2(dx, dz);
          c.obj.rotation.x = -THREE.MathUtils.clamp(dy * 2.4, -0.5, 0.5);
          c.obj.rotation.z = -c.clockwise * (0.24 + ritualMix * 0.14);
        }
        c.prevPos.copy(c.obj.position);
        animateEyePivots(c.eyePivots, elapsed, c.idx * 0.9, ritualMix, audioLevel);
      }

      for (const p of perched) {
        p.mixer.update(delta);
        // Perched crows tilt heads upward toward the sky Star during recitation
        p.obj.rotation.y = p.baseYaw + Math.sin(elapsed * (0.55 + audioLevel * 0.4) + p.phase) * 0.18;
        p.obj.rotation.x = -0.32 * ritualMix - audioLevel * 0.14;
        animateEyePivots(p.eyePivots, elapsed, p.phase, ritualMix, audioLevel);
      }
    },
    dispose() {
      clearExisting();
    },
  };
}
