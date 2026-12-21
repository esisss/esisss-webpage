import * as THREE from "three";

import { moonGlow, moonPosition } from "./createSky";
import { softClip } from "./softClip";

export interface MoonRimOptions {
  /** Thin cool line along the silhouettes that face the moon. */
  rim?: number;
  /** Moonlight that follows the normal map and roughness of the material. */
  backlight?: number;
}

// Use the animated surface normal before normal mapping so tiny texture
// details don't sparkle as the passenger moves.
const rimShader = `
  vec3 toEye = normalize(vViewPosition);
  vec3 toMoon = normalize((viewMatrix * vec4(rimMoonPosition, 1.0)).xyz);
  float grazing = 1.0 - clamp(dot(nonPerturbedNormal, toEye), 0.0, 1.0);
  float litEdge = smoothstep(-0.32, 0.32, dot(nonPerturbedNormal, toMoon));
#ifdef MOON_BACKLIGHT
  // Open up the shades between the fire and the moon, as a painter would.
  outgoingLight = pow(max(outgoingLight, 0.0), vec3(0.76));
  outgoingLight = mix(vec3(dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722))), outgoingLight, 0.86);
#endif
  float warmth = smoothstep(0.025, 0.20, outgoingLight.r - outgoingLight.b);
  float rim = pow(grazing, 3.2) * litEdge * (1.0 - 0.88 * warmth);
  outgoingLight = softClip(outgoingLight + mix(vec3(0.45, 0.80, 1.0), rimMoonColor, 0.55) * rimStrength * rim);
  #include <opaque_fragment>
`;

// Feed the moon into Three's direct lighting model so the material's albedo,
// normal map and roughness determine the highlight on wood and fabric.
const backlightShader = `
  #include <lights_fragment_begin>
  IncidentLight moonLight;
  moonLight.direction = normalize((viewMatrix * vec4(rimMoonPosition, 1.0)).xyz);
  moonLight.color = mix(vec3(0.48, 0.78, 1.0), rimMoonColor, 0.55) * backlightStrength;
  moonLight.visible = true;
  RE_Direct(moonLight, geometryPosition, geometryNormal, geometryViewDir,
            geometryClearcoatNormal, material, reflectedLight);
`;

export function applyMoonRim(
  model: THREE.Object3D,
  { rim = 0, backlight = 0 }: MoonRimOptions,
) {
  const materials = new Set<THREE.MeshStandardMaterial>();
  model.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    const list = Array.isArray(child.material) ? child.material : [child.material];
    for (const material of list) {
      if (material instanceof THREE.MeshStandardMaterial) materials.add(material);
    }
  });

  for (const material of materials) {
    material.customProgramCacheKey = () => (backlight ? "moon-backlight" : "moon-rim");
    material.onBeforeCompile = (shader) => {
      shader.uniforms.rimMoonPosition = { value: moonPosition };
      shader.uniforms.rimMoonColor = { value: moonGlow };
      shader.uniforms.rimStrength = { value: rim };
      shader.uniforms.backlightStrength = { value: backlight };
      let { fragmentShader } = shader;
      if (backlight) {
        fragmentShader = fragmentShader.replace("#include <lights_fragment_begin>", backlightShader);
      }
      shader.fragmentShader = `
        ${backlight ? "#define MOON_BACKLIGHT" : ""}
        uniform vec3 rimMoonPosition;
        uniform vec3 rimMoonColor;
        uniform float rimStrength;
        uniform float backlightStrength;
        ${softClip}
        ${fragmentShader.replace("#include <opaque_fragment>", rimShader)}
      `;
    };
  }
}
