import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { eq } from 'drizzle-orm';
import { createApp } from '../../src/app.ts';
import { apiKeys } from '../../src/db/schema.ts';
import { createApiKeyRepository } from '../../src/modules/apiKeys/apiKeys.repository.ts';
import {
	createApiKeyService,
	hashApiKey,
	MAX_KEYS_PER_OWNER,
} from '../../src/modules/apiKeys/apiKeys.service.ts';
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

const password = randomBytes(18).toString('base64');
let database: Awaited<ReturnType<typeof createTestDatabase>>;
let server: Server;
let baseUrl: string;
let firstCookie: string;
let secondCookie: string;

async function createLoggedInOrganization(email: string) {
	await createAccount(database.db, {
		organizationName: email,
		name: 'Sample User',
		email,
		password,
	});
	const res = await fetch(`${baseUrl}/auth/login`, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({ email, password }),
	});
	return res.headers.get('set-cookie')!.split(';')[0]!;
}

before(async () => {
	database = await createTestDatabase();
	const app = createApp({
		checkDatabase: async () => {},
		authService: createAuthService(
			createAuthRepository(database.db),
			createLoginAttemptRepository(database.db),
		),
		apiKeyService: createApiKeyService(createApiKeyRepository(database.db)),
		prospectRepository: createProspectRepository(database.db),
		outreachRepository: createOutreachRepository(database.db),
		gymRepository: createGymRepository(database.db),
		exportRepository: createExportRepository(database.db),
		log: logFailures,
	});
	server = app.listen(0, '127.0.0.1');
	await new Promise((resolve) => server.once('listening', resolve));
	baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
	firstCookie = await createLoggedInOrganization('first@example.com');
	secondCookie = await createLoggedInOrganization('second@example.com');
});

after(async () => {
	server?.close();
	await database?.destroy();
});

async function send(method: string, path: string, body?: object, cookie = firstCookie) {
	const res = await fetch(`${baseUrl}/api-keys${path}`, {
		method,
		headers: { cookie, 'content-type': 'application/json' },
		body: body && JSON.stringify(body),
	});
	const responseText = await res.text();
	return {
		status: res.status,
		cacheControl: res.headers.get('cache-control'),
		body: (responseText ? JSON.parse(responseText) : undefined) as Record<string, any>,
	};
}

async function createKey(name: string, cookie = firstCookie) {
	const { status, body } = await send('POST', '', { name }, cookie);
	assert.equal(status, 201);
	return body as { key: string; apiKey: { id: string; name: string } };
}

test('every endpoint requires a session, and a key is not one', async () => {
	const { key, apiKey } = await createKey('Session');

	for (const cookie of ['', `session=${key}`]) {
		assert.equal((await send('GET', '', undefined, cookie)).status, 401);
		assert.equal((await send('POST', '', { name: 'A' }, cookie)).status, 401);
		assert.equal((await send('DELETE', `/${apiKey.id}`, undefined, cookie)).status, 401);
	}

	const headers = { authorization: `Bearer ${key}` };
	for (const path of ['/api-keys', '/prospects', '/exports/prospects.csv']) {
		assert.equal((await fetch(`${baseUrl}${path}`, { headers })).status, 401);
	}
});

test('the key is shown once and never listed', async () => {
	const { status, body, cacheControl } = await send('POST', '', { name: '  Claude  ' });
	assert.equal(status, 201);
	assert.equal(cacheControl, 'no-store');
	assert.match(body.key, /^ngcrm_/);
	assert.equal(body.apiKey.name, 'Claude');

	const list = await send('GET', '');
	assert.equal(list.cacheControl, 'no-store');
	assert.deepEqual(
		list.body.apiKeys.find(({ id }: { id: string }) => id === body.apiKey.id),
		body.apiKey,
	);
	const listText = JSON.stringify(list.body);
	assert.ok(!listText.includes(body.key));
	assert.ok(!listText.includes(hashApiKey(body.key)));
});

test('the owner comes from the session, not the request', async () => {
	const other = await createKey('Other', secondCookie);
	const [otherRow] = await database.db
		.select()
		.from(apiKeys)
		.where(eq(apiKeys.id, other.apiKey.id));
	const { userId, organizationId } = otherRow!;

	const { body } = await send('POST', '', { name: 'Mine', userId, organizationId });
	const [row] = await database.db.select().from(apiKeys).where(eq(apiKeys.id, body.apiKey.id));

	assert.notEqual(row!.userId, userId);
	assert.notEqual(row!.organizationId, organizationId);
});

test('a key can be revoked by its owner only', async () => {
	const { apiKey } = await createKey('Revoke');
	const path = `/${apiKey.id}`;

	assert.equal((await send('DELETE', path, undefined, secondCookie)).status, 404);
	assert.equal((await send('DELETE', path)).status, 204);
	assert.equal((await send('DELETE', path)).status, 404);
	assert.equal((await send('DELETE', '/not-an-id')).status, 404);
});

test('invalid names are rejected', async () => {
	for (const body of [{}, { name: ' ' }, { name: 5 }, { name: 'x'.repeat(201) }]) {
		assert.equal((await send('POST', '', body)).status, 400);
	}
});

test('a person at the limit is told to revoke a key first', async () => {
	const cookie = await createLoggedInOrganization('limit@example.com');
	for (let count = 0; count < MAX_KEYS_PER_OWNER; count += 1) {
		await createKey(`Key ${count}`, cookie);
	}

	const { status, body } = await send('POST', '', { name: 'One more' }, cookie);
	assert.equal(status, 409);
	assert.match(body.error, /up to 10 keys/);
});
