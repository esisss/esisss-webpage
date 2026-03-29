export type ScreenAnchorState = {
	x: number;
	y: number;
	visible: boolean;
	initialized: boolean;
};

export type ScreenAnchorTracker = {
	update(next: Partial<ScreenAnchorState>): void;
	getState(): ScreenAnchorState;
	subscribe(listener: (state: ScreenAnchorState) => void): () => void;
	destroy(): void;
};

const POSITION_EPSILON = 0.5;

function createScreenAnchorTracker(): ScreenAnchorTracker {
	let state: ScreenAnchorState = {
		x: 0,
		y: 0,
		visible: false,
		initialized: false,
	};

	const listeners = new Set<(state: ScreenAnchorState) => void>();

	const hasMeaningfulChange = (
		prev: ScreenAnchorState,
		next: ScreenAnchorState,
	) => {
		if (prev.visible !== next.visible) {
			return true;
		}

		if (prev.initialized !== next.initialized) {
			return true;
		}

		return (
			Math.abs(prev.x - next.x) >= POSITION_EPSILON ||
			Math.abs(prev.y - next.y) >= POSITION_EPSILON
		);
	};

	return {
		update(next) {
			const nextState: ScreenAnchorState = {
				...state,
				...next,
			};

			if (!hasMeaningfulChange(state, nextState)) {
				return;
			}

			state = nextState;

			for (const listener of listeners) {
				listener(state);
			}
		},
		getState() {
			return state;
		},
		subscribe(listener) {
			listeners.add(listener);

			return () => {
				listeners.delete(listener);
			};
		},
		destroy() {
			listeners.clear();
		},
	};
}

export const ralofBubbleTracker = createScreenAnchorTracker();
