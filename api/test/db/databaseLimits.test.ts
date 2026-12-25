import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { sql } from 'drizzle-orm';
import { createDatabase, MIGRATION_LIMITS } from '../../src/db/client.ts';
import { createTestDatabase } from './testDatabase.ts';

const LOCK_NOT_AVAILABLE = '55P03';

let database: Awaited<ReturnType<typeof createTestDatabase>>;

before(async () => {
	database = await createTestDatabase();
});

after(async () => {
	await database?.destroy();
});

async function readSetting(db: typeof database.db, name: string) {
	const { rows } = await db.execute(sql`select current_setting(${name}) as value`);
	return rows[0]!.value;
}

test('a query that exceeds its time limit fails', async () => {
	const limited = createDatabase(database.url, { queryTimeoutMs: 100 });
	try {
		await assert.rejects(limited.db.execute(sql`select pg_sleep(0.5)`), (error: Error) => {
			assert.match((error.cause as Error).message, /timeout/i);
			return true;
		});
	} finally {
		await limited.close();
	}
});

test('migrations get a lock limit and requests keep the default', async () => {
	const migration = createDatabase(database.url, MIGRATION_LIMITS);
	try {
		assert.equal(await readSetting(migration.db, 'lock_timeout'), '3s');
		assert.equal(await readSetting(database.db, 'lock_timeout'), '0');
	} finally {
		await migration.close();
	}
});

test('a migration gives up when another transaction holds the table', async () => {
	const migration = createDatabase(database.url, { queryTimeoutMs: 5_000, lockTimeoutMs: 100 });
	try {
		await database.db.transaction(async (tx) => {
			await tx.execute(sql`lock table gyms in access share mode`);
			await assert.rejects(
				migration.db.execute(sql`alter table gyms add column example text`),
				(error: Error) => {
					assert.equal((error.cause as { code?: string }).code, LOCK_NOT_AVAILABLE);
					return true;
				},
			);
		});
	} finally {
		await migration.close();
	}
});
