import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { createApp } from '../../src/app.ts';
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
	const res = await fetch(`${baseUrl}${path}`, {
		method,
		headers: { cookie, 'content-type': 'application/json' },
		body: body && JSON.stringify(body),
	});
	return { status: res.status, body: (await res.json()) as Record<string, any> };
}

async function createGym(name: string, city = 'Austin', cookie = firstCookie) {
	const { body } = await send('POST', '/gyms', { name, city }, cookie);
	return body.gym.id as string;
}

async function gymsNamed(name: string) {
	const { body } = await send('GET', '/gyms?limit=100');
	return body.gyms.filter((gym: { name: string }) => gym.name.toLowerCase() === name);
}

test('every endpoint requires a session', async () => {
	const id = await createGym('Session Gym');

	assert.equal((await send('GET', '/gyms', undefined, '')).status, 401);
	assert.equal((await send('GET', `/gyms/${id}`, undefined, '')).status, 401);
	assert.equal((await send('POST', '/gyms', { name: 'A', city: 'B' }, '')).status, 401);
	assert.equal((await send('PATCH', `/gyms/${id}`, { name: 'A' }, '')).status, 401);
});

test('a gym can be saved before it has any prospects', async () => {
	const { status, body } = await send('POST', '/gyms', {
		name: '  Early Gym  ',
		city: 'Austin',
		handle: '@early_gym',
	});

	assert.equal(status, 201);
	const { id, ...details } = body.gym;
	assert.deepEqual(details, { name: 'Early Gym', city: 'Austin', handle: '@early_gym' });
	assert.deepEqual((await send('GET', `/gyms/${id}`)).body.gym, body.gym);
	assert.deepEqual((await send('GET', `/prospects?gymId=${id}`)).body.prospects, []);
});

test('a gym is unique by name and city within one organization', async () => {
	await createGym('Unique Gym');
	const repeat = { name: 'unique gym', city: ' AUSTIN ' };

	assert.equal((await send('POST', '/gyms', repeat)).status, 409);
	assert.equal((await send('POST', '/gyms', { ...repeat, city: 'Dallas' })).status, 201);
	assert.equal((await send('POST', '/gyms', repeat, secondCookie)).status, 201);
});

test('a gym can be corrected, but not into a duplicate', async () => {
	await createGym('Taken Gym');
	const id = await createGym('Misspeled Gym');

	const fixed = await send('PATCH', `/gyms/${id}`, { name: 'Fixed Gym', handle: '@fixed' });
	assert.equal(fixed.status, 200);
	assert.deepEqual(fixed.body.gym, { id, name: 'Fixed Gym', city: 'Austin', handle: '@fixed' });
	assert.equal((await send('PATCH', `/gyms/${id}`, { name: 'taken gym' })).status, 409);
	assert.equal((await send('PATCH', `/gyms/${id}`, { handle: null })).body.gym.handle, null);
});

test('invalid gyms and updates are rejected', async () => {
	const id = await createGym('Valid Gym');

	for (const body of [{ name: 'No city' }, { city: 'Austin' }, { name: ' ', city: 'Austin' }]) {
		assert.equal((await send('POST', '/gyms', body)).status, 400, JSON.stringify(body));
	}
	for (const body of [{}, { name: '' }, { city: null }]) {
		assert.equal((await send('PATCH', `/gyms/${id}`, body)).status, 400, JSON.stringify(body));
	}
	assert.equal((await send('GET', '/gyms/not-a-uuid')).status, 404);
	assert.equal((await send('PATCH', '/gyms/not-a-uuid', { name: 'A' })).status, 404);
	assert.equal((await send('GET', '/prospects?gymId=not-a-uuid')).status, 400);
});

test('another organization can neither see, change nor use a gym', async () => {
	const id = await createGym('Private Gym');
	const prospect = { name: 'Outsider', handle: 'gym_outsider', gymId: id };

	const list = await send('GET', '/gyms?limit=100', undefined, secondCookie);
	assert.ok(!list.body.gyms.some((gym: { id: string }) => gym.id === id));
	assert.equal((await send('GET', `/gyms/${id}`, undefined, secondCookie)).status, 404);
	assert.equal((await send('PATCH', `/gyms/${id}`, { name: 'X' }, secondCookie)).status, 404);
	const linked = await send('POST', '/prospects', prospect, secondCookie);
	assert.equal(linked.status, 400);
	assert.equal(linked.body.error, 'Gym not found');
	assert.equal((await gymsNamed('private gym')).length, 1);
});

test('paging returns every gym once, newest first', async () => {
	const ids = [await createGym('Page 1'), await createGym('Page 2'), await createGym('Page 3')];
	const first = await send('GET', '/gyms?limit=2');
	const second = await send('GET', `/gyms?limit=1&cursor=${first.body.nextCursor}`);

	const listed = [...first.body.gyms, ...second.body.gyms].map(({ id }) => id);
	assert.deepEqual(listed, ids.reverse());
});

test('a gym lists only its own prospects and a rename shows on them', async () => {
	const gymId = await createGym('Roster Gym');
	await send('POST', '/prospects', { name: 'Coach', handle: 'roster_coach', gymId });
	await send('POST', '/prospects', { name: 'Elsewhere', handle: 'roster_other' });

	await send('PATCH', `/gyms/${gymId}`, { name: 'Renamed Roster' });

	const { prospects } = (await send('GET', `/prospects?gymId=${gymId}`)).body;
	assert.equal(prospects.length, 1);
	assert.equal(prospects[0].name, 'Coach');
	assert.equal(prospects[0].gymId, gymId);
	assert.equal(prospects[0].gym, 'Renamed Roster');
	const update = await send('PATCH', `/prospects/${prospects[0].id}`, { stage: 'replied' });
	assert.equal(update.body.prospect.gym, 'Renamed Roster');
});

test('a typed gym name reuses the gym in that city or creates it', async () => {
	const typed = (handle: string, gym: string, city?: string) =>
		send('POST', '/prospects', { name: 'Typed', handle, gym, city });
	const existing = await createGym('Typed Gym');

	const reused = await typed('typed_1', ' typed GYM ', 'austin');
	const created = await typed('typed_2', 'Typed Gym', 'Dallas');
	const withoutCity = await typed('typed_3', 'Typed Gym');

	assert.equal(reused.body.prospect.gymId, existing);
	assert.equal(reused.body.prospect.gym, 'Typed Gym');
	assert.equal(created.status, 201);
	assert.equal(withoutCity.status, 201);
	assert.equal(new Set((await gymsNamed('typed gym')).map((gym: any) => gym.id)).size, 3);
});

test('simultaneous prospects with the same new gym share one record', async () => {
	const results = await Promise.all(
		Array.from({ length: 8 }, (_, i) =>
			send('POST', '/prospects', {
				name: 'Race',
				handle: `gym_race_${i}`,
				gym: 'Race Gym',
				city: 'Austin',
			}),
		),
	);

	assert.ok(results.every(({ status }) => status === 201));
	assert.equal((await gymsNamed('race gym')).length, 1);
});

test('a rejected prospect does not leave its new gym behind', async () => {
	const prospect = { name: 'Repeat', handle: 'gym_repeat' };
	await send('POST', '/prospects', prospect);

	const repeat = await send('POST', '/prospects', { ...prospect, gym: 'Orphan Gym' });

	assert.equal(repeat.status, 409);
	assert.equal((await gymsNamed('orphan gym')).length, 0);
});

test('a prospect cannot name both an existing gym and a new one', async () => {
	const gymId = await createGym('Both Gym');
	const body = { name: 'Both', handle: 'gym_both', gymId, gym: 'Other Gym' };

	assert.equal((await send('POST', '/prospects', body)).status, 400);
});
