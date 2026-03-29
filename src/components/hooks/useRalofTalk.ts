import { useCallback, useEffect, useMemo, useState } from "react";
import type { TranslateFn } from "../../i18n/utils";

export type RalofTalkPhase = "answering" | "idle";

export interface RalofTalkOption {
	id: string;
	label: string;
}

export interface RalofTalkNode {
	id: string;
	speaker: string;
	text: string;
	options: RalofTalkOption[];
}

interface RpgNodeRecord {
	speaker: string;
	text: string;
	options: Array<{ id: string; label: string }>;
}

interface RalofDialogueState {
	currentNodeId: string;
	phase: RalofTalkPhase;
}

export interface UseRalofTalkResult {
	phase: RalofTalkPhase;
	node: RalofTalkNode;
	onAnswerFinished: () => void;
	selectOption: (nextNodeId: string) => void;
	resetConversation: () => void;
}

const INTRO_NODE_ID = "intro";

function isRpgNodeRecord(value: unknown): value is RpgNodeRecord {
	if (!value || typeof value !== "object") {
		return false;
	}

	const node = value as {
		speaker?: unknown;
		text?: unknown;
		options?: unknown;
	};

	if (
		typeof node.speaker !== "string" ||
		typeof node.text !== "string" ||
		!Array.isArray(node.options)
	) {
		return false;
	}

	return node.options.every((option) => {
		if (!option || typeof option !== "object") {
			return false;
		}

		const optionRecord = option as { id?: unknown; label?: unknown };
		return (
			typeof optionRecord.id === "string" &&
			typeof optionRecord.label === "string"
		);
	});
}

function createFallbackNode(): RalofTalkNode {
	return {
		id: INTRO_NODE_ID,
		speaker: "Ralof",
		text: "...",
		options: [],
	};
}

function createDialogueMap(t: TranslateFn) {
	const rpg = t("rpg") as unknown;
	const map = new Map<string, RalofTalkNode>();

	if (!rpg || typeof rpg !== "object") {
		return map;
	}

	const entries = Object.entries(rpg as Record<string, unknown>);

	for (const [id, rawNode] of entries) {
		if (!isRpgNodeRecord(rawNode)) {
			continue;
		}

		map.set(id, {
			id,
			speaker: rawNode.speaker,
			text: rawNode.text,
			options: rawNode.options.map((option) => ({
				id: option.id,
				label: option.label,
			})),
		});
	}

	return map;
}

export function useRalofTalk(t: TranslateFn): UseRalofTalkResult {
	const dialogueMap = useMemo(() => createDialogueMap(t), [t]);

	const [state, setState] = useState<RalofDialogueState>({
		currentNodeId: INTRO_NODE_ID,
		phase: "answering",
	});

	useEffect(() => {
		setState({
			currentNodeId: INTRO_NODE_ID,
			phase: "answering",
		});
	}, [dialogueMap]);

	const getNodeById = useCallback(
		(nodeId: string) => {
			return (
				dialogueMap.get(nodeId) ??
				dialogueMap.get(INTRO_NODE_ID) ??
				createFallbackNode()
			);
		},
		[dialogueMap],
	);

	const node = getNodeById(state.currentNodeId);

	const onAnswerFinished = useCallback(() => {
		setState((previous) => {
			if (previous.phase === "idle") {
				return previous;
			}

			return {
				...previous,
				phase: "idle",
			};
		});
	}, []);

	const selectOption = useCallback(
		(nextNodeId: string) => {
			setState((previous) => {
				if (previous.phase !== "idle") {
					return previous;
				}

				const hasTargetNode = dialogueMap.has(nextNodeId);

				return {
					currentNodeId: hasTargetNode ? nextNodeId : INTRO_NODE_ID,
					phase: "answering",
				};
			});
		},
		[dialogueMap],
	);

	const resetConversation = useCallback(() => {
		setState({
			currentNodeId: INTRO_NODE_ID,
			phase: "answering",
		});
	}, []);

	return {
		phase: state.phase,
		node,
		onAnswerFinished,
		selectOption,
		resetConversation,
	};
}
