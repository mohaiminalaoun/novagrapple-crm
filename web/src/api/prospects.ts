import type { Prospect, Stage } from '../data/prospects';

export type ListedProspect = Omit<Prospect, 'notes'>;

type ApiProspect = {
	id: string;
	name: string;
	gym: string | null;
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

function toProspect(prospect: ApiProspect): ListedProspect {
	const { id, name, gym, city, handle, phone, email, stage, followUpOn } = prospect;
	return {
		id,
		name,
		gym: gym ?? '',
		city: city ?? '',
		handle: handle ?? '',
		phone: phone ?? '',
		email: email ?? '',
		stage: (stage.charAt(0).toUpperCase() + stage.slice(1)) as Stage,
		followUp: followUpOn,
	};
}

async function fetchPage(cursor: string | null, signal?: AbortSignal): Promise<ProspectPage> {
	const query = new URLSearchParams({ limit: String(PAGE_SIZE) });
	if (cursor) {
		query.set('cursor', cursor);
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

// Search, filters and the due list run in the browser, so they need every page.
export async function fetchAllProspects(signal?: AbortSignal) {
	const prospects: ListedProspect[] = [];
	let cursor: string | null = null;
	while (true) {
		const page: ProspectPage = await fetchPage(cursor, signal);
		prospects.push(...page.prospects.map(toProspect));
		if (!page.nextCursor) {
			return prospects;
		}
		cursor = page.nextCursor;
	}
}
