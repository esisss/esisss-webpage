import * as THREE from "three";
import moonTextureUrl from "../../assets/moonnobg.png?url";
import { mistNoise } from "./createMistNoise";

function createMoonGlowTexture(size = 256) {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;

  const context = canvas.getContext("2d");
  if (!context) {
    const fallback = new THREE.Texture();
    fallback.needsUpdate = true;
    return fallback;
  }

  const center = size / 2;
  const gradient = context.createRadialGradient(
    center,
    center,
    0,
    center,
    center,
    center,
  );
  gradient.addColorStop(0.0, "rgba(255, 255, 255, 0.95)");
  gradient.addColorStop(0.3, "rgba(255, 255, 255, 0.65)");
  gradient.addColorStop(0.65, "rgba(255, 255, 255, 0.28)");
  gradient.addColorStop(1.0, "rgba(255, 255, 255, 0)");

  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

export const moonPosition = new THREE.Vector3(118, 300, -680);

// Everything the moon lights shares a paler shade of its ivory.
const moonDisc = new THREE.Color(0xffeecf);
export const moonGlow = new THREE.Color(0xf4e4c8);

function createMoon() {
  const glowTexture = createMoonGlowTexture();
  const moonRenderBaseOrder = 10_000;

  const loader = new THREE.TextureLoader();
  const moonTexture = loader.load(moonTextureUrl);
  moonTexture.colorSpace = THREE.SRGBColorSpace;

  const moonMaterial = new THREE.MeshBasicMaterial({
    map: moonTexture,
    color: moonDisc,
    transparent: true,
    opacity: 1,
    depthWrite: false,
    depthTest: false,
    toneMapped: false,
    fog: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
  });

  // Preserve crater detail while bringing the warm source photo into the
  // same ivory palette as the halo and its reflection.
  moonMaterial.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <map_fragment>",
      `
      #include <map_fragment>
      float lunarAlbedo = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
      diffuseColor.rgb = mix(diffuse, vec3(1.0), 0.42)
                       * (0.65 + 0.33 * sqrt(lunarAlbedo));
      `,
    );
  };

  const moonMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(65, 36),
    moonMaterial,
  );
  moonMesh.position.copy(moonPosition);
  moonMesh.lookAt(0, 0, 0);
  moonMesh.renderOrder = moonRenderBaseOrder + 1;
  moonMesh.frustumCulled = false;

  const glowMaterial = new THREE.SpriteMaterial({
    map: glowTexture,
    color: moonGlow,
    transparent: true,
    opacity: 0.12,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: false,
    toneMapped: false,
    fog: false,
  });
  const glowSprite = new THREE.Sprite(glowMaterial);
  glowSprite.position.copy(moonMesh.position);
  glowSprite.scale.set(210, 210, 1);
  glowSprite.renderOrder = moonRenderBaseOrder;
  glowSprite.frustumCulled = false;

  const coreGlowMaterial = new THREE.SpriteMaterial({
    map: glowTexture,
    color: moonGlow,
    transparent: true,
    opacity: 0.07,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: false,
    toneMapped: false,
    fog: false,
  });
  const coreGlowSprite = new THREE.Sprite(coreGlowMaterial);
  coreGlowSprite.position.copy(moonMesh.position);
  coreGlowSprite.scale.set(84, 84, 1);
  coreGlowSprite.renderOrder = moonRenderBaseOrder;
  coreGlowSprite.frustumCulled = false;

  const moonLight = new THREE.PointLight(moonGlow, 8.5, 1800, 1.35);
  moonLight.position.copy(moonMesh.position);

  const moonGroup = new THREE.Group();
  moonGroup.add(glowSprite);
  moonGroup.add(coreGlowSprite);
  moonGroup.add(moonMesh);
  moonGroup.add(moonLight);

  const eye = new THREE.Vector3();
  const update = (camera: THREE.Camera) => {
    moonMesh.lookAt(camera.getWorldPosition(eye));
  };

  return { moonGroup, update };
}

const skyVertexShader = `
varying vec3 world;
void main() {
  world = (modelMatrix * vec4(position, 1.0)).xyz;
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}
`;

const skyFragmentShader = `
${mistNoise}
uniform vec3 moon;
uniform vec3 moonColor;
uniform float drift;
varying vec3 world;

void main() {
  vec3 ray = normalize(world - cameraPosition);
  // Low clouds flatten into long banks toward the horizon.
  float climb = max(ray.y, 0.0);
  vec2 p = vec2(ray.x / (0.5 + 0.5 * climb) * 3.4 - drift, climb * 7.0);
  vec2 warp = cloudsLevel(p * 0.4 + 7.1, 0.0).ba;
  float broad = cloudsLevel(p * vec2(0.62, 0.8) + warp * 0.7, 0.0).r;
  float fine = cloudsLevel(p * vec2(1.5, 1.9) + warp - vec2(drift * 0.5, 0.0), 0.5).g;
  float cloud = smoothstep(-0.55, 0.75, broad + 0.28 * fine);

  vec3 color = mix(vec3(0.35, 0.45, 0.51), vec3(0.27, 0.36, 0.42), smoothstep(0.02, 0.5, climb));
  color *= 0.82 + 0.40 * cloud;
  // Thin cloud around the moon catches its light.
  float facing = max(dot(ray, normalize(moon - cameraPosition)), 0.0);
  float halo = 0.08 * pow(facing, 60.0) + 0.05 * pow(facing, 900.0);
  color += moonColor * halo * (0.45 + 0.8 * cloud);
  gl_FragColor = vec4(color, 1.0);
}
`;

export function createSky(grain: { value: THREE.Texture }) {
  // We use a large sphere to represent the sky dome
  const geometry = new THREE.SphereGeometry(500, 32, 16);
  // Invert the geometry so we see the inside of the sphere
  geometry.scale(-2, 2, 2);

  const drift = { value: 0 };
  const material = new THREE.ShaderMaterial({
    uniforms: { grain, drift, moon: { value: moonPosition }, moonColor: { value: moonGlow } },
    vertexShader: skyVertexShader,
    fragmentShader: skyFragmentShader,
  });

  const sky = new THREE.Mesh(geometry, material);
  // Drawn after the rest of the solid scene, which hides most of the clouds.
  sky.renderOrder = 1;
  const { moonGroup, update } = createMoon();
  sky.add(moonGroup);
  sky.userData.update = (delta: number, camera: THREE.Camera) => {
    drift.value += delta * 0.004;
    update(camera);
  };
  return sky;
}
