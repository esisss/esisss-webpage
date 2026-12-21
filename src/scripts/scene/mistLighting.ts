import * as THREE from "three";

import { moonGlow, moonPosition } from "./createSky";
import type { MistSettings } from "./mistSettings";

export function createMistLighting({ tint }: MistSettings) {
  return {
    mistTint: { value: tint },
    moonlight: { value: 1 },
    moon: { value: moonPosition },
    moonColor: { value: moonGlow },
    lamp: { value: new THREE.Vector3() },
    lampColor: { value: new THREE.Color() },
    warmth: { value: 0 },
  };
}

// The moon hangs high, so its light fades away from it in every direction. A
// column down to the water would look like headlights behind the mist.
// The lantern only scatters in mist physically close to the boat.
export const mistLighting = `
uniform vec3 moon;
uniform vec3 moonColor;
uniform vec3 lamp;
uniform vec3 lampColor;
uniform float warmth;
uniform vec3 mistTint;
uniform float moonlight;
// Layers with a shade of their own shift along with the mist by this ratio.
const vec3 neutralTint = vec3(0.41, 0.50, 0.535);

vec3 scatteredLight(vec3 point, float detail) {
  float facing = max(dot(normalize(point - cameraPosition), normalize(moon - cameraPosition)), 0.0);
  float silver = 0.02 + 0.13*pow(facing, 9.0);
  vec3 delta = point - lamp;
  // Fog droplets scatter every wavelength alike, unlike blue-tinted smoke.
  vec3 light = moonColor*silver*moonlight;
  float r2 = dot(delta, delta);
  if (warmth > 0.0 && r2 < 676.0) {
    // Forward scattering peaks when the lantern is behind the moving wisp.
    vec3 toEye = normalize(cameraPosition - point);
    float mu = clamp(dot(delta, toEye) * inversesqrt(max(r2, 0.01)), -1.0, 1.0);
    const float g = 0.55;
    float inv = inversesqrt(1.0 + g*g - 2.0*g*mu);
    float phase = (1.0 - g*g) * inv*inv*inv;
    float falloff = (1.0 - smoothstep(225.0, 676.0, r2)) * 64.0 / (36.0 + r2);
    light += lampColor * vec3(1.0, 0.72, 0.4) * warmth * falloff * (0.58 + 0.30*phase);
  }
  return light * clamp(0.87 + 0.68*detail, 0.35, 1.38);
}
`;
