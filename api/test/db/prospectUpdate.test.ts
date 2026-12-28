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

test('both can change together and unknown fields are ignored', async () => {
	const id = await createSample('update_both');

	const res = await patch(id, { stage: 'replied', followUpOn: '2027-01-06', doNotContact: true });

	assert.equal(res.status, 200);
	const { prospect } = (await res.json()) as { prospect: Record<string, unknown> };
	assert.equal(prospect.stage, 'replied');
	assert.equal(prospect.followUpOn, '2027-01-06');
	assert.equal(prospect.doNotContact, false);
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
		{ doNotContact: true },
		{ name: ' ' },
		{ name: null },
		{ phone: 'call me' },
		{ email: 'not-an-email' },
		{ gym: 'No city given' },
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

async function readAll(id: string) {
	const res = await fetch(`${baseUrl}/prospects/${id}`, { headers: { cookie: firstCookie } });
	return ((await res.json()) as { prospect: Record<string, any> }).prospect;
}

test('details can be corrected, added and cleared, keeping the rest', async () => {
	const id = await createSample('update_detials');

	const fixed = { name: '  Fixed Name ', handle: 'update_details', phone: '(555) 010-0199' };
	assert.equal((await patch(id, fixed)).status, 200);
	const after = await readAll(id);
	assert.equal(after.name, 'Fixed Name');
	assert.equal(after.handle, 'update_details');
	assert.equal(after.phone, '(555) 010-0199');
	assert.equal(after.stage, 'new');

	assert.equal((await patch(id, { handle: '' })).status, 200);
	assert.equal((await readAll(id)).handle, null);
	assert.equal((await readAll(id)).phone, '(555) 010-0199');
});

test('the last contact cannot be removed', async () => {
	const id = await createSample('update_last_contact');

	assert.equal((await patch(id, { handle: '' })).status, 400);
	assert.equal((await patch(id, { handle: '@' })).status, 400);
	assert.equal((await readAll(id)).handle, 'update_last_contact');
});

test('a contact already used by another prospect is rejected', async () => {
	await createSample('update_taken');
	const id = await createSample('update_free');

	const res = await patch(id, { name: 'Changed', handle: '@Update_Taken' });

	assert.equal(res.status, 409);
	assert.equal(((await res.json()) as { field: string }).field, 'handle');
	assert.equal((await readAll(id)).name, 'Sample');
	assert.equal((await patch(id, { handle: '@UPDATE_FREE' })).status, 200);
});

async function createGym(name: string, cookie = firstCookie) {
	const res = await fetch(`${baseUrl}/gyms`, {
		method: 'POST',
		headers: { cookie, 'content-type': 'application/json' },
		body: JSON.stringify({ name, city: 'Austin' }),
	});
	return ((await res.json()) as { gym: { id: string } }).gym.id;
}

async function gymNames() {
	const res = await fetch(`${baseUrl}/gyms?limit=100`, { headers: { cookie: firstCookie } });
	return ((await res.json()) as { gyms: { name: string }[] }).gyms.map(({ name }) => name);
}

test('the gym can be picked, typed or cleared', async () => {
	const id = await createSample('update_gym');
	const gymId = await createGym('Picked Gym');

	await patch(id, { gymId });
	assert.equal((await readAll(id)).gym, 'Picked Gym');

	await patch(id, { gym: 'Typed Gym', city: 'Dallas' });
	assert.equal((await readAll(id)).gym, 'Typed Gym');
	assert.equal((await readAll(id)).city, 'Dallas');

	await patch(id, { gym: 'picked gym', city: 'austin' });
	assert.equal((await readAll(id)).gymId, gymId);

	await patch(id, { gymId: null });
	assert.equal((await readAll(id)).gym, null);
});

test("another organization's gym cannot be used", async () => {
	const id = await createSample('update_foreign_gym');
	const foreignGymId = await createGym('Foreign Gym', secondCookie);

	assert.equal((await patch(id, { gymId: foreignGymId })).status, 400);
	assert.equal((await readAll(id)).gymId, null);
});

test('a failed update leaves no new gym behind', async () => {
	await createSample('update_gym_taken');
	const id = await createSample('update_gym_failed');
	const changes = { gym: 'Orphan Gym', city: 'Austin' };
	const missingId = '00000000-0000-4000-8000-000000000000';

	assert.equal((await patch(id, { ...changes, handle: 'update_gym_taken' })).status, 409);
	assert.equal((await patch(missingId, changes)).status, 404);
	assert.equal((await patch(id, changes, secondCookie)).status, 404);
	assert.ok(!(await gymNames()).includes('Orphan Gym'));
});
