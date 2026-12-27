import { createApp } from './app.ts';
import { config } from './config.ts';
import { createDatabase } from './db/client.ts';
import { writeLog } from './log.ts';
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

// Temporary: proves that a version which cannot start never replaces the running one.
// Only production sets NODE_ENV, so the tests do not catch this.
if (process.env.NODE_ENV === 'production') {
	throw new Error('Rollback drill: this version crashes on purpose');
}

const database = createDatabase(config.DATABASE_URL);

database
	.checkConnection()
	.then(() => writeLog('info', 'Connected to the database'))
	.catch((error) =>
		writeLog('error', 'Database unreachable', {
			reason: error.cause?.message ?? error.message,
		}),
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
	log: writeLog,
	trustedProxyCount: config.TRUSTED_PROXY_COUNT,
});

const server = app.listen(config.PORT, config.HOST, (error) => {
	if (error) {
		throw error;
	}
	writeLog('info', 'API listening', { host: config.HOST, port: config.PORT });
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
