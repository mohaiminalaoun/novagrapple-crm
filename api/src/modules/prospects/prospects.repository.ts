import {
	and,
	count,
	desc,
	eq,
	gte,
	inArray,
	lte,
	sql,
	type AnyColumn,
	type SQL,
} from 'drizzle-orm';
import type { createDatabase } from '../../db/client.ts';
import { gyms, outreachEntries, prospects } from '../../db/schema.ts';
import { findOrCreateGym } from '../gyms/gyms.repository.ts';
import type { NewOutreachEntry } from '../outreach/outreach.repository.ts';
import type { PageCursor } from '../shared/cursor.ts';
import { exactTime } from '../shared/pagination.ts';

type Database = ReturnType<typeof createDatabase>['db'];

export type NewProspect = Pick<
	typeof prospects.$inferInsert,
	'name' | 'handle' | 'phone' | 'email' | 'gymId' | 'city' | 'stage' | 'followUpOn'
> & {
	/** A typed gym name, used when no existing gym was picked. */
	gym?: string | null;
};

export type FirstEntry = NewOutreachEntry & { loggedBy: string };

export type ProspectChanges = Partial<Pick<typeof prospects.$inferInsert, 'stage' | 'followUpOn'>>;

export type ProspectFilters = {
	name?: string;
	city?: string;
	gym?: string;
	stages?: (typeof prospects.$inferSelect)['stage'][];
	followUpFrom?: string;
	followUpTo?: string;
};

export type ContactField = 'handle' | 'phone' | 'email';

export type ProspectRejection =
	| { status: 'duplicate'; field: ContactField }
	| { status: 'no-contact' }
	| { status: 'unknown-gym' };

export type SaveProspectResult = { status: 'saved'; prospect: ProspectSummary } | ProspectRejection;

const publicColumns = {
	id: prospects.id,
	name: prospects.name,
	handle: prospects.handle,
	phone: prospects.phone,
	email: prospects.email,
	gymId: prospects.gymId,
	gym: gyms.name,
	city: prospects.city,
	stage: prospects.stage,
	followUpOn: prospects.followUpOn,
	doNotContact: prospects.doNotContact,
};

type ProspectSummary = Pick<
	typeof prospects.$inferSelect,
	Exclude<keyof typeof publicColumns, 'gym'>
> & { gym: string | null };

const gymOfProspect = and(
	eq(gyms.organizationId, prospects.organizationId),
	eq(gyms.id, prospects.gymId),
);

async function readProspect(
	db: Pick<Database, 'select'>,
	organizationId: string,
	id: string,
): Promise<(ProspectSummary & { createdAt: Date }) | undefined> {
	const [prospect] = await db
		.select({ ...publicColumns, createdAt: prospects.createdAt })
		.from(prospects)
		.leftJoin(gyms, gymOfProspect)
		// Matching the organization too means another organization's ID finds nothing.
		.where(and(eq(prospects.organizationId, organizationId), eq(prospects.id, id)));
	return prospect;
}

const UNIQUE_VIOLATION = '23505'; // Unique violation error code
const CHECK_VIOLATION = '23514'; // Check violation error code
const FOREIGN_KEY_VIOLATION = '23503'; // Foreign key violation error code

const duplicateFields: Record<string, ContactField> = {
	prospects_org_handle_unique: 'handle', // Unique index name for handle
	prospects_org_phone_unique: 'phone', // Unique index name for phone
	prospects_org_email_unique: 'email',
};

function toRejection(error: unknown): ProspectRejection | undefined {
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
	if (code === FOREIGN_KEY_VIOLATION && constraint === 'prospects_gym_fk') {
		return { status: 'unknown-gym' };
	}
	return undefined;
}

// Unlike "like", this gives no special meaning to % and _ in the text.
function containsText(column: AnyColumn, value: string | undefined) {
	return value ? sql`strpos(lower(${column}), lower(${value})) > 0` : undefined;
}

function matchesFilters(organizationId: string, filters: ProspectFilters) {
	const { name, city, gym, stages, followUpFrom, followUpTo } = filters;
	return and(
		eq(prospects.organizationId, organizationId),
		containsText(prospects.name, name),
		containsText(prospects.city, city),
		containsText(gyms.name, gym),
		stages ? inArray(prospects.stage, stages) : undefined,
		followUpFrom ? gte(prospects.followUpOn, followUpFrom) : undefined,
		followUpTo ? lte(prospects.followUpOn, followUpTo) : undefined,
	);
}

async function readPage(
	db: Pick<Database, 'select'>,
	condition: SQL | undefined,
	limit: number,
	after?: PageCursor,
) {
	const olderThanCursor =
		after &&
		sql`(${prospects.createdAt}, ${prospects.id}) < (${after.time}::timestamptz, ${after.id}::uuid)`;

	const rows = await db
		.select({ ...publicColumns, createdAt: exactTime(prospects.createdAt) })
		.from(prospects)
		.leftJoin(gyms, gymOfProspect)
		.where(and(condition, olderThanCursor))
		.orderBy(desc(prospects.createdAt), desc(prospects.id))
		.limit(limit + 1);

	const page = rows.slice(0, limit);
	const last = page.at(-1);
	const nextCursor: PageCursor | undefined =
		rows.length > limit && last ? { time: last.createdAt, id: last.id } : undefined;

	return { prospects: page.map(({ createdAt, ...prospect }) => prospect), nextCursor };
}

export function createProspectRepository(db: Database) {
	return {
		// No "does it exist?" query first: two requests could both find nothing and both insert.
		// The unique indexes (see schema.ts) check and write as one step, even across servers.
		async createProspect(
			organizationId: string,
			{ gym, ...details }: NewProspect,
			firstEntry?: FirstEntry,
		): Promise<SaveProspectResult> {
			try {
				// One transaction, so a failure leaves no gym or prospect behind.
				const prospect = await db.transaction(async (tx) => {
					const gymId = gym
						? await findOrCreateGym(tx, organizationId, {
								name: gym,
								city: details.city ?? null,
							})
						: details.gymId;
					const [created] = await tx
						.insert(prospects)
						// organizationId goes last so that nothing in details can override it.
						.values({ ...details, gymId, organizationId })
						.returning({ id: prospects.id });
					if (firstEntry) {
						await tx
							.insert(outreachEntries)
							.values({ ...firstEntry, organizationId, prospectId: created!.id });
					}
					return readProspect(tx, organizationId, created!.id);
				});
				return { status: 'saved', prospect: prospect! };
			} catch (error) {
				const rejection = toRejection(error);
				if (rejection) {
					return rejection;
				}
				throw error;
			}
		},

		findProspect(organizationId: string, id: string) {
			return readProspect(db, organizationId, id);
		},

		// Returns undefined for a missing or foreign prospect.
		async updateProspect(
			organizationId: string,
			id: string,
			{ gym, ...changes }: Partial<NewProspect>,
		): Promise<SaveProspectResult | undefined> {
			try {
				// One transaction, so a rejected change leaves no new gym behind.
				const prospect = await db.transaction(async (tx) => {
					// Locks the row, and stops a missing prospect from creating a gym.
					const [existing] = await tx
						.select({ id: prospects.id })
						.from(prospects)
						.where(
							and(eq(prospects.organizationId, organizationId), eq(prospects.id, id)),
						)
						.for('update');
					if (!existing) {
						return undefined;
					}

					const gymId = gym
						? await findOrCreateGym(tx, organizationId, {
								name: gym,
								city: changes.city ?? null,
							})
						: changes.gymId;
					await tx
						.update(prospects)
						.set({ ...changes, gymId })
						.where(
							and(eq(prospects.organizationId, organizationId), eq(prospects.id, id)),
						);
					return readProspect(tx, organizationId, id);
				});
				return prospect && { status: 'saved', prospect };
			} catch (error) {
				const rejection = toRejection(error);
				if (rejection) {
					return rejection;
				}
				throw error;
			}
		},

		async listProspects(
			organizationId: string,
			limit: number,
			after?: PageCursor,
			gymId?: string,
		) {
			const condition = and(
				eq(prospects.organizationId, organizationId),
				gymId ? eq(prospects.gymId, gymId) : undefined,
			);
			return readPage(db, condition, limit, after);
		},

		/** The total counts every match, not only this page. */
		async searchProspects(
			organizationId: string,
			filters: ProspectFilters,
			limit: number,
			after?: PageCursor,
		) {
			const condition = matchesFilters(organizationId, filters);
			const [page, [counted]] = await Promise.all([
				readPage(db, condition, limit, after),
				db
					.select({ total: count() })
					.from(prospects)
					.leftJoin(gyms, gymOfProspect)
					.where(condition),
			]);
			return { ...page, total: counted!.total };
		},
	};
}

export type ProspectRepository = ReturnType<typeof createProspectRepository>;
