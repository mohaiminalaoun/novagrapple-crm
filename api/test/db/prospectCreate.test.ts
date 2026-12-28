import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { eq } from 'drizzle-orm';
import { createApp } from '../../src/app.ts';
import { memberships, outreachEntries, users } from '../../src/db/schema.ts';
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

async function listNames(cookie: string) {
	const res = await fetch(`${baseUrl}/prospects?limit=100`, { headers: { cookie } });
	const body = (await res.json()) as { prospects: { name: string }[] };
	return body.prospects.map(({ name }) => name);
}

test('creating requires a session', async () => {
	assert.equal((await create('', { name: 'Nobody', handle: 'nobody' })).status, 401);
});

test('a prospect is created in the organization of the session only', async () => {
	const other = await create(secondCookie, { name: 'Other', handle: 'other' });
	const { status, body } = await create(firstCookie, {
		name: '  Trimmed  ',
		handle: 'trimmed',
		gym: '',
		organizationId: other.body.prospect.id,
		doNotContact: true,
	});

	assert.equal(status, 201);
	assert.equal(body.prospect.name, 'Trimmed');
	assert.equal(body.prospect.gym, null);
	assert.equal(body.prospect.stage, 'new');
	assert.equal(body.prospect.doNotContact, false);
	assert.equal(body.prospect.organizationId, undefined);
	assert.deepEqual(await listNames(firstCookie), ['Trimmed']);
	assert.deepEqual(await listNames(secondCookie), ['Other']);
});

test('the same contact written differently is a duplicate', async () => {
	const contacts = {
		handle: ['@Same', 'https://instagram.com/same/'],
		phone: ['+1 (555) 010-0000', '5550100000'],
		email: ['Same@Example.com', 'same@example.com'],
	};

	for (const [field, [original, variant]] of Object.entries(contacts)) {
		assert.equal((await create(firstCookie, { name: field, [field]: original })).status, 201);
		const repeat = await create(firstCookie, { name: field, [field]: variant });

		assert.equal(repeat.status, 409, field);
		assert.equal(repeat.body.field, field);
	}
});

test('simultaneous requests create one prospect', async () => {
	const results = await Promise.all(
		Array.from({ length: 10 }, () => create(firstCookie, { name: 'Race', handle: 'race' })),
	);
	const statuses = results.map(({ status }) => status).sort();

	assert.deepEqual(statuses, [201, ...Array<number>(9).fill(409)]);
});

test('invalid input is rejected', async () => {
	const invalid = [
		{ handle: 'no_name' },
		{ name: 'No contact' },
		{ name: 'Only an at sign', handle: '@' },
		{ name: 'Bad phone', phone: 'call me' },
		{ name: 'Bad email', email: 'not-an-email' },
		{ name: 'Bad stage', handle: 'stage', stage: 'maybe' },
		{ name: 'NUL\0', handle: 'nul' },
	];

	for (const details of invalid) {
		assert.equal((await create(firstCookie, details)).status, 400, details.name);
	}
});

test('a form post, which another site could send, is rejected', async () => {
	const res = await fetch(`${baseUrl}/prospects`, {
		method: 'POST',
		headers: { cookie: firstCookie },
		body: new URLSearchParams({ name: 'Forged', handle: 'forged' }),
	});

	assert.equal(res.status, 400);
});

async function findUser(email: string) {
	const [user] = await database.db
		.select({ userId: users.id, organizationId: memberships.organizationId })
		.from(users)
		.innerJoin(memberships, eq(memberships.userId, users.id))
		.where(eq(users.email, email));
	return user!;
}

const sent = { channel: 'instagram', direction: 'sent' } as const;

test('a prospect and its first message are saved together', async () => {
	const author = await findUser('first@example.com');
	const outsider = await findUser('second@example.com');

	const { status, body } = await create(firstCookie, {
		name: 'With message',
		handle: 'with_message',
		stage: 'contacted',
		followUpOn: '2026-12-30',
		outreach: {
			...sent,
			occurredAt: '2026-01-02T12:00:00Z',
			message: '  Hello there  ',
			note: '',
			loggedBy: outsider.userId,
			organizationId: outsider.organizationId,
		},
	});

	assert.equal(status, 201);
	assert.equal(body.prospect.stage, 'contacted');
	assert.equal(body.prospect.followUpOn, '2026-12-30');
	const entries = await database.db
		.select()
		.from(outreachEntries)
		.where(eq(outreachEntries.prospectId, body.prospect.id));
	assert.equal(entries.length, 1);
	assert.equal(entries[0]!.message, 'Hello there');
	assert.equal(entries[0]!.note, null);
	assert.equal(entries[0]!.occurredAt.toISOString(), '2026-01-02T12:00:00.000Z');
	assert.equal(entries[0]!.loggedBy, author.userId);
	assert.equal(entries[0]!.organizationId, author.organizationId);
});

test('an invalid message or follow-up date saves no prospect', async () => {
	const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
	const name = 'Invalid extras';

	for (const outreach of [
		{ direction: 'sent' },
		{ ...sent, channel: 'pigeon' },
		{ ...sent, occurredAt: tomorrow },
		{ ...sent, message: 'a'.repeat(5001) },
	]) {
		const { status, body } = await create(firstCookie, {
			name,
			handle: 'invalid_extras',
			outreach,
		});
		assert.equal(status, 400);
		assert.equal(body.error, 'Invalid outreach entry');
	}
	const badDate = { name, handle: 'invalid_extras', followUpOn: '2026-02-30' };
	assert.equal((await create(firstCookie, badDate)).status, 400);

	assert.ok(!(await listNames(firstCookie)).includes(name));
});

test('a duplicate prospect does not save its message', async () => {
	const details = { name: 'Repeat', handle: 'repeat_with_message' };
	assert.equal((await create(firstCookie, details)).status, 201);
	const message = 'Must not be saved';

	const repeat = await create(firstCookie, { ...details, outreach: { ...sent, message } });

	assert.equal(repeat.status, 409);
	assert.equal(repeat.body.field, 'handle');
	const entries = await database.db
		.select()
		.from(outreachEntries)
		.where(eq(outreachEntries.message, message));
	assert.equal(entries.length, 0);
});

test('a failed message insert rolls back the prospect', async () => {
	const { organizationId } = await findUser('first@example.com');
	const unknownUserId = '00000000-0000-4000-8000-000000000000';

	await assert.rejects(
		createProspectRepository(database.db).createProspect(
			organizationId,
			{ name: 'Rolled back', handle: 'rolled_back' },
			{ ...sent, loggedBy: unknownUserId },
		),
	);

	assert.ok(!(await listNames(firstCookie)).includes('Rolled back'));
});
