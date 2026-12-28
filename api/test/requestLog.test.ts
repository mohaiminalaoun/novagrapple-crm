import assert from 'node:assert/strict';
import { once } from 'node:events';
import { request as sendRequest } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, beforeEach, test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { createApp } from '../src/app.ts';
import type { Log, LogFields } from '../src/log.ts';
import { describePath } from '../src/requestLog.ts';

type Dependencies = Parameters<typeof createApp>[0];
type Entry = LogFields & { level: string; message: string };

const SECRET = 'private-detail';
let entries: Entry[] = [];
let handleLogin: () => Promise<{ status: 'invalid' }>;
let isDatabaseUp = true;

const recordEntry: Log = (level, message, fields) => {
	entries.push({ level, message, ...fields });
};

const app = createApp({
	checkDatabase: async () => {
		if (!isDatabaseUp) {
			throw new Error('database down');
		}
	},
	authService: {
		logIn: () => handleLogin(),
		authenticate: async () => undefined,
		logOut: async () => {},
	},
	log: recordEntry,
} as unknown as Dependencies);
const server = app.listen(0, '127.0.0.1');
let base = '';

before(async () => {
	if (!server.listening) {
		await once(server, 'listening');
	}
	base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

beforeEach(() => {
	entries = [];
	isDatabaseUp = true;
	handleLogin = async () => ({ status: 'invalid' });
});

after(() => server.close());

async function waitForEntry(message: string) {
	for (let attempt = 0; attempt < 100; attempt += 1) {
		const entry = entries.find((candidate) => candidate.message === message);
		if (entry) {
			return entry;
		}
		await delay(10);
	}
	throw new Error(`Nothing was logged for "${message}"`);
}

function logIn() {
	return fetch(`${base}/api/auth/login?note=${SECRET}`, {
		method: 'POST',
		headers: { 'content-type': 'application/json', cookie: `session=${SECRET}` },
		body: JSON.stringify({ email: `${SECRET}@example.com`, password: SECRET }),
	});
}

test('a request is logged without anything the visitor sent', async () => {
	const res = await logIn();
	const { durationMs, ...entry } = await waitForEntry('Request handled');

	assert.deepEqual(entry, {
		level: 'info',
		message: 'Request handled',
		requestId: res.headers.get('x-request-id'),
		method: 'POST',
		route: '/api/auth/login',
		status: 401,
		disconnected: undefined,
	});
	assert.ok(Number(durationMs) >= 0);
	assert.ok(!JSON.stringify(entries).includes(SECRET));
});

test('an unexpected error and its request share an ID', async () => {
	handleLogin = async () => {
		throw new Error(`failed for ${SECRET}`);
	};
	const res = await logIn();
	const requestId = res.headers.get('x-request-id');

	const failure = await waitForEntry('Unexpected error');
	const request = await waitForEntry('Request handled');
	assert.equal(failure.requestId, requestId);
	assert.equal(request.requestId, requestId);
	assert.equal(request.level, 'error');
	assert.equal(request.status, 500);
	assert.ok(!JSON.stringify(entries).includes(SECRET));
});

test('only failed health checks are logged', async () => {
	await fetch(`${base}/health/ready`);
	isDatabaseUp = false;
	await fetch(`${base}/health/ready`);

	const entry = await waitForEntry('Request handled');
	assert.equal(entry.status, 503);
	assert.equal(entries.length, 1);
});

test('a visitor who disconnects early is still logged', { timeout: 5_000 }, async () => {
	const loginStarted = new Promise<void>((resolve) => {
		handleLogin = () => {
			resolve();
			return new Promise(() => {});
		};
	});
	const request = sendRequest(`${base}/api/auth/login`, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
	});
	request.on('error', () => {});
	request.end(JSON.stringify({ email: 'coach@example.com', password: 'example' }));
	await loginStarted;
	request.destroy();

	assert.equal((await waitForEntry('Request handled')).disconnected, true);
});

test('only known words from an address are logged', () => {
	const id = '3f0e8a52-6a3f-4a36-9f0e-1c1f6f1f0a11';
	assert.equal(
		describePath(`/api/prospects/${id}/outreach/${id}`),
		'/api/prospects/:id/outreach/:id',
	);
	assert.equal(describePath('/api/gyms/coach@example.com'), '/api/gyms/:id');
	assert.equal(describePath('/api/mcp'), '/api/mcp');
	assert.equal(describePath('/api/exports/messages.csv'), '/api/exports/messages.csv');
	assert.equal(describePath('/a'.repeat(1000)), 'unknown');
});
