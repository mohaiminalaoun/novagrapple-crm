import { randomBytes } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { createDatabase } from '../../src/db/client.ts';

export async function createTestDatabase() {
	const server = createDatabase(process.env.DATABASE_URL!);
	const name = `test_${randomBytes(6).toString('hex')}`;
	await server.db.execute(sql.raw(`create database ${name}`));

	const url = new URL(process.env.DATABASE_URL!);
	url.pathname = `/${name}`;
	const database = createDatabase(url.href);
	await migrate(database.db, { migrationsFolder: './drizzle' });

	async function destroy() {
		await database.close();
		await server.db.execute(sql.raw(`drop database ${name}`));
		await server.close();
	}

	return { db: database.db, url: url.href, destroy };
}
