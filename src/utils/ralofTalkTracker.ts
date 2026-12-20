import type { RalofTalkPhase } from "../components/hooks/useRalofTalk";

export type RalofTalkState = {
	/** "answering" while a line is typing out, "idle" while awaiting a choice. */
	phase: RalofTalkPhase;
	nodeId: string | null;
};

export type RalofTalkTracker = {
	update(next: RalofTalkState): void;
	getState(): RalofTalkState;
	subscribe(listener: (state: RalofTalkState) => void): () => void;
};

// Bridges the React chat and the Three.js scene, which run as separate
// entry points. Keeps the latest state so late subscribers (the 3D passenger
// loads after the chat mounts) still get it.
function createRalofTalkTracker(): RalofTalkTracker {
	let state: RalofTalkState = { phase: "idle", nodeId: null };
	const listeners = new Set<(state: RalofTalkState) => void>();

	return {
		update(next) {
			if (next.phase === state.phase && next.nodeId === state.nodeId) {
				return;
			}

			state = next;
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
	};
}

export const ralofTalkTracker = createRalofTalkTracker();
