import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { createApp } from '../src/app.ts';
import { logFailures } from './logFailures.ts';

let isDatabaseUp = true;

async function checkDatabase() {
	if (!isDatabaseUp) {
		throw new Error('database down');
	}
}

const authService = {
	logIn: async () => ({ status: 'invalid' as const }),
	authenticate: async () => undefined,
	logOut: async () => {},
};

const prospectRepository = {
	createProspect: async () => ({ status: 'no-contact' as const }),
	findProspect: async () => undefined,
	updateProspect: async () => undefined,
	listProspects: async () => ({ prospects: [], nextCursor: undefined }),
	searchProspects: async () => ({ prospects: [], nextCursor: undefined, total: 0 }),
};

const outreachRepository = {
	addEntry: async () => undefined,
	updateEntry: async () => undefined,
	deleteEntry: async () => false,
	listEntries: async () => undefined,
};

const gymRepository = {
	createGym: async () => ({ status: 'duplicate' as const }),
	updateGym: async () => undefined,
	findGym: async () => undefined,
	listGyms: async () => ({ gyms: [], nextCursor: undefined }),
};

const apiKeyService = {
	createKey: async () => ({ status: 'limit-reached' as const }),
	authenticate: async () => undefined,
	listKeys: async () => [],
	revokeKey: async () => false,
};

const exportRepository = {
	allProspects: async () => [],
	allMessages: async () => [],
	allGyms: async () => [],
};

const server = createApp({
	checkDatabase,
	authService,
	apiKeyService,
	prospectRepository,
	outreachRepository,
	gymRepository,
	exportRepository,
	log: logFailures,
}).listen(0, '127.0.0.1');
let base = '';

before(async () => {
	if (!server.listening) {
		await new Promise((resolve) => server.once('listening', resolve));
	}
	base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => server.close());

test('liveness responds ok', async () => {
	const res = await fetch(`${base}/health/live`);
	assert.equal(res.status, 200);
	assert.deepEqual(await res.json(), { status: 'ok' });
});

test('unknown routes return a JSON 404', async () => {
	const res = await fetch(`${base}/nope`);
	assert.equal(res.status, 404);
	assert.deepEqual(await res.json(), { error: 'Not found' });
});

test('application routes are served only under /api', async () => {
	for (const path of ['/auth/me', '/prospects', '/gyms', '/exports/prospects.csv']) {
		assert.equal((await fetch(`${base}/api${path}`)).status, 401, `/api${path}`);
		assert.equal((await fetch(`${base}${path}`)).status, 404, path);
	}
});

test('malformed JSON is a 400, not a 500', async () => {
	const res = await fetch(`${base}/health/live`, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: '{bad',
	});
	assert.equal(res.status, 400);
});

test('readiness follows the database while liveness stays ok', async () => {
	isDatabaseUp = false;
	const ready = await fetch(`${base}/health/ready`);
	assert.equal(ready.status, 503);
	assert.deepEqual(await ready.json(), { status: 'unavailable' });
	assert.equal((await fetch(`${base}/health/live`)).status, 200);

	isDatabaseUp = true;
	assert.equal((await fetch(`${base}/health/ready`)).status, 200);
});
