import { and, desc, eq, sql } from 'drizzle-orm';
import type { createDatabase } from '../../db/client.ts';
import { outreachEntries, prospects } from '../../db/schema.ts';
import type { NewOutreachEntry } from '../outreach/outreach.repository.ts';
import type { PageCursor } from '../shared/cursor.ts';
import { exactTime } from '../shared/pagination.ts';

type Database = ReturnType<typeof createDatabase>['db'];

export type NewProspect = Pick<
	typeof prospects.$inferInsert,
	'name' | 'handle' | 'phone' | 'email' | 'gym' | 'city' | 'stage' | 'followUpOn'
>;

export type FirstEntry = NewOutreachEntry & { loggedBy: string };

export type ProspectChanges = Partial<Pick<typeof prospects.$inferInsert, 'stage' | 'followUpOn'>>;

export type ContactField = 'handle' | 'phone' | 'email';

export type CreateProspectResult =
	| { status: 'created'; prospect: ProspectSummary }
	| { status: 'duplicate'; field: ContactField }
	| { status: 'no-contact' };

const publicColumns = {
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
};

type ProspectSummary = Pick<typeof prospects.$inferSelect, keyof typeof publicColumns>;

const UNIQUE_VIOLATION = '23505'; // Unique violation error code
const CHECK_VIOLATION = '23514'; // Check violation error code

const duplicateFields: Record<string, ContactField> = {
	prospects_org_handle_unique: 'handle', // Unique index name for handle
	prospects_org_phone_unique: 'phone', // Unique index name for phone
	prospects_org_email_unique: 'email',
};

function toRejection(error: unknown): CreateProspectResult | undefined {
	// The driver puts both on error.cause; fall back to {} if there is none.
	const { code, constraint = '' } =
		(error as { cause?: { code?: string; constraint?: string } }).cause ?? {};
	const field = duplicateFields[constraint];
	if (code === UNIQUE_VIOLATION && field) {
		return { status: 'duplicate', field };
	}
	if (code === CHECK_VIOLATION && constraint === 'prospects_has_contact') {
		return { status: 'no-contact' };
	}
	return undefined;
}

export function createProspectRepository(db: Database) {
	return {
		// No "does it exist?" query first: two requests could both find nothing and both insert.
		// The unique indexes (see schema.ts) check and write as one step, even across servers.
		async createProspect(
			organizationId: string,
			details: NewProspect,
			firstEntry?: FirstEntry,
		): Promise<CreateProspectResult> {
			try {
				// One transaction, so a failed entry cannot leave the prospect behind without it.
				const prospect = await db.transaction(async (tx) => {
					const [created] = await tx
						.insert(prospects)
						// organizationId goes last so that nothing in details can override it.
						.values({ ...details, organizationId })
						.returning(publicColumns);
					if (firstEntry) {
						await tx
							.insert(outreachEntries)
							.values({ ...firstEntry, organizationId, prospectId: created!.id });
					}
					return created!;
				});
				return { status: 'created', prospect };
			} catch (error) {
				const rejection = toRejection(error);
				if (rejection) {
					return rejection;
				}
				throw error;
			}
		},

		// Matching the organization too means another organization's ID finds nothing.
		async findProspect(
			organizationId: string,
			id: string,
		): Promise<(ProspectSummary & { createdAt: Date }) | undefined> {
			const [prospect] = await db
				.select({ ...publicColumns, createdAt: prospects.createdAt })
				.from(prospects)
				.where(and(eq(prospects.organizationId, organizationId), eq(prospects.id, id)));
			return prospect;
		},

		// Returns undefined for a missing or foreign prospect.
		async updateProspect(
			organizationId: string,
			id: string,
			changes: ProspectChanges,
		): Promise<ProspectSummary | undefined> {
			const [prospect] = await db
				.update(prospects)
				.set(changes)
				.where(and(eq(prospects.organizationId, organizationId), eq(prospects.id, id)))
				.returning(publicColumns);
			return prospect;
		},

		async listProspects(organizationId: string, limit: number, after?: PageCursor) {
			const olderThanCursor =
				after &&
				sql`(${prospects.createdAt}, ${prospects.id}) < (${after.time}::timestamptz, ${after.id}::uuid)`;

			const rows = await db
				.select({ ...publicColumns, createdAt: exactTime(prospects.createdAt) })
				.from(prospects)
				.where(and(eq(prospects.organizationId, organizationId), olderThanCursor))
				.orderBy(desc(prospects.createdAt), desc(prospects.id))
				.limit(limit + 1);

			const page = rows.slice(0, limit);
			const last = page.at(-1);
			const nextCursor: PageCursor | undefined =
				rows.length > limit && last ? { time: last.createdAt, id: last.id } : undefined;

			return { prospects: page.map(({ createdAt, ...prospect }) => prospect), nextCursor };
		},
	};
}

export type ProspectRepository = ReturnType<typeof createProspectRepository>;
