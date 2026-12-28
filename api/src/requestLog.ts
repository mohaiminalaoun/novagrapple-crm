import { randomUUID } from 'node:crypto';
import type { RequestHandler } from 'express';
import type { Log } from './log.ts';

const LOGGABLE_SEGMENTS = new Set([
	'api',
	'api-keys',
	'auth',
	'exports',
	'gyms',
	'gyms.csv',
	'health',
	'live',
	'login',
	'logout',
	'mcp',
	'me',
	'messages.csv',
	'outreach',
	'prospects',
	'prospects.csv',
	'ready',
]);
const MAX_SEGMENTS = 5;

// Visitors can put anything in an address, including contact details, so only known
// words are logged. A new route shows up as ":id" until its words are added above.
export function describePath(path: string) {
	const segments = path.split('/').filter(Boolean);
	if (segments.length > MAX_SEGMENTS) {
		return 'unknown';
	}
	const safeSegments = segments.map((segment) =>
		LOGGABLE_SEGMENTS.has(segment) ? segment : ':id',
	);
	return `/${safeSegments.join('/')}`;
}

export function createRequestLogger(log: Log): RequestHandler {
	return (req, res, next) => {
		const startedAt = performance.now();
		const requestId = randomUUID();
		const { method, path } = req;
		res.locals.requestId = requestId;
		res.set('X-Request-Id', requestId);

		// Unlike "finish", "close" also fires when the visitor disconnects early.
		res.once('close', () => {
			const hasFailed = res.statusCode >= 500;
			// The load balancer checks health every few seconds.
			if (path.startsWith('/health/') && !hasFailed) {
				return;
			}
			log(hasFailed ? 'error' : 'info', 'Request handled', {
				requestId,
				method,
				route: describePath(path),
				status: res.statusCode,
				durationMs: Math.round(performance.now() - startedAt),
				disconnected: res.writableFinished ? undefined : true,
			});
		});
		next();
	};
}
