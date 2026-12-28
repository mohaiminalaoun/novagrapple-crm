import assert from 'node:assert/strict';
import { afterEach, mock, test } from 'node:test';
import { logIn } from '../src/api/auth.ts';

afterEach(() => mock.restoreAll());

function respondWith(status: number, headers: Record<string, string> = {}) {
	mock.method(globalThis, 'fetch', async () => new Response(null, { status, headers }));
}

test('a blocked login says how many minutes to wait', async () => {
	respondWith(429, { 'retry-after': '661' });
	await assert.rejects(logIn('coach@example.com', 'wrong'), {
		message: 'Too many attempts. Try again in 12 minutes.',
	});

	respondWith(429, { 'retry-after': '20' });
	await assert.rejects(logIn('coach@example.com', 'wrong'), {
		message: 'Too many attempts. Try again in 1 minute.',
	});
});

test('a busy server asks for a short wait', async () => {
	respondWith(503, { 'retry-after': '5' });
	await assert.rejects(logIn('coach@example.com', 'wrong'), {
		message: 'The server is busy. Try again in a few seconds.',
	});
});

test('a successful login returns who logged in', async () => {
	const user = { id: '1', name: 'Sam Rivera', email: 'sam@example.com' };
	mock.method(globalThis, 'fetch', async () => Response.json({ user }));
	assert.deepEqual(await logIn('sam@example.com', 'right'), user);
});
