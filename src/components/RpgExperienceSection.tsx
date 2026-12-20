import { motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import type { Locale } from "../i18n/ui";
import { useI18n } from "../i18n/useI18n";
import RpgChat from "./RpgChat";

interface RpgExperienceSectionProps {
	locale?: Locale;
}

const RPG_ENABLED_STORAGE_KEY = "rpg-experience-enabled";

export default function RpgExperienceSection({
	locale,
}: RpgExperienceSectionProps) {
	const { t } = useI18n({ locale });
	const sectionRef = useRef<HTMLElement | null>(null);
	const [isStarted, setIsStarted] = useState(false);
	const [isSectionVisible, setIsSectionVisible] = useState(false);
	const [isNearPageBottom, setIsNearPageBottom] = useState(false);
	const [chatMounted, setChatMounted] = useState(false);

	useEffect(() => {
		const savedValue = window.sessionStorage.getItem(RPG_ENABLED_STORAGE_KEY);
		if (savedValue === "1") {
			setIsStarted(true);
		}
	}, []);

	useEffect(() => {
		const section = sectionRef.current;
		if (!section) {
			return;
		}

		const observer = new IntersectionObserver(
			([entry]) => {
				setIsSectionVisible(entry.isIntersecting);
			},
			{
				threshold: 0.15,
			},
		);

		observer.observe(section);

		return () => {
			observer.disconnect();
		};
	}, []);

	useEffect(() => {
		let frameId = 0;
		let atBottom = false;

		const updateBottomState = () => {
			frameId = 0;
			const viewportHeight = Math.max(window.innerHeight, 1);
			const documentHeight = Math.max(document.documentElement.scrollHeight, 1);
			const remaining = documentHeight - window.scrollY - viewportHeight;
			atBottom = remaining <= 3;
			setIsNearPageBottom(remaining <= viewportHeight * 0.15);
		};

		const onScrollOrResize = () => {
			if (frameId !== 0) {
				return;
			}
			frameId = window.requestAnimationFrame(updateBottomState);
		};

		const onResize = () => {
			if (atBottom) {
				sectionRef.current?.scrollIntoView({ block: "end", behavior: "instant" });
			}
			onScrollOrResize();
		};

		window.addEventListener("scroll", onScrollOrResize, { passive: true });
		window.addEventListener("resize", onResize);
		updateBottomState();

		return () => {
			window.removeEventListener("scroll", onScrollOrResize);
			window.removeEventListener("resize", onResize);
			if (frameId !== 0) {
				window.cancelAnimationFrame(frameId);
			}
		};
	}, []);

	const startRpg = () => {
		window.sessionStorage.setItem(RPG_ENABLED_STORAGE_KEY, "1");
		setIsSectionVisible(true);
		setIsStarted(true);
		const section = document.getElementById("rpg-experience");
		section?.scrollIntoView({ behavior: "smooth", block: "start" });
	};

	const shouldRenderStage = isSectionVisible || isStarted;
	const canShowChat = isStarted && isNearPageBottom;
	const canShowGate = !isStarted;

	// Rotating a phone can temporarily move the section outside the viewport.
	// Keep the conversation alive once the player has reached it.
	useEffect(() => {
		if (canShowChat) setChatMounted(true);
	}, [canShowChat]);

	return (
		<section
			ref={sectionRef}
			id="rpg-experience"
			className="w-full min-h-dvh"
		>
			<div className="h-dvh w-full">
				<div className="relative isolate h-full w-full overflow-hidden">
					{shouldRenderStage ? (
						<>
							<motion.div
								className="rpg-gate absolute inset-0 z-10 flex h-full w-full flex-col items-center justify-center portrait:pb-[20dvh] bg-black/10 px-4 text-center"
								initial={false}
								animate={{
									opacity: canShowGate ? 1 : 0,
									filter: canShowGate ? "blur(0px)" : "blur(14px)",
								}}
								transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
								inert={!canShowGate}
								style={{
									pointerEvents: canShowGate ? "auto" : "none",
								}}
							>
								<p className="mb-3 text-xs font-semibold tracking-[0.24em] text-white/70 uppercase">
									{t("gate.kicker") as string}
								</p>
								<h2 className="mb-4 max-w-2xl text-2xl font-bold text-white sm:text-3xl">
									{t("gate.title") as string}
								</h2>
								<button
									type="button"
									onClick={startRpg}
									className="rounded-xl border border-amber-300/50 bg-amber-300/15 px-5 py-3 text-sm font-semibold text-amber-100 transition-colors hover:bg-amber-300/25 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-200"
								>
									{t("gate.rpgCta") as string}
								</button>
							</motion.div>

							<motion.div
								className="absolute inset-0 z-20 h-full w-full"
								initial={false}
								animate={{
									opacity: canShowChat ? 1 : 0,
									filter: canShowChat ? "blur(0px)" : "blur(8px)",
								}}
								transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
								style={{
									display: canShowChat ? "block" : "none",
									pointerEvents: canShowChat ? "auto" : "none",
								}}
							>
								{chatMounted ? <RpgChat locale={locale} /> : null}
							</motion.div>
						</>
					) : null}
				</div>
			</div>
		</section>
	);
}
