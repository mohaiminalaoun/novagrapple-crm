import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../auth/auth.middleware.ts';
import type { AuthService } from '../auth/auth.service.ts';
import { decodeCursor, encodeCursor } from './prospects.cursor.ts';
import type { ProspectRepository } from './prospects.repository.ts';

const cursorParameter = z
	.string()
	.max(200)
	.transform((value, context) => {
		const cursor = decodeCursor(value);
		if (!cursor) {
			context.addIssue({ code: 'custom', message: 'Invalid cursor' });
			return z.NEVER;
		}
		return cursor;
	});

const listQuerySchema = z.object({
	limit: z.coerce.number().int().min(1).max(100).default(50),
	cursor: cursorParameter.optional(),
});

export function createProspectRouter(
	authService: AuthService,
	prospectRepository: ProspectRepository,
) {
	const router = Router();
	router.use(requireAuth(authService));

	router.get('/', async (req, res) => {
		const query = listQuerySchema.safeParse(req.query);
		if (!query.success) {
			res.status(400).json({ error: 'Invalid limit or cursor' });
			return;
		}

		const { organizationId } = res.locals.auth;
		const { limit, cursor } = query.data;
		const page = await prospectRepository.listProspects(organizationId, limit, cursor);

		res.set('Cache-Control', 'no-store');
		res.json({
			prospects: page.prospects,
			nextCursor: page.nextCursor ? encodeCursor(page.nextCursor) : null,
		});
	});

	return router;
}
