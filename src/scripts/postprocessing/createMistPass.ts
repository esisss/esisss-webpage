import * as THREE from "three";
import { FullScreenQuad, Pass } from "three-stdlib";

import { glowLayer } from "../scene/renderLayers";
import { type SceneDepth, sceneDepthShader } from "../scene/sceneDepth";

const maxPixels = 700_000;

const compositeShader = `
${sceneDepthShader}
uniform sampler2D sceneColor;
uniform sampler2D mistMap;
uniform vec2 mistSize;

float neighbor(ivec2 pixel, ivec2 offset) {
  ivec2 last = textureSize(sceneDepth, 0) - 1;
  return viewDistance(texelFetch(sceneDepth, clamp(pixel + offset, ivec2(0), last), 0).r);
}

// Weight the four nearest mist pixels by how well their depth matches,
// so the banks behind the boat never bleed over its silhouette.
vec4 mistAt(float here) {
  vec2 cell = gl_FragCoord.xy / depthScale - 0.5;
  vec2 f = fract(cell);
  vec2 origin = floor(cell) + 0.5;
  vec4 mist = vec4(0.0);
  float total = 0.0;
  for (int i = 0; i < 4; i++) {
    vec2 corner = vec2(i & 1, i >> 1);
    vec2 center = clamp(origin + corner, vec2(0.5), mistSize - 0.5);
    vec2 blend = mix(1.0 - f, f, corner);
    float there = distanceAtCell(center);
    float gap = (there - here) / min(there, here);
    float weight = (blend.x * blend.y + 0.001) / (0.0016 + gap*gap);
    mist += weight * texelFetch(mistMap, ivec2(center), 0);
    total += weight;
  }
  return mist / total;
}

void main() {
  ivec2 pixel = ivec2(gl_FragCoord.xy);
  vec4 color = texelFetch(sceneColor, pixel, 0);
  float depth = texelFetch(sceneDepth, pixel, 0).r;
  float here = viewDistance(depth);

  // A smoothed silhouette mixes two surfaces but keeps the depth of only one.
  // Veil it with the mist of both, or it breaks up into dots.
  vec4 around = vec4(neighbor(pixel, ivec2(1, 0)), neighbor(pixel, ivec2(-1, 0)),
                     neighbor(pixel, ivec2(0, 1)), neighbor(pixel, ivec2(0, -1)));
  float front = min(here, min(min(around.x, around.y), min(around.z, around.w)));
  float back = max(here, max(max(around.x, around.y), max(around.z, around.w)));
  vec4 mist;
  if (back > front * 1.12) {
    float middle = sqrt(front * back);
    float cover = (2.0 * step(here, middle) + dot(step(around, vec4(middle)), vec4(1.0))) / 6.0;
    mist = mix(mistAt(back), mistAt(front), cover);
  } else {
    mist = mistAt(here);
  }

  // Break up the bands that slow dark gradients leave in an 8-bit target.
  float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
  gl_FragColor = vec4(color.rgb * (1.0 - mist.a) + mist.rgb + grain / 255.0, color.a);
  gl_FragDepth = depth;
}
`;

// Mist is soft, so it is shaded at reduced resolution and rebuilt along the
// full-resolution edges. The glows are added on top with the original depth.
export class MistPass extends Pass {
  private readonly target: THREE.WebGLRenderTarget;
  private readonly composite: FullScreenQuad;
  private readonly uniforms;
  private readonly clearColor = new THREE.Color();
  private minPixels = maxPixels;

  constructor(
    renderer: THREE.WebGLRenderer,
    private readonly scene: THREE.Scene,
    private readonly mistScene: THREE.Scene,
    private readonly camera: THREE.PerspectiveCamera,
    private readonly depth: SceneDepth,
  ) {
    super();
    const float =
      renderer.extensions.has("EXT_color_buffer_float") ||
      renderer.extensions.has("EXT_color_buffer_half_float");
    this.target = new THREE.WebGLRenderTarget(1, 1, {
      type: float ? THREE.HalfFloatType : THREE.UnsignedByteType,
      depthBuffer: false,
    });
    this.uniforms = {
      ...depth,
      sceneColor: { value: null as THREE.Texture | null },
      mistMap: { value: this.target.texture },
      mistSize: { value: new THREE.Vector2(1, 1) },
    };
    this.composite = new FullScreenQuad(
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader: "void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }",
        fragmentShader: compositeShader,
        depthFunc: THREE.AlwaysDepth,
        blending: THREE.NoBlending,
      }),
    );
  }

  // Small screens keep more of their resolution. Takes effect on setSize.
  setMinPixels(pixels: number) {
    this.minPixels = pixels;
  }

  setSize(width: number, height: number) {
    const pixels = width * height;
    const scale = Math.min(
      1,
      Math.max(0.5, Math.sqrt(this.minPixels / pixels)),
      Math.sqrt(maxPixels / pixels),
    );
    const mistWidth = Math.max(1, Math.round(width * scale));
    const mistHeight = Math.max(1, Math.round(height * scale));
    this.target.setSize(mistWidth, mistHeight);
    this.uniforms.mistSize.value.set(mistWidth, mistHeight);
    this.depth.depthScale.value.set(width / mistWidth, height / mistHeight);
  }

  render(
    renderer: THREE.WebGLRenderer,
    writeBuffer: THREE.WebGLRenderTarget,
    readBuffer: THREE.WebGLRenderTarget,
  ) {
    const { scene, camera, depth, uniforms } = this;
    const { autoClear } = renderer;
    renderer.autoClear = false;
    depth.sceneDepth.value = readBuffer.depthTexture;
    depth.clip.value.set(camera.near, camera.far);
    uniforms.sceneColor.value = readBuffer.texture;

    renderer.setRenderTarget(this.target);
    renderer.getClearColor(this.clearColor);
    const clearAlpha = renderer.getClearAlpha();
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(this.mistScene, camera);
    renderer.setClearColor(this.clearColor, clearAlpha);

    renderer.setRenderTarget(writeBuffer);
    this.composite.render(renderer);

    const mask = camera.layers.mask;
    camera.layers.set(glowLayer);
    scene.matrixWorldAutoUpdate = false;
    renderer.render(scene, camera);
    scene.matrixWorldAutoUpdate = true;
    camera.layers.mask = mask;
    renderer.autoClear = autoClear;
  }

  dispose() {
    this.target.dispose();
    this.composite.dispose();
  }
}
