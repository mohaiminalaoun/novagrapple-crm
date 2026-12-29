import { and, desc, eq, sql } from 'drizzle-orm';
import type { createDatabase } from '../../db/client.ts';
import { outreachEntries, prospects, users } from '../../db/schema.ts';
import type { ProspectChanges } from '../prospects/prospects.repository.ts';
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
		// One transaction, so the entry and the prospect changes are saved together or not at all.
		async addEntry(
			owner: EntryOwner,
			loggedBy: string,
			entry: NewOutreachEntry,
			changes: ProspectChanges = {},
		) {
			try {
				return await db.transaction(async (tx) => {
					if (Object.values(changes).some((value) => value !== undefined)) {
						const [updated] = await tx
							.update(prospects)
							.set(changes)
							.where(
								and(
									eq(prospects.organizationId, owner.organizationId),
									eq(prospects.id, owner.prospectId),
								),
							)
							.returning({ id: prospects.id });
						if (!updated) {
							return undefined;
						}
					}

					// The foreign key rejects a missing or foreign prospect.
					const [created] = await tx
						.insert(outreachEntries)
						.values({ ...entry, ...owner, loggedBy })
						.returning(publicColumns);
					return created!;
				});
			} catch (error) {
				if (isMissingProspect(error)) {
					return undefined;
				}
				throw error;
			}
		},

		async updateEntry(
			{ organizationId, prospectId }: EntryOwner,
			id: string,
			changes: Partial<NewOutreachEntry>,
		) {
			const rows = await db
				.update(outreachEntries)
				.set(changes)
				.where(
					and(
						eq(outreachEntries.organizationId, organizationId),
						eq(outreachEntries.prospectId, prospectId),
						eq(outreachEntries.id, id),
					),
				)
				.returning(publicColumns);
			return rows.at(0);
		},

		async deleteEntry({ organizationId, prospectId }: EntryOwner, id: string) {
			const deleted = await db
				.delete(outreachEntries)
				.where(
					and(
						eq(outreachEntries.organizationId, organizationId),
						eq(outreachEntries.prospectId, prospectId),
						eq(outreachEntries.id, id),
					),
				)
				.returning({ id: outreachEntries.id });
			return deleted.length > 0;
		},

		async listEntries(
			{ organizationId, prospectId }: EntryOwner,
			limit: number,
			after?: PageCursor,
		) {
			const [prospect] = await db
				.select({ name: prospects.name, doNotContact: prospects.doNotContact })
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
					loggedByName: users.name,
					exactOccurredAt: exactTime(outreachEntries.occurredAt),
				})
				.from(outreachEntries)
				// A left join keeps entries whose author's account was deleted.
				.leftJoin(users, eq(users.id, outreachEntries.loggedBy))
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

			return {
				prospect,
				entries: page.map(({ exactOccurredAt, ...entry }) => entry),
				nextCursor,
			};
		},
	};
}

export type OutreachRepository = ReturnType<typeof createOutreachRepository>;
