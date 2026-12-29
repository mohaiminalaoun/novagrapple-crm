import cookieParser from 'cookie-parser';
import express, { Router, type ErrorRequestHandler } from 'express';
import { describeError, type Log } from './log.ts';
import { createApiKeyRouter } from './modules/apiKeys/apiKeys.routes.ts';
import type { ApiKeyService } from './modules/apiKeys/apiKeys.service.ts';
import { createAuthRouter } from './modules/auth/auth.routes.ts';
import type { AuthService } from './modules/auth/auth.service.ts';
import type { ExportRepository } from './modules/exports/exports.repository.ts';
import { createExportRouter } from './modules/exports/exports.routes.ts';
import type { GymRepository } from './modules/gyms/gyms.repository.ts';
import { createGymRouter } from './modules/gyms/gyms.routes.ts';
import { createMcpRouter } from './modules/mcp/mcp.routes.ts';
import type { OutreachRepository } from './modules/outreach/outreach.repository.ts';
import { createOutreachRouter } from './modules/outreach/outreach.routes.ts';
import type { ProspectRepository } from './modules/prospects/prospects.repository.ts';
import { createProspectRouter } from './modules/prospects/prospects.routes.ts';
import { createRequestLogger } from './requestLog.ts';

type AppDependencies = {
	checkDatabase: () => Promise<void>;
	authService: AuthService;
	apiKeyService: ApiKeyService;
	prospectRepository: ProspectRepository;
	outreachRepository: OutreachRepository;
	gymRepository: GymRepository;
	exportRepository: ExportRepository;
	log: Log;
	trustedProxyCount?: number;
};

export function createApp({
	checkDatabase,
	authService,
	apiKeyService,
	prospectRepository,
	outreachRepository,
	gymRepository,
	exportRepository,
	log,
	trustedProxyCount = 0,
}: AppDependencies) {
	const app = express();
	app.disable('x-powered-by');
	// Trusting too many proxies lets visitors fake the address that login limits rely on.
	app.set('trust proxy', trustedProxyCount);
	app.use(createRequestLogger(log));
	app.use(express.json({ limit: '100kb' }));
	app.use(cookieParser());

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

	const api = Router();
	api.use('/auth', createAuthRouter(authService));
	api.use(
		'/prospects/:prospectId/outreach',
		createOutreachRouter(authService, outreachRepository),
	);
	api.use('/api-keys', createApiKeyRouter(authService, apiKeyService));
	api.use('/exports', createExportRouter(authService, exportRepository));
	api.use('/gyms', createGymRouter(authService, gymRepository));
	api.use(
		'/mcp',
		createMcpRouter({ apiKeyService, prospectRepository, outreachRepository, log }),
	);
	api.use('/prospects', createProspectRouter(authService, prospectRepository));
	app.use('/api', api);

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
			log('error', 'Unexpected error', {
				requestId: res.locals.requestId,
				...describeError(err),
			});
		}
		res.status(status).json({
			error: status === 500 ? 'Internal server error' : 'Bad request',
		});
	};
	app.use(handleError);

	return app;
}
