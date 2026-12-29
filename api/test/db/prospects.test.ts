import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { organizations, prospects } from '../../src/db/schema.ts';
import { createTestDatabase } from './testDatabase.ts';

const UNIQUE_VIOLATION = '23505';
const CHECK_VIOLATION = '23514';

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let firstOrg = '';
let secondOrg = '';

before(async () => {
	database = await createTestDatabase();
	const rows = await database.db
		.insert(organizations)
		.values([{ name: 'First' }, { name: 'Second' }])
		.returning();
	[firstOrg, secondOrg] = rows.map((row) => row.id) as [string, string];
});

after(async () => {
	await database?.destroy();
});

function insert(values: Partial<typeof prospects.$inferInsert>) {
	return database.db
		.insert(prospects)
		.values({ organizationId: firstOrg, name: 'Sample', ...values });
}

function violates(code: string) {
	return (error: { cause?: { code?: string } }) => error.cause?.code === code;
}

test('the same contact written differently is rejected', async () => {
	await insert({
		handle: '@Example_Alex',
		phone: '(555) 010-0001',
		email: 'Alex@Example.com',
	});

	for (const duplicate of [
		{ handle: 'https://www.instagram.com/example_alex/?hl=en' },
		{ phone: '+1 555.010.0001' },
		{ email: ' alex@example.com ' },
	]) {
		await assert.rejects(insert(duplicate), violates(UNIQUE_VIOLATION));
	}
});

test('links to different people or sites are not duplicates', async () => {
	for (const handle of [
		'https://www.facebook.com/example.one',
		'https://www.facebook.com/example.two',
		'https://www.facebook.com/profile.php?id=1001',
		'https://www.facebook.com/profile.php?id=1002',
		'https://www.tiktok.com/@example.one',
		'https://www.instagram.com/example.one/',
		'one',
		'm.one',
		'www.one/',
	]) {
		await assert.doesNotReject(insert({ handle }), handle);
	}
});

test('the same link written differently is rejected', async () => {
	const links = {
		'https://www.facebook.com/Example.Same': [
			'facebook.com/example.same',
			'http://m.facebook.com/example.same/?ref=share#about',
		],
		'https://www.facebook.com/profile.php?id=2001': [
			'm.facebook.com/profile.php?ref=share&id=2001&tab=about',
		],
		'example.same': ['https://m.instagram.com/example.same/', 'example.same/', '@example.same'],
	};

	for (const [original, variants] of Object.entries(links)) {
		await insert({ handle: original });
		for (const handle of variants) {
			await assert.rejects(insert({ handle }), violates(UNIQUE_VIOLATION), handle);
		}
	}
});

test('another organization may hold the same contact', async () => {
	await insert({ organizationId: secondOrg, handle: '@example_alex' });
});

test('two simultaneous inserts leave exactly one prospect', async () => {
	const results = await Promise.allSettled([
		insert({ handle: '@example_race' }),
		insert({ handle: '@example_race' }),
	]);
	assert.deepEqual(results.map((result) => result.status).sort(), ['fulfilled', 'rejected']);
});

test('a prospect needs a name and a contact', async () => {
	await assert.rejects(insert({}), violates(CHECK_VIOLATION));
	await assert.rejects(insert({ handle: '@' }), violates(CHECK_VIOLATION));
	await assert.rejects(insert({ handle: 'https://' }), violates(CHECK_VIOLATION));
	await assert.rejects(
		insert({ name: '  ', handle: '@example_blank' }),
		violates(CHECK_VIOLATION),
	);
});
