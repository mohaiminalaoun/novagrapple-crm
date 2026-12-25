import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { writeLog } from '../log.ts';

const CONNECTION_TIMEOUT_MS = 5_000;

type Limits = { queryTimeoutMs: number; lockTimeoutMs?: number };

const REQUEST_LIMITS: Limits = { queryTimeoutMs: 5_000 };

export const MIGRATION_LIMITS: Limits = {
	queryTimeoutMs: 10 * 60 * 1000,
	// Requests queue behind a migration that is waiting for a table lock, so it must
	// give up before those requests reach their own time limit.
	lockTimeoutMs: 3_000,
};

export function createDatabase(connectionString: string, limits = REQUEST_LIMITS) {
	const pool = new pg.Pool({
		connectionString,
		connectionTimeoutMillis: CONNECTION_TIMEOUT_MS,
		query_timeout: limits.queryTimeoutMs,
		lock_timeout: limits.lockTimeoutMs,
	});

	// Without a listener, a dropped idle connection crashes the whole process.
	pool.on('error', (error) => {
		writeLog('error', 'Idle database connection failed', { reason: error.message });
	});

	const db = drizzle({ client: pool });

	async function checkConnection() {
		await db.execute(sql`select 1`);
	}

	return { db, checkConnection, close: () => pool.end() };
}
