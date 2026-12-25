import { createApp } from './app.ts';
import { config } from './config.ts';
import { createDatabase } from './db/client.ts';
import { createAuthRepository } from './modules/auth/auth.repository.ts';
import { createAuthService } from './modules/auth/auth.service.ts';
import { createLoginAttemptRepository } from './modules/auth/loginAttempts.repository.ts';
import { createExportRepository } from './modules/exports/exports.repository.ts';
import { createGymRepository } from './modules/gyms/gyms.repository.ts';
import { createOutreachRepository } from './modules/outreach/outreach.repository.ts';
import { createProspectRepository } from './modules/prospects/prospects.repository.ts';

const SHUTDOWN_TIMEOUT_MS = 10_000;
// Must outlast the load balancer's 60-second idle timeout. If the API closes first,
// a request can arrive on a closing connection and the visitor gets a 502.
const IDLE_CONNECTION_TIMEOUT_MS = 65_000;

const database = createDatabase(config.DATABASE_URL);

database
	.checkConnection()
	.then(() => console.log('Connected to the database'))
	.catch((error) =>
		console.error('Database unreachable:', error.cause?.message ?? error.message),
	);

const app = createApp({
	checkDatabase: database.checkConnection,
	authService: createAuthService(
		createAuthRepository(database.db),
		createLoginAttemptRepository(database.db),
	),
	prospectRepository: createProspectRepository(database.db),
	outreachRepository: createOutreachRepository(database.db),
	gymRepository: createGymRepository(database.db),
	exportRepository: createExportRepository(database.db),
	trustedProxyCount: config.TRUSTED_PROXY_COUNT,
});

const server = app.listen(config.PORT, config.HOST, (error) => {
	if (error) {
		throw error;
	}
	console.log(`API listening on http://${config.HOST}:${config.PORT}`);
});

server.keepAliveTimeout = IDLE_CONNECTION_TIMEOUT_MS;

function shutdown() {
	server.close(async () => {
		await database.close();
		process.exit(0);
	});
	setTimeout(() => process.exit(1), SHUTDOWN_TIMEOUT_MS).unref();
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
