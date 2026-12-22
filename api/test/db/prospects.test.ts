import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { after, before, test } from 'node:test';
import { sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { createDatabase } from '../../src/db/client.ts';
import { organizations, prospects } from '../../src/db/schema.ts';

const UNIQUE_VIOLATION = '23505';
const CHECK_VIOLATION = '23514';

const serverUrl = new URL(process.env.DATABASE_URL!);
const testDatabaseName = `test_${randomBytes(6).toString('hex')}`;
const testUrl = new URL(serverUrl);
testUrl.pathname = `/${testDatabaseName}`;

const server = createDatabase(serverUrl.href);
let database: ReturnType<typeof createDatabase>;
let firstOrg = '';
let secondOrg = '';

before(async () => {
	await server.db.execute(sql.raw(`create database ${testDatabaseName}`));
	database = createDatabase(testUrl.href);
	await migrate(database.db, { migrationsFolder: './drizzle' });
	const rows = await database.db
		.insert(organizations)
		.values([{ name: 'First' }, { name: 'Second' }])
		.returning();
	[firstOrg, secondOrg] = rows.map((row) => row.id) as [string, string];
});

after(async () => {
	await database?.close();
	await server.db.execute(sql.raw(`drop database if exists ${testDatabaseName}`));
	await server.close();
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
	await assert.rejects(
		insert({ name: '  ', handle: '@example_blank' }),
		violates(CHECK_VIOLATION),
	);
});
