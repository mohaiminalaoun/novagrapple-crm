import { Router, type ErrorRequestHandler } from 'express';
import { z } from 'zod';
import { BusyError } from '../shared/concurrencyLimit.ts';
import { readSessionToken, requireAuth, SESSION_COOKIE } from './auth.middleware.ts';
import type { AuthService } from './auth.service.ts';

const cookieOptions = { httpOnly: true, secure: true, sameSite: 'lax' } as const;

const BUSY_RETRY_SECONDS = 5;

const loginSchema = z.object({
	email: z.string().trim().toLowerCase().pipe(z.email()),
	password: z.string().min(1).max(200),
});

const handleBusy: ErrorRequestHandler = (err, _req, res, next) => {
	if (!(err instanceof BusyError)) {
		return next(err);
	}
	res.set('Retry-After', String(BUSY_RETRY_SECONDS));
	res.status(503).json({ error: 'Too many people are signing in. Try again shortly.' });
};

export function createAuthRouter(authService: AuthService) {
	const router = Router();

	router.post('/login', async (req, res) => {
		const body = loginSchema.safeParse(req.body);
		if (!body.success) {
			res.status(400).json({ error: 'Email and password are required' });
			return;
		}

		const result = await authService.logIn({
			...body.data,
			ipAddress: req.ip ?? 'unknown',
		});
		if (result.status === 'blocked') {
			res.set('Retry-After', String(result.retryAfterSeconds));
			res.status(429).json({ error: 'Too many attempts. Try again later.' });
			return;
		}
		if (result.status === 'invalid') {
			res.status(401).json({ error: 'Invalid email or password' });
			return;
		}

		res.cookie(SESSION_COOKIE, result.token, {
			...cookieOptions,
			expires: result.expiresAt,
		});
		res.json({ user: result.user });
	});

	router.get('/me', requireAuth(authService), (_req, res) => {
		const { userId, name, email, organizationId } = res.locals.auth;
		res.json({ user: { id: userId, name, email }, organizationId });
	});

	router.post('/logout', async (req, res) => {
		const token = readSessionToken(req);
		if (token) {
			await authService.logOut(token);
		}
		res.clearCookie(SESSION_COOKIE, cookieOptions);
		res.status(204).end();
	});

	router.use(handleBusy);

	return router;
}
