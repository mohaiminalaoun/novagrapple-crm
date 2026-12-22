import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';

const CONNECTION_TIMEOUT_MS = 5_000;
const QUERY_TIMEOUT_MS = 5_000;

export function createDatabase(connectionString: string) {
	const pool = new pg.Pool({
		connectionString,
		connectionTimeoutMillis: CONNECTION_TIMEOUT_MS,
		query_timeout: QUERY_TIMEOUT_MS,
	});

	// Without a listener, a dropped idle connection crashes the whole process.
	pool.on('error', (error) => {
		console.error('Idle database connection failed:', error.message);
	});

	const db = drizzle({ client: pool });

	async function checkConnection() {
		await db.execute(sql`select 1`);
	}

	return { db, checkConnection, close: () => pool.end() };
}
