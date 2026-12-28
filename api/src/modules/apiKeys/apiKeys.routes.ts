import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../auth/auth.middleware.ts';
import type { AuthService } from '../auth/auth.service.ts';
import { text } from '../shared/text.ts';
import { MAX_KEYS_PER_OWNER, type ApiKeyService } from './apiKeys.service.ts';

const createBodySchema = z.object({ name: text.min(1) });

const keyIdSchema = z.uuid();

export function createApiKeyRouter(authService: AuthService, apiKeyService: ApiKeyService) {
	const router = Router();
	// Only a login session can manage keys, so a leaked key cannot create more of them.
	router.use(requireAuth(authService));

	router.get('/', async (_req, res) => {
		const apiKeys = await apiKeyService.listKeys(res.locals.auth);
		res.set('Cache-Control', 'no-store');
		res.json({ apiKeys });
	});

	router.post('/', async (req, res) => {
		const body = createBodySchema.safeParse(req.body);
		if (!body.success) {
			res.status(400).json({ error: 'A name is required' });
			return;
		}

		const result = await apiKeyService.createKey(res.locals.auth, body.data.name);
		if (result.status === 'limit-reached') {
			res.status(409).json({
				error: `You can have up to ${MAX_KEYS_PER_OWNER} keys. Revoke one first.`,
			});
			return;
		}
		res.set('Cache-Control', 'no-store');
		res.status(201).json({ key: result.key, apiKey: result.details });
	});

	router.delete('/:id', async (req, res) => {
		const id = keyIdSchema.safeParse(req.params.id);
		const isRevoked = id.success && (await apiKeyService.revokeKey(res.locals.auth, id.data));
		if (!isRevoked) {
			res.status(404).json({ error: 'Key not found' });
			return;
		}
		res.status(204).end();
	});

	return router;
}
