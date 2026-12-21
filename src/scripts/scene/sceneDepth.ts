import * as THREE from "three";

export type SceneDepth = ReturnType<typeof createSceneDepth>;

export function createSceneDepth() {
  return {
    sceneDepth: { value: null as THREE.Texture | null },
    // Full-resolution pixels per mist pixel, and the camera clip distances.
    depthScale: { value: new THREE.Vector2(1, 1) },
    clip: { value: new THREE.Vector2(1, 1000) },
  };
}

// The mist and its upsampling must read exactly the same depth texel.
export const sceneDepthShader = `
uniform sampler2D sceneDepth;
uniform vec2 depthScale;
uniform vec2 clip;

float viewDistance(float depth) {
  return clip.x * clip.y / (clip.y - depth * (clip.y - clip.x));
}

float distanceAtCell(vec2 center) {
  return viewDistance(texelFetch(sceneDepth, ivec2(center * depthScale + 0.01), 0).r);
}
`;

// Dissolve the mist over a distance instead of slicing it against geometry.
export const softOcclusion = `
${sceneDepthShader}
float occlusion(float range) {
  return smoothstep(0.0, range, distanceAtCell(gl_FragCoord.xy) - 1.0 / gl_FragCoord.w);
}
`;
