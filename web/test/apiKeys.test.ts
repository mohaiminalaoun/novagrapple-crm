import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { createApiKey, CreateKeyError, fetchApiKeys, revokeApiKey } from '../src/api/apiKeys.ts';
import { SessionExpiredError } from '../src/api/prospects.ts';
import { isExpired } from '../src/data/apiKeys.ts';

const realFetch = globalThis.fetch;

afterEach(() => {
	globalThis.fetch = realFetch;
});

function respondWith(status: number, body?: object) {
	globalThis.fetch = async () => new Response(body ? JSON.stringify(body) : null, { status });
}

test('a key expires at its exact expiry time', () => {
	const key = {
		id: '1',
		name: 'Claude',
		createdAt: '2026-01-01T00:00:00.000Z',
		lastUsedAt: null,
		expiresAt: '2026-04-01T00:00:00.000Z',
	};

	assert.equal(isExpired(key, new Date('2026-03-31T23:59:59.999Z')), false);
	assert.equal(isExpired(key, new Date('2026-04-01T00:00:00.000Z')), true);
});

test('the limit message from the server is shown', async () => {
	respondWith(409, { error: 'You can have up to 10 keys. Revoke one first.' });

	await assert.rejects(
		createApiKey('Claude'),
		(error) => error instanceof CreateKeyError && error.message.includes('up to 10 keys'),
	);
});

test('an ended session is reported by every request', async () => {
	respondWith(401, { error: 'Not logged in' });

	await assert.rejects(fetchApiKeys(), SessionExpiredError);
	await assert.rejects(createApiKey('Claude'), SessionExpiredError);
	await assert.rejects(revokeApiKey('1'), SessionExpiredError);
});

test('revoking a key that is already gone succeeds, but a server failure does not', async () => {
	respondWith(404, { error: 'Key not found' });
	await revokeApiKey('1');

	respondWith(500, { error: 'Internal server error' });
	await assert.rejects(revokeApiKey('1'));
});
