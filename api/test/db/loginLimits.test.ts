import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, beforeEach, test } from 'node:test';
import { createApp } from '../../src/app.ts';
import { loginAttempts } from '../../src/db/schema.ts';
import { createApiKeyRepository } from '../../src/modules/apiKeys/apiKeys.repository.ts';
import { createApiKeyService } from '../../src/modules/apiKeys/apiKeys.service.ts';
import { createAccount } from '../../src/modules/auth/accounts.ts';
import { createAuthRepository } from '../../src/modules/auth/auth.repository.ts';
import { createAuthService } from '../../src/modules/auth/auth.service.ts';
import { createLoginAttemptRepository } from '../../src/modules/auth/loginAttempts.repository.ts';
import { createExportRepository } from '../../src/modules/exports/exports.repository.ts';
import { createGymRepository } from '../../src/modules/gyms/gyms.repository.ts';
import { createOutreachRepository } from '../../src/modules/outreach/outreach.repository.ts';
import { createProspectRepository } from '../../src/modules/prospects/prospects.repository.ts';
import { logFailures } from '../logFailures.ts';
import { createTestDatabase } from './testDatabase.ts';

const email = 'coach@example.com';
const password = randomBytes(18).toString('base64');
const attacker = '203.0.113.25';
const gym = '198.51.100.7';
const cloudFront = '192.0.2.10';

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let attempts: ReturnType<typeof createLoginAttemptRepository>;
let directServer: Server;
let proxiedServer: Server;

async function startServer(trustedProxyCount: number) {
	const app = createApp({
		checkDatabase: async () => {},
		authService: createAuthService(createAuthRepository(database.db), attempts),
		apiKeyService: createApiKeyService(createApiKeyRepository(database.db)),
		prospectRepository: createProspectRepository(database.db),
		outreachRepository: createOutreachRepository(database.db),
		gymRepository: createGymRepository(database.db),
		exportRepository: createExportRepository(database.db),
		log: logFailures,
		trustedProxyCount,
	});
	const server = app.listen(0, '127.0.0.1');
	await new Promise((resolve) => server.once('listening', resolve));
	return server;
}

before(async () => {
	database = await createTestDatabase();
	attempts = createLoginAttemptRepository(database.db);
	await createAccount(database.db, {
		organizationName: 'Example Org',
		name: 'Sample Coach',
		email,
		password,
	});
	directServer = await startServer(0);
	proxiedServer = await startServer(2);
});

beforeEach(async () => {
	await database.db.delete(loginAttempts);
});

after(async () => {
	directServer?.close();
	proxiedServer?.close();
	await database?.destroy();
});

function post(server: Server, forwardedFor: string, body: { email: string; password: string }) {
	const { port } = server.address() as AddressInfo;
	return fetch(`http://127.0.0.1:${port}/api/auth/login`, {
		method: 'POST',
		headers: { 'content-type': 'application/json', 'x-forwarded-for': forwardedFor },
		body: JSON.stringify(body),
	});
}

function logInFrom(address: string, credentials: { email?: string; password?: string } = {}) {
	return post(proxiedServer, `${address}, ${cloudFront}`, { email, password, ...credentials });
}

async function useAttempts(key: string, count: number) {
	for (let used = 0; used < count; used += 1) {
		await attempts.recordAttempt(key);
	}
}

// Recording an attempt is the only way to read a count, so this uses one up.
async function countUsedAttempts(key: string) {
	return (await attempts.recordAttempt(key)).count - 1;
}

test('the sixth attempt on an account is blocked, even with the correct password', async () => {
	for (let attempt = 1; attempt <= 5; attempt += 1) {
		assert.equal((await logInFrom(attacker, { password: 'wrong' })).status, 401);
	}

	const blocked = await logInFrom(attacker);
	assert.equal(blocked.status, 429);
	assert.equal(blocked.headers.get('set-cookie'), null);

	const retryAfter = Number(blocked.headers.get('retry-after'));
	assert.ok(retryAfter > 14 * 60 && retryAfter <= 15 * 60);
});

test('simultaneous guesses cannot get past the limit', async () => {
	const responses = await Promise.all(
		Array.from({ length: 20 }, () => logInFrom(attacker, { password: 'wrong' })),
	);

	const statuses = responses.map((res) => res.status);
	assert.equal(statuses.filter((status) => status === 401).length, 5);
	assert.equal(statuses.filter((status) => status === 429).length, 15);
});

test('blocking one address does not lock the user out elsewhere', async () => {
	await useAttempts(`${email} ${attacker}`, 5);

	assert.equal((await logInFrom(attacker)).status, 429);
	assert.equal((await logInFrom(gym)).status, 200);
});

test('an address is blocked after 30 attempts across different emails', async () => {
	await useAttempts(attacker, 29);

	const thirtieth = await logInFrom(attacker, { email: 'first@example.com' });
	const thirtyFirst = await logInFrom(attacker, { email: 'second@example.com' });
	assert.equal(thirtieth.status, 401);
	assert.equal(thirtyFirst.status, 429);
});

test('a blocked address cannot create counters by trying new emails', async () => {
	await useAttempts(attacker, 30);

	for (const name of ['first', 'second', 'third']) {
		const res = await logInFrom(attacker, { email: `${name}@example.com` });
		assert.equal(res.status, 429);
	}
	assert.equal(await database.db.$count(loginAttempts), 1);
});

test('a correct login clears the account counter and only returns its own address attempt', async () => {
	await useAttempts(`${email} ${gym}`, 4);
	await useAttempts(gym, 10);

	assert.equal((await logInFrom(gym)).status, 200);
	assert.equal(await countUsedAttempts(`${email} ${gym}`), 0);
	assert.equal(await countUsedAttempts(gym), 10);
});

test('login works again after the block expires', async () => {
	await useAttempts(`${email} ${gym}`, 6);
	assert.equal((await logInFrom(gym)).status, 429);

	await database.db.update(loginAttempts).set({ expiresAt: new Date(Date.now() - 1000) });
	assert.equal((await logInFrom(gym)).status, 200);
});

test('logins turned away as busy do not use up attempts, and login recovers', async () => {
	const addresses = Array.from({ length: 30 }, (_, index) => `203.0.113.${index + 100}`);
	const responses = await Promise.all(
		addresses.map((address) => logInFrom(address, { password: 'wrong' })),
	);

	const busy = responses.filter((res) => res.status === 503);
	const checked = responses.filter((res) => res.status === 401);
	assert.ok(busy.length > 0);
	assert.ok(checked.length >= 10);
	assert.equal(busy.length + checked.length, responses.length);
	assert.equal(busy[0]!.headers.get('retry-after'), '5');

	for (const [index, address] of addresses.entries()) {
		const expected = responses[index]!.status === 401 ? 1 : 0;
		assert.equal(await countUsedAttempts(address), expected);
		assert.equal(await countUsedAttempts(`${email} ${address}`), expected);
	}

	assert.equal((await logInFrom(gym)).status, 200);
});

test('without trusted proxies, a faked address is ignored', async () => {
	await useAttempts(`${email} 127.0.0.1`, 5);

	assert.equal((await post(directServer, gym, { email, password })).status, 429);
});

test('behind two proxies, an address added by the visitor is ignored', async () => {
	await useAttempts(`${email} ${attacker}`, 5);

	const forwardedFor = `${gym}, ${attacker}, ${cloudFront}`;
	assert.equal((await post(proxiedServer, forwardedFor, { email, password })).status, 429);
});
