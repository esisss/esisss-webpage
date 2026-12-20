import { useEffect, useMemo, useState } from "react";
import type { Locale } from "../i18n/ui";
import { useI18n } from "../i18n/useI18n";
import RpgChat from "./RpgChat";

type ExperienceMode = "pending" | "classic" | "rpg";
type GateStage = "idle" | "exiting-to-rpg";

interface ExperienceGateControllerProps {
	locale?: Locale;
}

const SCENE_LOADING_COMPLETE_EVENT = "scene-loading-complete";
const EXPERIENCE_MODE_STORAGE_KEY = "experience-mode";
const EXIT_DURATION_MS = 420;

function isExperienceMode(
	value: string | null,
): value is Exclude<ExperienceMode, "pending"> {
	return value === "classic" || value === "rpg";
}

export default function ExperienceGateController({
	locale,
}: ExperienceGateControllerProps) {
	const { t } = useI18n({ locale });
	const [mode, setMode] = useState<ExperienceMode>("pending");
	const [gateStage, setGateStage] = useState<GateStage>("idle");

	useEffect(() => {
		const onSceneReady = () => {
			const savedMode = window.sessionStorage.getItem(
				EXPERIENCE_MODE_STORAGE_KEY,
			);

			if (isExperienceMode(savedMode)) {
				setMode(savedMode);
				setGateStage("idle");
				return;
			}

			setMode("pending");
			setGateStage("idle");
		};

		const loaderElement = document.getElementById("scene-loader");
		if (!loaderElement) {
			onSceneReady();
			return;
		}

		window.addEventListener(SCENE_LOADING_COMPLETE_EVENT, onSceneReady, {
			once: true,
		});

		return () => {
			window.removeEventListener(SCENE_LOADING_COMPLETE_EVENT, onSceneReady);
		};
	}, []);

	const chooseMode = (nextMode: Exclude<ExperienceMode, "pending">) => {
		window.sessionStorage.setItem(EXPERIENCE_MODE_STORAGE_KEY, nextMode);

		if (nextMode === "classic") {
			setMode("classic");
			const aboutSection = document.getElementById("about");
			aboutSection?.scrollIntoView({ behavior: "smooth", block: "start" });
			return;
		}

		setGateStage("exiting-to-rpg");

		window.setTimeout(() => {
			setMode("rpg");
			setGateStage("idle");
		}, EXIT_DURATION_MS);
	};

	const heroClasses = useMemo(() => {
		if (mode !== "rpg" && gateStage === "idle") {
			return "opacity-100 pointer-events-auto";
		}

		if (gateStage === "exiting-to-rpg") {
			return "opacity-0 pointer-events-none";
		}

		return "hidden";
	}, [gateStage]);

	return (
		<>
			<section
				className={`relative z-20 h-screen w-full px-4 transition-opacity duration-500 ease-out ${heroClasses}`}
			>
				<div className="mx-auto flex h-full w-full max-w-5xl items-center justify-center">
					<div className="text-center">
						<p className="mb-3 text-xs font-semibold tracking-[0.26em] text-white/70 uppercase">
							{t("gate.kicker") as string}
						</p>
						<h1 className="mb-2 text-4xl font-bold text-white sm:text-5xl md:text-6xl">
							Jesus Esis
						</h1>
						<p className="mb-8 text-lg text-white/80 sm:text-xl">
							{t("gate.title") as string}
						</p>

						<div className="mx-auto grid w-full max-w-2xl gap-3 sm:grid-cols-2">
							<button
								type="button"
								onClick={() => chooseMode("classic")}
								className="rounded-xl border border-white/20 bg-white/5 px-4 py-3 text-sm font-medium text-white transition-colors hover:bg-white/12 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/80"
							>
								{t("gate.classicCta") as string}
							</button>
							<button
								type="button"
								onClick={() => chooseMode("rpg")}
								className="rounded-xl border border-amber-300/50 bg-amber-300/15 px-4 py-3 text-sm font-semibold text-amber-100 transition-colors hover:bg-amber-300/25 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-200"
							>
								{t("gate.rpgCta") as string}
							</button>
						</div>
					</div>
				</div>
			</section>

			{(mode === "rpg" || gateStage === "exiting-to-rpg") && (
				<RpgChat locale={locale} />
			)}
		</>
	);
}
