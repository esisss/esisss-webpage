import * as THREE from "three";

import type { PointerPosition } from "../parallax/pointer";

import { createMistNoise, mistNoise } from "./createMistNoise";
import { bankWind, createMistWind, mistWind } from "./createMistWind";
import { createSurfaceMist } from "./createSurfaceMist";
import { lakeLevel, swellShader } from "./lakeSurface";
import { createMistLighting, mistLighting } from "./mistLighting";
import { mirrorMistLayer } from "./renderLayers";
import { createSceneDepth, softOcclusion } from "./sceneDepth";

const vertexShader = `
#ifdef INTERACTIVE_MIST
${swellShader}
varying float surface;
#endif
varying vec2 vUv;
varying vec3 world;
varying vec2 screen;

void main() {
  vUv = uv;
  world = (modelMatrix * vec4(position, 1.0)).xyz;
#ifdef INTERACTIVE_MIST
  surface = world.y - (${lakeLevel} + swellAt(world.xz).x);
#endif
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
  screen = gl_Position.xy / gl_Position.w;
}
`;

const fragmentShader = `
uniform float time;
uniform float aspect;
uniform float strength;
uniform float shoreline;
uniform float surfaceMist;
uniform float foreground;
uniform float seed;
uniform float speed;
uniform float softness;
// Noise cells across the plane, sized so billows stay rounded in the world.
uniform vec2 cells;
uniform vec2 extent;
${mistNoise}
${mistLighting}
#ifndef INTERACTIVE_MIST
uniform vec3 windows[4];
uniform int windowCount;
#endif
#ifdef INTERACTIVE_MIST
varying float surface;
#endif
#ifndef MIRROR
${softOcclusion}
${mistWind}
#ifdef AIR_MIST
${bankWind}
#endif
#ifdef LOWER_MIST
uniform int plumes;
#endif
#endif
varying vec2 vUv;
varying vec3 world;
varying vec2 screen;

// X is density, Y fine detail, Z how much a fold faces the moon.
vec3 mist(vec2 uv, vec2 footprint) {
  float t = time * speed;
  vec2 p = uv * cells + vec2(seed, 0.0);
  p.x -= t;
#ifndef MIRROR
  p += cloudsLevel(p*0.72 + t*vec2(0.33,-0.17), 0.0).ba * 0.6;
#endif
  float level = cloudLevel(footprint);
#ifdef MIRROR
  // Rippled water never holds the fine detail of a reflected bank.
  level += 2.0;
#endif
  float billow = cloudsLevel(p, level).r;
  float veil = cloudsLevel(p*vec2(1.5,1.7) + vec2(t*0.52, billow*0.7),
                           level + 1.0).g;
  float y = uv.y - 0.5 + 0.21*billow;
  float bank = exp(-y*y*18.0);
  // Broad billows carry the body, the veil only frays their edges.
  float wisps = smoothstep(-0.5,0.56, billow*0.95 + veil*0.3);
  float relief = 0.0;
#ifndef MIRROR
  // Thinner mist on the moonward side lets more light reach this fold.
  relief = billow - cloudsLevel(p + vec2(0.14,0.26), level + 0.5).r;
#endif
  return vec3(bank * (0.36 + 1.2*wisps), veil, relief);
}

// Round off the densest folds instead of flattening them at a hard limit.
float saturateDensity(float density, float limit) {
  float x = max(density, 0.0) / limit;
  x *= x;
  return max(density, 0.0) / sqrt(sqrt(1.0 + x*x));
}

#ifndef MIRROR
// Smooth sideways drift of the air at a height above the lake.
vec2 turbulence(vec2 xz, float height) {
  return cloudsLevel(xz * vec2(0.23, 0.17) + height * vec2(0.29, -0.22)
                     + time * vec2(-0.045, 0.03), 0.0).ba * 1.5;
}

// The wake reads as mist pushed aside: thin along the stroke, piled up beside it.
float clearing(float change) {
  // Exponential thinning never bottoms out, which keeps soft hole edges.
  return change < 0.0 ? exp(change * 1.9) : 1.0 + change * 0.7;
}
#endif

void main() {
  vec2 footprint = fwidth(vUv) * cells;
#ifdef MIRROR
  // The mirror camera sees the scene flipped from left to right.
  vec2 coord = screen * vec2(-aspect, 1.0);
  float visibility = 1.0;
#else
  vec2 coord = screen * vec2(aspect, 1.0);
  float visibility = occlusion(softness);
  if (visibility <= 0.0) discard;
#endif
#ifdef LOWER_MIST
  // A continuous veil below the hull, with long wisps crossing the reflections.
  // It lies on the lake itself, so parallax carries it along with the water.
  vec3 ray = world - cameraPosition;
  float reach = (${lakeLevel} + 0.6 - cameraPosition.y) / min(ray.y, -0.01);
  vec2 sheet = (cameraPosition + ray * reach).xz;
  // Hide the sheet behind the hull, at its own distance and not the quad's.
  visibility = smoothstep(0.0, 1.1, distanceAtCell(gl_FragCoord.xy) - reach / gl_FragCoord.w);
  vec2 current = sheet * vec2(0.085, 0.05) - vec2(time*0.07, -time*0.012);
  // Longer cells in depth offset the foreshortening, which would otherwise
  // squash every billow into a brush stroke.
  float level = max(1.6, cloudLevel(fwidth(current)));
  vec4 drift = cloudsLevel(current*0.43 + vec2(time*0.013, 5.2), level);
  // Fray the rims of the wake with the same air that shapes the veil.
  vec2 frayed = sheet + drift.ba * 1.1 + drift.rg * 0.7;
  vec4 wind = windAt(frayed);
  current -= wind.rg * wind.b / (1.0 + length(wind.rg) / 1.2) * vec2(0.085, 0.05);
  // Moonlight comes from beyond the lake: it catches the near walls of the
  // furrow and leaves the far ones in shade, which gives the wake its depth.
  vec4 beyond = windAt(frayed + vec2(0.3, -1.7));
  float wall = clamp(wind.a * wind.b - beyond.a * beyond.b, -0.4, 0.4);
  current += vec2(drift.b, drift.a) * 0.8;
  float ribbon = cloudsLevel(current, level).r;
  float ridge = ribbon - cloudsLevel(current + vec2(0.05,-0.26), level + 0.5).r;
  float side = smoothstep(0.15, 0.95, abs(screen.x));
  float low = smoothstep(0.39 - 0.06*side, 0.65, -screen.y + 0.085*drift.g);
  // A thin layer reaches past the boat so the wake can recede into the lake.
  low = max(low, 0.34 * (1.0 - smoothstep(52.0, 82.0, reach / gl_FragCoord.w)));
  float wisps = smoothstep(-0.34, 0.52, ribbon + 0.32*drift.g);
  float fringe = low * (0.21 + 0.44*wisps + 0.08*side);
  fringe *= clearing(wind.a * wind.b);
  vec3 veilTint = vec3(0.41, 0.50, 0.535);
  float alpha = saturateDensity(fringe, 0.72) * visibility;
  vec3 light = alpha * (veilTint * clamp(1.0 + 0.26*ridge + 0.5*wall, 0.74, 1.25)
                        + scatteredLight(world, ribbon));
  // Rolled-up mist stands above the lake. Cross it at several heights, from
  // the water up, so the eddies hide each other and shift with parallax.
  float behind = distanceAtCell(gl_FragCoord.xy);
  // Two slices see the lake this far apart. Finer detail would show as copies,
  // and dithering them instead would leave a visible hatching in the mist.
  float gap = 3.0 / float(max(plumes, 1)) * length(ray.xz) / max(-ray.y, 0.01);
  float soft = clamp(log2(gap * float(textureSize(windMap, 0).y) / 74.0) + 1.0, 1.5, 4.5);
  float grainLevel = max(cloudLevel(fwidth(sheet * vec2(0.36, 0.27))), cloudLevel(vec2(0.2 * gap)));
  for (int i = 0; i < plumes; i++) {
    float lift = (float(i) + 0.5) / float(plumes);
    float height = 0.4 + 3.0 * lift;
    float along = (${lakeLevel} + height - cameraPosition.y) / min(ray.y, -0.01);
    vec3 point = cameraPosition + ray * along;
    // Turbulence turns with height and place, so no two eddies climb alike
    // and none of them rises as a straight column.
    vec2 bend = turbulence(point.xz, height);
    vec2 foot = point.xz + bend * (0.5 + 1.25 * height);
    // They spread as they climb, which rounds the crests into low mounds.
    float spread = soft + 1.3 * lift;
    vec4 roll = windAt(foot, spread);
    float gathered = roll.a * roll.b;
    if (gathered < 0.008) continue;
    vec2 current = roll.rg / (1.0 + length(roll.rg) / 1.5);
    vec2 q = (point.xz - current * (0.4 + 0.3 * height)) * vec2(0.36, 0.27)
           + bend * 0.35 + height * vec2(0.31, -0.43) - time * vec2(0.05, 0.0);
    float puff = cloudsLevel(q, grainLevel).r;
    // Eat into the thin parts first: billows keep a core and lose their rims.
    float thick = smoothstep(0.0, 0.2, gathered);
    float body = smoothstep(0.0, 0.62, puff + 0.95 * thick - 0.28 - 0.62 * lift * (1.3 - thick));
    body *= thick * (1.0 - 0.6 * lift);
    body *= smoothstep(0.0, 1.1, behind - along / gl_FragCoord.w);
    vec4 moonward = windAt(foot + vec2(0.3, -1.2), spread);
    float lit = clamp(gathered - moonward.a * moonward.b, -0.3, 0.3);
    float cover = 1.0 - exp(-body * 4.0 / float(plumes));
    vec3 tone = veilTint * (0.94 + 0.2*lift + 0.6*lit + 0.22*puff) + scatteredLight(point, puff);
    light = mix(light, tone, cover);
    alpha = mix(alpha, 1.0, cover);
  }
  gl_FragColor = vec4(light / max(alpha, 1e-4), alpha);
#else
  vec3 fog = mist(vUv, footprint);
#ifdef INTERACTIVE_MIST
  float clearance = max(surface, 0.0);
#endif
#ifndef MIRROR
  // Signed change in density, and how far the air dragged this wisp.
  float change = 0.0;
  float gathered = 0.0;
  float relight = 0.0;
  vec3 pull = vec3(0.0);
#ifdef INTERACTIVE_MIST
  // The gust runs over the lake at this bank's own depth. Bending and
  // blurring it with height rolls the wake instead of standing it up.
  vec2 bend = turbulence(world.xz, clearance) * (0.4 + 1.1 * min(clearance, 4.0));
  vec4 wind = windAt(world.xz + bend - vec2(0.0, 0.7) * clearance + fog.yz * vec2(1.8, 2.4),
                     min(0.6 * clearance, 3.0));
  wind.ba *= exp(-0.2 * clearance);
  gathered = max(wind.a * wind.b, 0.0);
  // Keep the coast veil intact and let compression sculpt thin streaks
  // in the banks closest to the water.
  change = wind.a * wind.b * (0.72 + 0.28 * surfaceMist) * (1.0 - shoreline);
  vec2 travel = wind.rg / (1.0 + length(wind.rg) / 1.7);
  pull = vec3(travel.x, -0.35 * travel.y, 1.0) * wind.b;
#endif
#ifdef AIR_MIST
  // The standing sheet stirs the banks behind the boat, each a bit apart.
  vec2 above = onBankAir(world) + fog.yz * vec2(2.4, 2.0);
  vec4 air = airAt(above);
  if (air.b > 0.004) {
    vec4 moonward = airAt(above + vec2(0.7, 1.1));
    float stirred = air.a * air.b;
    relight = clamp(stirred - moonward.a * moonward.b, -0.35, 0.35);
    // Several banks thin out along one sightline, so each gives up a little.
    change += stirred * (stirred < 0.0 ? 0.5 : 0.8);
    gathered += max(stirred, 0.0);
    vec2 swept = air.rg / (1.0 + length(air.rg) / 2.6);
    pull += vec3(swept, 1.0) * air.b;
  }
#endif
  if (pull.z > 0.004) {
    // Shift the wisps only slightly. Long offsets would stretch the pattern
    // like a warped image instead of parting the mist.
    vec2 offset = pull.xy / pull.z / extent;
    fog = mix(fog, mist(vUv - offset, footprint), min(pull.z, 1.0));
  }
#endif
  float edges = smoothstep(0.0, 0.16, min(vUv.y,1.0-vUv.y));
#ifdef INTERACTIVE_MIST
  float density = strength * edges * fog.x;
#else
  // The lake lies near the lower fifth of each mountain layer. Keep a
  // continuous blanket there, with only a little drift along the slopes.
  float altitude = smoothstep(0.21, 0.98, vUv.y + 0.05*fog.y);
  float blanket = (1.0 - altitude) * (1.0 - 0.55 * altitude);
  float variation = clamp(fog.x - 0.5, -0.5, 0.5);
  float density = strength * edges * blanket * (1.0 + 0.34 * variation);
#endif
  // A low, continuous veil across the distant waterline. Only its upper
  // edge drifts, so gaps in the moving banks never expose a hard seam.
  if (shoreline > 0.0) {
    float coast = world.y + 1.0;
    float wisp = cloudsLevel(vec2(world.x * 0.065 - time * 0.045, 7.3), 0.0).b;
    float height = 1.75 + wisp * 1.15 + fog.x * 0.85;
    density += 0.43 * exp(-coast * coast / (height * height));
  }
  // Keep the close mist at the sides so the passenger stays in silhouette.
  if (world.z > 70.0) density *= smoothstep(0.18,0.87,abs(coord.x + 0.22));
  // Overlapping wisps at the waterline keep a steady core even in a gust.
#ifdef INTERACTIVE_MIST
  if (surfaceMist > 0.0) {
#ifndef MIRROR
    // Mist pushed aside piles up, so its top swells above the lake.
    float swelling = 2.4 * gathered;
#else
    float swelling = 0.0;
#endif
    float rise = (clearance - swelling - 1.18 - 0.68*fog.y) / (1.52 + 0.55*fog.x);
    float extent = 1.0 - smoothstep(10.0, 31.0, abs(world.x + 8.0));
    density = strength * extent * edges * exp(-rise*rise) *
              (0.54 + 0.36*fog.x + 0.24*fog.y);
  }
#endif
  // A passing bank has a moving front and trailing edge. Its speed and
  // thickness vary independently so it never pulses uniformly across the frame.
  // passingVeil() below repeats these terms for the lantern.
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
#endif
#ifndef MIRROR
  density *= clearing(change);
#endif
#ifdef MIRROR
  // The lake mirror sees the same banks from below. Keep the water dark.
  density *= 0.38;
#endif
  vec3 scatter = scatteredLight(world, fog.y);
  vec3 tint = mix(vec3(0.295,0.375,0.41),vec3(0.61,0.71,0.75),0.42+0.38*fog.y);
#ifndef INTERACTIVE_MIST
  tint = vec3(0.235, 0.318, 0.36) * (1.0 + 0.09 * fog.y);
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
  // Folds facing the moon catch its light and shade the ones behind them.
  tint *= clamp(1.0 + 0.5*fog.z, 0.72, 1.3);
  tint += scatter * clamp(1.0 + 0.9*fog.z, 0.5, 1.6);
#ifndef MIRROR
  // Rolled-up mist is denser and catches more moonlight.
  tint *= 1.0 + 0.25 * gathered + 0.4 * relight;
#endif
  if (foreground > 0.0) {
    tint *= vec3(0.72,0.74,0.755);
  }
  gl_FragColor = vec4(tint, saturateDensity(density, 0.74 + 0.2*foreground) * visibility);
#endif
}
`;

export function createAtmosphere(scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
  scene.fog = new THREE.FogExp2(0x656e78, 0.00157);
  // Rendered apart from the scene, at reduced resolution. See MistPass.
  const mistScene = new THREE.Scene();
  const mirrorGroup = new THREE.Group();
  const depth = createSceneDepth();
  const wind = createMistWind(renderer);
  const lighting = createMistLighting();
  const shared = {
    ...lighting,
    ...depth,
    grain: { value: createMistNoise(renderer) },
    time: { value: 0 },
    aspect: { value: 1 },
    ...wind.maps,
    plumes: { value: 0 },
    windows: { value: Array.from({ length: 4 }, () => new THREE.Vector3()) },
    windowCount: { value: 0 },
  };
  const surfaceMist = createSurfaceMist(shared.grain, shared.windMap, lighting, depth);
  mistScene.add(surfaceMist.group);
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
    const near = z >= 45;
    const width = (126 - z) * 4;
    const uniforms = {
      ...shared,
      strength: { value: strength },
      surfaceMist: { value: surface ? 1 : 0 },
      shoreline: { value: z === 45 ? 1 : 0 },
      foreground: { value: z === 105 ? 1 : 0 },
      speed: { value: speed },
      seed: { value: (seed ?? (surface ? z : index)) * 31.7 },
      // Distant banks are deeper, so they dissolve over a longer distance.
      extent: { value: new THREE.Vector2(width, height) },
      cells: { value: new THREE.Vector2(20, (20 * 1.6 * height) / width) },
      softness: { value: surface ? 2 : 2.5 + 0.07 * (126 - z) },
    };
    const geometry = new THREE.PlaneGeometry(width, height, near ? 128 : 1);
    // The banks from the shoreline back to the slopes share the upper air.
    const stirred = z >= 8 && z < 65;
    const addLayer = (parent: THREE.Object3D, defines: Record<string, number>) => {
      const mesh = new THREE.Mesh(
        geometry,
        new THREE.ShaderMaterial({
          // Only banks from the shoreline toward the camera respond to gusts.
          defines: near ? { ...defines, INTERACTIVE_MIST: 1 } : defines,
          uniforms,
          vertexShader,
          fragmentShader,
          transparent: true,
          depthWrite: false,
        }),
      );
      mesh.position.set(0, y, z);
      mesh.renderOrder = index + 1;
      parent.add(mesh);
      return mesh;
    };
    addLayer(mistScene, stirred ? { AIR_MIST: 1 } : {});
    // Close banks slide against the water in the reflection and seem to bend
    // it, so the mirror only keeps the ones beyond the shoreline.
    if (z <= 45) addLayer(mirrorGroup, { MIRROR: 1 }).layers.set(mirrorMistLayer);
  });

  // Stay above the lake and inside the near foreground in portrait as well.
  const fringe = new THREE.Mesh(
    new THREE.PlaneGeometry(56, 10),
    new THREE.ShaderMaterial({
      defines: { INTERACTIVE_MIST: 1, LOWER_MIST: 1 },
      uniforms: { ...shared, speed: { value: 0.125 }, seed: { value: 246.2 }, softness: { value: 1 }, cells: { value: new THREE.Vector2(20, 3.7) } },
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
    }),
  );
  fringe.renderOrder = layers.length + 1;
  mistScene.add(fringe);

  let plumeSteps = 14;
  function setWindSize(size: number) {
    wind.setSize(size);
    plumeSteps = size < 120 ? 7 : size < 160 ? 10 : 14;
  }

  function setWindows({ windows, count }: { windows: THREE.Vector3[]; count: number }) {
    shared.windows.value = windows;
    shared.windowCount.value = count;
  }

  let warmLight: THREE.PointLight | null = null;
  function setWarmLight(light: THREE.PointLight) {
    warmLight = light;
  }

  // Opacity of the passing foreground bank at a world position.
  const ndc = new THREE.Vector3();
  function passingVeil(point: THREE.Vector3, camera: THREE.PerspectiveCamera) {
    ndc.copy(point).project(camera);
    const t = shared.time.value;
    const phase = t * 0.285 + 0.39 * Math.sin(t * 0.073) - ndc.x * camera.aspect * 0.93;
    const front = Math.sin(phase - 1.1 + 0.19 * ndc.y);
    const band = Math.exp(-(((ndc.y + 0.25) * 1.42) ** 2));
    const thickness = 0.54 + 0.1 * Math.sin(t * 0.117);
    return THREE.MathUtils.smoothstep(front, 0.28, 0.97) * thickness * band;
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

    wind.update(delta, camera, pointer);
    // Still air has no eddies to climb through.
    shared.plumes.value = shared.windMap.value ? plumeSteps : 0;
    surfaceMist.update(delta, shared.time.value, camera, wind.cursor, wind.velocity);
  }

  return {
    mistScene,
    mirrorGroup,
    depth,
    setWindows,
    setWarmLight,
    setWindSize,
    // Veil in front of the lantern, using its position from the last update.
    lampVeil: (camera: THREE.PerspectiveCamera) => passingVeil(shared.lamp.value, camera),
    update,
  };
}
