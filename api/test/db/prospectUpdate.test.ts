import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { createApp } from '../../src/app.ts';
import { createAccount } from '../../src/modules/auth/accounts.ts';
import { createAuthRepository } from '../../src/modules/auth/auth.repository.ts';
import { createAuthService } from '../../src/modules/auth/auth.service.ts';
import { createGymRepository } from '../../src/modules/gyms/gyms.repository.ts';
import { createOutreachRepository } from '../../src/modules/outreach/outreach.repository.ts';
import { createProspectRepository } from '../../src/modules/prospects/prospects.repository.ts';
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
		authService: createAuthService(createAuthRepository(database.db)),
		prospectRepository: createProspectRepository(database.db),
		outreachRepository: createOutreachRepository(database.db),
		gymRepository: createGymRepository(database.db),
	});
	server = app.listen(0, '127.0.0.1');
	await new Promise((resolve) => server.once('listening', resolve));
	baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	firstCookie = await createLoggedInOrganization('first@example.com');
	secondCookie = await createLoggedInOrganization('second@example.com');
});

after(async () => {
	server?.close();
	await database?.destroy();
});

async function create(cookie: string, details: object) {
	const res = await fetch(`${baseUrl}/prospects`, {
		method: 'POST',
		headers: { cookie, 'content-type': 'application/json' },
		body: JSON.stringify(details),
	});
	return { status: res.status, body: (await res.json()) as Record<string, any> };
}

async function createSample(handle: string) {
	const { body } = await create(firstCookie, { name: 'Sample', handle });
	return body.prospect.id as string;
}

function patch(id: string, changes: object, cookie = firstCookie) {
	return fetch(`${baseUrl}/prospects/${id}`, {
		method: 'PATCH',
		headers: { cookie, 'content-type': 'application/json' },
		body: JSON.stringify(changes),
	});
}

async function read(id: string) {
	const res = await fetch(`${baseUrl}/prospects/${id}`, { headers: { cookie: firstCookie } });
	const { prospect } = (await res.json()) as { prospect: Record<string, unknown> };
	return { name: prospect.name, stage: prospect.stage, followUpOn: prospect.followUpOn };
}

const untouched = { name: 'Sample', stage: 'new', followUpOn: null };

test('stage and follow-up date can each change alone', async () => {
	const id = await createSample('update_alone');

	assert.equal((await patch(id, { followUpOn: '2026-12-30' })).status, 200);
	assert.deepEqual(await read(id), { ...untouched, followUpOn: '2026-12-30' });

	assert.equal((await patch(id, { stage: 'lost' })).status, 200);
	assert.deepEqual(await read(id), { ...untouched, stage: 'lost', followUpOn: '2026-12-30' });

	assert.equal((await patch(id, { followUpOn: null })).status, 200);
	assert.deepEqual(await read(id), { ...untouched, stage: 'lost' });
});

test('both can change together and other fields are ignored', async () => {
	const id = await createSample('update_both');

	const res = await patch(id, { stage: 'replied', followUpOn: '2027-01-06', name: 'Renamed' });

	assert.equal(res.status, 200);
	const { prospect } = (await res.json()) as { prospect: Record<string, unknown> };
	assert.equal(prospect.stage, 'replied');
	assert.equal(prospect.followUpOn, '2027-01-06');
	assert.deepEqual(await read(id), {
		name: 'Sample',
		stage: 'replied',
		followUpOn: '2027-01-06',
	});
});

test('an empty or invalid update changes nothing', async () => {
	const id = await createSample('update_invalid');

	for (const changes of [
		{},
		{ name: 'Renamed' },
		{ stage: 'maybe' },
		{ stage: null },
		{ followUpOn: '' },
		{ followUpOn: '2026-02-30' },
		{ stage: 'lost', followUpOn: 'tomorrow' },
	]) {
		assert.equal((await patch(id, changes)).status, 400, JSON.stringify(changes));
	}
	assert.deepEqual(await read(id), untouched);
});

test('another organization cannot update a prospect', async () => {
	const id = await createSample('update_foreign');

	assert.equal((await patch(id, { stage: 'lost' }, secondCookie)).status, 404);
	assert.deepEqual(await read(id), untouched);
});

test('updating requires a session and a real prospect ID', async () => {
	const id = await createSample('update_session');

	assert.equal((await patch(id, { stage: 'lost' }, '')).status, 401);
	assert.equal((await patch('not-a-uuid', { stage: 'lost' })).status, 404);
	assert.deepEqual(await read(id), untouched);
});
