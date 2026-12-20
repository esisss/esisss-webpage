import type { Group } from "three";

export interface PointerPosition {
	x: number;
	y: number;
}

let targetX = 0;
let targetY = 0;
let smoothX = 0;
let smoothY = 0;
const pointerTarget: PointerPosition = { x: 0, y: 0 };

export function initPointer() {
	// Listen to mouse, pen and touch movement and normalize from -1 to 1 (0 at center)
	window.addEventListener("pointermove", (e) => {
		targetX = (e.clientX / window.innerWidth) * 2 - 1;
		targetY = -(e.clientY / window.innerHeight) * 2 + 1; // Y is inverted in screen space
	});
}

// Latest raw pointer position in normalized device coordinates (-1 to 1).
// Returns a shared object to keep per-frame reads allocation-free.
export function getPointerTarget(): Readonly<PointerPosition> {
	pointerTarget.x = targetX;
	pointerTarget.y = targetY;
	return pointerTarget;
}

export function updateParallax(rig: Group, delta: number) {
	// Keep camera easing consistent across frame rates.
	const damping = 1 - Math.exp(-3.5 * delta);

	// Interpolate towards target
	smoothX += (targetX - smoothX) * damping;
	smoothY += (targetY - smoothY) * damping;

	// Apply minimal rotation multipliers (radians)
	rig.rotation.y = -smoothX * 0.012; // Pan left/right
	rig.rotation.x = -smoothY * 0.006; // Pan up/down slightly
}

export function resetParallax(rig?: Group) {
	targetX = 0;
	targetY = 0;
	smoothX = 0;
	smoothY = 0;

	if (rig) {
		rig.rotation.y = 0;
		rig.rotation.x = 0;
	}
}
