import * as THREE from "three";

export function createCameraRig(fov: number, aspect: number) {
  const rig = new THREE.Group();

  // Create camera with cinematic FOV
  const camera = new THREE.PerspectiveCamera(fov, aspect, 10, 1500);

  function frameScene(aspectRatio: number) {
    // Pull back and center the hull as the horizontal field of view narrows.
    const portrait = 1 - THREE.MathUtils.smoothstep(aspectRatio, 0.45, 0.87);
    const narrow = Math.max(0, 0.45 - aspectRatio);
    camera.aspect = aspectRatio;
    camera.position.set(-1 - 6.8 * portrait, 2.3, 111 + 12 * portrait + narrow * 120);
    camera.rotation.x = -Math.PI / 65 + 0.024 * portrait;
    camera.updateProjectionMatrix();
  }
  frameScene(aspect);

  rig.add(camera);

  // Position rig
  rig.position.set(0, 1, 15);

  return { rig, camera, frameScene };
}
