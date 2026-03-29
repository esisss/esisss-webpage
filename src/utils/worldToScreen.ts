import * as THREE from "three";

export type WorldToScreenResult = {
	x: number;
	y: number;
	visible: boolean;
};

export function worldToScreen(
	object: THREE.Object3D,
	camera: THREE.Camera,
	viewportWidth: number,
	viewportHeight: number,
	out?: THREE.Vector3,
): WorldToScreenResult {
	const projected = out ?? new THREE.Vector3();
	object.getWorldPosition(projected);
	projected.project(camera);

	const x = (projected.x * 0.5 + 0.5) * viewportWidth;
	const y = (-projected.y * 0.5 + 0.5) * viewportHeight;
	const visible =
		projected.z >= -1 &&
		projected.z <= 1 &&
		projected.x >= -1 &&
		projected.x <= 1 &&
		projected.y >= -1 &&
		projected.y <= 1;

	return {
		x,
		y,
		visible,
	};
}
