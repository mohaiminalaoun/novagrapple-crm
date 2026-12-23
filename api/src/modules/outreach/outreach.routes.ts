import { Router, type Response } from 'express';
import { z } from 'zod';
import { outreachChannel, outreachDirection, prospectStage } from '../../db/schema.ts';
import { requireAuth } from '../auth/auth.middleware.ts';
import type { AuthService } from '../auth/auth.service.ts';
import { encodeCursor } from '../shared/cursor.ts';
import { listQuerySchema } from '../shared/pagination.ts';
import type { OutreachRepository } from './outreach.repository.ts';

const EARLIEST = Date.parse('2000-01-01T00:00:00Z');
// Allows for a user's clock running slightly ahead of the server's.
const FUTURE_TOLERANCE_MS = 5 * 60 * 1000;

// Postgres cannot store NUL characters.
function optionalText(maxLength: number) {
	return z
		.string()
		.trim()
		.max(maxLength)
		.refine((value) => !value.includes('\0'))
		.transform((value) => value || null)
		.nullish();
}

const occurredAt = z.iso
	.datetime({ offset: true })
	.transform((value) => new Date(value))
	.refine(
		(date) => date.getTime() >= EARLIEST && date.getTime() <= Date.now() + FUTURE_TOLERANCE_MS,
	);

// A calendar date with no time zone. Null clears the follow-up.
const followUpOn = z.iso
	.date()
	.refine((date) => date >= '2000-01-01')
	.nullable();

const createBodySchema = z.object({
	channel: z.enum(outreachChannel.enumValues),
	direction: z.enum(outreachDirection.enumValues),
	occurredAt: occurredAt.optional(),
	message: optionalText(5000),
	note: optionalText(2000),
	stage: z.enum(prospectStage.enumValues).optional(),
	followUpOn: followUpOn.optional(),
});

const prospectIdSchema = z.uuid();

function sendProspectNotFound(res: Response) {
	res.status(404).json({ error: 'Prospect not found' });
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

	return router;
}
