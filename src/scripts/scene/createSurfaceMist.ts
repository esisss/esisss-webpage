import * as THREE from "three";

import { lakeLevel, swellShader } from "./lakeSurface";
import { type createMistLighting, mistLighting } from "./mistLighting";

const vertexShader = `
${swellShader}
varying vec2 local;
varying vec2 lakeXZ;
varying vec3 projected;

void main() {
  local = uv * 2.0 - 1.0;
  vec4 point = modelMatrix * vec4(position, 1.0);
  lakeXZ = point.xz;
  point.y += swellAt(lakeXZ).x;
  gl_Position = projectionMatrix * viewMatrix * point;
  projected = vec3(gl_Position.xy, gl_Position.w) / projectionMatrix[1][1];
}
`;

const fragmentShader = `
${mistLighting}
uniform sampler2D grain;
uniform sampler2D windMap;
uniform float age;
uniform float amount;
uniform float time;
varying vec2 local;
varying vec2 lakeXZ;
varying vec3 projected;

float noise(vec2 p) {
  vec2 f = fract(p);
  return texture2D(grain, (floor(p) + f*f*(3.0-2.0*f) + 0.5)/256.0).r - 0.5;
}

void main() {
  if (cameraPosition.y < ${lakeLevel}) discard;
  // Follow the same advected parcels as the vertical mist. Convert their
  // screen travel to lake units, limiting depth stretch at grazing angles.
  vec2 windUV = 0.5 + 0.5 * projected.xy / projected.z;
  vec4 wind = texture2D(windMap, windUV);
  vec2 travel = wind.rg * (2.0 * projected.z);
  travel.y *= -1.65;
  travel /= 1.0 + length(travel) / 6.0;
  vec2 source = lakeXZ - travel;
  vec2 p = source * vec2(0.18, 0.31) - vec2(time*0.22, time*0.62);
  float drift = noise(p*0.58);
  float folds = noise(p + drift) + 0.46*noise(p*2.3 + drift*1.7);
  vec2 d = local - travel * vec2(0.058, -0.039) + vec2(drift, folds)*0.21;
  // Two banks roll outwards while a thinner veil follows the current.
  float spread = 0.50*smoothstep(0.0, 1.0, age);
  vec2 edge = vec2(abs(d.x) - spread, d.y - 0.18*d.x*d.x);
  float bank = exp(-dot(edge*vec2(8.0, 2.5), edge));
  float veil = exp(-3.8*dot(d,d));
  vec2 fade = 1.0 - smoothstep(vec2(0.54, 0.28), vec2(1.0), abs(local));
  float feather = fade.x * fade.y;
  float alpha = amount * feather * (0.74*bank + 0.26*veil) * (0.78 + 0.53*folds);
  float compression = 1.0 + wind.a * wind.b * 0.85;
  vec3 scatter = scatteredLight(vec3(lakeXZ.x, ${lakeLevel} + 0.48, lakeXZ.y), folds);
  gl_FragColor = vec4(vec3(0.44,0.62,0.72) + 0.07*drift + scatter, min(alpha*compression, 0.85));
}
`;

export function createSurfaceMist(
  grain: THREE.Texture,
  windMap: { value: THREE.Texture | null },
  lighting: ReturnType<typeof createMistLighting>,
) {
  const group = new THREE.Group();
  const geometry = new THREE.PlaneGeometry(2, 2, 32, 20);
  geometry.rotateX(-Math.PI / 2);
  const banks = Array.from({ length: 12 }, () => {
    const uniforms = {
      ...lighting,
      grain: { value: grain },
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
  const spacing = 10;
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
      if (ray.ray.intersectPlane(surface, hit) && hit.z >= 36 && hit.z < 104) {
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
        start.z + 7 * size,
      );
      mesh.scale.set(3 + 19 * size, 1, 9 + 13 * size);
      uniforms.time.value = time;
      uniforms.amount.value =
        (0.15 + 0.24 * power) *
        THREE.MathUtils.smoothstep(age, 0, 0.22) *
        (1 - THREE.MathUtils.smoothstep(age, 0.4, 3.4));
    }
  }

  return { group, update };
}
