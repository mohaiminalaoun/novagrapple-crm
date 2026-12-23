import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { eq } from 'drizzle-orm';
import { createApp } from '../../src/app.ts';
import { memberships, prospects, users } from '../../src/db/schema.ts';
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
let owner: { cookie: string; userId: string; organizationId: string };
let outsider: typeof owner;

async function createUser(email: string) {
	await createAccount(database.db, {
		organizationName: email,
		name: 'Sample User',
		email,
		password,
	});
	const [membership] = await database.db
		.select({ userId: users.id, organizationId: memberships.organizationId })
		.from(memberships)
		.innerJoin(users, eq(users.id, memberships.userId))
		.where(eq(users.email, email));
	const res = await fetch(`${baseUrl}/auth/login`, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({ email, password }),
	});
	return { ...membership!, cookie: res.headers.get('set-cookie')!.split(';')[0]! };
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
	owner = await createUser('owner@example.com');
	outsider = await createUser('outsider@example.com');
});

after(async () => {
	server?.close();
	await database?.destroy();
});

async function createProspect(handle: string) {
	const [prospect] = await database.db
		.insert(prospects)
		.values({ organizationId: owner.organizationId, name: 'Sample', handle })
		.returning();
	return prospect!.id;
}

function add(prospectId: string, body: object, cookie = owner.cookie) {
	return fetch(`${baseUrl}/prospects/${prospectId}/outreach`, {
		method: 'POST',
		headers: { 'content-type': 'application/json', cookie },
		body: JSON.stringify(body),
	});
}

async function list(prospectId: string, query = '', cookie = owner.cookie) {
	const res = await fetch(`${baseUrl}/prospects/${prospectId}/outreach${query}`, {
		headers: { cookie },
	});
	const body = (await res.json()) as {
		entries: { message: string | null }[];
		nextCursor: string | null;
	};
	return { status: res.status, body };
}

const sent = { channel: 'instagram', direction: 'sent' };

test('the author and organization come from the session, not the request', async () => {
	const prospectId = await createProspect('@example_author');

	const res = await add(prospectId, {
		...sent,
		message: '  Hello there  ',
		note: '',
		loggedBy: outsider.userId,
		organizationId: outsider.organizationId,
	});

	assert.equal(res.status, 201);
	const { entry } = (await res.json()) as { entry: Record<string, unknown> };
	assert.equal(entry.loggedBy, owner.userId);
	assert.equal(entry.message, 'Hello there');
	assert.equal(entry.note, null);
	assert.equal((await list(prospectId)).body.entries.length, 1);
});

test('another organization can neither read nor add entries', async () => {
	const prospectId = await createProspect('@example_private');
	await add(prospectId, sent);

	assert.equal((await list(prospectId, '', outsider.cookie)).status, 404);
	assert.equal((await add(prospectId, sent, outsider.cookie)).status, 404);
	assert.equal((await list(prospectId)).body.entries.length, 1);
});

test('both endpoints require a session and a real prospect ID', async () => {
	const prospectId = await createProspect('@example_session');

	assert.equal((await list(prospectId, '', '')).status, 401);
	assert.equal((await add(prospectId, sent, '')).status, 401);
	assert.equal((await list('not-a-uuid')).status, 404);
	assert.equal((await add('not-a-uuid', sent)).status, 404);
});

test('invalid entries are rejected', async () => {
	const prospectId = await createProspect('@example_invalid');
	const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

	for (const body of [
		{ direction: 'sent' },
		{ ...sent, channel: 'pigeon' },
		{ ...sent, occurredAt: tomorrow },
		{ ...sent, occurredAt: '0000-01-01T00:00:00Z' },
		{ ...sent, message: 'a'.repeat(5001) },
		{ ...sent, note: 'a'.repeat(2001) },
	]) {
		assert.equal((await add(prospectId, body)).status, 400, JSON.stringify(body).slice(0, 80));
	}
});

test('entries are paged by when they happened, not when they were logged', async () => {
	const prospectId = await createProspect('@example_paging');
	for (const [message, occurredAt] of [
		['newest', '2026-03-01T12:00:00Z'],
		['oldest', '2026-01-01T12:00:00Z'],
		['middle', '2026-02-01T12:00:00Z'],
	]) {
		await add(prospectId, { ...sent, message, occurredAt });
	}
	const messages: (string | null)[] = [];
	let query = '?limit=1';

	for (let page = 0; page < 5; page++) {
		const { body } = await list(prospectId, query);
		messages.push(...body.entries.map((entry) => entry.message));
		if (!body.nextCursor) {
			break;
		}
		query = `?limit=1&cursor=${body.nextCursor}`;
	}

	assert.deepEqual(messages, ['newest', 'middle', 'oldest']);
});
