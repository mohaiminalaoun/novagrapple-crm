import { and, desc, eq, sql } from 'drizzle-orm';
import type { createDatabase } from '../../db/client.ts';
import { prospects } from '../../db/schema.ts';

type Database = ReturnType<typeof createDatabase>['db'];

export type ProspectCursor = { createdAt: string; id: string };

// A JavaScript Date keeps only milliseconds, which would make the cursor skip rows.
const exactCreatedAt = sql<string>`to_char(
	${prospects.createdAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'
)`;

export function createProspectRepository(db: Database) {
	return {
		async listProspects(organizationId: string, limit: number, after?: ProspectCursor) {
			const olderThanCursor =
				after &&
				sql`(${prospects.createdAt}, ${prospects.id}) < (${after.createdAt}::timestamptz, ${after.id}::uuid)`;

			const rows = await db
				.select({
					id: prospects.id,
					name: prospects.name,
					handle: prospects.handle,
					phone: prospects.phone,
					email: prospects.email,
					gym: prospects.gym,
					city: prospects.city,
					stage: prospects.stage,
					followUpOn: prospects.followUpOn,
					doNotContact: prospects.doNotContact,
					createdAt: exactCreatedAt,
				})
				.from(prospects)
				.where(and(eq(prospects.organizationId, organizationId), olderThanCursor))
				.orderBy(desc(prospects.createdAt), desc(prospects.id))
				.limit(limit + 1);

			const page = rows.slice(0, limit);
			const last = page.at(-1); // Last prospect in the page
			const nextCursor: ProspectCursor | undefined =
				rows.length > limit && last
					? { createdAt: last.createdAt, id: last.id }
					: undefined;

			return { prospects: page.map(({ createdAt, ...prospect }) => prospect), nextCursor };
		},
	};
}

export type ProspectRepository = ReturnType<typeof createProspectRepository>;
