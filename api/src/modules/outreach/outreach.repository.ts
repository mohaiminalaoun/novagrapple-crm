import { and, desc, eq, sql } from 'drizzle-orm';
import type { createDatabase } from '../../db/client.ts';
import { outreachEntries, prospects } from '../../db/schema.ts';
import type { PageCursor } from '../shared/cursor.ts';
import { exactTime } from '../shared/pagination.ts';

type Database = ReturnType<typeof createDatabase>['db'];

export type NewOutreachEntry = Pick<
	typeof outreachEntries.$inferInsert,
	'channel' | 'direction' | 'occurredAt' | 'message' | 'note'
>;

type EntryOwner = { organizationId: string; prospectId: string };

const publicColumns = {
	id: outreachEntries.id,
	channel: outreachEntries.channel,
	direction: outreachEntries.direction,
	occurredAt: outreachEntries.occurredAt,
	message: outreachEntries.message,
	note: outreachEntries.note,
	loggedBy: outreachEntries.loggedBy,
	createdAt: outreachEntries.createdAt,
};

const FOREIGN_KEY_VIOLATION = '23503';

function isMissingProspect(error: unknown) {
	const { code, constraint } =
		(error as { cause?: { code?: string; constraint?: string } }).cause ?? {};
	return code === FOREIGN_KEY_VIOLATION && constraint === 'outreach_entries_prospect_fk';
}

export function createOutreachRepository(db: Database) {
	return {
		// The foreign key rejects a missing or foreign prospect, so no lookup is needed first.
		async addEntry(owner: EntryOwner, loggedBy: string, entry: NewOutreachEntry) {
			try {
				const [created] = await db
					.insert(outreachEntries)
					.values({ ...entry, ...owner, loggedBy })
					.returning(publicColumns);
				return created!;
			} catch (error) {
				if (isMissingProspect(error)) {
					return undefined;
				}
				throw error;
			}
		},

		async listEntries(
			{ organizationId, prospectId }: EntryOwner,
			limit: number,
			after?: PageCursor,
		) {
			const [prospect] = await db
				.select({ id: prospects.id })
				.from(prospects)
				.where(
					and(eq(prospects.organizationId, organizationId), eq(prospects.id, prospectId)),
				);
			if (!prospect) {
				return undefined;
			}

			const olderThanCursor =
				after &&
				sql`(${outreachEntries.occurredAt}, ${outreachEntries.id}) < (${after.time}::timestamptz, ${after.id}::uuid)`;

			const rows = await db
				.select({
					...publicColumns,
					exactOccurredAt: exactTime(outreachEntries.occurredAt),
				})
				.from(outreachEntries)
				.where(
					and(
						eq(outreachEntries.organizationId, organizationId),
						eq(outreachEntries.prospectId, prospectId),
						olderThanCursor,
					),
				)
				.orderBy(desc(outreachEntries.occurredAt), desc(outreachEntries.id))
				.limit(limit + 1);

			const page = rows.slice(0, limit);
			const last = page.at(-1);
			const nextCursor: PageCursor | undefined =
				rows.length > limit && last
					? { time: last.exactOccurredAt, id: last.id }
					: undefined;

			return { entries: page.map(({ exactOccurredAt, ...entry }) => entry), nextCursor };
		},
	};
}

export type OutreachRepository = ReturnType<typeof createOutreachRepository>;
