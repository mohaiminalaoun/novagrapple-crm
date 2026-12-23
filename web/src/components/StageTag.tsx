import { STAGE_LABELS, type Stage } from '../data/prospects';

export function StageTag({ stage }: { stage: Stage }) {
	return (
		<span className="stage" data-stage={stage}>
			{STAGE_LABELS[stage]}
		</span>
	);
}
