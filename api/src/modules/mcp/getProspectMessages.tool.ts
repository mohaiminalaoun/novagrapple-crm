import type { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import type { OutreachRepository } from '../outreach/outreach.repository.ts';
import { encodeCursor } from '../shared/cursor.ts';
import { cursorParameter } from '../shared/pagination.ts';
import type { RunTool } from './runTool.ts';

// Smaller than the web app's pages, because one entry can hold 7,000 characters.
const MAX_RESULTS = 50;
const DEFAULT_RESULTS = 20;

const inputSchema = z.object({
	prospectId: z.uuid().describe('The id of the prospect, from search_prospects'),
	limit: z.number().int().min(1).max(MAX_RESULTS).default(DEFAULT_RESULTS),
	cursor: z
		.string()
		.optional()
		.describe('The nextCursor of the previous page, for the same prospect'),
});

export function registerGetProspectMessages(
	server: McpServer,
	run: RunTool,
	organizationId: string,
	outreachRepository: OutreachRepository,
) {
	server.registerTool(
		'get_prospect_messages',
		{
			title: 'Get prospect messages',
			description:
				'Gets the messages sent to and received from one prospect, newest first. Only ' +
				'outreach logged in the CRM is included. "message" is the text that was sent or ' +
				'received, and "note" is a comment by the user\'s team that the prospect never ' +
				'saw. Either can be null, for example for a phone call. For the full history, ' +
				'keep asking with nextCursor until it is null.',
			inputSchema,
			annotations: { readOnlyHint: true, openWorldHint: false },
		},
		({ prospectId, limit, cursor }) =>
			run('get_prospect_messages', async () => {
				const after = cursorParameter.optional().safeParse(cursor);
				if (!after.success) {
					return { error: 'Invalid cursor. Use nextCursor from the previous page.' };
				}

				const page = await outreachRepository.listEntries(
					{ organizationId, prospectId },
					limit,
					after.data,
				);
				if (!page) {
					return { error: 'Prospect not found. Use an id from search_prospects.' };
				}
				return {
					result: {
						prospect: {
							name: page.prospect.name,
							doNotContact: page.prospect.doNotContact,
						},
						nextCursor: page.nextCursor ? encodeCursor(page.nextCursor) : null,
						entries: page.entries.map((entry) => ({
							direction: entry.direction,
							channel: entry.channel,
							occurredAt: entry.occurredAt,
							message: entry.message,
							note: entry.note,
						})),
					},
				};
			}),
	);
}
