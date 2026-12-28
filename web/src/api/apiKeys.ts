import type { ApiKey } from '../data/apiKeys';
import { SessionExpiredError } from './prospects.ts';

export class CreateKeyError extends Error {}

function checkResponse(response: Response, action: string) {
	if (response.status === 401) {
		throw new SessionExpiredError();
	}
	if (!response.ok) {
		throw new Error(`${action} failed with status ${response.status}`);
	}
}

export async function fetchApiKeys(signal?: AbortSignal): Promise<ApiKey[]> {
	const response = await fetch('/api/api-keys', { signal });
	checkResponse(response, 'Listing keys');
	return (await response.json()).apiKeys;
}

/** The server never returns the key itself again after this. */
export async function createApiKey(name: string): Promise<{ key: string; apiKey: ApiKey }> {
	const response = await fetch('/api/api-keys', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ name }),
	});
	if (response.status === 409) {
		throw new CreateKeyError((await response.json()).error);
	}
	if (response.status === 400) {
		throw new CreateKeyError('Enter a name.');
	}
	checkResponse(response, 'Creating a key');
	return response.json();
}

export async function revokeApiKey(id: string) {
	const response = await fetch(`/api/api-keys/${encodeURIComponent(id)}`, { method: 'DELETE' });
	// Already gone, for example revoked in another tab, is what the user asked for.
	if (response.status !== 404) {
		checkResponse(response, 'Revoking a key');
	}
}
