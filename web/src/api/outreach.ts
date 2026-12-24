import type { Stage } from '../data/prospects';
import { SessionExpiredError } from './prospects';

export const CHANNELS = {
	instagram: 'Instagram',
	email: 'Email',
	phone: 'Phone',
	in_person: 'In person',
	other: 'Other',
};

export type Channel = keyof typeof CHANNELS;

export type Direction = 'sent' | 'received';

export type OutreachEntry = {
	id: string;
	channel: Channel;
	direction: Direction;
	occurredAt: string;
	message: string | null;
	note: string | null;
	// Null once that user's account is deleted.
	loggedByName: string | null;
};

export type NewOutreachEntry = {
	channel: Channel;
	direction: Direction;
	occurredAt?: string;
	message: string;
	note: string;
};

type StandingChanges = { stage?: Lowercase<Stage>; followUpOn?: string | null };

export type OutreachPage = { entries: OutreachEntry[]; nextCursor: string | null };

function outreachUrl(prospectId: string) {
	return `/api/prospects/${encodeURIComponent(prospectId)}/outreach`;
}

function checkResponse(response: Response, action: string) {
	if (response.status === 401) {
		throw new SessionExpiredError();
	}
	if (!response.ok) {
		throw new Error(`${action} failed with status ${response.status}`);
	}
}

export async function fetchOutreach(
	prospectId: string,
	cursor: string | null,
	signal?: AbortSignal,
): Promise<OutreachPage> {
	const query = cursor ? `?${new URLSearchParams({ cursor })}` : '';
	const response = await fetch(`${outreachUrl(prospectId)}${query}`, { signal });
	checkResponse(response, 'Listing outreach');
	return response.json();
}

export async function addOutreach(prospectId: string, entry: NewOutreachEntry & StandingChanges) {
	const response = await fetch(outreachUrl(prospectId), {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(entry),
	});
	checkResponse(response, 'Adding outreach');
}

export async function updateOutreach(
	prospectId: string,
	entryId: string,
	changes: Partial<NewOutreachEntry>,
): Promise<Omit<OutreachEntry, 'loggedByName'>> {
	const response = await fetch(`${outreachUrl(prospectId)}/${encodeURIComponent(entryId)}`, {
		method: 'PATCH',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(changes),
	});
	checkResponse(response, 'Updating outreach');
	return (await response.json()).entry;
}

export async function deleteOutreach(prospectId: string, entryId: string) {
	const response = await fetch(`${outreachUrl(prospectId)}/${encodeURIComponent(entryId)}`, {
		method: 'DELETE',
	});
	// Already gone, for example deleted by a teammate, is what the user asked for.
	if (response.status !== 404) {
		checkResponse(response, 'Deleting outreach');
	}
}
