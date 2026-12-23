import { and, desc, eq, sql } from 'drizzle-orm';
import type { createDatabase } from '../../db/client.ts';
import { gyms } from '../../db/schema.ts';
import type { PageCursor } from '../shared/cursor.ts';
import { exactTime } from '../shared/pagination.ts';

type Database = ReturnType<typeof createDatabase>['db'];
type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];

export type NewGym = Pick<typeof gyms.$inferInsert, 'name' | 'city' | 'handle'>;

const publicColumns = {
	id: gyms.id,
	name: gyms.name,
	city: gyms.city,
	handle: gyms.handle,
};

type Gym = Pick<typeof gyms.$inferSelect, keyof typeof publicColumns>;

export type SaveGymResult = { status: 'saved'; gym: Gym } | { status: 'duplicate' };

const UNIQUE_VIOLATION = '23505';

function isDuplicate(error: unknown) {
	const { code, constraint } =
		(error as { cause?: { code?: string; constraint?: string } }).cause ?? {};
	return code === UNIQUE_VIOLATION && constraint === 'gyms_org_name_city_unique';
}

export async function findOrCreateGym(
	tx: Transaction,
	organizationId: string,
	{ name, city }: { name: string; city: string | null },
): Promise<string> {
	// Inserting first is safe when two requests add the same gym at once: the second one waits.
	const [created] = await tx
		.insert(gyms)
		.values({ organizationId, name, city })
		.onConflictDoNothing()
		.returning({ id: gyms.id });
	if (created) {
		return created.id;
	}

	// The same expressions as gyms_org_name_city_unique.
	const [existing] = await tx
		.select({ id: gyms.id })
		.from(gyms)
		.where(
			and(
				eq(gyms.organizationId, organizationId),
				sql`lower(btrim(${gyms.name})) = lower(btrim(${name}))`,
				sql`lower(btrim(coalesce(${gyms.city}, ''))) = lower(btrim(coalesce(${city}, '')))`,
			),
		);
	return existing!.id;
}

export function createGymRepository(db: Database) {
	return {
		async createGym(organizationId: string, details: NewGym): Promise<SaveGymResult> {
			try {
				const [gym] = await db
					.insert(gyms)
					.values({ ...details, organizationId })
					.returning(publicColumns);
				return { status: 'saved', gym: gym! };
			} catch (error) {
				if (isDuplicate(error)) {
					return { status: 'duplicate' };
				}
				throw error;
			}
		},

		// Returns undefined for a missing or foreign gym.
		async updateGym(
			organizationId: string,
			id: string,
			changes: Partial<NewGym>,
		): Promise<SaveGymResult | undefined> {
			try {
				const [gym] = await db
					.update(gyms)
					.set(changes)
					.where(and(eq(gyms.organizationId, organizationId), eq(gyms.id, id)))
					.returning(publicColumns);
				return gym && { status: 'saved', gym };
			} catch (error) {
				if (isDuplicate(error)) {
					return { status: 'duplicate' };
				}
				throw error;
			}
		},

		async findGym(organizationId: string, id: string): Promise<Gym | undefined> {
			const [gym] = await db
				.select(publicColumns)
				.from(gyms)
				.where(and(eq(gyms.organizationId, organizationId), eq(gyms.id, id)));
			return gym;
		},

		async listGyms(organizationId: string, limit: number, after?: PageCursor) {
			const olderThanCursor =
				after &&
				sql`(${gyms.createdAt}, ${gyms.id}) < (${after.time}::timestamptz, ${after.id}::uuid)`;

			const rows = await db
				.select({ ...publicColumns, createdAt: exactTime(gyms.createdAt) })
				.from(gyms)
				.where(and(eq(gyms.organizationId, organizationId), olderThanCursor))
				.orderBy(desc(gyms.createdAt), desc(gyms.id))
				.limit(limit + 1);

			const page = rows.slice(0, limit);
			const last = page.at(-1);
			const nextCursor: PageCursor | undefined =
				rows.length > limit && last ? { time: last.createdAt, id: last.id } : undefined;

			return { gyms: page.map(({ createdAt, ...gym }) => gym), nextCursor };
		},
	};
}

export type GymRepository = ReturnType<typeof createGymRepository>;
