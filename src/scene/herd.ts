import * as THREE from 'three';
import { groundHeightAt } from './ground';
import {
  animateEyePivots,
  cloneRiggedInstance,
  collectEyePivots,
  type LoadedAsset,
} from './models';

export interface HerdSystem {
  group: THREE.Group;
  rebuild: (asset: LoadedAsset) => void;
  update: (delta: number, elapsed: number, ritualMix?: number, audioLevel?: number) => void;
  dispose: () => void;
}

interface GoatActor {
  obj: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  walkAction: THREE.AnimationAction | null;
  idleAction: THREE.AnimationAction | null;
  centerX: number;
  centerZ: number;
  radiusX: number;
  radiusZ: number;
  speed: number;
  phase: number;
  isGrazing: boolean;
  isWalking: boolean;
  stateTimer: number;
  curX: number;
  curZ: number;
  ritualX: number;
  ritualZ: number;
  baseScale: number;
  idx: number;
  eyePivots: THREE.Group[];
}

const GROUND_STAR_X = -2.2;
const GROUND_STAR_Z = -1.5;

export function createGoatHerd(initialAsset: LoadedAsset): HerdSystem {
  const group = new THREE.Group();
  let actors: GoatActor[] = [];

  const clearExisting = () => {
    actors.forEach((a) => a.mixer.stopAllAction());
    actors = [];
    while (group.children.length > 0) {
      group.remove(group.children[0]);
    }
  };

  const herdConfigs = [
    { cx: 3.5, cz: 3.2, rx: 4.2, rz: 3.1, speed: 0.16, phase: 0.2 },
    { cx: -6.5, cz: 4.8, rx: 5.0, rz: 3.8, speed: 0.14, phase: 1.7 },
    { cx: 7.2, cz: -3.5, rx: 3.8, rz: 4.4, speed: 0.15, phase: 3.1 },
    { cx: -9.5, cz: -4.2, rx: 4.4, rz: 3.4, speed: 0.13, phase: 4.4 },
    { cx: 1.2, cz: -8.5, rx: 4.6, rz: 2.8, speed: 0.17, phase: 5.3 },
    { cx: 11.0, cz: 4.5, rx: 3.5, rz: 3.5, speed: 0.12, phase: 2.5 },
    { cx: -3.2, cz: 9.2, rx: 5.2, rz: 2.9, speed: 0.15, phase: 0.9 },
  ];

  const setGoatAnimState = (a: GoatActor, walk: boolean) => {
    if (a.isWalking === walk) return;
    a.isWalking = walk;
    if (a.walkAction && a.idleAction && a.walkAction !== a.idleAction) {
      if (walk) {
        a.walkAction.reset().fadeIn(0.35).play();
        a.idleAction.fadeOut(0.35);
      } else {
        a.idleAction.reset().fadeIn(0.4).play();
        a.walkAction.fadeOut(0.4);
      }
    }
  };

  const build = (asset: LoadedAsset) => {
    clearExisting();
    const scaleNorm = asset.isProcedural ? 1.05 : 0.95;

    herdConfigs.forEach((cfg, idx) => {
      const obj = cloneRiggedInstance(asset, 'goat');
      const baseScale = scaleNorm * (0.9 + (idx % 3) * 0.08);
      obj.scale.setScalar(baseScale);
      group.add(obj);

      const mixer = new THREE.AnimationMixer(obj);
      const walkClip =
        asset.animations.find((c) => c.name.toLowerCase().includes('walk')) ??
        asset.animations[1] ??
        asset.animations[0];
      const idleClip =
        asset.animations.find((c) => c.name.toLowerCase().includes('idle')) ??
        asset.animations[0];

      const walkAction = walkClip ? mixer.clipAction(walkClip) : null;
      const idleAction = idleClip ? mixer.clipAction(idleClip) : null;

      const startGrazing = idx % 2 === 0;
      if (startGrazing && idleAction) {
        idleAction.time = idx * 0.7;
        idleAction.play();
      } else if (walkAction) {
        walkAction.time = idx * 0.35;
        walkAction.play();
      }

      const initX = cfg.cx + Math.cos(cfg.phase) * cfg.rx;
      const initZ = cfg.cz + Math.sin(cfg.phase) * cfg.rz;
      obj.position.set(initX, groundHeightAt(initX, initZ), initZ);

      // Evenly spaced ritual circle positions around the ground Star of David
      const ritualAngle = (idx / herdConfigs.length) * Math.PI * 2 + 0.38;
      const ritualRadius = 6.35 + (idx % 2) * 0.45;
      const ritualX = GROUND_STAR_X + Math.cos(ritualAngle) * ritualRadius;
      const ritualZ = GROUND_STAR_Z + Math.sin(ritualAngle) * ritualRadius;

      actors.push({
        obj,
        mixer,
        walkAction,
        idleAction,
        centerX: cfg.cx,
        centerZ: cfg.cz,
        radiusX: cfg.rx,
        radiusZ: cfg.rz,
        speed: cfg.speed,
        phase: cfg.phase,
        isGrazing: startGrazing,
        isWalking: !startGrazing,
        stateTimer: 3 + (idx % 4) * 2.2,
        curX: initX,
        curZ: initZ,
        ritualX,
        ritualZ,
        baseScale,
        idx,
        eyePivots: collectEyePivots(obj),
      });
    });
  };

  build(initialAsset);

  return {
    group,
    rebuild: build,
    update(delta: number, elapsed: number, ritualMix = 0, audioLevel = 0) {
      const gathering = ritualMix > 0.22;

      for (const a of actors) {
        if (gathering) {
          // Steer toward ritual ring slot around the ground Star of David
          const toX = a.ritualX - a.curX;
          const toZ = a.ritualZ - a.curZ;
          const dist = Math.hypot(toX, toZ);

          if (dist > 0.18) {
            setGoatAnimState(a, true);
            if (a.walkAction) {
              a.walkAction.timeScale = 1.35 + audioLevel * 0.45;
            }
            const trotSpeed = 2.4 + ritualMix * 0.85;
            const step = Math.min(dist, trotSpeed * delta);
            const dx = (toX / dist) * step;
            const dz = (toZ / dist) * step;
            a.curX += dx;
            a.curZ += dz;

            const targetYaw = Math.atan2(dx, dz);
            const diff = Math.atan2(
              Math.sin(targetYaw - a.obj.rotation.y),
              Math.cos(targetYaw - a.obj.rotation.y)
            );
            a.obj.rotation.y += diff * Math.min(1, delta * 5.5);
          } else {
            // Arrived at ritual circle: stand motionless and stare inward at the ground Star
            setGoatAnimState(a, false);
            if (a.idleAction) {
              a.idleAction.timeScale = 0.65 + audioLevel * 0.6;
            }
            a.curX += (a.ritualX - a.curX) * Math.min(1, delta * 3);
            a.curZ += (a.ritualZ - a.curZ) * Math.min(1, delta * 3);

            const inwardYaw = Math.atan2(GROUND_STAR_X - a.curX, GROUND_STAR_Z - a.curZ);
            const diff = Math.atan2(
              Math.sin(inwardYaw - a.obj.rotation.y),
              Math.cos(inwardYaw - a.obj.rotation.y)
            );
            a.obj.rotation.y += diff * Math.min(1, delta * 4.2);
          }

          const ny = groundHeightAt(a.curX, a.curZ);
          const ritualLift = dist <= 0.25 ? Math.sin(elapsed * 3.2 + a.idx) * 0.025 * audioLevel : 0;
          a.obj.position.set(a.curX, ny + ritualLift, a.curZ);
        } else {
          // Normal meadow grazing & wandering loop
          a.stateTimer -= delta;
          if (a.stateTimer <= 0) {
            a.isGrazing = !a.isGrazing;
            a.stateTimer = a.isGrazing ? 4.5 + Math.random() * 4.5 : 5.5 + Math.random() * 5.0;
          }

          if (a.walkAction) a.walkAction.timeScale = 1.0;
          if (a.idleAction) a.idleAction.timeScale = 1.0;

          if (!a.isGrazing) {
            setGoatAnimState(a, true);
            a.phase += delta * a.speed;
            const targetX = a.centerX + Math.cos(a.phase) * a.radiusX + Math.sin(a.phase * 2) * 0.65;
            const targetZ = a.centerZ + Math.sin(a.phase) * a.radiusZ;

            const toX = targetX - a.curX;
            const toZ = targetZ - a.curZ;
            const dist = Math.hypot(toX, toZ);
            const maxStep = Math.min(dist, 2.2 * delta);
            const dx = dist > 0.001 ? (toX / dist) * maxStep : 0;
            const dz = dist > 0.001 ? (toZ / dist) * maxStep : 0;

            a.curX += dx;
            a.curZ += dz;

            if (dx * dx + dz * dz > 1e-7) {
              const targetYaw = Math.atan2(dx, dz);
              const diff = Math.atan2(
                Math.sin(targetYaw - a.obj.rotation.y),
                Math.cos(targetYaw - a.obj.rotation.y)
              );
              a.obj.rotation.y += diff * Math.min(1, delta * 4);
            }
          } else {
            setGoatAnimState(a, false);
          }

          a.obj.position.set(a.curX, groundHeightAt(a.curX, a.curZ), a.curZ);
        }

        a.mixer.update(delta);
        animateEyePivots(a.eyePivots, elapsed, a.idx * 1.37, ritualMix, audioLevel);
      }
    },
    dispose() {
      clearExisting();
    },
  };
}
