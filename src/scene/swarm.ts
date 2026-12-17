import * as THREE from 'three';
import {
  animateEyePivots,
  cloneRiggedInstance,
  collectEyePivots,
  type LoadedAsset,
} from './models';

export interface SwarmSystem {
  group: THREE.Group;
  rebuild: (asset: LoadedAsset) => void;
  update: (delta: number, elapsed: number, ritualMix?: number, audioLevel?: number) => void;
  dispose: () => void;
}

interface BatActor {
  obj: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  radius: number;
  altitude: number;
  speed: number;
  phase: number;
  figureEight: boolean;
  skyOrbitRadius: number;
  skyOrbitAlt: number;
  prevPos: THREE.Vector3;
  eyePivots: THREE.Group[];
  idx: number;
}

const SKY_STAR_CENTER = new THREE.Vector3(0, 29, -25);

export function createBatSwarm(initialAsset: LoadedAsset): SwarmSystem {
  const group = new THREE.Group();
  let bats: BatActor[] = [];

  const clearExisting = () => {
    bats.forEach((b) => b.mixer.stopAllAction());
    bats = [];
    while (group.children.length > 0) {
      group.remove(group.children[0]);
    }
  };

  const build = (asset: LoadedAsset) => {
    clearExisting();
    const scaleNorm = asset.isProcedural ? 1.15 : 0.7;

    for (let i = 0; i < 18; i++) {
      const obj = cloneRiggedInstance(asset, 'bat');
      obj.scale.setScalar(scaleNorm * (0.8 + (i % 4) * 0.14));
      group.add(obj);

      const mixer = new THREE.AnimationMixer(obj);
      const flyClip =
        asset.animations.find((c) => c.name.toLowerCase().includes('fly')) ??
        asset.animations[0];
      if (flyClip) {
        const action = mixer.clipAction(flyClip);
        action.time = (i * 0.11) % Math.max(flyClip.duration, 0.1);
        action.timeScale = 0.9 + (i % 5) * 0.08;
        action.play();
      }

      const radius = 15 + (i % 6) * 3.2;
      const altitude = 9.5 + (i % 7) * 1.9;
      const phase = (i / 18) * Math.PI * 2;
      const initPos = new THREE.Vector3(Math.cos(phase) * radius, altitude, Math.sin(phase) * radius - 3);
      obj.position.copy(initPos);

      bats.push({
        obj,
        mixer,
        radius,
        altitude,
        speed: (0.34 + (i % 5) * 0.06) * (i % 2 === 0 ? 1 : -1),
        phase,
        figureEight: i % 3 === 0,
        skyOrbitRadius: 10.5 + (i % 5) * 1.85,
        skyOrbitAlt: SKY_STAR_CENTER.y - 3.0 + (i % 6) * 1.5,
        prevPos: initPos.clone(),
        eyePivots: collectEyePivots(obj),
        idx: i,
      });
    }
  };

  build(initialAsset);

  const _target = new THREE.Vector3();

  return {
    group,
    rebuild: build,
    update(delta: number, elapsed: number, ritualMix = 0, audioLevel = 0) {
      const speedMult = 1 + ritualMix * 0.85 + audioLevel * 0.45;

      for (const b of bats) {
        b.mixer.update(delta * (1 + ritualMix * 0.35 + audioLevel * 0.3));
        b.phase += delta * b.speed * speedMult;
        const t = b.phase;

        // Normal farm flight path
        let normX: number;
        let normZ: number;
        if (b.figureEight) {
          normX = Math.sin(t) * b.radius;
          normZ = Math.sin(t * 2) * (b.radius * 0.52) - 4;
        } else {
          normX = Math.cos(t) * b.radius;
          normZ = Math.sin(t) * b.radius - 3;
        }
        const normY = b.altitude + Math.sin(elapsed * 2.1 + b.phase) * 1.15;

        // Tight ritual vortex orbit around the celestial Star of David
        const skyX = SKY_STAR_CENTER.x + Math.cos(t) * b.skyOrbitRadius;
        const skyZ = SKY_STAR_CENTER.z + Math.sin(t) * b.skyOrbitRadius;
        const skyY =
          b.skyOrbitAlt +
          Math.sin(t * 1.5) * 4.2 +
          Math.cos(elapsed * 2.6 + b.phase) * (0.9 + audioLevel * 0.8);

        _target.set(
          THREE.MathUtils.lerp(normX, skyX, ritualMix),
          THREE.MathUtils.lerp(normY, skyY, ritualMix),
          THREE.MathUtils.lerp(normZ, skyZ, ritualMix)
        );

        b.obj.position.lerp(_target, 1 - Math.exp(-delta * 4.0));

        const dx = b.obj.position.x - b.prevPos.x;
        const dy = b.obj.position.y - b.prevPos.y;
        const dz = b.obj.position.z - b.prevPos.z;
        if (dx * dx + dz * dz > 1e-6) {
          b.obj.rotation.y = Math.atan2(dx, dz);
          b.obj.rotation.x = -THREE.MathUtils.clamp(dy * 2.4, -0.5, 0.5);
          b.obj.rotation.z = Math.sin(t) * (0.25 + ritualMix * 0.2);
        }
        b.prevPos.copy(b.obj.position);
        animateEyePivots(b.eyePivots, elapsed, b.idx * 0.75, ritualMix, audioLevel);
      }
    },
    dispose() {
      clearExisting();
    },
  };
}
