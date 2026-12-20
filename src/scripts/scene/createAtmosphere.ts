import * as THREE from "three";

import type { PointerPosition } from "../parallax/pointer";

import { createMistWind } from "./createMistWind";
import { createSurfaceMist } from "./createSurfaceMist";
import { lakeLevel, swellShader } from "./lakeSurface";
import { createMistLighting, mistLighting } from "./mistLighting";

const vertexShader = `
#ifdef INTERACTIVE_MIST
${swellShader}
varying vec2 surface;
#endif
varying vec2 vUv;
varying vec3 world;
varying vec2 screen;

void main() {
  vUv = uv;
  world = (modelMatrix * vec4(position, 1.0)).xyz;
#ifdef INTERACTIVE_MIST
  vec3 swell = swellAt(world.xz);
  surface = vec2(world.y - (${lakeLevel} + swell.x), swell.y);
#endif
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
  screen = gl_Position.xy / gl_Position.w;
}
`;

const fragmentShader = `
uniform sampler2D grain;
uniform float time;
uniform float aspect;
uniform float strength;
uniform float shoreline;
uniform float surfaceMist;
uniform float foreground;
uniform float seed;
uniform float speed;
${mistLighting}
#ifndef INTERACTIVE_MIST
uniform vec3 windows[4];
uniform int windowCount;
#endif
uniform sampler2D windMap;
#ifdef INTERACTIVE_MIST
varying vec2 surface;
#endif
varying vec2 vUv;
varying vec3 world;
varying vec2 screen;

// Smooth interpolation inside each texel keeps the large billows rounded.
float field(vec2 p) {
  vec2 f = fract(p);
  return texture2D(grain, (floor(p) + f*f*(3.0-2.0*f) + 0.5) / 256.0).r - 0.5;
}

float cloud(vec2 p) {
  mat2 spin = mat2(1.65, 1.23, -1.23, 1.65);
  float n = field(p);
  p = spin*p;
  n += 0.50*field(p);
  p = spin*p;
  n += 0.24*field(p);
  return n + 0.12*field(spin*p);
}

vec2 mist(vec2 uv) {
  float t = time * speed;
  vec2 p = vec2(uv.x * 20.0 + seed, uv.y * 3.7);
  p.x -= t;
  vec2 flow = vec2(field(p*0.75 + t*0.36), field(p*0.68 - vec2(t*0.3, seed)));
  float billow = cloud(p + flow*0.84);
  float veil = cloud(p*vec2(1.4,2.7) + vec2(t*0.52, billow*1.4));
  float y = uv.y - 0.5 + 0.21*billow;
  float bank = exp(-y*y*18.0);
  float wisps = smoothstep(-0.38,0.59, billow*0.75 + veil*0.55);
  return vec2(bank * (0.22 + 1.38*wisps), veil);
}

void main() {
  vec2 coord = screen * vec2(aspect, 1.0);
  vec2 fog = mist(vUv);
#ifdef INTERACTIVE_MIST
  vec2 windUV = screen * 0.5 + 0.5;
  vec4 wind = texture2D(windMap, windUV);
  vec2 travel = wind.rg * 2.0;
  // Each plane intersects the lake at a different screen height. Resolve
  // the shared parcel motion into tangent and normal at that intersection.
  float clearance = max(surface.x, 0.0);
  float boundary = 1.0 - smoothstep(0.0, 3.4, clearance);
  float compression = 0.0;
  if (wind.b > 0.004) {
    if (boundary > 0.0) {
      vec2 tangent = normalize(vec2(1.0, surface.y));
      vec2 normal = vec2(-tangent.y, tangent.x);
      float inward = max(-dot(travel, normal), 0.0);
      compression = boundary * smoothstep(0.0, 0.21, inward);
      // Downward flow spreads away from the peak of the incident gust.
      vec2 stepUV = tangent * vec2(1.0 / aspect, 1.0) * 0.032;
      vec2 left = texture2D(windMap, windUV - stepUV).rg;
      vec2 right = texture2D(windMap, windUV + stepUV).rg;
      float spread = clamp(dot(right - left, normal) * 12.0, -1.0, 1.0);
      travel -= normal * dot(travel, normal) * boundary;
      travel += tangent * spread * compression * 0.13;
      // Lift only the edges above the surface, leaving the contact line free-slip.
      travel += normal * abs(spread) * compression * (1.0-boundary) * 0.12;
    }
    vec2 offset = travel * vec2(0.122, 0.92) * (0.52 + 4.0*abs(speed));
    fog = mix(fog, mist(vUv - offset), wind.b);
  }
#endif
#ifdef LOWER_MIST
  if (cameraPosition.y < ${lakeLevel}) discard;
  // A continuous veil below the hull, with long wisps crossing the reflections.
  float side = smoothstep(0.15, 0.95, abs(screen.x));
  vec2 current = (coord - travel * vec2(0.85, 0.38)) * vec2(1.9, 12.5) - vec2(time*0.095, time*0.024);
  float ribbon = cloud(current + vec2(fog.y, 0.65*fog.x));
  float low = smoothstep(0.39 - 0.06*side, 0.65, -screen.y + 0.085*fog.y);
  float wisps = smoothstep(-0.34, 0.52, ribbon + 0.32*fog.y);
  float fringe = low * (0.185 + 0.44*wisps + 0.08*side + 0.055*fog.x);
  fringe *= 1.0 + wind.a * wind.b;
  gl_FragColor = vec4(vec3(0.35, 0.51, 0.61) + scatteredLight(world, ribbon), min(fringe, 0.68));
  return;
#endif
  float edges = smoothstep(0.0, 0.16, min(vUv.y,1.0-vUv.y));
#ifdef INTERACTIVE_MIST
  float density = strength * edges * fog.x;
#else
  // The lake lies near the lower fifth of each mountain layer. Keep a
  // continuous blanket there, with only a little drift along the slopes.
  float altitude = smoothstep(0.21, 0.98, vUv.y);
  float blanket = (1.0 - altitude) * (1.0 - 0.55 * altitude);
  float variation = clamp(fog.x - 0.5, -0.5, 0.5);
  float density = strength * edges * blanket * (1.0 + 0.18 * variation);
#endif
  // A low, continuous veil across the distant waterline. Only its upper
  // edge drifts, so gaps in the moving banks never expose a hard seam.
  if (shoreline > 0.0) {
    float coast = world.y + 1.0;
    float wisp = field(vec2(world.x * 0.065 - time * 0.045, 7.3));
    float height = 1.75 + wisp * 1.15 + fog.x * 0.85;
    density += 0.43 * exp(-coast * coast / (height * height));
  }
  // Keep the close mist at the sides so the passenger stays in silhouette.
  if (world.z > 70.0) density *= smoothstep(0.18,0.87,abs(coord.x + 0.22));
  // Overlapping wisps at the waterline keep a steady core even in a gust.
#ifdef INTERACTIVE_MIST
  if (surfaceMist > 0.0) {
    float rise = (clearance - 1.18 - 0.68*fog.y) / (1.52 + 0.55*fog.x);
    float extent = 1.0 - smoothstep(10.0, 31.0, abs(world.x + 8.0));
    density = strength * extent * edges * exp(-rise*rise) *
              (0.54 + 0.36*fog.x + 0.24*fog.y);
  }
#endif
  // A passing bank has a moving front and trailing edge. Its speed and
  // thickness vary independently so it never pulses uniformly across the frame.
  if (foreground > 0.0) {
    float phase = time * 0.285 + 0.39*sin(time*0.073) - coord.x*0.93;
    float front = sin(phase - 1.1 + 0.32*fog.y + 0.19*coord.y);
    float passage = smoothstep(0.28, 0.97, front);
    float thickness = 0.54 + 0.10*sin(time*0.117);
    float band = exp(-pow(abs(coord.y + 0.25 - 0.14*fog.y)*1.42, 2.0));
    density = edges * passage * thickness * band * (0.71 + 0.52*fog.x + 0.22*fog.y);
  }
#ifdef INTERACTIVE_MIST
  // Compressed mist gathers at the surface instead of leaking through it.
  density *= smoothstep(0.0, mix(2.1, 1.15, surfaceMist) * (1.0 + 0.44*fog.y), clearance);
  density *= 1.0 + compression * wind.b * 0.48;
  // Keep the coast veil intact and let compression sculpt thin streaks
  // in the banks closest to the water.
  density *= 1.0 + wind.a * wind.b * (0.56 + 0.44 * surfaceMist) * (1.0 - shoreline);
#endif
  // The lake mirror sees the same banks from below. Keep the water dark.
  if (cameraPosition.y < ${lakeLevel}) density *= 0.38;
  vec3 scatter = scatteredLight(world, fog.y);
  vec3 tint = mix(vec3(0.23,0.38,0.48),vec3(0.54,0.72,0.84),0.42+0.38*fog.y);
#ifndef INTERACTIVE_MIST
  tint = vec3(0.205, 0.325, 0.405) * (1.0 + 0.09 * fog.y);
  scatter *= 0.42;
  // Project each opening onto the nearest distant bank along its sightline.
  if (world.z < -140.0) {
    for (int i = 0; i < 4; i++) {
      if (i >= windowCount) break;
      vec3 ray = windows[i] - cameraPosition;
      vec2 offset = world.xy - cameraPosition.xy - ray.xy * ((world.z-cameraPosition.z)/ray.z);
      scatter += vec3(0.24,0.095,0.025)*exp(-0.013*dot(offset,offset))*(0.85+0.55*fog.y);
    }
  }
#endif
  tint += scatter;
  if (foreground > 0.0) {
    tint *= vec3(0.69,0.74,0.78);
  }
  gl_FragColor = vec4(tint, clamp(density,0.0,0.68 + 0.22*foreground));
}
`;

function createNoiseTexture() {
  const data = new Uint8Array(256 * 256);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 256;
  const texture = new THREE.DataTexture(data, 256, 256, THREE.RedFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export function createAtmosphere(scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
  scene.fog = new THREE.FogExp2(0x5f6d7c, 0.00157);
  const mistGroup = new THREE.Group();
  const wind = createMistWind(renderer);
  const lighting = createMistLighting();
  const shared = {
    ...lighting,
    grain: { value: createNoiseTexture() },
    time: { value: 0 },
    aspect: { value: 1 },
    windMap: { value: null as THREE.Texture | null },
    windows: { value: Array.from({ length: 4 }, () => new THREE.Vector3()) },
    windowCount: { value: 0 },
  };
  const surfaceMist = createSurfaceMist(shared.grain.value, shared.windMap, lighting);
  mistGroup.add(surfaceMist.group);
  const layers = [
    // Keep the entire fort behind this bank to avoid slicing its front tower.
    { z: -145, y: 49, height: 195, strength: 0.42, speed: 0.035 },
    { z: -120, y: 34, height: 144, strength: 0.42, speed: 0.047 },
    { z: 8, y: 14, height: 78, strength: 0.4, speed: 0.066 },
    { z: 45, y: 1, height: 32, strength: 0.32, speed: 0.051 },
    { z: 59, y: -4, height: 18, strength: 0.46, speed: 0.083 },
    { z: 65, y: -8, height: 6, strength: 0.34, speed: 0.068, surface: true },
    { z: 85, y: -8, height: 6, strength: 0.39, speed: 0.085, surface: true },
    { z: 88, y: -8, height: 6, strength: 0.28, speed: 0.096, surface: true },
    { z: 89, y: -5, height: 13, strength: 0.44, speed: 0.105, seed: 5 },
    { z: 105, y: 0.8, height: 23, strength: 1, speed: 0.19, seed: 6 },
  ];
  layers.forEach(({ z, y, height, strength, speed, surface, seed }, index) => {
    const material = new THREE.ShaderMaterial({
      // Only banks from the shoreline toward the camera respond to gusts.
      defines: z >= 45 ? { INTERACTIVE_MIST: 1 } : {},
      uniforms: {
        ...shared,
        strength: { value: strength },
        surfaceMist: { value: surface ? 1 : 0 },
        shoreline: { value: z === 45 ? 1 : 0 },
        foreground: { value: z === 105 ? 1 : 0 },
        speed: { value: speed },
        seed: { value: (seed ?? (surface ? z : index)) * 31.7 },
      },
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry((126 - z) * 4, height, z >= 45 ? 128 : 1),
      material,
    );
    mesh.position.set(0, y, z);
    mesh.renderOrder = index + 1;
    mistGroup.add(mesh);
  });

  // Stay above the lake and inside the near foreground in portrait as well.
  const fringe = new THREE.Mesh(
    new THREE.PlaneGeometry(56, 10),
    new THREE.ShaderMaterial({
      defines: { INTERACTIVE_MIST: 1, LOWER_MIST: 1 },
      uniforms: { ...shared, speed: { value: 0.125 }, seed: { value: 246.2 } },
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
    }),
  );
  fringe.renderOrder = layers.length + 1;
  mistGroup.add(fringe);

  function setWindows({ windows, count }: { windows: THREE.Vector3[]; count: number }) {
    shared.windows.value = windows;
    shared.windowCount.value = count;
  }

  let warmLight: THREE.PointLight | null = null;
  function setWarmLight(light: THREE.PointLight) {
    warmLight = light;
  }

  function update(
    delta: number,
    camera: THREE.PerspectiveCamera,
    pointer: Readonly<PointerPosition>,
  ) {
    camera.getWorldPosition(fringe.position);
    fringe.position.z -= 14;
    fringe.position.y -= 5;
    shared.time.value += delta;
    shared.aspect.value = camera.aspect;
    if (warmLight?.visible) {
      warmLight.getWorldPosition(shared.lamp.value);
      shared.lampColor.value.copy(warmLight.color);
      shared.warmth.value = Math.min(warmLight.intensity / 650, 1.15);
    } else {
      shared.warmth.value = 0;
    }

    shared.windMap.value = wind.update(delta, camera.aspect, pointer);
    surfaceMist.update(delta, shared.time.value, camera, wind.cursor, wind.velocity);
  }

  return { mistGroup, setWindows, setWarmLight, setWindSize: wind.setSize, update };
}
