import { randomBytes } from 'node:crypto';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import { createDatabase } from '../../src/db/client.ts';

// Creating, migrating and dropping a database can outlast the app's query timeout.
const SETUP_QUERY_TIMEOUT_MS = 60_000;

async function connectForSetup(connectionString: string) {
	const client = new pg.Client({ connectionString, query_timeout: SETUP_QUERY_TIMEOUT_MS });
	await client.connect();
	return client;
}

export async function createTestDatabase() {
	const server = await connectForSetup(process.env.DATABASE_URL!);
	const name = `test_${randomBytes(6).toString('hex')}`;
	await server.query(`create database ${name}`);

	const url = new URL(process.env.DATABASE_URL!);
	url.pathname = `/${name}`;
	const migrator = await connectForSetup(url.href);
	await migrate(drizzle({ client: migrator }), { migrationsFolder: './drizzle' });
	await migrator.end();

	const database = createDatabase(url.href);

	async function destroy() {
		await database.close();
		await server.query(`drop database ${name}`);
		await server.end();
	}

	return { db: database.db, url: url.href, destroy };
}
