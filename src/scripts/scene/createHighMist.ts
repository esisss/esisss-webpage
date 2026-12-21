import * as THREE from "three";

import { mistNoise } from "./createMistNoise";
import { type createMistLighting, mistLighting } from "./mistLighting";
import type { MistSettings } from "./mistSettings";
import { type SceneDepth, softOcclusion } from "./sceneDepth";

const vertexShader = `
varying vec3 world;
void main() {
  world = (modelMatrix * vec4(position, 1.0)).xyz;
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}
`;

const fragmentShader = `
${mistNoise}
${mistLighting}
${softOcclusion}
uniform float amount;
uniform float strength;
uniform float drift;
uniform float altitude;
uniform float band;
uniform vec2 stretch;
uniform float pace;
uniform float seed;
uniform float softness;
varying vec3 world;

void main() {
  float visibility = occlusion(softness);
  if (visibility <= 0.0) discard;
  vec2 p = vec2(world.x - drift * pace, world.y) / stretch + vec2(seed, 0.0);
  float level = cloudLevel(fwidth(p));
  vec4 broad = cloudsLevel(p * vec2(0.31, 0.12) + vec2(0.0, seed), 0.0);
  // Each stretch of the bank rides at its own height, never as a level stripe.
  float rise = (world.y - altitude) / band - 1.1 * broad.b;
  p += broad.ba * vec2(0.5, 0.35);
  // The upper air runs ahead and leans the wisps with the wind.
  p.x -= 0.15 * rise;
  float billow = cloudsLevel(p, level).r;
  float veil = cloudsLevel(p * vec2(1.6, 1.7) - vec2(drift * pace / stretch.x * 0.4, billow * 0.6),
                           level + 1.0).g;
  // Wide gaps between the shreds keep the slopes behind them in view.
  float shreds = smoothstep(-0.25, 0.65, billow + 0.22 * veil + 1.1 * broad.a + 0.06);
  float density = amount * strength * shreds * exp(-rise * rise) * visibility;

  // Light passes through best where the moon stands right behind the mist.
  float relief = billow - cloudsLevel(p + vec2(0.12, 0.22), level + 0.5).r;
  float facing = max(dot(normalize(world - cameraPosition), normalize(moon - cameraPosition)), 0.0);
  float halo = 0.13 * pow(facing, 12.0) + 0.2 * pow(facing, 70.0);
  vec3 tint = vec3(0.33, 0.405, 0.435) * mistTint / neutralTint;
  tint *= clamp(1.0 + 0.45 * relief + 0.1 * veil, 0.75, 1.3);
  tint += vec3(0.80, 0.86, 0.87) * halo * moonlight * clamp(1.0 + 0.8 * relief, 0.5, 1.5);
  gl_FragColor = vec4(tint, min(density, 0.85));
}
`;

// Thin mist crossing halfway up the great mountain, behind the castle.
export function createHighMist(
  grain: { value: THREE.Texture },
  lighting: ReturnType<typeof createMistLighting>,
  depth: SceneDepth,
) {
  const group = new THREE.Group();
  const amount = { value: 0 };
  const drift = { value: 0 };
  const layers = [
    // Both cross behind the castle and the middle peaks, which stand out
    // against them. In front, they would look like strips glued to its walls.
    // On screen they drift at a fraction of the pace of the mist by the boat,
    // which is what makes them read as far away.
    { z: -420, altitude: 134, band: 30, stretch: [150, 62], pace: 1, softness: 110, strength: 0.8, order: 0 },
    { z: -270, altitude: 84, band: 21, stretch: [96, 40], pace: 1.2, softness: 60, strength: 0.8, order: 0.5 },
  ].map(({ z, altitude, band, stretch, pace, softness, strength, order }) => {
    const height = { value: altitude };
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry((126 - z) * 3.4, band * 6),
      new THREE.ShaderMaterial({
        uniforms: {
          ...lighting,
          ...depth,
          grain,
          amount,
          drift,
          altitude: height,
          band: { value: band },
          stretch: { value: new THREE.Vector2(...stretch) },
          pace: { value: pace },
          seed: { value: -z * 0.137 },
          softness: { value: softness },
          strength: { value: strength },
        },
        vertexShader,
        fragmentShader,
        transparent: true,
        depthWrite: false,
      }),
    );
    mesh.position.z = z;
    mesh.renderOrder = order;
    group.add(mesh);
    return { mesh, height, altitude };
  });

  function update(delta: number, settings: MistSettings) {
    drift.value += delta * settings.highSpeed;
    amount.value = settings.highMist;
    group.visible = settings.highMist > 0;
    for (const { mesh, height, altitude } of layers) {
      height.value = altitude * settings.highAltitude;
      mesh.position.y = height.value;
    }
  }

  return { group, update };
}
