import { Router, type Response } from 'express';
import { z } from 'zod';
import { prospectStage } from '../../db/schema.ts';
import { requireAuth } from '../auth/auth.middleware.ts';
import type { AuthService } from '../auth/auth.service.ts';
import { encodeCursor } from '../shared/cursor.ts';
import { followUpOnSchema } from '../shared/followUp.ts';
import { listQuerySchema } from '../shared/pagination.ts';
import { newEntrySchema } from './newEntry.ts';
import type { OutreachRepository } from './outreach.repository.ts';

const createBodySchema = newEntrySchema.extend({
	stage: z.enum(prospectStage.enumValues).optional(),
	followUpOn: followUpOnSchema.optional(),
});

const updateBodySchema = newEntrySchema
	.partial()
	.refine((changes) => Object.values(changes).some((value) => value !== undefined));

const prospectIdSchema = z.uuid();
const entryParamsSchema = z.object({ prospectId: z.uuid(), entryId: z.uuid() });

function sendProspectNotFound(res: Response) {
	res.status(404).json({ error: 'Prospect not found' });
}

function sendEntryNotFound(res: Response) {
	res.status(404).json({ error: 'Outreach entry not found' });
}

export function createOutreachRouter(
	authService: AuthService,
	outreachRepository: OutreachRepository,
) {
	const router = Router({ mergeParams: true });
	router.use(requireAuth(authService));

	router.get('/', async (req, res) => {
		const query = listQuerySchema.safeParse(req.query);
		if (!query.success) {
			res.status(400).json({ error: 'Invalid limit or cursor' });
			return;
		}
		const prospectId = prospectIdSchema.safeParse(
			(req.params as { prospectId: string }).prospectId,
		);
		if (!prospectId.success) {
			sendProspectNotFound(res);
			return;
		}

		const { organizationId } = res.locals.auth;
		const { limit, cursor } = query.data;
		const page = await outreachRepository.listEntries(
			{ organizationId, prospectId: prospectId.data },
			limit,
			cursor,
		);
		if (!page) {
			sendProspectNotFound(res);
			return;
		}

		res.set('Cache-Control', 'no-store');
		res.json({
			entries: page.entries,
			nextCursor: page.nextCursor ? encodeCursor(page.nextCursor) : null,
		});
	});

	router.post('/', async (req, res) => {
		const body = createBodySchema.safeParse(req.body);
		if (!body.success) {
			res.status(400).json({ error: 'Invalid outreach entry' });
			return;
		}
		const prospectId = prospectIdSchema.safeParse(
			(req.params as { prospectId: string }).prospectId,
		);
		if (!prospectId.success) {
			sendProspectNotFound(res);
			return;
		}

		// Both from the session, never the request.
		const { organizationId, userId } = res.locals.auth;
		const { stage, followUpOn, ...newEntry } = body.data;
		const entry = await outreachRepository.addEntry(
			{ organizationId, prospectId: prospectId.data },
			userId,
			newEntry,
			{ stage, followUpOn },
		);
		if (!entry) {
			sendProspectNotFound(res);
			return;
		}

		res.set('Cache-Control', 'no-store');
		res.status(201).json({ entry });
	});

	router.patch('/:entryId', async (req, res) => {
		const body = updateBodySchema.safeParse(req.body);
		if (!body.success) {
			res.status(400).json({ error: 'Invalid outreach entry' });
			return;
		}

		const params = entryParamsSchema.safeParse(req.params);
		const entry = params.success
			? await outreachRepository.updateEntry(
					{
						organizationId: res.locals.auth.organizationId,
						prospectId: params.data.prospectId,
					},
					params.data.entryId,
					body.data,
				)
			: undefined;
		if (!entry) {
			sendEntryNotFound(res);
			return;
		}

		res.set('Cache-Control', 'no-store');
		res.json({ entry });
	});

	router.delete('/:entryId', async (req, res) => {
		const params = entryParamsSchema.safeParse(req.params);
		const isDeleted =
			params.success &&
			(await outreachRepository.deleteEntry(
				{
					organizationId: res.locals.auth.organizationId,
					prospectId: params.data.prospectId,
				},
				params.data.entryId,
			));
		if (!isDeleted) {
			sendEntryNotFound(res);
			return;
		}
		res.status(204).end();
	});

	return router;
}
