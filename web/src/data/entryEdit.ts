import type { NewOutreachEntry, OutreachEntry } from '../api/outreach';
import type { EntryDraft } from './entryDraft';

const pad = (value: number) => String(value).padStart(2, '0');

/** The local date and time, in the format a datetime-local input expects. */
function toInputTime(time: string) {
	const date = new Date(time);
	const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
	return `${day}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function toDraft({
	channel,
	direction,
	occurredAt,
	message,
	note,
}: OutreachEntry): EntryDraft {
	return {
		channel,
		direction,
		timing: 'earlier',
		when: toInputTime(occurredAt),
		message: message ?? '',
		note: note ?? '',
	};
}

/** Only what changed, so saving cannot overwrite someone else's edit to another field. */
export function entryChanges(entry: OutreachEntry, draft: EntryDraft) {
	const saved = toDraft(entry);
	const changes: Partial<NewOutreachEntry> = {};
	if (draft.channel !== saved.channel) {
		changes.channel = draft.channel;
	}
	if (draft.direction !== saved.direction) {
		changes.direction = draft.direction;
	}
	// The input drops seconds, so an untouched time must not be sent back.
	if (draft.when && draft.when !== saved.when) {
		changes.occurredAt = new Date(draft.when).toISOString();
	}
	for (const key of ['message', 'note'] as const) {
		if (draft[key].trim() !== saved[key]) {
			changes[key] = draft[key].trim();
		}
	}
	return changes;
}
