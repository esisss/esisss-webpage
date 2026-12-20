import * as THREE from "three";

// Sample both sides in boat-local space before the lamp and passenger are added.
// Rows cover the draft range, columns run along the keel from stern to bow.
export function createHullProfile(model: THREE.Group) {
  const columns = 128;
  const rows = 16;
  const data = new Uint8Array(columns * rows * 2);
  const ray = new THREE.Raycaster();
  const hits: THREE.Intersection[] = [];
  model.updateMatrixWorld(true);
  for (let row = 0; row < rows; row++) {
    const height = ((row + 0.5) / rows) * 2;
    for (let col = 0; col < columns; col++) {
      const z = ((col + 0.5) / columns - 0.5) * 32;
      for (let side = 0; side < 2; side++) {
        const sign = side === 0 ? 1 : -1;
        ray.ray.origin.set(sign * 6, height, z);
        ray.ray.direction.set(-sign, 0, 0);
        hits.length = 0;
        ray.intersectObject(model, true, hits);
        if (hits.length) {
          const width = Math.max(0, sign * hits[0].point.x);
          data[(row * columns + col) * 2 + side] = Math.round(
            (width * 255) / 6,
          );
        }
      }
    }
  }
  const profile = new THREE.DataTexture(data, columns, rows, THREE.RGFormat);
  profile.minFilter = profile.magFilter = THREE.LinearFilter;
  profile.needsUpdate = true;
  return profile;
}
