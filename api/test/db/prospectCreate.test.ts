import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { createApp } from '../../src/app.ts';
import { createAccount } from '../../src/modules/auth/accounts.ts';
import { createAuthRepository } from '../../src/modules/auth/auth.repository.ts';
import { createAuthService } from '../../src/modules/auth/auth.service.ts';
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
