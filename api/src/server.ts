import { createApp } from './app.ts';
import { config } from './config.ts';

const SHUTDOWN_TIMEOUT_MS = 10_000;

const server = createApp().listen(config.PORT, config.HOST, (error) => {
	if (error) {
		throw error;
	}
	console.log(`API listening on http://${config.HOST}:${config.PORT}`);
});

function shutdown() {
	server.close(() => process.exit(0));
	setTimeout(() => process.exit(1), SHUTDOWN_TIMEOUT_MS).unref();
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
