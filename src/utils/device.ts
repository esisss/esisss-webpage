export type DeviceKind = "mobile-touch" | "desktop";

function isBrowserEnvironment() {
	return typeof window !== "undefined" && typeof navigator !== "undefined";
}

/**
 * Detects whether current device should be treated as touch-mobile or desktop.
 * Safe for SSR/build-time usage.
 */
export function getDeviceKind(): DeviceKind {
	if (!isBrowserEnvironment()) {
		return "desktop";
	}

	const hasTouch = navigator.maxTouchPoints > 0 || "ontouchstart" in window;
	const isPrimaryTouchLike = window.matchMedia(
		"(pointer: coarse) and (hover: none)",
	).matches;

	return hasTouch && isPrimaryTouchLike ? "mobile-touch" : "desktop";
}

export function isMobileTouchableDevice() {
	return getDeviceKind() === "mobile-touch";
}

export function isDesktopDevice() {
	return getDeviceKind() === "desktop";
}
