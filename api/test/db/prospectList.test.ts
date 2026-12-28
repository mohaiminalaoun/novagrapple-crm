import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { eq, sql } from 'drizzle-orm';
import { createApp } from '../../src/app.ts';
import { memberships, prospects, users } from '../../src/db/schema.ts';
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

async function createOrganizationWithProspects(email: string, names: string[]) {
	await createAccount(database.db, {
		organizationName: email,
		name: 'Sample User',
		email,
		password,
	});
	const [membership] = await database.db
		.select({ organizationId: memberships.organizationId })
		.from(memberships)
		.innerJoin(users, eq(users.id, memberships.userId))
		.where(eq(users.email, email));
	const { organizationId } = membership!;

	// One statement gives every row the same timestamp, so the ID has to break the tie.
	await database.db
		.insert(prospects)
		.values(names.map((name) => ({ organizationId, name, handle: name })));
	return organizationId;
}

let firstOrganizationId: string;
let secondOrganizationId: string;

before(async () => {
	database = await createTestDatabase();
	firstOrganizationId = await createOrganizationWithProspects('first@example.com', [
		'first_a',
		'first_b',
		'first_c',
	]);
	secondOrganizationId = await createOrganizationWithProspects('second@example.com', [
		'second_a',
	]);
	for (const microseconds of ['000001', '000002']) {
		await database.db.insert(prospects).values({
			organizationId: firstOrganizationId,
			name: `early_${microseconds}`,
			handle: `early_${microseconds}`,
			createdAt: sql`${`2026-01-01T00:00:00.${microseconds}Z`}::timestamptz`,
		});
	}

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

async function logIn(email: string) {
	const res = await fetch(`${baseUrl}/auth/login`, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({ email, password }),
	});
	return res.headers.get('set-cookie')!.split(';')[0]!;
}

async function list(cookie: string, query = '') {
	const res = await fetch(`${baseUrl}/prospects${query}`, { headers: { cookie } });
	const body = (await res.json()) as {
		prospects: { name: string }[];
		nextCursor: string | null;
	};
	return { status: res.status, body };
}

test('listing requires a session', async () => {
	assert.equal((await list('')).status, 401);
});

test('each organization sees only its own prospects, whatever the request says', async () => {
	const second = await list(
		await logIn('second@example.com'),
		`?organizationId=${firstOrganizationId}`,
	);

	assert.notEqual(firstOrganizationId, secondOrganizationId);
	assert.deepEqual(
		second.body.prospects.map(({ name }) => name),
		['second_a'],
	);
});

test('paging returns every row exactly once, newest first', async () => {
	const cookie = await logIn('first@example.com');
	const names: string[] = [];
	let query = '?limit=1';

	for (let page = 0; page < 10; page++) {
		const { body } = await list(cookie, query);
		names.push(...body.prospects.map(({ name }) => name));
		if (!body.nextCursor) {
			break;
		}
		query = `?limit=1&cursor=${body.nextCursor}`;
	}

	assert.deepEqual(names.slice(0, 3).sort(), ['first_a', 'first_b', 'first_c']);
	assert.deepEqual(names.slice(3), ['early_000002', 'early_000001']);
});

test('the response leaves out internal columns', async () => {
	const { body } = await list(await logIn('first@example.com'), '?limit=1');

	assert.deepEqual(Object.keys(body.prospects[0]!).sort(), [
		'city',
		'doNotContact',
		'email',
		'followUpOn',
		'gym',
		'gymId',
		'handle',
		'id',
		'name',
		'phone',
		'stage',
	]);
});

test('a bad limit or cursor is rejected', async () => {
	const cookie = await logIn('first@example.com');

	for (const query of ['?limit=0', '?limit=101', '?cursor=nonsense']) {
		assert.equal((await list(cookie, query)).status, 400, query);
	}
});

test('one prospect is readable only by its own organization', async () => {
	const owner = await logIn('first@example.com');
	const outsider = await logIn('second@example.com');
	const [row] = await database.db
		.select({ id: prospects.id, name: prospects.name })
		.from(prospects)
		.where(eq(prospects.organizationId, firstOrganizationId))
		.limit(1);
	const get = (cookie: string, id: string) =>
		fetch(`${baseUrl}/prospects/${id}`, { headers: { cookie } });

	const found = await get(owner, row!.id);
	assert.equal(found.status, 200);
	const { prospect } = (await found.json()) as {
		prospect: { name: string; createdAt: string };
	};
	assert(!Number.isNaN(Date.parse(prospect.createdAt)));
	assert.equal(prospect.name, row!.name);

	assert.equal((await get('', row!.id)).status, 401);
	assert.equal((await get(outsider, row!.id)).status, 404);
	assert.equal((await get(owner, 'not-a-uuid')).status, 404);
});
