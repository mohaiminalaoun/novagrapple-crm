import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { eq } from 'drizzle-orm';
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
let owner: { cookie: string; userId: string; organizationId: string };
let outsider: typeof owner;

async function createUser(email: string, name = 'Sample User', organizationName = email) {
	await createAccount(database.db, {
		organizationName,
		name,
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
		entries: { message: string | null; loggedByName: string | null }[];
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

test('each entry names the teammate who logged it, until their account is deleted', async () => {
	const teammate = await createUser(
		'teammate@example.com',
		'Sample Teammate',
		'owner@example.com',
	);
	assert.equal(teammate.organizationId, owner.organizationId);
	const prospectId = await createProspect('@example_teammate');
	await add(prospectId, { ...sent, occurredAt: '2026-01-01T10:00:00Z' });
	await add(prospectId, { ...sent, occurredAt: '2026-01-02T10:00:00Z' }, teammate.cookie);
	const names = async () =>
		(await list(prospectId)).body.entries.map(({ loggedByName }) => loggedByName);

	assert.deepEqual(await names(), ['Sample Teammate', 'Sample User']);

	await database.db.delete(users).where(eq(users.id, teammate.userId));
	assert.deepEqual(await names(), [null, 'Sample User']);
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

async function standing(prospectId: string) {
	const [prospect] = await database.db
		.select({ stage: prospects.stage, followUpOn: prospects.followUpOn })
		.from(prospects)
		.where(eq(prospects.id, prospectId));
	return prospect!;
}

test('logging can change the stage and follow-up date', async () => {
	const prospectId = await createProspect('@example_standing');

	const res = await add(prospectId, { ...sent, stage: 'contacted', followUpOn: '2026-12-30' });

	assert.equal(res.status, 201);
	assert.deepEqual(await standing(prospectId), {
		stage: 'contacted',
		followUpOn: '2026-12-30',
	});
});

test('omitted fields are kept and a null date clears the follow-up', async () => {
	const prospectId = await createProspect('@example_keep');
	await add(prospectId, { ...sent, stage: 'contacted', followUpOn: '2026-12-30' });

	await add(prospectId, sent);
	assert.deepEqual(await standing(prospectId), {
		stage: 'contacted',
		followUpOn: '2026-12-30',
	});

	await add(prospectId, { ...sent, followUpOn: null });
	assert.deepEqual(await standing(prospectId), { stage: 'contacted', followUpOn: null });
});

test('an invalid stage or date saves nothing', async () => {
	const prospectId = await createProspect('@example_bad_standing');

	for (const changes of [
		{ stage: 'maybe' },
		{ stage: null },
		{ followUpOn: '2026-02-30' },
		{ followUpOn: '1999-12-31' },
		{ followUpOn: '2026-12-30T10:00:00Z' },
		{ followUpOn: '' },
	]) {
		const res = await add(prospectId, { ...sent, ...changes });
		assert.equal(res.status, 400, JSON.stringify(changes));
	}
	assert.deepEqual(await standing(prospectId), { stage: 'new', followUpOn: null });
	assert.equal((await list(prospectId)).body.entries.length, 0);
});

test('another organization cannot change a prospect by logging', async () => {
	const prospectId = await createProspect('@example_foreign_standing');

	const res = await add(prospectId, { ...sent, stage: 'lost' }, outsider.cookie);

	assert.equal(res.status, 404);
	assert.deepEqual(await standing(prospectId), { stage: 'new', followUpOn: null });
});

test('a failed entry insert rolls back the prospect changes', async () => {
	const prospectId = await createProspect('@example_rollback');
	const unknownUserId = '00000000-0000-4000-8000-000000000000';

	await assert.rejects(
		createOutreachRepository(database.db).addEntry(
			{ organizationId: owner.organizationId, prospectId },
			unknownUserId,
			{ channel: 'instagram', direction: 'sent' },
			{ stage: 'contacted', followUpOn: '2026-12-30' },
		),
	);

	assert.deepEqual(await standing(prospectId), { stage: 'new', followUpOn: null });
});

async function addEntry(prospectId: string, body: object) {
	const res = await add(prospectId, body);
	return ((await res.json()) as { entry: Record<string, unknown> }).entry;
}

function edit(prospectId: string, entryId: unknown, body: object, cookie = owner.cookie) {
	return fetch(`${baseUrl}/prospects/${prospectId}/outreach/${entryId}`, {
		method: 'PATCH',
		headers: { 'content-type': 'application/json', cookie },
		body: JSON.stringify(body),
	});
}

test('editing changes only the given fields and keeps the author', async () => {
	const prospectId = await createProspect('@example_edit');
	const entry = await addEntry(prospectId, { ...sent, message: 'Helo', note: 'Keep' });
	const untouched = await addEntry(prospectId, { ...sent, message: 'Other' });

	const res = await edit(prospectId, entry.id, {
		message: ' Hello ',
		loggedBy: outsider.userId,
		organizationId: outsider.organizationId,
	});

	assert.equal(res.status, 200);
	const { entry: edited } = (await res.json()) as { entry: Record<string, unknown> };
	assert.deepEqual(edited, { ...entry, message: 'Hello' });
	const messages = (await list(prospectId)).body.entries.map(({ message }) => message);
	assert.deepEqual(messages.sort(), ['Hello', untouched.message]);
});

test('an edited time moves the entry, and empty text clears it', async () => {
	const prospectId = await createProspect('@example_edit_time');
	const first = await addEntry(prospectId, {
		...sent,
		occurredAt: '2026-01-01T10:00:00Z',
		message: 'First',
	});
	await addEntry(prospectId, { ...sent, occurredAt: '2026-01-02T10:00:00Z', message: 'Second' });

	await edit(prospectId, first.id, { occurredAt: '2026-01-03T10:00:00Z', message: '' });

	const messages = (await list(prospectId)).body.entries.map(({ message }) => message);
	assert.deepEqual(messages, [null, 'Second']);
});

test('an entry can only be edited by its organization, under its own prospect', async () => {
	const prospectId = await createProspect('@example_edit_private');
	const otherProspectId = await createProspect('@example_edit_other');
	const entry = await addEntry(prospectId, { ...sent, message: 'Original' });
	const change = { message: 'Changed' };

	assert.equal((await edit(prospectId, entry.id, change, outsider.cookie)).status, 404);
	assert.equal((await edit(otherProspectId, entry.id, change)).status, 404);
	assert.equal((await edit(prospectId, 'not-a-uuid', change)).status, 404);
	assert.equal((await edit(prospectId, entry.id, change, '')).status, 401);
	assert.equal((await list(prospectId)).body.entries[0]!.message, 'Original');
});

test('invalid edits are rejected', async () => {
	const prospectId = await createProspect('@example_edit_invalid');
	const entry = await addEntry(prospectId, { ...sent, message: 'Original' });
	const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

	for (const change of [
		{},
		{ channel: 'fax' },
		{ direction: null },
		{ occurredAt: tomorrow },
		{ message: 'x'.repeat(5001) },
	]) {
		assert.equal((await edit(prospectId, entry.id, change)).status, 400);
	}
	assert.equal((await list(prospectId)).body.entries[0]!.message, 'Original');
});

function remove(prospectId: string, entryId: unknown, cookie = owner.cookie) {
	return fetch(`${baseUrl}/prospects/${prospectId}/outreach/${entryId}`, {
		method: 'DELETE',
		headers: { cookie },
	});
}

test('deleting removes only that entry and leaves the prospect unchanged', async () => {
	const prospectId = await createProspect('@example_delete');
	const entry = await addEntry(prospectId, { ...sent, message: 'Wrong', stage: 'contacted' });
	await addEntry(prospectId, { ...sent, message: 'Right' });

	assert.equal((await remove(prospectId, entry.id)).status, 204);
	assert.equal((await remove(prospectId, entry.id)).status, 404);

	const messages = (await list(prospectId)).body.entries.map(({ message }) => message);
	assert.deepEqual(messages, ['Right']);
	assert.equal((await standing(prospectId)).stage, 'contacted');
});

test('an entry can only be deleted by its organization, under its own prospect', async () => {
	const prospectId = await createProspect('@example_delete_private');
	const otherProspectId = await createProspect('@example_delete_other');
	const entry = await addEntry(prospectId, sent);

	assert.equal((await remove(prospectId, entry.id, outsider.cookie)).status, 404);
	assert.equal((await remove(otherProspectId, entry.id)).status, 404);
	assert.equal((await remove(prospectId, 'not-a-uuid')).status, 404);
	assert.equal((await remove(prospectId, entry.id, '')).status, 401);
	assert.equal((await list(prospectId)).body.entries.length, 1);
});
