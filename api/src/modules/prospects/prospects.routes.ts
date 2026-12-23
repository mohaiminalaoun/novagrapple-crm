import { Router, type Response } from 'express';
import { z } from 'zod';
import { requireAuth } from '../auth/auth.middleware.ts';
import type { AuthService } from '../auth/auth.service.ts';
import { prospectStage } from '../../db/schema.ts';
import { newEntrySchema } from '../outreach/newEntry.ts';
import { encodeCursor } from '../shared/cursor.ts';
import { followUpOnSchema } from '../shared/followUp.ts';
import { listQuerySchema } from '../shared/pagination.ts';
import { optionalText, text } from '../shared/text.ts';
import type { ProspectRejection, ProspectRepository } from './prospects.repository.ts';

const prospectListQuerySchema = listQuerySchema.extend({ gymId: z.uuid().optional() });

// Fields not listed here, such as organizationId, are dropped from the input.
const prospectSchema = z.object({
	name: text.min(1),
	handle: optionalText,
	phone: optionalText.refine((value) => !value || /\d/.test(value)),
	email: optionalText.refine((value) => !value || z.email().safeParse(value).success),
	// Either an existing gym or a typed name, which is matched or created with the city.
	gymId: z.uuid().nullish(),
	gym: optionalText,
	city: optionalText,
	stage: z.enum(prospectStage.enumValues).optional(),
	followUpOn: followUpOnSchema.optional(),
});

const createBodySchema = prospectSchema
	.extend({ outreach: newEntrySchema.optional() })
	.refine(({ handle, phone, email }) => handle || phone || email)
	.refine(({ gymId, gym }) => !(gymId && gym), { path: ['gym'] });

const updateBodySchema = prospectSchema
	.partial()
	.refine((changes) => Object.values(changes).some((value) => value !== undefined))
	.refine(({ gymId, gym }) => !(gymId && gym))
	// Without the city, a typed gym could be matched or created in the wrong place.
	.refine(({ gym, city }) => !gym || city !== undefined);

const INVALID_PROSPECT = 'A name and a valid handle, phone or email are required';
const INVALID_OUTREACH = 'Invalid outreach entry';
const INVALID_GYM = 'Gym not found';

function sendRejection(res: Response, rejection: ProspectRejection) {
	switch (rejection.status) {
		// The schema can accept a contact that the database normalizes to nothing, such as "@".
		case 'no-contact':
			res.status(400).json({ error: INVALID_PROSPECT });
			break;
		case 'unknown-gym':
			res.status(400).json({ error: INVALID_GYM });
			break;
		case 'duplicate':
			res.status(409).json({ error: 'Prospect already exists', field: rejection.field });
			break;
	}
}

export function createProspectRouter(
	authService: AuthService,
	prospectRepository: ProspectRepository,
) {
	const router = Router();
	router.use(requireAuth(authService));

	router.get('/', async (req, res) => {
		const parsed = prospectListQuerySchema.safeParse(req.query);
		if (!parsed.success) {
			res.status(400).json({ error: 'Invalid limit, cursor or gym' });
			return;
		}

		const { organizationId } = res.locals.auth;
		const { limit, cursor, gymId } = parsed.data;
		const page = await prospectRepository.listProspects(organizationId, limit, cursor, gymId);

		res.set('Cache-Control', 'no-store');
		res.json({
			prospects: page.prospects,
			nextCursor: page.nextCursor ? encodeCursor(page.nextCursor) : null,
		});
	});

	router.get('/:id', async (req, res) => {
		const id = z.uuid().safeParse(req.params.id);
		const { organizationId } = res.locals.auth;
		const prospect = id.success
			? await prospectRepository.findProspect(organizationId, id.data)
			: undefined;
		// The same answer for a missing and a foreign prospect, so IDs reveal nothing.
		if (!prospect) {
			res.status(404).json({ error: 'Prospect not found' });
			return;
		}

		res.set('Cache-Control', 'no-store');
		res.json({ prospect });
	});

	router.patch('/:id', async (req, res) => {
		const body = updateBodySchema.safeParse(req.body);
		if (!body.success) {
			res.status(400).json({ error: 'Invalid prospect changes' });
			return;
		}

		const id = z.uuid().safeParse(req.params.id);
		const { organizationId } = res.locals.auth;
		const result = id.success
			? await prospectRepository.updateProspect(organizationId, id.data, body.data)
			: undefined;
		if (!result) {
			res.status(404).json({ error: 'Prospect not found' });
			return;
		}

		if (result.status !== 'saved') {
			sendRejection(res, result);
			return;
		}

		res.set('Cache-Control', 'no-store');
		res.json({ prospect: result.prospect });
	});

	// Runs for POST /prospects, after requireAuth.
	router.post('/', async (req, res) => {
		// safeParse reports success or failure instead of throwing; parsed.data is the cleaned input.
		// Check the request body against the schema.
		const parsed = createBodySchema.safeParse(req.body);
		// If it failed the check,
		if (!parsed.success) {
			const onlyOutreachIsInvalid = parsed.error.issues.every(
				({ path }) => path[0] === 'outreach',
			);
			// answer 400 Bad Request
			res.status(400).json({
				error: onlyOutreachIsInvalid ? INVALID_OUTREACH : INVALID_PROSPECT,
			});
			// and stop here.
			return;
		}

		// From the session, never the request, so users cannot write into another organization.
		// Read the logged-in user and their organization.
		const { organizationId, userId } = res.locals.auth;
		const { outreach, ...details } = parsed.data;
		// Ask the repository to save the prospect, with its first outreach entry if there is one.
		const result = await prospectRepository.createProspect(
			organizationId,
			details,
			outreach && { ...outreach, loggedBy: userId },
		);

		// No usable contact, an unknown gym or a duplicate?
		if (result.status !== 'saved') {
			// Answer with the reason
			sendRejection(res, result);
			// and stop.
			return;
		}
		// Contact details must not be cached.
		res.set('Cache-Control', 'no-store');
		// Answer 201 Created with the new prospect.
		res.status(201).json({ prospect: result.prospect });
	});

	return router;
}
