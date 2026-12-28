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

const FILES = ['prospects.csv', 'messages.csv', 'gyms.csv'];
const password = randomBytes(18).toString('base64');
let database: Awaited<ReturnType<typeof createTestDatabase>>;
let server: Server;
let baseUrl: string;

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
});

after(async () => {
	server?.close();
	await database?.destroy();
});

async function post(path: string, body: object, cookie: string) {
	const res = await fetch(`${baseUrl}${path}`, {
		method: 'POST',
		headers: { cookie, 'content-type': 'application/json' },
		body: JSON.stringify(body),
	});
	assert.equal(res.status, 201);
}

async function download(file: string, cookie: string) {
	const res = await fetch(`${baseUrl}/exports/${file}`, { headers: { cookie } });
	assert.equal(res.status, 200);
	assert.match(res.headers.get('content-type')!, /^text\/csv; charset=utf-8/);
	assert.equal(res.headers.get('cache-control'), 'no-store');
	const [header, ...rows] = (await res.text()).trimEnd().split('\r\n');
	return { header, rows };
}

test('the files hold every saved detail', async () => {
	const cookie = await createLoggedInOrganization('details@example.com');
	await post('/gyms', { name: 'Empty Gym', city: 'Dallas', handle: '@example.gym' }, cookie);
	await post(
		'/prospects',
		{
			name: 'Zoë Sample',
			handle: '@Example_Zoe',
			email: 'zoe@example.com',
			phone: '555-010-0000',
			gym: 'Sample Gym',
			city: 'Austin',
			stage: 'won',
			followUpOn: '2027-01-05',
			outreach: {
				channel: 'in_person',
				direction: 'received',
				occurredAt: '2026-01-02T10:30:00Z',
				message: '=IMPORTXML("https://example.com")',
				note: 'Seemed keen',
			},
		},
		cookie,
	);

	const contact = '"https://www.instagram.com/example_zoe/","555-010-0000","zoe@example.com"';
	const [prospect] = (await download('prospects.csv', cookie)).rows;
	assert.ok(
		prospect!.startsWith(
			`"Zoë Sample",${contact},"Sample Gym","Austin","Signed up","2027-01-05","No","20`,
		),
		prospect,
	);
	assert.deepEqual((await download('messages.csv', cookie)).rows, [
		`"Zoë Sample",${contact},"2026-01-02 10:30","In person","Received",` +
			`"'=IMPORTXML(""https://example.com"")","Seemed keen","Sample User"`,
	]);
	const gyms = (await download('gyms.csv', cookie)).rows;
	assert.equal(gyms.length, 2);
	assert.ok(gyms[0]!.startsWith('"Empty Gym","Dallas","https://www.instagram.com/example.gym/"'));
});

test('more rows than one list page are all exported', async () => {
	const cookie = await createLoggedInOrganization('many@example.com');
	const numbers = Array.from({ length: 105 }, (_, index) => index);
	await Promise.all(
		numbers.map((n) => post('/prospects', { name: `P${n}`, handle: `many_${n}` }, cookie)),
	);

	assert.equal((await download('prospects.csv', cookie)).rows.length, 105);
});

test('an export holds only the rows of the organization asking', async () => {
	const owner = await createLoggedInOrganization('owner@example.com');
	const outsider = await createLoggedInOrganization('outsider@example.com');
	await post(
		'/prospects',
		{
			name: 'Private Sample',
			handle: 'private_sample',
			gym: 'Private Gym',
			city: 'Austin',
			outreach: { channel: 'email', direction: 'sent', message: 'Private' },
		},
		owner,
	);

	for (const file of FILES) {
		assert.equal((await download(file, owner)).rows.length, 1);
		const { header, rows } = await download(file, outsider);
		assert.ok(header);
		assert.deepEqual(rows, []);
	}
});

test('every export requires a session', async () => {
	for (const file of FILES) {
		assert.equal((await fetch(`${baseUrl}/exports/${file}`)).status, 401);
	}
});
