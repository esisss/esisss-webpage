import * as THREE from "three";

import type { PointerPosition } from "../parallax/pointer";
import { createFluidField, type FluidPlane } from "./createFluidField";
import { soundMistStroke } from "./createLakeAudio";
import { lakeLevel } from "./lakeSurface";

// Two sheets of air share the cursor. One lies on the lake along world X and
// Z, the other stands among the banks of the far shore along world X and Y.
// The mist on the water is heavy and rolls like a fluid. The banks are light:
// they only give way to a wide, soft breath that never curls or leaves a rim.
const lakeAir: FluidPlane = {
  x: -55, y: 38, width: 100, height: 74,
  stroke: 1.15, push: 1, swirl: 1, drag: 1.05, pace: 14,
};
const bankAir: FluidPlane = {
  x: -76, y: lakeLevel, width: 144, height: 36,
  stroke: 4.2, push: 0.1, swirl: 0.08, drag: 1.5, pace: 4,
};
const bankDepth = 52;

const sample = (name: string, map: string, { x, y, width, height }: FluidPlane, edge: string) => `
uniform sampler2D ${map};
vec4 ${name}(vec2 p, float level) {
  vec2 uv = (p - vec2(${x.toFixed(2)}, ${y.toFixed(2)})) / vec2(${width.toFixed(2)}, ${height.toFixed(2)});
  vec4 wind = textureLod(${map}, uv, level);
  ${edge}
  return vec4(wind.rg, wind.ba * inside);
}
vec4 ${name}(vec2 p) { return ${name}(p, 0.0); }
`;

// Read the disturbance over the lake at a world XZ position. RG is travel in
// world units, B the disturbed fraction and A the signed change in density.
export const mistWind = sample(
  "windAt",
  "windMap",
  lakeAir,
  `vec2 rim = smoothstep(vec2(0.0), vec2(0.06), min(uv, 1.0 - uv));
  float inside = rim.x * rim.y;`,
);

// The same for the standing sheet, seen from the camera through a point.
export const bankWind = `
${sample(
  "airAt",
  "airMap",
  bankAir,
  // The lower edge rests on the water, where the air is still disturbed.
  `vec2 rim = smoothstep(vec2(0.0), vec2(0.06, 0.12), vec2(min(uv.x, 1.0 - uv.x), 1.0 - uv.y));
  float inside = rim.x * rim.y;`,
)}
vec2 onBankAir(vec3 point) {
  vec3 ray = point - cameraPosition;
  return cameraPosition.xy + ray.xy * (${bankDepth}.0 - cameraPosition.z) / ray.z;
}
`;

export function createMistWind(renderer: THREE.WebGLRenderer) {
  const supported =
    renderer.extensions.has("EXT_color_buffer_float") ||
    renderer.extensions.has("EXT_color_buffer_half_float");
  const lakeFluid = createFluidField(renderer, lakeAir);
  const bankFluid = createFluidField(renderer, bankAir);
  const maps = {
    windMap: { value: null as THREE.Texture | null },
    airMap: { value: null as THREE.Texture | null },
  };

  let gridSize = 160;
  function setSize(size: number) {
    gridSize = size;
  }

  let elapsed = 0;
  const targetPoint = new THREE.Vector2(0.5, 0.5);
  const cursor = new THREE.Vector2(0.5, 0.5);
  const velocity = new THREE.Vector2();
  const offset = new THREE.Vector2();
  const impulse = new THREE.Vector2();

  // Critical damping gives the gust inertia without a spring-like rebound.
  // The exact step keeps the same ~150 ms tracking lag at 30 and 60 Hz.
  function followPointer(pointer: Readonly<PointerPosition>, aspect: number, dt: number) {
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
      return false;
    }

    const rate = 13;
    const decay = Math.exp(-rate * dt);
    impulse.copy(velocity).addScaledVector(offset, rate).multiplyScalar(dt);
    velocity.addScaledVector(impulse, -rate).multiplyScalar(decay);
    cursor.copy(targetPoint).addScaledVector(offset.add(impulse), decay);
    return true;
  }

  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  // The cursor touches the mist resting on the water, not the water itself.
  const lake = new THREE.Plane(new THREE.Vector3(0, 1, 0), -lakeLevel - 1.4);
  const hit = new THREE.Vector3();
  const farRow = lakeAir.y + 6;

  function hitDepth(z: number) {
    const { origin, direction } = ray.ray;
    hit.copy(direction).multiplyScalar((z - origin.z) / direction.z).add(origin);
  }

  // Close water furrows the lake sheet. As the cursor climbs past the boat
  // the same gesture passes over to the banks standing behind it.
  function dragFluids(camera: THREE.PerspectiveCamera, moving: boolean) {
    ndc.copy(cursor).multiplyScalar(2).subScalar(1);
    ray.setFromCamera(ndc, camera);
    if (!ray.ray.intersectPlane(lake, hit) || hit.z < farRow) hitDepth(farRow);
    const onLake = THREE.MathUtils.smoothstep(hit.z, 56, 72);
    lakeFluid.drag(hit.x, hit.z, onLake, moving);

    hitDepth(bankDepth);
    const inSky = THREE.MathUtils.smoothstep(hit.y, 13, 23);
    const height = Math.max(hit.y, lakeLevel + 1);
    const onBank = (1 - onLake) * (1 - inSky);
    bankFluid.drag(hit.x, height, onBank, moving);

    if (moving) {
      const speed = Math.hypot(velocity.x * camera.aspect, velocity.y);
      const strength = THREE.MathUtils.smoothstep(speed, 0.10, 1.25);
      const brush = strength * (onLake + 0.35 * onBank);
      if (brush > 0.005) soundMistStroke(ndc.x, brush);
    }
  }

  function update(
    delta: number,
    camera: THREE.PerspectiveCamera,
    pointer: Readonly<PointerPosition>,
  ) {
    if (!supported) return;
    elapsed += delta;
    // Allow frame jitter on 60 Hz displays, coalesce faster input samples.
    const coarse = gridSize < 160;
    if (elapsed < (coarse ? 0.03 : 0.015)) return;
    const dt = Math.min(elapsed, 1 / 30);
    elapsed = 0;
    dragFluids(camera, followPointer(pointer, camera.aspect, dt));
    const cell = lakeAir.height / gridSize;
    const iterations = coarse ? 3 : 5;
    maps.windMap.value = lakeFluid.update(dt, cell, iterations);
    maps.airMap.value = bankFluid.update(dt, cell, iterations);
  }

  return { maps, update, setSize, cursor, velocity };
}
