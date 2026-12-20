import { ExperienceFlipRail } from "./ExperienceFlipRail";
import { ScrollFlipCard } from "./ScrollFlipCard";
import { ScrollFlipFace } from "./ScrollFlipFace";

interface PortfolioFlipCardProps {
	portrait: string;
}

export function PortfolioFlipCard({ portrait }: PortfolioFlipCardProps) {
	return (
		<ScrollFlipCard
			flips={2}
			startOffset={0.25}
			endOffset={1}
			holdBoundaryWindowVh={14}
		>
			<ScrollFlipFace
				side="front"
				className="rounded-2xl overflow-hidden"
				contents={[
					{
						node: (
							<img
								key="portrait"
								src={portrait}
								alt="Portrait of Jesus Esis"
								className="h-full w-full object-cover"
							/>
						),
					},
					{
						node: (
							<div
								key="contact-front"
								className="h-full w-full bg-gradient-to-t from-black/90 via-black/70 to-black/20 flex items-center justify-center p-6 text-center"
							>
								<div>
									<h3 className="text-2xl font-bold">Get in Touch</h3>
									<p className="mt-2 text-sm text-gray-300">
										hello@example.com
									</p>
								</div>
							</div>
						),
					},
				]}
			/>
			<ScrollFlipFace
				side="back"
				className="rounded-2xl bg-gradient-to-t from-black/80 to-black p-4"
				contents={[
					{
						node: (
							<div key="experience" className="h-full w-full">
								<ExperienceFlipRail imageSrc={portrait} />
							</div>
						),
						holdBetweenSections: {
							startSectionId: "career",
							endSectionId: "skills",
						},
					},
				]}
			/>
		</ScrollFlipCard>
	);
}
