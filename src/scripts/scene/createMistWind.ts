import * as THREE from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";

import type { PointerPosition } from "../parallax/pointer";

// Velocity and travel use viewport-height units, so a gesture is isotropic.
const common = `
varying vec2 coord;
uniform sampler2D flow;
uniform sampler2D parcels;
uniform vec2 texel;
uniform vec2 cursor;
uniform vec2 stroke;
uniform float aspect;
uniform float dt;
uniform float clock;
uniform bool reset;

vec2 backtrace(vec2 velocity) {
  return coord - velocity * dt / vec2(aspect, 1.0);
}
`;

// Momentum follows the entire stroke, including the space between frames.
const advect = `
void main() {
  vec2 v = vec2(0.0);
  if (!reset) {
    vec2 prev = texture2D(flow, coord).xy;
    v = texture2D(flow, backtrace(prev)).xy * exp(-1.65 * dt);
  }
  // Sweep a narrow edge along the stroke, parting the mist on both sides.
  float distanceMoved = length(stroke);
  vec2 axis = stroke / max(distanceMoved, 1e-6);
  vec2 normal = vec2(-axis.y, axis.x);
  vec2 d = (coord - cursor) * vec2(aspect, 1.0);
  float along = dot(d, axis);
  float width = max(0.019, 1.6 * texel.y);
  float side = dot(d, normal) / width;
  float tip = max(along, 0.0) / width;
  float tail = min(along + distanceMoved, 0.0) / (3.0 * width);
  float envelope = exp(-tip*tip - tail*tail);
  float core = exp(-side*side);
  float edge = exp(-0.42*side*side);
  float impulse = distanceMoved * envelope / (1.0 + 7.0 * distanceMoved);
  v += impulse * (axis * (5.4*core + 1.6*edge) + normal * side * edge * 4.2);
  // Carry the cleared center and compressed flanks through pressure projection.
  float cut = impulse * (0.55*edge - 1.55*core) * 10.0;
  // Curl of a moving stream function, strongest in already disturbed air.
  vec2 p = coord * vec2(aspect, 1.0) * 41.0 + clock * vec2(-0.7, 0.43);
  vec2 curl = vec2(sin(p.x)*cos(p.y), -cos(p.x)*sin(p.y));
  v += curl * min(length(v), 0.26) * dt * 1.45;
  gl_FragColor = vec4(v / max(1.0, length(v) / 0.52), 0.0, cut);
}
`;

const neighbors = `
  vec4 l = texture2D(flow, coord - vec2(texel.x, 0.0));
  vec4 r = texture2D(flow, coord + vec2(texel.x, 0.0));
  vec4 b = texture2D(flow, coord - vec2(0.0, texel.y));
  vec4 t = texture2D(flow, coord + vec2(0.0, texel.y));
  vec4 cell = texture2D(flow, coord);
`;

// Cells are square. Pressure is scaled by cell size so the grid spacing
// cancels out of the divergence, Jacobi and gradient steps.
const pressure = `
void main() {
  ${neighbors}
  float divergence = 0.5 * (r.x - l.x + t.y - b.y);
  float pressure = 0.25 * (l.z + r.z + t.z + b.z - divergence);
  gl_FragColor = vec4(cell.xy, pressure, cell.w);
}
`;

const project = `
void main() {
  ${neighbors}
  vec2 gradient = 0.5 * vec2(r.z - l.z, t.z - b.z);
  gl_FragColor = vec4(cell.xy - gradient, 0.0, cell.w);
}
`;

// RG stores travel, B the fraction of disturbed mist, A signed density.
// Carry the displaced wisps downstream and fade their weight, never their
// position. Compression along the leading edge produces narrow filaments.
const transport = `
void main() {
  ${neighbors}
  vec2 v = cell.xy;
  vec4 old = vec4(0.0);
  if (!reset) old = texture2D(parcels, backtrace(v + vec2(0.018, 0.0)));
  float weight = max(old.b * exp(-0.97 * dt), smoothstep(0.005, 0.24, length(v)));
  float carry = min(1.0, old.b / max(weight, 0.001));
  vec2 travel = old.xy * carry + v * dt;
  float compression = (l.x - r.x + b.y - t.y) * 0.5 / texel.y;
  float density = old.a * exp(-1.1 * dt) + compression * dt * 1.1 + cell.w;
  gl_FragColor = vec4(travel, weight, clamp(density, -0.55, 0.42));
}
`;

export function createMistWind(renderer: THREE.WebGLRenderer) {
  const supported =
    renderer.extensions.has("EXT_color_buffer_float") ||
    renderer.extensions.has("EXT_color_buffer_half_float");
  const target = () =>
    new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      depthBuffer: false,
    });
  let flow = target();
  let scratch = target();
  let parcels = target();
  let output = target();
  const uniforms = {
    flow: { value: flow.texture },
    parcels: { value: parcels.texture },
    texel: { value: new THREE.Vector2() },
    cursor: { value: new THREE.Vector2(0.5, 0.5) },
    stroke: { value: new THREE.Vector2() },
    aspect: { value: 1 },
    dt: { value: 0 },
    clock: { value: 0 },
    reset: { value: true },
  };
  const pass = (body: string) =>
    new FullScreenQuad(
      new THREE.ShaderMaterial({
        uniforms,
        vertexShader: `
      varying vec2 coord;
      void main() {
        coord = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
        fragmentShader: common + body,
        depthTest: false,
        depthWrite: false,
      }),
    );
  const velocityPass = pass(advect);
  const pressurePass = pass(pressure);
  const projectionPass = pass(project);
  const transportPass = pass(transport);

  function step(quad: FullScreenQuad) {
    uniforms.flow.value = flow.texture;
    renderer.setRenderTarget(scratch);
    quad.render(renderer);
    const tmp = flow;
    flow = scratch;
    scratch = tmp;
  }

  let gridSize = 112;
  function setSize(size: number) {
    gridSize = size;
  }

  let remaining = 0;
  let elapsed = 0;
  const targetPoint = new THREE.Vector2(0.5, 0.5);
  const velocity = new THREE.Vector2();
  const offset = new THREE.Vector2();
  const impulse = new THREE.Vector2();

  // Critical damping gives the gust inertia without a spring-like rebound.
  // The exact step keeps the same ~150 ms tracking lag at 30 and 60 Hz.
  function followPointer(pointer: Readonly<PointerPosition>, aspect: number, dt: number) {
    const cursor = uniforms.cursor.value;
    const stroke = uniforms.stroke.value;
    const x = pointer.x * 0.5 + 0.5;
    const y = pointer.y * 0.5 + 0.5;
    const jump = Math.hypot((x - targetPoint.x) * aspect, y - targetPoint.y);
    targetPoint.set(x, y);
    offset.subVectors(cursor, targetPoint);

    // Re-anchor after discontinuous input, and stop tiny residual strokes
    // from keeping the GPU simulation awake indefinitely.
    if (jump > 0.3 || (offset.lengthSq() < 1e-8 && velocity.lengthSq() < 1e-6)) {
      cursor.copy(targetPoint);
      velocity.set(0, 0);
      return stroke.set(0, 0);
    }

    const rate = 13;
    const decay = Math.exp(-rate * dt);
    impulse.copy(velocity).addScaledVector(offset, rate).multiplyScalar(dt);
    velocity.addScaledVector(impulse, -rate).multiplyScalar(decay);
    stroke.copy(cursor);
    cursor.copy(targetPoint).addScaledVector(offset.add(impulse), decay);
    stroke.subVectors(cursor, stroke);
    stroke.x *= aspect;
    return stroke;
  }

  function update(
    delta: number,
    aspect: number,
    pointer: Readonly<PointerPosition>,
  ) {
    if (!supported) return null;
    elapsed += delta;
    // Allow frame jitter on 60 Hz displays, coalesce faster input samples.
    if (elapsed < (gridSize < 112 ? 0.03 : 0.015)) return remaining > 0 ? parcels.texture : null;
    const dt = Math.min(elapsed, 1 / 30);
    elapsed = 0;
    const stroke = followPointer(pointer, aspect, dt);
    const reset = remaining <= 0;
    if (stroke.lengthSq() > 0) remaining = 6;
    remaining -= dt;
    if (remaining <= 0) return null;

    const height = Math.max(1, Math.min(gridSize, Math.round((2 * gridSize) / aspect)));
    const width = Math.max(1, Math.min(2 * gridSize, Math.round(height * aspect)));
    uniforms.reset.value =
      reset || flow.width !== width || flow.height !== height;
    if (uniforms.reset.value) {
      flow.setSize(width, height);
      scratch.setSize(width, height);
      parcels.setSize(width, height);
      output.setSize(width, height);
      uniforms.texel.value.set(1 / width, 1 / height);
    }
    uniforms.aspect.value = aspect;
    uniforms.dt.value = dt;
    uniforms.clock.value += dt;
    uniforms.parcels.value = parcels.texture;
    const saved = renderer.getRenderTarget();
    try {
      step(velocityPass);
      const iterations = gridSize < 112 ? 3 : 5;
      for (let i = 0; i < iterations; i++) step(pressurePass);
      step(projectionPass);
      uniforms.flow.value = flow.texture;
      renderer.setRenderTarget(output);
      transportPass.render(renderer);
      const tmp = parcels;
      parcels = output;
      output = tmp;
    } finally {
      renderer.setRenderTarget(saved);
    }
    return parcels.texture;
  }

  return { update, setSize, cursor: uniforms.cursor.value, velocity };
}
