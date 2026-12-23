import type { Direction } from '../api/outreach';
import type { Stage } from './prospects';

export function suggestStage(current: Stage, direction: Direction): Stage {
	if (direction === 'sent') {
		return current === 'New' ? 'Contacted' : current;
	}
	return current === 'New' || current === 'Contacted' ? 'Replied' : current;
}

type FollowUpContext = {
	current: string | null;
	direction: Direction;
	currentStage: Stage;
	nextStage: Stage;
	today: string;
};

export function suggestFollowUp({
	current,
	direction,
	currentStage,
	nextStage,
	today,
}: FollowUpContext): string {
	const isClosing = nextStage !== currentStage && (nextStage === 'Won' || nextStage === 'Lost');
	// A sent message answers a follow-up that was due.
	const isAnswered = direction === 'sent' && current !== null && current <= today;
	if (isClosing || isAnswered) {
		return '';
	}
	return current ?? '';
}
