import type { Direction } from '../api/outreach';
import type { Stage } from './prospects';

export function suggestStage(current: Stage, direction: Direction): Stage {
	if (direction === 'sent') {
		return current === 'New' ? 'Contacted' : current;
	}
	return current === 'New' || current === 'Contacted' ? 'Replied' : current;
}

export function closesLead(current: Stage, next: Stage) {
	return next !== current && (next === 'Won' || next === 'Lost');
}

type FollowUpContext = {
	current: string | null;
	direction: Direction;
	currentStage: Stage;
	nextStage: Stage;
	/** Local calendar date the outreach happened, or empty if not chosen yet. */
	occurredOn: string;
};

export function suggestFollowUp({
	current,
	direction,
	currentStage,
	nextStage,
	occurredOn,
}: FollowUpContext): string {
	// A sent message answers a follow-up only if it was already due when the message went out.
	const isAnswered = direction === 'sent' && current !== null && current <= occurredOn;
	if (closesLead(currentStage, nextStage) || isAnswered) {
		return '';
	}
	return current ?? '';
}
