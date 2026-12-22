import express, { type ErrorRequestHandler } from 'express';

type AppDependencies = {
	checkDatabase: () => Promise<void>;
};

export function createApp({ checkDatabase }: AppDependencies) {
	const app = express();
	app.disable('x-powered-by');
	app.use(express.json({ limit: '100kb' }));

	// No dependency checks: a database outage must not restart healthy processes.
	app.get('/health/live', (_req, res) => {
		res.json({ status: 'ok' });
	});

	app.get('/health/ready', async (_req, res) => {
		try {
			await checkDatabase();
			res.json({ status: 'ok' });
		} catch {
			res.status(503).json({ status: 'unavailable' });
		}
	});

	app.use((_req, res) => {
		res.status(404).json({ error: 'Not found' });
	});

	const handleError: ErrorRequestHandler = (err, _req, res, next) => {
		if (res.headersSent) {
			return next(err);
		}
		const status = err.status >= 400 && err.status < 500 ? err.status : 500;
		// Client errors can carry the request body, which may hold contact details.
		if (status === 500) {
			console.error(err);
		}
		res.status(status).json({
			error: status === 500 ? 'Internal server error' : 'Bad request',
		});
	};
	app.use(handleError);

	return app;
}
