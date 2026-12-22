import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { createApp } from '../src/app.ts';

const server = createApp().listen(0, '127.0.0.1');
let base = '';

before(async () => {
	if (!server.listening) {
		await new Promise((resolve) => server.once('listening', resolve));
	}
	base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => server.close());

test('liveness responds ok', async () => {
	const res = await fetch(`${base}/health/live`);
	assert.equal(res.status, 200);
	assert.deepEqual(await res.json(), { status: 'ok' });
});

test('unknown routes return a JSON 404', async () => {
	const res = await fetch(`${base}/nope`);
	assert.equal(res.status, 404);
	assert.deepEqual(await res.json(), { error: 'Not found' });
});

test('malformed JSON is a 400, not a 500', async () => {
	const res = await fetch(`${base}/health/live`, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: '{bad',
	});
	assert.equal(res.status, 400);
});
