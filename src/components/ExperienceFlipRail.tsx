import { useEffect, useMemo, useRef } from "react";

interface ExperienceFlipRailProps {
	imageSrc: string;
	startSectionId?: string;
	endSectionId?: string;
}

export function ExperienceFlipRail({
	imageSrc,
	startSectionId = "career",
	endSectionId = "skills",
}: ExperienceFlipRailProps) {
	const rootRef = useRef<HTMLDivElement | null>(null);
	const trackRef = useRef<HTMLUListElement | null>(null);

	const items = useMemo(
		() => [
			{ label: "UI Architecture", alt: "UI architecture case study" },
			{ label: "UX Experience", alt: "UX design process snapshot" },
			{ label: "Systems", alt: "Frontend systems and patterns" },
			{ label: "Scalability", alt: "Scaling frontend applications" },
			{ label: "Delivery", alt: "Release and delivery workflow" },
		],
		[],
	);

	useEffect(() => {
		const root = rootRef.current;
		const track = trackRef.current;

		if (!root || !track) return;
		if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

		let ticking = false;

		const clamp = (value: number, min: number, max: number) =>
			Math.min(max, Math.max(min, value));

		const update = () => {
			const startSection = document.getElementById(startSectionId);
			const endSection = document.getElementById(endSectionId);

			if (!startSection || !endSection) {
				ticking = false;
				return;
			}

			const startY = startSection.offsetTop;
			const endY = endSection.offsetTop;
			const currentY = window.scrollY + window.innerHeight * 0.45;
			const progress = clamp(
				(currentY - startY) / Math.max(1, endY - startY),
				0,
				1,
			);

			const maxOffset = Math.max(0, track.scrollHeight - root.clientHeight);
			track.style.transform = `translate3d(0, ${-maxOffset * progress}px, 0)`;
			ticking = false;
		};

		const onScroll = () => {
			if (ticking) return;
			ticking = true;
			window.requestAnimationFrame(update);
		};

		window.addEventListener("scroll", onScroll, { passive: true });
		window.addEventListener("resize", onScroll);
		update();

		return () => {
			window.removeEventListener("scroll", onScroll);
			window.removeEventListener("resize", onScroll);
		};
	}, [endSectionId, startSectionId]);

	return (
		<div
			ref={rootRef}
			aria-label="Experience gallery"
			className="relative h-full w-full overflow-hidden rounded-2xl border border-[color:rgb(var(--theme-accent-rgb)/0.28)] bg-black/50 p-3"
		>
			<div className="pointer-events-none absolute inset-x-0 top-0 z-10 h-14 bg-gradient-to-b from-black to-transparent" />
			<div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-16 bg-gradient-to-t from-black to-transparent" />

			<ul ref={trackRef} className="space-y-3 will-change-transform">
				{items.map((item) => (
					<li
						key={item.label}
						className="overflow-hidden rounded-xl border border-zinc-700/70 bg-zinc-900/80"
					>
						<img
							src={imageSrc}
							alt={item.alt}
							loading="lazy"
							className="h-36 w-full object-cover"
						/>
						<p className="px-3 py-2 text-xs font-medium tracking-wide text-zinc-300">
							{item.label}
						</p>
					</li>
				))}
			</ul>
		</div>
	);
}
