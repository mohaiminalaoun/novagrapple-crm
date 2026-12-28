import type { RequestHandler } from 'express';
import type { ApiKeyService } from './apiKeys.service.ts';

const BEARER = /^Bearer (\S+)$/i;

export function requireApiKey(apiKeyService: ApiKeyService): RequestHandler {
	return async (req, res, next) => {
		const key = BEARER.exec(req.headers.authorization ?? '')?.[1];
		const auth = key ? await apiKeyService.authenticate(key) : undefined;
		if (!auth) {
			res.set('WWW-Authenticate', 'Bearer');
			res.status(401).json({ error: 'A valid key is required' });
			return;
		}
		res.locals.auth = auth;
		next();
	};
}
