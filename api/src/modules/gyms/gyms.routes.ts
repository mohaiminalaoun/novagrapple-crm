import { Router, type Response } from 'express';
import { z } from 'zod';
import { requireAuth } from '../auth/auth.middleware.ts';
import type { AuthService } from '../auth/auth.service.ts';
import { encodeCursor } from '../shared/cursor.ts';
import { listQuerySchema } from '../shared/pagination.ts';
import { optionalText, text } from '../shared/text.ts';
import type { GymRepository, SaveGymResult } from './gyms.repository.ts';

const createBodySchema = z.object({
	name: text.min(1),
	city: text.min(1),
	handle: optionalText,
});

const updateBodySchema = createBodySchema
	.partial()
	.refine((changes) => Object.values(changes).some((value) => value !== undefined));

const gymIdSchema = z.uuid();

function sendGymNotFound(res: Response) {
	res.status(404).json({ error: 'Gym not found' });
}

function sendSaved(res: Response, successStatus: number, result: SaveGymResult) {
	if (result.status === 'duplicate') {
		res.status(409).json({ error: 'Gym already exists in this city' });
		return;
	}
	res.set('Cache-Control', 'no-store');
	res.status(successStatus).json({ gym: result.gym });
}

export function createGymRouter(authService: AuthService, gymRepository: GymRepository) {
	const router = Router();
	router.use(requireAuth(authService));

	router.get('/', async (req, res) => {
		const query = listQuerySchema.safeParse(req.query);
		if (!query.success) {
			res.status(400).json({ error: 'Invalid limit or cursor' });
			return;
		}

		const { limit, cursor } = query.data;
		const page = await gymRepository.listGyms(res.locals.auth.organizationId, limit, cursor);

		res.set('Cache-Control', 'no-store');
		res.json({
			gyms: page.gyms,
			nextCursor: page.nextCursor ? encodeCursor(page.nextCursor) : null,
		});
	});

	router.get('/:id', async (req, res) => {
		const id = gymIdSchema.safeParse(req.params.id);
		const gym = id.success
			? await gymRepository.findGym(res.locals.auth.organizationId, id.data)
			: undefined;
		if (!gym) {
			sendGymNotFound(res);
			return;
		}

		res.set('Cache-Control', 'no-store');
		res.json({ gym });
	});

	router.post('/', async (req, res) => {
		const body = createBodySchema.safeParse(req.body);
		if (!body.success) {
			res.status(400).json({ error: 'A name and a city are required' });
			return;
		}

		const result = await gymRepository.createGym(res.locals.auth.organizationId, body.data);
		sendSaved(res, 201, result);
	});

	router.patch('/:id', async (req, res) => {
		const body = updateBodySchema.safeParse(req.body);
		if (!body.success) {
			res.status(400).json({ error: 'A valid name, city or handle is required' });
			return;
		}

		const id = gymIdSchema.safeParse(req.params.id);
		const result = id.success
			? await gymRepository.updateGym(res.locals.auth.organizationId, id.data, body.data)
			: undefined;
		if (!result) {
			sendGymNotFound(res);
			return;
		}
		sendSaved(res, 200, result);
	});

	return router;
}
