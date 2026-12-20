import * as THREE from "three";
import moonTextureUrl from "../../assets/moonnobg.png?url";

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

export const moonlight = new THREE.Color(0xffefd0);

function createMoon() {
  const glowTexture = createMoonGlowTexture();
  const moonRenderBaseOrder = 10_000;

  const loader = new THREE.TextureLoader();
  const moonTexture = loader.load(moonTextureUrl);
  moonTexture.colorSpace = THREE.SRGBColorSpace;

  const moonMaterial = new THREE.MeshBasicMaterial({
    map: moonTexture,
    color: moonlight,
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
      diffuseColor.rgb = mix(diffuse, vec3(1.0), 0.38)
                       * (0.74 + 0.30 * sqrt(lunarAlbedo));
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
    color: moonlight,
    transparent: true,
    opacity: 0.34,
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
    color: moonlight,
    transparent: true,
    opacity: 0.28,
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

  const moonLight = new THREE.PointLight(moonlight, 8.5, 1800, 1.35);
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

export function createSky() {
  // We use a large sphere to represent the sky dome
  const geometry = new THREE.SphereGeometry(500, 32, 16);
  // Invert the geometry so we see the inside of the sphere
  geometry.scale(-2, 2, 2);

  // Cold gray-blue sky color
  const material = new THREE.MeshBasicMaterial({
    color: 0x8a9bad,
    fog: false, // Sky shouldn't be affected by scene fog
  });

  const sky = new THREE.Mesh(geometry, material);
  const { moonGroup, update } = createMoon();
  sky.add(moonGroup);
  sky.userData.update = update;
  return sky;
}
