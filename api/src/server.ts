import { createApp } from './app.ts';
import { config } from './config.ts';
import { createDatabase } from './db/client.ts';

const SHUTDOWN_TIMEOUT_MS = 10_000;

const database = createDatabase(config.DATABASE_URL);

database
	.checkConnection()
	.then(() => console.log('Connected to the database'))
	.catch((error) =>
		console.error('Database unreachable:', error.cause?.message ?? error.message),
	);

const server = createApp({ checkDatabase: database.checkConnection }).listen(
	config.PORT,
	config.HOST,
	(error) => {
		if (error) {
			throw error;
		}
		console.log(`API listening on http://${config.HOST}:${config.PORT}`);
	},
);

function shutdown() {
	server.close(async () => {
		await database.close();
		process.exit(0);
	});
	setTimeout(() => process.exit(1), SHUTDOWN_TIMEOUT_MS).unref();
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
