import { animate, motionValue } from "motion";

export function initNavbarEffects() {
	const overlay = document.getElementById("scene-blur-overlay");
	const header = document.getElementById("site-header");
	const headerTitle = document.getElementById("site-header-title");

	if (!overlay && !header) {
		return;
	}

	const maxOverlayStrength = 1;
	const minTopStrength = 0.1;
	const midMaxStrength = 0.82;
	const headerProgress = motionValue(0);
	const overlayProgress = motionValue(minTopStrength);
	let headerAnimation: ReturnType<typeof animate> | null = null;
	let overlayAnimation: ReturnType<typeof animate> | null = null;

	const clamp = (value: number, min: number, max: number) => {
		return Math.min(Math.max(value, min), max);
	};

	const getHeaderProgress = () => {
		const revealDistance = window.innerHeight * 0.9;
		if (revealDistance <= 0) {
			return 0;
		}

		const viewportHeight = Math.max(window.innerHeight, 1);
		const maxScroll = Math.max(
			document.documentElement.scrollHeight - viewportHeight,
			0,
		);
		const lastZoneStart = Math.max(maxScroll - viewportHeight, 0);
		const scrollY = clamp(window.scrollY, 0, maxScroll);

		const revealProgress = clamp(scrollY / revealDistance, 0, 1);

		if (scrollY >= lastZoneStart) {
			const tailProgress = clamp(
				(scrollY - lastZoneStart) / Math.max(viewportHeight, 1),
				0,
				1,
			);
			return revealProgress * (1 - tailProgress);
		}

		return revealProgress;
	};

	const getOverlayProgress = () => {
		const viewportHeight = Math.max(window.innerHeight, 1);
		const maxScroll = Math.max(
			document.documentElement.scrollHeight - viewportHeight,
			0,
		);

		if (maxScroll <= 0) {
			return minTopStrength;
		}

		const lastZoneDistance = viewportHeight;
		const lastZoneStart = Math.max(maxScroll - lastZoneDistance, 0);
		const scrollY = clamp(window.scrollY, 0, maxScroll);

		if (scrollY >= lastZoneStart) {
			const tailProgress = clamp(
				(scrollY - lastZoneStart) / Math.max(lastZoneDistance, 1),
				0,
				1,
			);
			return midMaxStrength * (1 - tailProgress);
		}

		const preTailDistance = Math.max(lastZoneStart, 1);
		const preTailProgress = clamp(scrollY / preTailDistance, 0, 1);
		const rampPoint = 0.55;

		if (preTailProgress <= rampPoint) {
			const local = preTailProgress / rampPoint;
			return minTopStrength + (midMaxStrength - minTopStrength) * local;
		}

		return midMaxStrength;
	};

	const applyOverlayVisuals = (value: number) => {
		if (!overlay) {
			return;
		}

		const overlayStrength = value * maxOverlayStrength;
		overlay.style.setProperty(
			"--scene-overlay-strength",
			overlayStrength.toFixed(4),
		);
	};

	const applyHeaderVisuals = (value: number) => {
		if (header) {
			header.style.backgroundColor = `rgb(5 9 14 / ${value.toFixed(4)})`;
			header.style.borderBottomColor = `rgb(255 255 255 / ${(value * 0.18).toFixed(4)})`;
			header.style.backdropFilter = `blur(${(value * 10).toFixed(3)}px)`;
		}

		if (headerTitle) {
			const textOpacity = 0.72 + value * 0.28;
			const shadowOpacity = 0.35 + value * 0.35;
			headerTitle.style.color = `rgb(255 255 255 / ${textOpacity.toFixed(4)})`;
			headerTitle.style.textShadow = `0 2px 14px rgb(0 0 0 / ${shadowOpacity.toFixed(4)})`;
		}
	};

	const updateTarget = () => {
		headerAnimation?.stop();
		overlayAnimation?.stop();

		headerAnimation = animate(headerProgress, getHeaderProgress(), {
			duration: 0.35,
			ease: [0.22, 1, 0.36, 1],
		});

		overlayAnimation = animate(overlayProgress, getOverlayProgress(), {
			duration: 0.35,
			ease: [0.22, 1, 0.36, 1],
		});
	};

	headerProgress.on("change", applyHeaderVisuals);
	overlayProgress.on("change", applyOverlayVisuals);
	applyHeaderVisuals(0);
	applyOverlayVisuals(minTopStrength);
	window.addEventListener("scroll", updateTarget, { passive: true });
	window.addEventListener("resize", updateTarget);
	updateTarget();
}
