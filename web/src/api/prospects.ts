import type { Prospect, Stage } from '../data/prospects';
import type { NewOutreachEntry } from './outreach';

export type ListedProspect = Omit<Prospect, 'notes'>;

type ApiProspect = {
	id: string;
	name: string;
	gym: string | null;
	gymId: string | null;
	city: string | null;
	handle: string | null;
	phone: string | null;
	email: string | null;
	stage: Lowercase<Stage>;
	followUpOn: string | null;
};

type ProspectPage = { prospects: ApiProspect[]; nextCursor: string | null };

const PAGE_SIZE = 100;

export class SessionExpiredError extends Error {}

export class SaveProspectError extends Error {}

export type NewProspect = Omit<Prospect, 'id' | 'gymId' | 'followUp' | 'notes'> & {
	/** Set when an existing gym is meant; gym is then left empty. */
	gymId?: string;
	followUpOn?: string;
	outreach?: NewOutreachEntry;
};

function toProspect(prospect: ApiProspect): ListedProspect {
	const { id, name, gym, gymId, city, handle, phone, email, stage, followUpOn } = prospect;
	return {
		id,
		name,
		gym: gym ?? '',
		gymId,
		city: city ?? '',
		handle: handle ?? '',
		phone: phone ?? '',
		email: email ?? '',
		stage: (stage.charAt(0).toUpperCase() + stage.slice(1)) as Stage,
		followUp: followUpOn,
	};
}

async function fetchPage(
	cursor: string | null,
	signal?: AbortSignal,
	gymId?: string,
): Promise<ProspectPage> {
	const query = new URLSearchParams({ limit: String(PAGE_SIZE) });
	if (cursor) {
		query.set('cursor', cursor);
	}
	if (gymId) {
		query.set('gymId', gymId);
	}
	const response = await fetch(`/api/prospects?${query}`, { signal });
	if (response.status === 401) {
		throw new SessionExpiredError();
	}
	if (!response.ok) {
		throw new Error(`Listing prospects failed with status ${response.status}`);
	}
	return response.json();
}

export async function fetchProspect(id: string, signal?: AbortSignal) {
	const response = await fetch(`/api/prospects/${encodeURIComponent(id)}`, { signal });
	if (response.status === 401) {
		throw new SessionExpiredError();
	}
	if (response.status === 404) {
		return null;
	}
	if (!response.ok) {
		throw new Error(`Loading a prospect failed with status ${response.status}`);
	}
	const { prospect }: { prospect: ApiProspect & { createdAt: string } } = await response.json();
	return { ...toProspect(prospect), addedAt: prospect.createdAt };
}

// Search, filters and the due list run in the browser, so they need every page.
export async function fetchAllProspects(signal?: AbortSignal, gymId?: string) {
	const prospects: ListedProspect[] = [];
	let cursor: string | null = null;
	while (true) {
		const page: ProspectPage = await fetchPage(cursor, signal, gymId);
		prospects.push(...page.prospects.map(toProspect));
		if (!page.nextCursor) {
			return prospects;
		}
		cursor = page.nextCursor;
	}
}

async function throwIfRejected(response: Response) {
	if (response.status === 409) {
		const { field } = await response.json();
		throw new SaveProspectError(`A prospect with this ${field} already exists.`);
	}
	if (response.status === 400) {
		const { error } = await response.json();
		if (error === 'Invalid outreach entry') {
			throw new SaveProspectError('Check the date of the message and try again.');
		}
		throw new SaveProspectError('Enter a name and a valid handle, phone number or email.');
	}
}

export async function createProspect(details: NewProspect) {
	const response = await fetch('/api/prospects', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ ...details, stage: details.stage.toLowerCase() }),
	});
	if (response.status === 401) {
		throw new SessionExpiredError();
	}
	await throwIfRejected(response);
	if (!response.ok) {
		throw new Error(`Creating a prospect failed with status ${response.status}`);
	}
	const { prospect }: { prospect: ApiProspect } = await response.json();
	return prospect.id;
}

export type DetailChanges = Partial<
	Pick<Prospect, 'name' | 'handle' | 'phone' | 'email' | 'gym' | 'gymId' | 'city'>
>;

export type ProspectChanges = DetailChanges & { stage?: Stage; followUp?: string | null };

export async function updateProspect(id: string, { stage, followUp, ...details }: ProspectChanges) {
	const response = await fetch(`/api/prospects/${encodeURIComponent(id)}`, {
		method: 'PATCH',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ ...details, stage: stage?.toLowerCase(), followUpOn: followUp }),
	});
	if (response.status === 401) {
		throw new SessionExpiredError();
	}
	await throwIfRejected(response);
	if (!response.ok) {
		throw new Error(`Updating a prospect failed with status ${response.status}`);
	}
}
