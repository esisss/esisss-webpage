import * as THREE from "three";
import { EffectComposer, RenderPass, ShaderPass } from "three-stdlib";

import type { SceneDepth } from "../scene/sceneDepth";
import { MistPass } from "./createMistPass";

export function setupComposer(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  mist: { mistScene: THREE.Scene; depth: SceneDepth },
) {
  // Config renderer encoding & tonemapping for cinematic feel
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.95;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  // Set up composer
  const { width, height } = renderer.getSize(new THREE.Vector2());
  const composer = new EffectComposer(
    renderer,
    new THREE.WebGLRenderTarget(width, height, {
      depthTexture: new THREE.DepthTexture(width, height),
    }),
  );

  // 1. Render Pass
  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  // 2. Mist, then the glows that shine through it
  const mistPass = new MistPass(renderer, scene, mist.mistScene, camera, mist.depth);
  composer.addPass(mistPass);

  // 3. Simple Vignette Pass
  const VignetteShader = {
    uniforms: {
      tDiffuse: { value: null },
      offset: { value: 1 },
      darkness: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float offset;
      uniform float darkness;
      uniform sampler2D tDiffuse;
      varying vec2 vUv;
      void main() {
        vec4 texel = texture2D(tDiffuse, vUv);
        // Distance from center
        vec2 uv = (vUv - vec2(0.5)) * vec2(offset);
        float dist = length(uv);
        // Darken edges
        texel.rgb *= smoothstep(0.8, dist * darkness, 0.4);
        gl_FragColor = texel;
      }
    `,
  };

  const vignettePass = new ShaderPass(VignetteShader);
  composer.addPass(vignettePass);

  // Only the buffer the scene is drawn into needs smooth edges. With two
  // swapping passes, that is always the composer's first read buffer.
  const sceneBuffer = composer.readBuffer;
  function setSamples(samples: number) {
    if (sceneBuffer.samples === samples) return;
    sceneBuffer.samples = samples;
    sceneBuffer.dispose();
  }

  return { composer, mistPass, setSamples };
}
