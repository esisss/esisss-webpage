import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import type { Locale } from "../i18n/ui";
import { useI18n } from "../i18n/useI18n";
import { getDeviceKind } from "../utils/device";
import {
	ralofBubbleTracker,
	type ScreenAnchorState,
} from "../utils/ralofBubbleTracker";

interface RpgChatProps {
	locale?: Locale;
}

const RpgChat = ({ locale }: RpgChatProps) => {
	const [action, setAction] = useState<"asking" | "answering">("answering");
	const bubbleRef = useRef<HTMLDivElement | null>(null);
	const deviceType = getDeviceKind();
	const { t } = useI18n({ locale });

	useEffect(() => {
		const clamp = (value: number, min: number, max: number) => {
			return Math.min(Math.max(value, min), max);
		};

    const applyBubblePosition = (state: ScreenAnchorState) => {
			const element = bubbleRef.current;
			if (!element) {
				return;
			}

			if (!state.initialized) {
				element.style.opacity = "0";
				return;
			}

			const viewportWidth = window.innerWidth;
			const viewportHeight = window.innerHeight;
			const bubbleWidth = element.offsetWidth;
			const bubbleHeight = element.offsetHeight;
			const margin = 12;

			const clampedX = clamp(
				state.x,
				margin + bubbleWidth / 2,
				viewportWidth - margin - bubbleWidth / 2,
			);
			const clampedY = clamp(
				state.y,
				margin + bubbleHeight,
				viewportHeight - margin,
			);
			// console.log("clampedX", clampedX, "clampedY", clampedY);
			element.style.transform = `translate(${clampedX}px, ${clampedY}px) translate(-50%, 30%)`;
			element.style.opacity = state.visible ? "1" : "1";
		};

		return ralofBubbleTracker.subscribe(applyBubblePosition);
	}, []);

	const switchStatusClick = () => {
		if (action === "asking") {
			return setAction("answering");
		} else {
			return setAction("asking");
		}
	};
	const switchStatusKeyboard = (e: KeyboardEvent<HTMLDivElement>) => {
		if (e.key === "Enter") {
			switchStatusClick();
		}
	};
	return (
		<section className="h-screen w-full bg-transparent  ">
			<div
				role="application"
				onClick={switchStatusClick}
				onKeyDown={switchStatusKeyboard}
				className="w-full h-full flex flex-col justify-end items-center"
			>
				{action === "answering" && (
					<div
						ref={bubbleRef}
						className="absolute left-0 top-0 z-20 max-w-50 md:max-w-125 text-xs md:text-sm text-shadow-2xs mx-1 md:mx-10 rounded-lg border border-white/20 bg-black/40 p-2 md:p-4 text-white backdrop-blur-sm my-1 md:my-8 pointer-events-none transition-[transform,opacity] duration-120 ease-linear"
						style={{ willChange: "transform, opacity", opacity: 0 }}
					>
						<p>
							<strong className="text-red-400 mr-2">
								{t("rpg.intro.speaker")}:
							</strong>
							{t("rpg.intro.text")}
						</p>
						{/*<ul className="mt-3 space-y-2">
  						{introOptions.map((option) => (
  							<li key={option.id} className="text-sm text-white/85">
  								- {option.label}
  							</li>
  						))}
  					</ul>*/}
						{/*<span className="text-gray-400 animate-pulse font-bold text-xs block w-full text-center my-1">
							{deviceType === "mobile-touch"
								? t("rpg.mobileHint")
								: t("rpg.desktopHint")}
						</span>*/}
					</div>
				)}
			</div>
		</section>
	);
};

export default RpgChat;
