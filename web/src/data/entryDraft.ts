import type { Channel, Direction, NewOutreachEntry } from '../api/outreach';
import { localDate } from './prospects';

export type EntryDraft = {
	channel: Channel;
	direction: Direction;
	timing: 'now' | 'earlier';
	/** Local date and time from the input, used when timing is "earlier". */
	when: string;
	message: string;
	note: string;
};

export const emptyDraft: EntryDraft = {
	channel: 'instagram',
	direction: 'sent',
	timing: 'now',
	when: '',
	message: '',
	note: '',
};

export function draftDate({ timing, when }: EntryDraft) {
	// The input's value starts with its local date.
	return timing === 'earlier' ? when.slice(0, 10) : localDate();
}

export function toNewEntry({
	channel,
	direction,
	timing,
	when,
	message,
	note,
}: EntryDraft): NewOutreachEntry {
	return {
		channel,
		direction,
		// The input gives local time; the API expects UTC.
		occurredAt: timing === 'earlier' ? new Date(when).toISOString() : undefined,
		message,
		note,
	};
}
