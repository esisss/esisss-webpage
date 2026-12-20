import {
	motion,
	useMotionValue,
	useMotionValueEvent,
	useScroll,
	useSpring,
	useTransform,
} from "motion/react";
import {
	Children,
	type CSSProperties,
	createContext,
	isValidElement,
	type PointerEvent,
	type ReactNode,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import type {
	FlipFaceContentConfig,
	FlipFaceContentItem,
} from "./ScrollFlipFace";

interface ScrollFlipCardProps {
	children: ReactNode;
	className?: string;
	/**
	 * Number of 180° flips to perform during scroll.
	 * @default 1
	 */
	flips?: number;
	/**
	 * Where in the viewport the flip animation starts (0-1).
	 * 0 = top of viewport, 0.5 = center, 1 = bottom.
	 * @default 0.5
	 */
	startOffset?: number;
	/**
	 * Where in the viewport the flip animation ends (0-1).
	 * 0 = top of viewport, 0.5 = center, 1 = bottom.
	 * @default same as startOffset
	 */
	endOffset?: number;
	/**
	 * Maximum tilt angle for the Z-axis wobble effect (in degrees).
	 * Set to 0 to disable the wobble.
	 * @default 3
	 */
	wobbleAngle?: number;
	/**
	 * Number of wobble cycles during the full scroll.
	 * @default 1
	 */
	wobbleCycles?: number;
	/**
	 * Transition window around a hold boundary in vh units.
	 * @default 12
	 */
	holdBoundaryWindowVh?: number;
}

interface SectionBounds {
	id: string;
	top: number;
	bottom: number;
}

interface HoldRule {
	side: "front" | "back";
	startSectionId: string;
	endSectionId: string;
}

interface ResolvedHoldRule extends HoldRule {
	startTop: number;
	endBottom: number;
}

function isContentConfig(
	item: FlipFaceContentItem,
): item is FlipFaceContentConfig {
	return typeof item === "object" && item !== null && "node" in item;
}

function extractHoldRulesFromChildren(children: ReactNode): HoldRule[] {
	const rules: HoldRule[] = [];

	for (const child of Children.toArray(children)) {
		if (!isValidElement(child)) {
			continue;
		}

		const props = child.props as {
			side?: "front" | "back";
			contents?: FlipFaceContentItem[];
		};

		if (!props.side || !Array.isArray(props.contents)) {
			continue;
		}

		for (const item of props.contents) {
			if (!isContentConfig(item) || !item.holdBetweenSections) {
				continue;
			}

			rules.push({
				side: props.side,
				startSectionId: item.holdBetweenSections.startSectionId,
				endSectionId: item.holdBetweenSections.endSectionId,
			});
		}
	}

	return rules;
}

// Context to share currentLoop with ScrollFlipFace children
export const FlipLoopContext = createContext<number>(0);
export const FlipSectionContext = createContext<{
	activeSectionId: string | null;
	sectionOrder: string[];
}>({
	activeSectionId: null,
	sectionOrder: [],
});

export function ScrollFlipCard({
	children,
	className = "",
	flips = 1,
	startOffset = 0.5,
	endOffset,
	wobbleAngle = 3,
	wobbleCycles = 1,
	holdBoundaryWindowVh = 12,
}: ScrollFlipCardProps) {
	const containerRef = useRef<HTMLDivElement>(null);
	const [currentLoop, setCurrentLoop] = useState(0);
	const [activeSectionId, setActiveSectionId] = useState<string | null>(null);
	const [sectionBounds, setSectionBounds] = useState<SectionBounds[]>([]);
	const [sectionOrder, setSectionOrder] = useState<string[]>([]);

	const holdRules = useMemo(() => {
		return extractHoldRulesFromChildren(children);
	}, [children]);

	const resolvedHoldRules = useMemo<ResolvedHoldRule[]>(() => {
		return holdRules
			.map((rule) => {
				const startSection = sectionBounds.find(
					(section) => section.id === rule.startSectionId,
				);
				const endSection = sectionBounds.find(
					(section) => section.id === rule.endSectionId,
				);

				if (!startSection || !endSection) {
					return null;
				}

				return {
					...rule,
					startTop: startSection.top,
					endBottom: endSection.bottom,
				};
			})
			.filter((rule): rule is ResolvedHoldRule => rule !== null);
	}, [holdRules, sectionBounds]);

	useEffect(() => {
		let frameId = 0;
		let cachedBounds: SectionBounds[] = [];
		let cachedSignature = "";

		const getSectionBounds = () => {
			const sections = Array.from(
				document.querySelectorAll("main section[id]"),
			) as HTMLElement[];

			return sections
				.map((section) => {
					const rect = section.getBoundingClientRect();
					const top = rect.top + window.scrollY;
					const bottom = rect.bottom + window.scrollY;

					return {
						id: section.id,
						top,
						bottom,
					};
				})
				.filter((section) => section.id.length > 0);
		};

		const syncSectionBounds = () => {
			const nextBounds = getSectionBounds();
			const nextSignature = nextBounds
				.map((section) => {
					return `${section.id}:${Math.round(section.top)}:${Math.round(section.bottom)}`;
				})
				.join("|");

			if (nextSignature === cachedSignature) {
				return;
			}

			cachedSignature = nextSignature;
			cachedBounds = nextBounds;

			setSectionBounds(cachedBounds);
			setSectionOrder(cachedBounds.map((section) => section.id));
		};

		const updateActiveSection = () => {
			frameId = 0;
			if (cachedBounds.length === 0) {
				syncSectionBounds();
			}
			syncSectionBounds();

			const scrollCenterY = window.scrollY + window.innerHeight / 2;
			const activeSection = cachedBounds.find((section) => {
				return scrollCenterY >= section.top && scrollCenterY < section.bottom;
			});

			setActiveSectionId((previous) => {
				const next = activeSection?.id ?? null;
				return previous === next ? previous : next;
			});
		};

		const requestActiveSectionUpdate = () => {
			if (frameId !== 0) {
				return;
			}

			frameId = window.requestAnimationFrame(updateActiveSection);
		};

		const onResize = () => {
			syncSectionBounds();
			requestActiveSectionUpdate();
		};

		const mainElement = document.querySelector("main");
		const resizeObserver =
			typeof ResizeObserver !== "undefined"
				? new ResizeObserver(() => {
						onResize();
					})
				: null;

		if (mainElement && resizeObserver) {
			resizeObserver.observe(mainElement);
		}

		syncSectionBounds();
		updateActiveSection();

		window.addEventListener("scroll", requestActiveSectionUpdate, {
			passive: true,
		});
		window.addEventListener("resize", onResize);

		return () => {
			window.removeEventListener("scroll", requestActiveSectionUpdate);
			window.removeEventListener("resize", onResize);
			resizeObserver?.disconnect();
			if (frameId !== 0) {
				window.cancelAnimationFrame(frameId);
			}
		};
	}, []);

	const tiltXTarget = useMotionValue(0);
	const tiltYTarget = useMotionValue(0);

	const tiltX = useSpring(tiltXTarget, {
		stiffness: 180,
		damping: 24,
		mass: 0.35,
	});
	const tiltY = useSpring(tiltYTarget, {
		stiffness: 180,
		damping: 24,
		mass: 0.35,
	});

	const totalRotation = flips * 180;

	const startViewportPosition = `${startOffset * 100}%`;
	const endViewportPosition = `${(endOffset ?? startOffset) * 100}%`;

	const { scrollYProgress, scrollY } = useScroll({
		target: containerRef,
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		offset: [
			`start ${startViewportPosition}`,
			`end ${endViewportPosition}`,
		] as any,
	});

	// Track current loop based on scroll progress
	useMotionValueEvent(scrollYProgress, "change", (progress) => {
		const loop = Math.min(Math.floor(progress * flips), flips - 1);
		setCurrentLoop((prev) => (prev === loop ? prev : loop));
	});

	const rotateY = useTransform(() => {
		const baseRotation = scrollYProgress.get() * totalRotation;

		if (typeof window === "undefined" || resolvedHoldRules.length === 0) {
			return baseRotation;
		}

		const windowPx = Math.max(
			(window.innerHeight * holdBoundaryWindowVh) / 100,
			1,
		);
		const centerY = scrollY.get() + window.innerHeight / 2;
		const clamp01 = (value: number) => Math.min(Math.max(value, 0), 1);

		for (const rule of resolvedHoldRules) {
			const startBoundary = rule.startTop;
			const endBoundary = rule.endBottom;

			if (
				centerY < startBoundary - windowPx ||
				centerY > endBoundary + windowPx
			) {
				continue;
			}

			const sideRotation = rule.side === "front" ? 0 : 180;
			const previousSideRotation = sideRotation - 180;
			const nextSideRotation = sideRotation + 180;
			let holdRotation = sideRotation;
			let blend = 1;

			if (centerY <= startBoundary + windowPx) {
				const progress = clamp01(
					(centerY - (startBoundary - windowPx)) / (windowPx * 2),
				);
				holdRotation =
					previousSideRotation +
					(sideRotation - previousSideRotation) * progress;
				blend = progress;
			} else if (centerY < endBoundary - windowPx) {
				holdRotation = sideRotation;
				blend = 1;
			} else if (centerY <= endBoundary + windowPx) {
				const progress = clamp01(
					(centerY - (endBoundary - windowPx)) / (windowPx * 2),
				);
				holdRotation =
					sideRotation + (nextSideRotation - sideRotation) * progress;
				blend = 1 - progress;
			} else {
				holdRotation = nextSideRotation;
				blend = 0;
			}

			return baseRotation + (holdRotation - baseRotation) * clamp01(blend);
		}

		return baseRotation;
	});

	const rotateZ = useTransform(scrollYProgress, (progress) => {
		return Math.sin(progress * Math.PI * 2 * wobbleCycles) * wobbleAngle;
	});

	const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
		const rect = event.currentTarget.getBoundingClientRect();
		const x = event.clientX - rect.left;
		const y = event.clientY - rect.top;

		const percentX = x / rect.width;
		const percentY = y / rect.height;
		const offsetX = percentX - 0.5;
		const offsetY = percentY - 0.5;

		tiltYTarget.set(offsetX * 6);
		tiltXTarget.set(-offsetY * 6);
		event.currentTarget.style.setProperty("--glow-x", `${percentX * 100}%`);
		event.currentTarget.style.setProperty("--glow-y", `${percentY * 100}%`);
		event.currentTarget.style.setProperty("--glow-opacity", "1");
	};

	const handlePointerLeave = (event: PointerEvent<HTMLDivElement>) => {
		tiltXTarget.set(0);
		tiltYTarget.set(0);
		event.currentTarget.style.setProperty("--glow-opacity", "0");
	};

	return (
		<div ref={containerRef} className="relative h-full">
			<div className="sticky top-1/4 flex justify-center">
				<div
					className={`relative md:w-96 lg:w-120 md:h-120 lg:h-150 [perspective:1000px] ${className}`}
					onPointerMove={handlePointerMove}
					onPointerLeave={handlePointerLeave}
					style={
						{
							"--glow-x": "50%",
							"--glow-y": "50%",
							"--glow-opacity": "0",
						} as CSSProperties
					}
				>
					<motion.div
						className="relative h-full w-full"
						style={{
							rotateX: tiltX,
							rotateY: tiltY,
						}}
					>
						<motion.div
							className="relative h-full w-full [transform-style:preserve-3d]"
							style={{ rotateY, rotateZ }}
						>
							<FlipSectionContext.Provider
								value={{
									activeSectionId,
									sectionOrder,
								}}
							>
								<FlipLoopContext.Provider value={currentLoop}>
									{children}
								</FlipLoopContext.Provider>
							</FlipSectionContext.Provider>
						</motion.div>
					</motion.div>
				</div>
			</div>
		</div>
	);
}
