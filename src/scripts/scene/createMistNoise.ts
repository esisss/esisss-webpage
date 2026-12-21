import * as THREE from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";

const cells = 16;
const size = 512;

// Four octaves are baked once, so each billow costs a single texture read.
// R and G hold two independent clouds, B and A two smooth fields for warping.
const bakeShader = `
varying vec2 coord;

uvec2 scramble(uvec2 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * 1664525u;
  v.y += v.x * 1664525u;
  v ^= v >> 16u;
  v.x += v.y * 1664525u;
  v.y += v.x * 1664525u;
  return v ^ (v >> 16u);
}

// Wrapping the lattice makes every octave tile with the texture.
vec2 lattice(ivec2 cell, int period, uint seed) {
  uvec2 wrapped = uvec2(((cell % period) + period) % period);
  return vec2(scramble(wrapped + uvec2(seed * 131u, seed * 977u)) >> 8u) / 16777215.0;
}

vec2 ease(vec2 f) { return f*f*f*(f*(f*6.0-15.0)+10.0); }

float value(vec2 p, int period, uint seed) {
  ivec2 i = ivec2(floor(p));
  vec2 f = ease(fract(p));
  return mix(mix(lattice(i, period, seed).x, lattice(i+ivec2(1,0), period, seed).x, f.x),
             mix(lattice(i+ivec2(0,1), period, seed).x, lattice(i+ivec2(1), period, seed).x, f.x), f.y) - 0.5;
}

float slope(ivec2 i, vec2 d, int period, uint seed) {
  float angle = 6.2831853 * lattice(i, period, seed).y;
  return dot(vec2(cos(angle), sin(angle)), d);
}

float gradient(vec2 p, int period, uint seed) {
  ivec2 i = ivec2(floor(p));
  vec2 d = fract(p), f = ease(d);
  return mix(mix(slope(i, d, period, seed), slope(i+ivec2(1,0), d-vec2(1,0), period, seed), f.x),
             mix(slope(i+ivec2(0,1), d-vec2(0,1), period, seed), slope(i+ivec2(1), d-vec2(1), period, seed), f.x), f.y);
}

// Folding the noise at zero turns thin strands into rounded, puffy lobes.
float puff(vec2 p, int period, uint seed) {
  return 2.0 * abs(gradient(p, period, seed)) - 0.4;
}

float cloud(vec2 p, uint seed, float curl, float puffiness) {
  p += curl * vec2(value(p, ${cells}, seed+1u), value(p, ${cells}, seed+2u));
  float n = value(p, ${cells}, seed+3u)
          + 0.46*mix(gradient(p*2.0, ${cells * 2}, seed+4u), puff(p*2.0, ${cells * 2}, seed+4u), puffiness);
  p += 0.18 * curl * n;
  n += 0.17*mix(gradient(p*4.0, ${cells * 4}, seed+5u), puff(p*4.0, ${cells * 4}, seed+5u), puffiness);
  return n + 0.07*gradient(p*8.0, ${cells * 8}, seed+6u);
}

void main() {
  vec2 p = coord * ${cells}.0;
  gl_FragColor = 0.5 + 0.5 * vec4(cloud(p, 3u, 0.35, 0.45), cloud(p, 23u, 0.5, 0.2),
                                  value(p, ${cells}, 41u), value(p, ${cells}, 53u));
}
`;

// Noise in lattice cells. An explicit level stays valid inside branches.
export const mistNoise = `
uniform sampler2D grain;
vec4 cloudsAt(vec2 p) {
  return texture2D(grain, p / ${cells}.0) * 2.0 - 1.0;
}
vec4 cloudsLevel(vec2 p, float level) {
  return textureLod(grain, p / ${cells}.0, level) * 2.0 - 1.0;
}
float cloudLevel(vec2 footprint) {
  return max(0.0, log2(max(footprint.x, footprint.y) * ${size / cells}.0 + 1e-6) - 0.8);
}
`;

export function createMistNoise(renderer: THREE.WebGLRenderer) {
  const target = new THREE.WebGLRenderTarget(size, size, {
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
  });
  const quad = new FullScreenQuad(
    new THREE.ShaderMaterial({
      vertexShader: `
        varying vec2 coord;
        void main() {
          coord = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: bakeShader,
      depthTest: false,
      depthWrite: false,
    }),
  );
  function bake() {
    const saved = renderer.getRenderTarget();
    renderer.setRenderTarget(target);
    quad.render(renderer);
    renderer.setRenderTarget(saved);
  }
  bake();
  // Mobile browsers drop the context in the background, and the bake with it.
  renderer.domElement.addEventListener("webglcontextrestored", bake);
  return target.texture;
}
