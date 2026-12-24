import { and, asc, desc, eq } from 'drizzle-orm';
import type { createDatabase } from '../../db/client.ts';
import { gyms, outreachEntries, prospects, users } from '../../db/schema.ts';

type Database = ReturnType<typeof createDatabase>['db'];

// Every row is read at once, unlike the paged lists, because a partial export would lose data.
export function createExportRepository(db: Database) {
	return {
		async allProspects(organizationId: string) {
			return db
				.select({
					name: prospects.name,
					handle: prospects.handle,
					phone: prospects.phone,
					email: prospects.email,
					gym: gyms.name,
					city: prospects.city,
					stage: prospects.stage,
					followUpOn: prospects.followUpOn,
					doNotContact: prospects.doNotContact,
					createdAt: prospects.createdAt,
				})
				.from(prospects)
				.leftJoin(
					gyms,
					and(
						eq(gyms.organizationId, prospects.organizationId),
						eq(gyms.id, prospects.gymId),
					),
				)
				.where(eq(prospects.organizationId, organizationId))
				.orderBy(asc(prospects.createdAt), asc(prospects.id));
		},

		async allMessages(organizationId: string) {
			return (
				db
					.select({
						prospect: prospects.name,
						handle: prospects.handle,
						phone: prospects.phone,
						email: prospects.email,
						occurredAt: outreachEntries.occurredAt,
						channel: outreachEntries.channel,
						direction: outreachEntries.direction,
						message: outreachEntries.message,
						note: outreachEntries.note,
						loggedBy: users.name,
					})
					.from(outreachEntries)
					.innerJoin(
						prospects,
						and(
							eq(prospects.organizationId, outreachEntries.organizationId),
							eq(prospects.id, outreachEntries.prospectId),
						),
					)
					// A left join keeps entries whose author's account was deleted.
					.leftJoin(users, eq(users.id, outreachEntries.loggedBy))
					.where(eq(outreachEntries.organizationId, organizationId))
					.orderBy(desc(outreachEntries.occurredAt), desc(outreachEntries.id))
			);
		},

		async allGyms(organizationId: string) {
			return db
				.select({
					name: gyms.name,
					city: gyms.city,
					handle: gyms.handle,
					createdAt: gyms.createdAt,
				})
				.from(gyms)
				.where(eq(gyms.organizationId, organizationId))
				.orderBy(asc(gyms.createdAt), asc(gyms.id));
		},
	};
}

export type ExportRepository = ReturnType<typeof createExportRepository>;
