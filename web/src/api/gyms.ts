import type { Gym } from '../data/gyms';
import { SessionExpiredError } from './prospects';

type ApiGym = { id: string; name: string; city: string | null; handle: string | null };

export type GymDetails = Omit<Gym, 'id'>;

export class SaveGymError extends Error {}

function toGym({ id, name, city, handle }: ApiGym): Gym {
	return { id, name, city: city ?? '', handle: handle ?? '' };
}

function checkResponse(response: Response, action: string) {
	if (response.status === 401) {
		throw new SessionExpiredError();
	}
	if (!response.ok) {
		throw new Error(`${action} failed with status ${response.status}`);
	}
}

export async function fetchAllGyms(signal?: AbortSignal) {
	const gyms: Gym[] = [];
	let cursor: string | null = null;
	while (true) {
		const query = new URLSearchParams({ limit: '100' });
		if (cursor) {
			query.set('cursor', cursor);
		}
		const response = await fetch(`/api/gyms?${query}`, { signal });
		checkResponse(response, 'Listing gyms');
		const page: { gyms: ApiGym[]; nextCursor: string | null } = await response.json();
		gyms.push(...page.gyms.map(toGym));
		if (!page.nextCursor) {
			return gyms.sort((a, b) => a.name.localeCompare(b.name));
		}
		cursor = page.nextCursor;
	}
}

export async function fetchGym(id: string, signal?: AbortSignal) {
	const response = await fetch(`/api/gyms/${encodeURIComponent(id)}`, { signal });
	if (response.status === 404) {
		return null;
	}
	checkResponse(response, 'Loading a gym');
	const { gym }: { gym: ApiGym } = await response.json();
	return toGym(gym);
}

async function saveGym(url: string, method: string, details: GymDetails) {
	const response = await fetch(url, {
		method,
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(details),
	});
	if (response.status === 409) {
		throw new SaveGymError('A gym with this name already exists in this city.');
	}
	if (response.status === 400) {
		throw new SaveGymError('Enter a name and a city.');
	}
	checkResponse(response, 'Saving a gym');
	const { gym }: { gym: ApiGym } = await response.json();
	return toGym(gym);
}

export function createGym(details: GymDetails) {
	return saveGym('/api/gyms', 'POST', details);
}

export function updateGym(id: string, details: GymDetails) {
	return saveGym(`/api/gyms/${encodeURIComponent(id)}`, 'PATCH', details);
}
