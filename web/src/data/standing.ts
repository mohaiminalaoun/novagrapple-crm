import type { Direction } from '../api/outreach';
import type { Stage } from './prospects';

export function suggestStage(current: Stage, direction: Direction): Stage {
	if (direction === 'sent') {
		return current === 'New' ? 'Contacted' : current;
	}
	return current === 'New' || current === 'Contacted' ? 'Replied' : current;
}

const FOLLOW_UP_DAYS = 3;

function isClosed(stage: Stage) {
	return stage === 'Won' || stage === 'Lost';
}

export function closesLead(current: Stage, next: Stage) {
	return next !== current && isClosed(next);
}

/** Works in UTC, so a clock change cannot shift the calendar date. */
function addDays(date: string, days: number) {
	const result = new Date(`${date}T00:00:00Z`);
	result.setUTCDate(result.getUTCDate() + days);
	return result.toISOString().slice(0, 10);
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
	if (closesLead(currentStage, nextStage)) {
		return '';
	}
	if (current && !isAnswered) {
		return current;
	}
	const needsFollowUp = direction === 'sent' && occurredOn && !isClosed(nextStage);
	return needsFollowUp ? addDays(occurredOn, FOLLOW_UP_DAYS) : '';
}
