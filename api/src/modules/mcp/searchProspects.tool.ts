import type { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { prospectStage } from '../../db/schema.ts';
import type { ProspectRepository } from '../prospects/prospects.repository.ts';
import { encodeCursor } from '../shared/cursor.ts';
import { cursorParameter } from '../shared/pagination.ts';
import { text } from '../shared/text.ts';
import type { RunTool } from './runTool.ts';

const MAX_RESULTS = 50;
const DEFAULT_RESULTS = 25;

const filter = text.min(1).optional();

// The descriptions are all the AI knows about each filter.
const inputSchema = z.object({
	name: filter.describe('Part of the name of the prospect'),
	city: filter.describe('Part of the city, for example "Austin"'),
	gym: filter.describe('Part of the name of the gym'),
	stages: z
		.array(z.enum(prospectStage.enumValues))
		.min(1)
		.optional()
		.describe('Any of these stages. "won" means signed up and "lost" means not interested'),
	followUpFrom: z.iso
		.date()
		.optional()
		.describe('Next follow-up on or after this date, as YYYY-MM-DD'),
	followUpTo: z.iso
		.date()
		.optional()
		.describe(
			'Next follow-up on or before this date, as YYYY-MM-DD. ' +
				"For overdue follow-ups, use the day before the user's current date",
		),
	limit: z.number().int().min(1).max(MAX_RESULTS).default(DEFAULT_RESULTS),
	cursor: z
		.string()
		.optional()
		.describe('The nextCursor of the previous page, with the same filters'),
});

export function registerSearchProspects(
	server: McpServer,
	run: RunTool,
	organizationId: string,
	prospectRepository: ProspectRepository,
) {
	server.registerTool(
		'search_prospects',
		{
			title: 'Search prospects',
			description:
				'Finds prospects in the NovaGrapple outreach CRM, newest first. A prospect must ' +
				'match every filter given, and no filters returns all of them. "total" counts ' +
				'every match, which can be more than the prospects returned.',
			inputSchema,
			annotations: { readOnlyHint: true, openWorldHint: false },
		},
		({ limit, cursor, ...filters }) =>
			run('search_prospects', async () => {
				const after = cursorParameter.optional().safeParse(cursor);
				if (!after.success) {
					return { error: 'Invalid cursor. Use nextCursor from the previous page.' };
				}

				const page = await prospectRepository.searchProspects(
					organizationId,
					filters,
					limit,
					after.data,
				);
				return {
					result: {
						total: page.total,
						nextCursor: page.nextCursor ? encodeCursor(page.nextCursor) : null,
						// Phone numbers and emails stay out, so they are not sent to the AI provider.
						prospects: page.prospects.map((prospect) => ({
							id: prospect.id,
							name: prospect.name,
							instagram: prospect.handle,
							gym: prospect.gym,
							city: prospect.city,
							stage: prospect.stage,
							followUpOn: prospect.followUpOn,
							doNotContact: prospect.doNotContact,
						})),
					},
				};
			}),
	);
}
