import { type ReactNode, useContext } from "react";
import { FlipLoopContext, FlipSectionContext } from "./ScrollFlipCard";

interface HoldBetweenSections {
	startSectionId: string;
	endSectionId: string;
}

export interface FlipFaceContentConfig {
	node: ReactNode;
	holdBetweenSections?: HoldBetweenSections;
}

export type FlipFaceContentItem = ReactNode | FlipFaceContentConfig;

interface ScrollFlipFaceProps {
	/** Array of content for each flip loop. Cycles if fewer items than flips. */
	contents: FlipFaceContentItem[];
	/** "front" (0°) or "back" (180°) */
	side: "front" | "back";
	className?: string;
}

function isContentConfig(
	item: FlipFaceContentItem,
): item is FlipFaceContentConfig {
	return typeof item === "object" && item !== null && "node" in item;
}

function isSectionWithinRange(
	activeSectionId: string | null,
	sectionOrder: string[],
	range?: HoldBetweenSections,
) {
	if (!activeSectionId || !range) {
		return false;
	}

	const activeIndex = sectionOrder.indexOf(activeSectionId);
	const startIndex = sectionOrder.indexOf(range.startSectionId);
	const endIndex = sectionOrder.indexOf(range.endSectionId);

	if (activeIndex === -1 || startIndex === -1 || endIndex === -1) {
		return false;
	}

	return activeIndex >= startIndex && activeIndex <= endIndex;
}

/**
 * A face of the ScrollFlipCard.
 * Renders content from the contents array based on the current flip loop.
 * Content cycles if there are fewer items than flips.
 */
export function ScrollFlipFace({
	contents,
	side,
	className = "",
}: ScrollFlipFaceProps) {
	const currentLoop = useContext(FlipLoopContext);
	const { activeSectionId, sectionOrder } = useContext(FlipSectionContext);
	const rotation = side === "front" ? 0 : 180;

	if (contents.length === 0) {
		return null;
	}

	const normalizedContents = contents.map((item) => {
		if (isContentConfig(item)) {
			return item;
		}

		return { node: item };
	});

	// Update content only while this side is hidden.
	// `currentLoop` increments every 180deg (half turn).
	// - front content should advance every 360deg, at odd half-turns (when front is hidden)
	// - back content should advance every 360deg, at even half-turns (when back is hidden)
	const sideLoop =
		side === "front"
			? Math.floor((currentLoop + 1) / 2)
			: Math.floor(currentLoop / 2);
	const defaultContentIndex = sideLoop % normalizedContents.length;

	const holdContentIndex = normalizedContents.findIndex((item) => {
		return isSectionWithinRange(
			activeSectionId,
			sectionOrder,
			item.holdBetweenSections,
		);
	});

	const contentIndex =
		holdContentIndex >= 0 ? holdContentIndex : defaultContentIndex;
	const content = normalizedContents[contentIndex]?.node;

	return (
		<div
			className={`absolute inset-0 [backface-visibility:hidden] ${className}`}
			style={{ transform: `rotateY(${rotation}deg)` }}
		>
			<div className="pointer-events-none absolute inset-0 rounded-2xl border border-white/8" />
			<div
				className="pointer-events-none absolute inset-0 z-20 transition-opacity duration-200"
				style={{
					opacity: "var(--glow-opacity)",
					backgroundImage:
						"radial-gradient(circle at var(--glow-x) var(--glow-y), rgba(255, 255, 255, 0.14), rgba(255, 255, 255, 0) 42%)",
				}}
			/>
			<div
				className="pointer-events-none absolute inset-0 z-30 rounded-2xl p-px transition-opacity duration-200"
				style={{
					opacity: "calc(var(--glow-opacity) * 0.9)",
					backgroundImage:
						"radial-gradient(circle at var(--glow-x) var(--glow-y), rgba(255, 255, 255, 0.55), rgba(255, 255, 255, 0.12) 22%, rgba(255, 255, 255, 0) 44%)",
					WebkitMask:
						"linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)",
					WebkitMaskComposite: "xor",
					maskComposite: "exclude",
				}}
			/>
			<div
				className="relative z-10 h-full w-full transition-[text-shadow] duration-200"
				style={{
					textShadow:
						"0 0 calc(var(--glow-opacity) * 10px) rgba(255, 255, 255, 0.24), 0 0 calc(var(--glow-opacity) * 2px) rgba(255, 255, 255, 0.35)",
				}}
			>
				{content}
			</div>
		</div>
	);
}
