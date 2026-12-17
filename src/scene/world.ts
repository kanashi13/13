import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createGround, groundHeightAt } from './ground';
import { createDeadTree } from './tree';
import { createFarmProps } from './barn';
import { createSkyAndParticles } from './sky';
import {
  fetchManifest,
  loadSpeciesAsset,
  parseGlbFromFile,
  updateDemonicTraitsPulse,
  type SpeciesType,
} from './models';
import { createCrowFlock } from './flock';
import { createGoatHerd } from './herd';
import { createBatSwarm } from './swarm';
import { createSpiders } from './spiders';
import { createPostProcessing, detectSoftwareWebGL, type PostFXPipeline } from './postfx';
import { IDLE_QURAN_METRICS, type QuranAudioMetrics } from '../audio/audioEngine';

export type CameraPresetId = 'farm' | 'ritual' | 'tree' | 'herd' | 'barn' | 'sigil';

interface CameraPreset {
  position: THREE.Vector3;
  target: THREE.Vector3;
}

const CAMERA_PRESETS: Record<CameraPresetId, CameraPreset> = {
  farm: {
    position: new THREE.Vector3(0.5, 5.2, 22.5),
    target: new THREE.Vector3(0.6, 4.4, -7.0),
  },
  ritual: {
    position: new THREE.Vector3(4.2, 5.8, 7.6),
    target: new THREE.Vector3(-2.2, 0.4, -1.5),
  },
  tree: {
    position: new THREE.Vector3(5.8, 3.2, 5.6),
    target: new THREE.Vector3(-2.2, 3.6, -1.5),
  },
  herd: {
    position: new THREE.Vector3(-11.0, 2.3, 12.2),
    target: new THREE.Vector3(2.2, 1.2, 1.5),
  },
  barn: {
    position: new THREE.Vector3(4.5, 2.8, -5.2),
    target: new THREE.Vector3(13.5, 3.1, -17.5),
  },
  sigil: {
    position: new THREE.Vector3(-1.5, 1.8, 13.0),
    target: new THREE.Vector3(0, 24.5, -22.0),
  },
};

export interface WorldController {
  setCameraPreset: (id: CameraPresetId) => void;
  setAutoDrift: (enabled: boolean) => void;
  setAutoRitualZoom: (enabled: boolean) => void;
  setAudioTelemetryProvider: (provider: (delta: number) => QuranAudioMetrics) => void;
  triggerLightningOmen: () => void;
  loadCustomModel: (species: SpeciesType, file: File) => Promise<void>;
  loadCustomHdri: (file: File) => Promise<void>;
  dispose: () => void;
}

export async function initCursedWorld(
  container: HTMLElement,
  onContextLostChange?: (lost: boolean) => void,
  onThunder?: () => void
): Promise<{
  controller: WorldController;
  surahUrls: { qariAh: string | null; jinn: string | null; nas: string | null };
}> {
  const isSoftwareGl = detectSoftwareWebGL();
  const width = container.clientWidth || window.innerWidth;
  const height = container.clientHeight || window.innerHeight;

  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl,
    powerPreference: 'high-performance',
  });
  renderer.setSize(width, height);
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);

  const handleContextLost = (e: Event) => {
    e.preventDefault();
    onContextLostChange?.(true);
  };
  const handleContextRestored = () => {
    onContextLostChange?.(false);
  };
  renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
  renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#060103');
  scene.fog = new THREE.FogExp2('#0b0204', 0.017);

  const camera = new THREE.PerspectiveCamera(52, width / height, 0.2, 220);
  camera.position.copy(CAMERA_PRESETS.farm.position);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.copy(CAMERA_PRESETS.farm.target);
  controls.enableDamping = !isSoftwareGl;
  controls.dampingFactor = 0.055;
  controls.minDistance = 4.5;
  controls.maxDistance = 58;
  controls.maxPolarAngle = Math.PI * 0.488;
  controls.update();

  const anisotropy = renderer.capabilities.getMaxAnisotropy();
  const ground = createGround(anisotropy);
  scene.add(ground.group);

  const manifest = await fetchManifest();
  const sky = createSkyAndParticles(manifest.hdri, () => {
    ground.triggerSigilSurge();
    onThunder?.();
  });
  scene.add(sky.group);

  if (manifest.hdri) {
    await sky.applyCustomHdri(manifest.hdri, renderer, scene);
  } else {
    sky.applyProceduralHdri(renderer, scene);
  }

  const hemiLight = new THREE.HemisphereLight('#291322', '#100707', 0.62);
  scene.add(hemiLight);

  const redRimLight = new THREE.DirectionalLight('#e31919', 2.85);
  redRimLight.position.set(0, 28, -24);
  redRimLight.castShadow = !isSoftwareGl;
  redRimLight.shadow.mapSize.set(2048, 2048);
  redRimLight.shadow.camera.near = 2;
  redRimLight.shadow.camera.far = 85;
  const d = 28;
  redRimLight.shadow.camera.left = -d;
  redRimLight.shadow.camera.right = d;
  redRimLight.shadow.camera.top = d;
  redRimLight.shadow.camera.bottom = -d;
  redRimLight.shadow.bias = -0.0005;
  redRimLight.shadow.normalBias = 0.02;
  scene.add(redRimLight);

  const coldKeyLight = new THREE.DirectionalLight('#5c7fc4', 1.25);
  coldKeyLight.position.set(-22, 18, 16);
  scene.add(coldKeyLight);

  const treePulseLight = new THREE.PointLight('#d61111', 6.4, 20, 1.45);
  treePulseLight.position.set(-2.2, groundHeightAt(-2.2, -1.5) + 1.5, -1.5);
  scene.add(treePulseLight);

  const tree = createDeadTree(anisotropy, -2.2, -1.5);
  scene.add(tree.group);

  const farmProps = createFarmProps(anisotropy);
  scene.add(farmProps.group);

  const [crowAsset, goatAsset, batAsset, spiderAsset] = await Promise.all([
    loadSpeciesAsset('crow', manifest.models.crow),
    loadSpeciesAsset('goat', manifest.models.goat),
    loadSpeciesAsset('bat', manifest.models.bat),
    loadSpeciesAsset('spider', manifest.models.spider),
  ]);

  const flock = createCrowFlock(crowAsset, tree.perchPoints, new THREE.Vector3(-2.2, 0, -1.5));
  scene.add(flock.group);

  const herd = createGoatHerd(goatAsset);
  scene.add(herd.group);

  const swarm = createBatSwarm(batAsset);
  scene.add(swarm.group);

  const spiders = createSpiders(spiderAsset, tree.hangPoints);
  scene.add(spiders.group);

  let postfx: PostFXPipeline | null = null;
  if (!isSoftwareGl) {
    postfx = createPostProcessing(renderer, scene, camera, width, height);
    renderer.compile(scene, camera);
  }

  let activeTransition: CameraPreset | null = null;
  let autoDrift = !isSoftwareGl;
  let autoRitualZoom = !isSoftwareGl;
  let userOverrodeRitualZoom = false;
  let audioProvider: ((delta: number) => QuranAudioMetrics) | null = null;

  controls.addEventListener('start', () => {
    activeTransition = null;
    autoDrift = false;
    userOverrodeRitualZoom = true;
  });

  const handleResize = () => {
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    postfx?.resize(w, h);
  };
  window.addEventListener('resize', handleResize);

  const clock = new THREE.Clock();
  let frameId = 0;
  let disposed = false;

  const afterDraw = (cb: () => void) => {
    const gl = renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        frameId = window.setTimeout(cb, 80);
      }
    };
    frameId = window.setTimeout(poll, 5);
  };

  const _offset = new THREE.Vector3();
  const _ritualCamGoal = new THREE.Vector3(3.4, 3.6, 12.8);
  const _ritualTargetGoal = new THREE.Vector3(-1.4, 5.4, -7.2);

  const tick = () => {
    if (disposed) return;

    const delta = Math.min(clock.getDelta(), 0.08);
    const elapsed = clock.getElapsedTime();
    const audio = audioProvider ? audioProvider(delta) : IDLE_QURAN_METRICS;

    sky.update(elapsed, delta, audio.level, audio.bass, audio.ritualMix);
    ground.update(elapsed, delta, audio.level, audio.bass, audio.ritualMix);
    tree.update(elapsed);
    farmProps.update(elapsed);
    flock.update(delta, elapsed, audio.ritualMix, audio.level);
    herd.update(delta, elapsed, audio.ritualMix, audio.level);
    swarm.update(delta, elapsed, audio.ritualMix, audio.level);
    spiders.update(delta, elapsed);
    updateDemonicTraitsPulse(
      audio.level,
      audio.ritualMix,
      Math.min(1, sky.lightningLight.intensity / 6.8)
    );

    treePulseLight.intensity =
      5.4 + Math.sin(elapsed * 1.45) * 2.4 + audio.level * 6.5 + audio.ritualMix * 2.0;

    if (activeTransition) {
      camera.position.x = THREE.MathUtils.damp(camera.position.x, activeTransition.position.x, 3.6, delta);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, activeTransition.position.y, 3.6, delta);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, activeTransition.position.z, 3.6, delta);

      controls.target.x = THREE.MathUtils.damp(controls.target.x, activeTransition.target.x, 4.0, delta);
      controls.target.y = THREE.MathUtils.damp(controls.target.y, activeTransition.target.y, 4.0, delta);
      controls.target.z = THREE.MathUtils.damp(controls.target.z, activeTransition.target.z, 4.0, delta);

      if (
        camera.position.distanceTo(activeTransition.position) < 0.08 &&
        controls.target.distanceTo(activeTransition.target) < 0.08
      ) {
        activeTransition = null;
      }
    } else if (audio.active && autoRitualZoom && !userOverrodeRitualZoom) {
      // Gentle slow-zoom framing both the gathered ground altar and the sky sigil during recitation
      const zoomRate = 0.24;
      const swayX = Math.sin(elapsed * 0.14) * 2.2;
      camera.position.x = THREE.MathUtils.damp(
        camera.position.x,
        _ritualCamGoal.x + swayX,
        zoomRate,
        delta
      );
      camera.position.y = THREE.MathUtils.damp(camera.position.y, _ritualCamGoal.y, zoomRate, delta);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, _ritualCamGoal.z, zoomRate, delta);

      controls.target.x = THREE.MathUtils.damp(controls.target.x, _ritualTargetGoal.x, 0.35, delta);
      controls.target.y = THREE.MathUtils.damp(controls.target.y, _ritualTargetGoal.y, 0.35, delta);
      controls.target.z = THREE.MathUtils.damp(controls.target.z, _ritualTargetGoal.z, 0.35, delta);
    } else if (autoDrift) {
      _offset.copy(camera.position).sub(controls.target);
      _offset.applyAxisAngle(THREE.Object3D.DEFAULT_UP, delta * 0.032);
      camera.position.copy(controls.target).add(_offset);
      camera.position.y += Math.sin(elapsed * 0.72) * 0.0025;
    }

    controls.update();

    const minCamY = groundHeightAt(camera.position.x, camera.position.z) + 1.0;
    if (camera.position.y < minCamY) {
      camera.position.y = minCamY;
    }

    if (postfx && !isSoftwareGl) {
      postfx.render(elapsed);
    } else {
      renderer.render(scene, camera);
    }

    if (isSoftwareGl) {
      afterDraw(tick);
    } else {
      frameId = requestAnimationFrame(tick);
    }
  };

  tick();

  return {
    surahUrls: manifest.audio,
    controller: {
      setCameraPreset(id: CameraPresetId) {
        const preset = CAMERA_PRESETS[id];
        activeTransition = {
          position: preset.position.clone(),
          target: preset.target.clone(),
        };
      },
      setAutoDrift(enabled: boolean) {
        autoDrift = enabled;
      },
      setAutoRitualZoom(enabled: boolean) {
        autoRitualZoom = enabled;
        if (enabled) {
          userOverrodeRitualZoom = false;
        }
      },
      setAudioTelemetryProvider(provider: (delta: number) => QuranAudioMetrics) {
        audioProvider = provider;
      },
      triggerLightningOmen() {
        sky.triggerLightning();
      },
      async loadCustomModel(species: SpeciesType, file: File) {
        const asset = await parseGlbFromFile(file);
        if (species === 'crow') flock.rebuild(asset);
        else if (species === 'goat') herd.rebuild(asset);
        else if (species === 'bat') swarm.rebuild(asset);
        else if (species === 'spider') spiders.rebuild(asset);
      },
      async loadCustomHdri(file: File) {
        await sky.applyCustomHdri(file, renderer, scene);
      },
      dispose() {
        disposed = true;
        cancelAnimationFrame(frameId);
        clearTimeout(frameId);
        window.removeEventListener('resize', handleResize);
        renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
        renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);
        controls.dispose();
        postfx?.dispose();
        sky.dispose();
        ground.dispose();
        tree.dispose();
        farmProps.dispose();
        flock.dispose();
        herd.dispose();
        swarm.dispose();
        spiders.dispose();
        renderer.dispose();
        if (renderer.domElement.parentNode === container) {
          container.removeChild(renderer.domElement);
        }
      },
    },
  };
}
