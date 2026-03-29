const DEFAULT_CHAR_INTERVAL_MS = 24;
const DEFAULT_START_DELAY_MS = 100;
const PUNCTUATION_DELAY_MULTIPLIER = 4.8;
const LONG_PUNCTUATION_DELAY_MULTIPLIER = 6.2;
const WHITESPACE_DELAY_MULTIPLIER = 0.65;

export interface AnimateRalofBubbleTextOptions {
	charIntervalMs?: number;
	startDelayMs?: number;
	onComplete?: () => void;
}

export interface RalofBubbleTextAnimationController {
	cancel: () => void;
	complete: () => void;
}

export function animateRalofBubbleText(
	element: HTMLElement,
	text: string,
	options: AnimateRalofBubbleTextOptions = {},
): RalofBubbleTextAnimationController {
	const {
		charIntervalMs = DEFAULT_CHAR_INTERVAL_MS,
		startDelayMs = DEFAULT_START_DELAY_MS,
		onComplete,
	} = options;

	const prefersReducedMotion =
		typeof window !== "undefined" &&
		window.matchMedia("(prefers-reduced-motion: reduce)").matches;

	const glyphs = Array.from(text);
	const safeInterval = Math.max(charIntervalMs, 1);

	const getDelayForGlyph = (glyph: string) => {
		if (glyph === "." || glyph === "," || glyph === ";" || glyph === ":") {
			return safeInterval * PUNCTUATION_DELAY_MULTIPLIER;
		}

		if (glyph === "!" || glyph === "?" || glyph === "…") {
			return safeInterval * LONG_PUNCTUATION_DELAY_MULTIPLIER;
		}

		if (/\s/.test(glyph)) {
			return safeInterval * WHITESPACE_DELAY_MULTIPLIER;
		}

		return safeInterval;
	};

	let timeoutId = 0;
	let lastCount = -1;
	let glyphIndex = 0;
	let cancelled = false;
	let finished = false;

	const finalize = () => {
		if (finished) {
			return;
		}

		finished = true;
		onComplete?.();
	};

	const renderCount = (count: number) => {
		if (count === lastCount) {
			return;
		}

		lastCount = count;
		element.textContent = glyphs.slice(0, count).join("");
	};

	if (prefersReducedMotion) {
		element.textContent = text;
		finalize();
		return {
			cancel: () => {},
			complete: () => {},
		};
	}

	renderCount(0);

	const step = () => {
		if (cancelled) {
			return;
		}

		glyphIndex += 1;
		renderCount(glyphIndex);

		if (glyphIndex < glyphs.length) {
			const delay = getDelayForGlyph(glyphs[glyphIndex - 1]);
			timeoutId = window.setTimeout(step, delay);
			return;
		}

		finalize();
	};

	timeoutId = window.setTimeout(
		() => {
			if (cancelled) {
				return;
			}

			step();
		},
		Math.max(startDelayMs, 0),
	);

	const cancel = () => {
		cancelled = true;
		window.clearTimeout(timeoutId);
	};

	const complete = () => {
		if (cancelled || finished) {
			return;
		}

		window.clearTimeout(timeoutId);
		glyphIndex = glyphs.length;
		renderCount(glyphs.length);
		finalize();
	};

	return {
		cancel,
		complete,
	};
}
