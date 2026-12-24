import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { createApp } from '../../src/app.ts';
import { memberships, sessions } from '../../src/db/schema.ts';
import { createAccount } from '../../src/modules/auth/accounts.ts';
import { createAuthRepository } from '../../src/modules/auth/auth.repository.ts';
import { createAuthService, hashSessionToken } from '../../src/modules/auth/auth.service.ts';
import { createExportRepository } from '../../src/modules/exports/exports.repository.ts';
import { createGymRepository } from '../../src/modules/gyms/gyms.repository.ts';
import { createOutreachRepository } from '../../src/modules/outreach/outreach.repository.ts';
import { createProspectRepository } from '../../src/modules/prospects/prospects.repository.ts';
import { createTestDatabase } from './testDatabase.ts';

const email = 'sample@example.com';
const password = randomBytes(18).toString('base64');
let database: Awaited<ReturnType<typeof createTestDatabase>>;
let server: Server;

before(async () => {
	database = await createTestDatabase();
	await createAccount(database.db, {
		organizationName: 'Example Org',
		name: 'Sample User',
		email,
		password,
	});

	const app = createApp({
		checkDatabase: async () => {},
		authService: createAuthService(createAuthRepository(database.db)),
		prospectRepository: createProspectRepository(database.db),
		outreachRepository: createOutreachRepository(database.db),
		gymRepository: createGymRepository(database.db),
		exportRepository: createExportRepository(database.db),
	});
	server = app.listen(0, '127.0.0.1');
	await new Promise((resolve) => server.once('listening', resolve));
});

after(async () => {
	server?.close();
	await database?.destroy();
});

function logIn(body: unknown) {
	const { port } = server.address() as AddressInfo;
	return fetch(`http://127.0.0.1:${port}/auth/login`, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify(body),
	});
}

test('a correct password sets a protected cookie and stores only the token hash', async () => {
	const res = await logIn({ email: 'Sample@Example.com', password });
	assert.equal(res.status, 200);

	const cookie = res.headers.get('set-cookie')!;
	for (const attribute of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Expires=']) {
		assert.ok(cookie.includes(attribute), attribute);
	}

	const token = cookie.match(/^session=([^;]+)/)![1]!;
	const [session] = await database.db.select().from(sessions);
	assert.equal(session!.tokenHash, hashSessionToken(token));
	assert.notEqual(session!.tokenHash, token);
});

test('wrong password and unknown email look identical', async () => {
	const responses = await Promise.all([
		logIn({ email, password: 'not the password' }),
		logIn({ email: 'nobody@example.com', password }),
	]);

	for (const res of responses) {
		assert.equal(res.status, 401);
		assert.equal(res.headers.get('set-cookie'), null);
		assert.deepEqual(await res.json(), { error: 'Invalid email or password' });
	}
});

test('a burst of logins is partly turned away, then login works again', async () => {
	const responses = await Promise.all(
		Array.from({ length: 30 }, () => logIn({ email, password: 'not the password' })),
	);

	const rejected = responses.filter((res) => res.status === 503);
	const checked = responses.filter((res) => res.status === 401);
	assert.ok(rejected.length > 0);
	assert.ok(checked.length >= 10);
	assert.equal(rejected.length + checked.length, responses.length);
	assert.equal(rejected[0]!.headers.get('retry-after'), '5');

	assert.equal((await logIn({ email, password })).status, 200);
});

test('a malformed request is rejected before any lookup', async () => {
	assert.equal((await logIn({ email: 'not-an-email' })).status, 400);
});

function request(path: string, method: string, cookie = '') {
	const { port } = server.address() as AddressInfo;
	return fetch(`http://127.0.0.1:${port}${path}`, { method, headers: { cookie } });
}

async function logInAndGetCookie() {
	const res = await logIn({ email, password });
	return res.headers.get('set-cookie')!.split(';')[0]!;
}

test('me returns the user and the organization from their membership', async () => {
	const res = await request('/auth/me', 'GET', await logInAndGetCookie());
	assert.equal(res.status, 200);

	const [membership] = await database.db.select().from(memberships);
	const body = (await res.json()) as { user: { email: string }; organizationId: string };
	assert.equal(body.user.email, email);
	assert.equal(body.organizationId, membership!.organizationId);
});

test('me rejects a missing or made-up token', async () => {
	assert.equal((await request('/auth/me', 'GET')).status, 401);
	assert.equal((await request('/auth/me', 'GET', 'session=made-up')).status, 401);
});

test('logout revokes the session on the server', async () => {
	const cookie = await logInAndGetCookie();

	assert.equal((await request('/auth/logout', 'POST', cookie)).status, 204);
	assert.equal((await request('/auth/me', 'GET', cookie)).status, 401);
});

test('an expired session is rejected', async () => {
	const cookie = await logInAndGetCookie();
	await database.db.update(sessions).set({ expiresAt: new Date(Date.now() - 1000) });

	assert.equal((await request('/auth/me', 'GET', cookie)).status, 401);
});
