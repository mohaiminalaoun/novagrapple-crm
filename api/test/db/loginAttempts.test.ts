import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { loginAttempts } from '../../src/db/schema.ts';
import {
	createLoginAttemptRepository,
	type LoginAttemptRepository,
} from '../../src/modules/auth/loginAttempts.repository.ts';
import { createTestDatabase } from './testDatabase.ts';

const WINDOW_MS = 15 * 60 * 1000;
const key = 'coach@example.com 192.0.2.1';
const otherKey = 'coach@example.com 192.0.2.2';

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let attempts: LoginAttemptRepository;

before(async () => {
	database = await createTestDatabase();
	attempts = createLoginAttemptRepository(database.db);
});

beforeEach(async () => {
	await database.db.delete(loginAttempts);
});

after(async () => {
	await database?.destroy();
});

async function expireAllAttempts() {
	await database.db.update(loginAttempts).set({ expiresAt: new Date(Date.now() - 1000) });
}

test('attempts count up and keep the first expiry time', async () => {
	const first = await attempts.recordAttempt(key);
	const second = await attempts.recordAttempt(key);
	const third = await attempts.recordAttempt(key);

	assert.deepEqual([first.count, second.count, third.count], [1, 2, 3]);
	assert.deepEqual(third.expiresAt, first.expiresAt);

	const remainingMs = first.expiresAt.getTime() - Date.now();
	assert.ok(Math.abs(remainingMs - WINDOW_MS) < 60_000);
});

test('simultaneous attempts each get their own number', async () => {
	const results = await Promise.all(
		Array.from({ length: 20 }, () => attempts.recordAttempt(key)),
	);

	const counts = results.map((result) => result.count).sort((a, b) => a - b);
	assert.deepEqual(
		counts,
		Array.from({ length: 20 }, (_, index) => index + 1),
	);
});

test('an expired counter starts again with a new expiry time', async () => {
	await attempts.recordAttempt(key);
	await attempts.recordAttempt(key);
	await expireAllAttempts();

	const restarted = await attempts.recordAttempt(key);
	assert.equal(restarted.count, 1);
	assert.ok(restarted.expiresAt.getTime() > Date.now());
	assert.equal((await attempts.recordAttempt(key)).count, 2);
});

test('clearing one counter leaves the others alone', async () => {
	await attempts.recordAttempt(key);
	await attempts.recordAttempt(otherKey);
	await attempts.clearAttempts(key);

	assert.equal((await attempts.recordAttempt(key)).count, 1);
	assert.equal((await attempts.recordAttempt(otherKey)).count, 2);
});

test('cleanup deletes only expired counters', async () => {
	await attempts.recordAttempt(key);
	await expireAllAttempts();
	const active = await attempts.recordAttempt(otherKey);

	await attempts.deleteExpiredAttempts();

	const remaining = await database.db.select().from(loginAttempts);
	assert.equal(remaining.length, 1);
	assert.deepEqual(remaining[0]!.expiresAt, active.expiresAt);
});

test('the stored key does not contain the email or address', async () => {
	await attempts.recordAttempt(key);

	const [stored] = await database.db.select().from(loginAttempts);
	assert.match(stored!.keyHash, /^[0-9a-f]{64}$/);
});
