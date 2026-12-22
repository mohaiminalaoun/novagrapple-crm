import type { Request, RequestHandler } from 'express';
import type { AuthService } from './auth.service.ts';

export const SESSION_COOKIE = 'session';

export function readSessionToken(req: Request): string | undefined {
	return req.cookies[SESSION_COOKIE];
}

export function requireAuth(authService: AuthService): RequestHandler {
	return async (req, res, next) => {
		const token = readSessionToken(req);
		const auth = token ? await authService.authenticate(token) : undefined;
		if (!auth) {
			res.status(401).json({ error: 'Not logged in' });
			return;
		}
		res.locals.auth = auth;
		next();
	};
}
