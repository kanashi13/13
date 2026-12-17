import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

export function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

const OccultGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uAberration: { value: 0.0028 },
    uVignette: { value: 0.72 },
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
    uniform sampler2D tDiffuse;
    uniform float uAberration;
    uniform float uVignette;
    uniform float uTime;
    varying vec2 vUv;

    float randGrain(vec2 co) {
      return fract(sin(dot(co.xy, vec2(12.9898, 78.233)) + uTime * 11.7) * 43758.5453);
    }

    void main() {
      vec2 dir = vUv - 0.5;
      float dist = length(dir);

      // Subtle breathing chromatic aberration stronger toward edges
      float pulse = 1.0 + 0.18 * sin(uTime * 1.45);
      vec2 offset = dir * uAberration * pulse * (0.35 + dist * 2.25);
      float r = texture2D(tDiffuse, vUv + offset).r;
      float g = texture2D(tDiffuse, vUv).g;
      float b = texture2D(tDiffuse, vUv - offset).b;
      vec3 col = vec3(r, g, b);

      // Horror color grading: deep obsidian shadows with subtle crimson crush
      float luma = dot(col, vec3(0.299, 0.587, 0.114));
      vec3 shadowTint = vec3(0.06, 0.01, 0.016);
      col = mix(col + shadowTint * (1.0 - smoothstep(0.0, 0.36, luma)), col, 0.72);
      col.r *= 1.08;
      col.b *= 0.92;

      // 35mm organic film grain
      float grain = (randGrain(vUv * 420.0) - 0.5) * 0.042;
      col += grain;

      // Breathing horror vignette
      float vig = smoothstep(0.96, 0.26, dist * (0.86 + uVignette * 0.45));
      col *= mix(0.18, 1.0, vig);

      gl_FragColor = vec4(max(col, 0.0), 1.0);
    }
  `,
};

export interface PostFXPipeline {
  composer: EffectComposer;
  bloomPass: UnrealBloomPass;
  gradePass: ShaderPass;
  resize: (width: number, height: number) => void;
  render: (elapsed: number) => void;
  dispose: () => void;
}

export function createPostProcessing(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
  width: number,
  height: number
): PostFXPipeline {
  const composer = new EffectComposer(renderer);

  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(width, height),
    0.96, // stronger crimson halation on horns, eyes, sigil, runes, and barn glow
    0.52,
    0.64
  );
  composer.addPass(bloomPass);

  const gradePass = new ShaderPass(OccultGradeShader);
  composer.addPass(gradePass);

  const outputPass = new OutputPass();
  composer.addPass(outputPass);

  return {
    composer,
    bloomPass,
    gradePass,
    resize(w: number, h: number) {
      composer.setSize(w, h);
      bloomPass.resolution.set(w, h);
    },
    render(elapsed: number) {
      gradePass.uniforms.uTime.value = elapsed;
      composer.render();
    },
    dispose() {
      composer.dispose();
    },
  };
}
