import * as THREE from "three";

import { mistNoise } from "./createMistNoise";
import { mistWind } from "./createMistWind";
import { lakeLevel, swellShader } from "./lakeSurface";
import { type createMistLighting, mistLighting } from "./mistLighting";
import { type SceneDepth, softOcclusion } from "./sceneDepth";

const vertexShader = `
${swellShader}
varying vec2 local;
varying vec2 lakeXZ;

void main() {
  local = uv * 2.0 - 1.0;
  vec4 point = modelMatrix * vec4(position, 1.0);
  lakeXZ = point.xz;
  point.y += swellAt(lakeXZ).x;
  gl_Position = projectionMatrix * viewMatrix * point;
}
`;

const fragmentShader = `
${mistNoise}
${mistLighting}
${softOcclusion}
${mistWind}
uniform float age;
uniform float amount;
uniform float time;
varying vec2 local;
varying vec2 lakeXZ;

void main() {
  // Follow the same parcels of air as the standing banks.
  vec4 wind = windAt(lakeXZ);
  vec2 travel = wind.rg / (1.0 + length(wind.rg) / 1.4);
  vec2 source = lakeXZ - travel;
  vec2 p = source * vec2(0.2, 0.13) - vec2(time*0.22, time*0.26);
  float drift = cloudsAt(p*0.58).b;
  float folds = cloudsAt(p + drift).r;
  vec2 d = local - travel * vec2(0.058, -0.039) + vec2(drift, folds)*0.21;
  // Two banks roll outwards while a thinner veil follows the current.
  float spread = 0.50*smoothstep(0.0, 1.0, age);
  vec2 edge = vec2(abs(d.x) - spread, d.y - 0.18*d.x*d.x);
  float bank = exp(-dot(edge*vec2(8.0, 2.5), edge));
  float veil = exp(-3.8*dot(d,d));
  vec2 fade = 1.0 - smoothstep(vec2(0.54, 0.28), vec2(1.0), abs(local));
  float feather = fade.x * fade.y;
  float alpha = amount * feather * (0.74*bank + 0.26*veil) * (0.78 + 0.53*folds);
  float compression = max(0.0, 1.0 + wind.a * wind.b * 1.2);
  vec3 scatter = scatteredLight(vec3(lakeXZ.x, ${lakeLevel} + 0.48, lakeXZ.y), folds);
  gl_FragColor = vec4((vec3(0.51,0.61,0.65) + 0.07*drift) * mistTint / neutralTint + scatter, min(alpha*compression, 0.85) * occlusion(1.0));
}
`;

export function createSurfaceMist(
  grain: { value: THREE.Texture },
  windMap: { value: THREE.Texture | null },
  lighting: ReturnType<typeof createMistLighting>,
  depth: SceneDepth,
) {
  const group = new THREE.Group();
  const geometry = new THREE.PlaneGeometry(2, 2, 32, 20);
  geometry.rotateX(-Math.PI / 2);
  const banks = Array.from({ length: 12 }, () => {
    const uniforms = {
      ...lighting,
      ...depth,
      grain,
      windMap,
      age: { value: 0 },
      amount: { value: 0 },
      time: { value: 0 },
    };
    const mesh = new THREE.Mesh(
      geometry,
      new THREE.ShaderMaterial({
        uniforms,
        vertexShader,
        fragmentShader,
        transparent: true,
        depthWrite: false,
      }),
    );
    // Composite over the lake banks, under the passing foreground fog.
    mesh.renderOrder = 9.5;
    mesh.visible = false;
    group.add(mesh);
    return { mesh, uniforms, start: new THREE.Vector3(), power: 0 };
  });

  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const hit = new THREE.Vector3();
  const surface = new THREE.Plane(new THREE.Vector3(0, 1, 0), -lakeLevel);
  let next = 0;
  const previous = new THREE.Vector3();
  const spacing = 7;
  let tracking = false;

  function update(
    delta: number,
    time: number,
    camera: THREE.PerspectiveCamera,
    cursor: THREE.Vector2,
    velocity: THREE.Vector2,
  ) {
    // Project the inertial cursor onto the lake, not the screen plane.
    if (velocity.y < -0.075) {
      ndc.copy(cursor).multiplyScalar(2).subScalar(1);
      ray.setFromCamera(ndc, camera);
      if (ray.ray.intersectPlane(surface, hit) && hit.z >= 58 && hit.z < 104) {
        // Fill gaps even when a fast swipe crosses several depths in one frame.
        if (!tracking) {
          previous.copy(hit);
          previous.z -= spacing;
          tracking = true;
        }
        while (hit.z - previous.z >= spacing) {
          previous.lerp(hit, spacing / (hit.z - previous.z));
          const bank = banks[next];
          next = (next + 1) % banks.length;
          bank.start.copy(previous);
          bank.power = THREE.MathUtils.smoothstep(-velocity.y, 0.075, 0.65);
          bank.uniforms.age.value = 0;
          bank.mesh.visible = true;
        }
      } else {
        tracking = false;
      }
    } else {
      tracking = false;
    }

    for (const { mesh, uniforms, start, power } of banks) {
      if (!mesh.visible) continue;
      uniforms.age.value += delta;
      const age = uniforms.age.value;
      if (age >= 3.4) {
        mesh.visible = false;
        continue;
      }
      const expansion = 1 - Math.exp(-1.55 * age);
      const size = (0.65 + 0.35 * power) * expansion;
      mesh.position.set(
        start.x + age * 0.9,
        lakeLevel + 0.48,
        start.z + 4 * size,
      );
      mesh.scale.set(2 + 8 * size, 1, 6 + 6 * size);
      uniforms.time.value = time;
      uniforms.amount.value =
        (0.08 + 0.14 * power) *
        THREE.MathUtils.smoothstep(age, 0, 0.22) *
        (1 - THREE.MathUtils.smoothstep(age, 0.4, 3.4));
    }
  }

  return { group, update };
}
