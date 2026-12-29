import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { eq } from 'drizzle-orm';
import { createApp } from '../../src/app.ts';
import { apiKeys, gyms, outreachEntries, prospects } from '../../src/db/schema.ts';
import type { Log, LogFields } from '../../src/log.ts';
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
import { createTestDatabase } from './testDatabase.ts';

type FoundProspect = { name: string; doNotContact: boolean } & Record<string, unknown>;
type SearchResult = { total: number; nextCursor: string | null; prospects: FoundProspect[] };
type MessagesResult = {
	prospect: { name: string; doNotContact: boolean };
	nextCursor: string | null;
	entries: Record<string, unknown>[];
};

const password = randomBytes(18).toString('base64');
const logged: (LogFields & { message: string })[] = [];
const recordLog: Log = (_level, message, fields) => {
	logged.push({ message, ...fields });
};

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let apiKeyService: ReturnType<typeof createApiKeyService>;
let prospectRepository: ReturnType<typeof createProspectRepository>;
let server: Server;
let baseUrl: string;
let firstOwner: { userId: string; organizationId: string };
let firstKey: string;
let secondKey: string;

async function createOwner(email: string) {
	const { userId, organizationId } = await createAccount(database.db, {
		organizationName: email,
		name: 'Sample User',
		email,
		password,
	});
	return { userId, organizationId };
}

async function createKey(owner: typeof firstOwner) {
	const result = await apiKeyService.createKey(owner, 'Claude');
	assert.ok(result.status === 'created');
	return result;
}

before(async () => {
	database = await createTestDatabase();
	apiKeyService = createApiKeyService(createApiKeyRepository(database.db));
	prospectRepository = createProspectRepository(database.db);
	firstOwner = await createOwner('first@example.com');
	const secondOwner = await createOwner('second@example.com');
	firstKey = (await createKey(firstOwner)).key;
	secondKey = (await createKey(secondOwner)).key;

	const { organizationId } = firstOwner;
	const [gym] = await database.db
		.insert(gyms)
		.values({ organizationId, name: 'Riverside Jiu-Jitsu', city: 'Austin, TX' })
		.returning();
	await database.db.insert(prospects).values([
		{
			organizationId,
			name: 'Alex Sample',
			handle: '@alex',
			phone: '555-0100',
			email: 'alex@example.com',
			gymId: gym!.id,
			city: 'Austin, TX',
			stage: 'replied',
			followUpOn: '2026-03-01',
		},
		{
			organizationId,
			name: 'Blair 100% Sample',
			handle: '@blair',
			city: 'austin',
			stage: 'new',
			followUpOn: '2026-03-10',
			doNotContact: true,
		},
		{ organizationId, name: 'Casey Sample', handle: '@casey', city: 'Dallas', stage: 'won' },
		{ organizationId: secondOwner.organizationId, name: 'Other Sample', handle: '@other' },
	]);

	const app = createApp({
		checkDatabase: async () => {},
		authService: createAuthService(
			createAuthRepository(database.db),
			createLoginAttemptRepository(database.db),
		),
		apiKeyService,
		prospectRepository,
		outreachRepository: createOutreachRepository(database.db),
		gymRepository: createGymRepository(database.db),
		exportRepository: createExportRepository(database.db),
		log: recordLog,
	});
	server = app.listen(0, '127.0.0.1');
	await new Promise((resolve) => server.once('listening', resolve));
	baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
});

after(async () => {
	server?.close();
	await database?.destroy();
});

async function withClient<Result>(key: string, use: (client: Client) => Promise<Result>) {
	const client = new Client({ name: 'test', version: '1.0.0' });
	await client.connect(
		new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`), {
			requestInit: { headers: { authorization: `Bearer ${key}` } },
		}),
	);
	try {
		return await use(client);
	} finally {
		await client.close();
	}
}

async function callTool(name: string, input: Record<string, unknown>, key = firstKey) {
	const result = await withClient(key, (client) => client.callTool({ name, arguments: input }));
	const [content] = result.content as { type: string; text: string }[];
	return { isError: result.isError === true, text: content!.text };
}

async function search(filters: Record<string, unknown> = {}, key = firstKey) {
	const { isError, text } = await callTool('search_prospects', filters, key);
	assert.equal(isError, false, text);
	return JSON.parse(text) as SearchResult;
}

async function getMessages(input: Record<string, unknown>, key = firstKey) {
	const { isError, text } = await callTool('get_prospect_messages', input, key);
	assert.equal(isError, false, text);
	return JSON.parse(text) as MessagesResult;
}

async function createProspectWithEntries(
	details: { name: string; doNotContact?: boolean },
	entries: Pick<
		typeof outreachEntries.$inferInsert,
		'channel' | 'direction' | 'occurredAt' | 'message' | 'note'
	>[],
) {
	const { organizationId, userId } = await createOwner(`${details.name}@example.com`);
	const [prospect] = await database.db
		.insert(prospects)
		.values({ organizationId, handle: '@sample', ...details })
		.returning();
	const prospectId = prospect!.id;
	await database.db
		.insert(outreachEntries)
		.values(
			entries.map((entry) => ({ ...entry, organizationId, prospectId, loggedBy: userId })),
		);
	const { key } = await createKey({ organizationId, userId });
	return { prospectId, key };
}

async function namesFound(filters: Record<string, unknown>) {
	const { prospects: found } = await search(filters);
	return found.map(({ name }) => name.split(' ')[0]).sort();
}

function post(headers: Record<string, string>) {
	return fetch(`${baseUrl}/mcp`, {
		method: 'POST',
		headers: {
			'content-type': 'application/json',
			accept: 'application/json, text/event-stream',
			...headers,
		},
		body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
	});
}

test('only a valid key gets in', async () => {
	const owner = await createOwner('keys@example.com');
	const expired = await createKey(owner);
	const revoked = await createKey(owner);
	await database.db
		.update(apiKeys)
		.set({ expiresAt: new Date(Date.now() - 1000) })
		.where(eq(apiKeys.id, expired.details.id));
	await apiKeyService.revokeKey(owner, revoked.details.id);

	const login = await fetch(`${baseUrl}/auth/login`, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({ email: 'first@example.com', password }),
	});
	const cookie = login.headers.get('set-cookie')!.split(';')[0]!;

	const refused: Record<string, string>[] = [
		{},
		{ cookie },
		{ authorization: firstKey },
		{ authorization: 'Bearer ngcrm_made-up' },
		{ authorization: `Bearer ${expired.key}` },
		{ authorization: `Bearer ${revoked.key}` },
	];
	for (const headers of refused) {
		const res = await post(headers);
		assert.equal(res.status, 401);
		assert.equal(res.headers.get('www-authenticate'), 'Bearer');
	}

	const accepted = await post({ authorization: `Bearer ${firstKey}` });
	assert.equal(accepted.status, 200);
	// The library sets its own value on streamed responses.
	assert.match(accepted.headers.get('cache-control')!, /no-store|no-cache/);
});

test('only POST is served', async () => {
	const res = await fetch(`${baseUrl}/mcp`, {
		headers: { authorization: `Bearer ${firstKey}` },
	});
	assert.equal(res.status, 405);
	assert.equal(res.headers.get('allow'), 'POST');
});

test('every tool is marked read-only', async () => {
	const { tools } = await withClient(firstKey, (client) => client.listTools());

	assert.deepEqual(
		tools.map(({ name }) => name),
		['search_prospects', 'get_prospect_messages'],
	);
	assert.ok(tools.every(({ annotations }) => annotations!.readOnlyHint));
});

test('each key sees only its own organization', async () => {
	const second = await search({}, secondKey);
	assert.equal(second.total, 1);
	assert.equal(second.prospects[0]!.name, 'Other Sample');

	assert.equal((await search({})).total, 3);
	assert.equal((await search({ name: 'Other' })).total, 0);
});

test('a result has the details for outreach, without phone or email', async () => {
	const { prospects: found } = await search({ name: 'alex' });
	const { id, ...details } = found[0]!;

	assert.match(String(id), /^[0-9a-f-]{36}$/);
	assert.deepEqual(details, {
		name: 'Alex Sample',
		instagram: '@alex',
		gym: 'Riverside Jiu-Jitsu',
		city: 'Austin, TX',
		stage: 'replied',
		followUpOn: '2026-03-01',
		doNotContact: false,
	});
	assert.equal((await search({ name: 'blair' })).prospects[0]!.doNotContact, true);
});

test('filters narrow the results and combine', async () => {
	assert.deepEqual(await namesFound({ city: 'Austin' }), ['Alex', 'Blair']);
	assert.deepEqual(await namesFound({ gym: 'riverside' }), ['Alex']);
	assert.deepEqual(await namesFound({ stages: ['new', 'won'] }), ['Blair', 'Casey']);
	assert.deepEqual(await namesFound({ followUpTo: '2026-03-01' }), ['Alex']);
	assert.deepEqual(await namesFound({ followUpFrom: '2026-03-02' }), ['Blair']);
	assert.deepEqual(await namesFound({ city: 'austin', stages: ['won'] }), []);
	assert.deepEqual(await namesFound({ name: '%' }), ['Blair']);
	assert.deepEqual(await namesFound({ name: '_' }), []);
});

test('pages cover every match once and always give the full total', async () => {
	const names: string[] = [];
	let cursor: string | undefined;
	for (let page = 0; page < 3; page += 1) {
		const result = await search({ limit: 1, cursor });
		assert.equal(result.total, 3);
		names.push(...result.prospects.map(({ name }) => name));
		cursor = result.nextCursor ?? undefined;
	}

	assert.equal(cursor, undefined);
	assert.equal(new Set(names).size, 3);
});

test('invalid filters are explained to the AI', async () => {
	for (const filters of [
		{ limit: 51 },
		{ stages: ['unknown'] },
		{ followUpTo: 'yesterday' },
		{ name: ' ' },
		{ cursor: 'made-up' },
	]) {
		const { isError, text } = await callTool('search_prospects', filters);
		assert.equal(isError, true, JSON.stringify(filters));
		assert.match(text, /invalid/i);
	}
});

test('a call is logged without what was searched for or found', async () => {
	logged.length = 0;
	await search({ name: 'Alex' });

	const call = logged.find(({ message }) => message === 'Tool called');
	assert.equal(call!.tool, 'search_prospects');
	assert.ok(logged.some(({ requestId }) => requestId === call!.requestId));
	assert.ok(!JSON.stringify(logged).includes('Alex'));
});

test('a database failure reveals nothing to the caller or the log', async (t) => {
	logged.length = 0;
	t.mock.method(prospectRepository, 'searchProspects', async () => {
		const cause = Object.assign(new Error('secret-value'), { code: '57014' });
		throw new Error('Failed query: select secret-value', { cause });
	});

	const { isError, text } = await callTool('search_prospects', { name: 'Alex' });

	assert.equal(isError, true);
	assert.equal(text, 'Something went wrong. Try again.');
	const failure = logged.find(({ message }) => message === 'Tool failed');
	assert.equal(failure!.code, '57014');
	assert.ok(!JSON.stringify(logged).includes('secret-value'));
});

test('messages come newest first, with notes and whether contact is allowed', async () => {
	const { prospectId, key } = await createProspectWithEntries(
		{ name: 'Drew', doNotContact: true },
		[
			{
				channel: 'instagram',
				direction: 'sent',
				occurredAt: new Date('2026-01-01T10:00:00Z'),
				message: 'Want to try a class?',
			},
			{
				channel: 'phone',
				direction: 'received',
				occurredAt: new Date('2026-01-02T10:00:00Z'),
				note: 'Asked to stop',
			},
		],
	);

	assert.deepEqual(await getMessages({ prospectId }, key), {
		prospect: { name: 'Drew', doNotContact: true },
		nextCursor: null,
		entries: [
			{
				direction: 'received',
				channel: 'phone',
				occurredAt: '2026-01-02T10:00:00.000Z',
				message: null,
				note: 'Asked to stop',
			},
			{
				direction: 'sent',
				channel: 'instagram',
				occurredAt: '2026-01-01T10:00:00.000Z',
				message: 'Want to try a class?',
				note: null,
			},
		],
	});
});

test('message pages cover every entry once, even at the same time', async () => {
	const occurredAt = new Date('2026-01-01T10:00:00Z');
	const { prospectId, key } = await createProspectWithEntries(
		{ name: 'Emery' },
		['one', 'two', 'three'].map((message) => ({
			channel: 'email' as const,
			direction: 'sent' as const,
			occurredAt,
			message,
		})),
	);

	const messages: unknown[] = [];
	let cursor: string | undefined;
	for (let page = 0; page < 3; page += 1) {
		const result = await getMessages({ prospectId, limit: 1, cursor }, key);
		messages.push(...result.entries.map(({ message }) => message));
		cursor = result.nextCursor ?? undefined;
	}

	assert.equal(cursor, undefined);
	assert.deepEqual(messages.sort(), ['one', 'three', 'two']);
});

test("another organization's prospect looks the same as a missing one", async () => {
	const { prospectId } = await createProspectWithEntries({ name: 'Finley' }, [
		{ channel: 'email', direction: 'received', message: 'Private reply' },
	]);

	const foreign = await callTool('get_prospect_messages', { prospectId });
	const missing = await callTool('get_prospect_messages', { prospectId: randomUUID() });

	assert.equal(foreign.isError, true);
	assert.match(foreign.text, /not found/i);
	assert.deepEqual(foreign, missing);
});

test('invalid message requests are explained to the AI', async () => {
	const prospectId = randomUUID();
	for (const input of [
		{},
		{ prospectId: 'Alex' },
		{ prospectId, limit: 51 },
		{ prospectId, cursor: 'made-up' },
	]) {
		const { isError, text } = await callTool('get_prospect_messages', input);
		assert.equal(isError, true, JSON.stringify(input));
		assert.match(text, /invalid/i);
	}
});

test('reading messages is logged without their content', async () => {
	const { prospectId, key } = await createProspectWithEntries({ name: 'Gray' }, [
		{ channel: 'email', direction: 'received', message: 'Private reply', note: 'Private note' },
	]);
	logged.length = 0;
	await getMessages({ prospectId }, key);

	const call = logged.find(({ message }) => message === 'Tool called');
	assert.equal(call!.tool, 'get_prospect_messages');
	assert.doesNotMatch(JSON.stringify(logged), /Private|Gray/);
});
