import * as THREE from "three";

import { moonPosition } from "./createSky";

// Use the animated surface normal before normal mapping so tiny texture
// details don't sparkle as the passenger moves.
const rimShader = `
  vec3 toEye = normalize(vViewPosition);
  vec3 toMoon = normalize((viewMatrix * vec4(rimMoonPosition, 1.0)).xyz);
  float grazing = 1.0 - clamp(dot(nonPerturbedNormal, toEye), 0.0, 1.0);
  float litEdge = smoothstep(-0.32, 0.32, dot(nonPerturbedNormal, toMoon));
  float warmth = smoothstep(0.025, 0.20, outgoingLight.r - outgoingLight.b);
  float rim = pow(grazing, 2.6) * litEdge * (1.0 - 0.88 * warmth);
  outgoingLight += vec3(0.53, 0.82, 1.0) * rimStrength * rim;
  #include <opaque_fragment>
`;

// Feed the moon into Three's direct lighting model so the material's albedo,
// normal map and roughness determine the highlight on wood and fabric.
const backlightShader = `
  #include <lights_fragment_begin>
  IncidentLight moonLight;
  moonLight.direction = normalize((viewMatrix * vec4(rimMoonPosition, 1.0)).xyz);
  moonLight.color = vec3(0.54, 0.78, 1.0) * rimStrength;
  moonLight.visible = true;
  RE_Direct(moonLight, geometryPosition, geometryNormal, geometryViewDir,
            geometryClearcoatNormal, material, reflectedLight);
`;

export function applyMoonRim(
  model: THREE.Object3D,
  strength: number,
  mode: "rim" | "backlight" = "rim",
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
    material.customProgramCacheKey = () => `moon-${mode}`;
    material.onBeforeCompile = (shader) => {
      shader.uniforms.rimMoonPosition = { value: moonPosition };
      shader.uniforms.rimStrength = { value: strength };
      shader.fragmentShader = `
        uniform vec3 rimMoonPosition;
        uniform float rimStrength;
        ${shader.fragmentShader}
      `.replace(
        mode === "backlight" ? "#include <lights_fragment_begin>" : "#include <opaque_fragment>",
        mode === "backlight" ? backlightShader : rimShader,
      );
    };
  }
}
