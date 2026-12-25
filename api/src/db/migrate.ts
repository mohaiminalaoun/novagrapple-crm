import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { config } from '../config.ts';
import { createDatabase, MIGRATION_LIMITS } from './client.ts';

const database = createDatabase(config.DATABASE_URL, MIGRATION_LIMITS);

try {
	await migrate(database.db, { migrationsFolder: './drizzle' });
	console.log('Migrations applied');
} finally {
	await database.close();
}
