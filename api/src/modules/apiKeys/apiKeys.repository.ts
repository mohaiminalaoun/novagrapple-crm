import { and, desc, eq, gt } from 'drizzle-orm';
import type { createDatabase } from '../../db/client.ts';
import { apiKeys, memberships, users } from '../../db/schema.ts';

type Database = ReturnType<typeof createDatabase>['db'];

export type KeyOwner = { userId: string; organizationId: string };

// Leaves out the hash, which nothing outside this module needs.
const publicColumns = {
	id: apiKeys.id,
	name: apiKeys.name,
	expiresAt: apiKeys.expiresAt,
	lastUsedAt: apiKeys.lastUsedAt,
	createdAt: apiKeys.createdAt,
};

function ownedBy({ userId, organizationId }: KeyOwner) {
	return and(eq(apiKeys.userId, userId), eq(apiKeys.organizationId, organizationId));
}

export function createApiKeyRepository(db: Database) {
	return {
		// Returns undefined when the owner already has the most keys allowed.
		async insertKey(key: typeof apiKeys.$inferInsert, maxKeys: number) {
			return db.transaction(async (tx) => {
				// Locking the membership makes simultaneous requests take turns,
				// so they cannot all count the same keys and then all insert.
				await tx
					.select({ userId: memberships.userId })
					.from(memberships)
					.where(
						and(
							eq(memberships.userId, key.userId),
							eq(memberships.organizationId, key.organizationId),
						),
					)
					.for('update');
				if ((await tx.$count(apiKeys, ownedBy(key))) >= maxKeys) {
					return undefined;
				}
				const [created] = await tx.insert(apiKeys).values(key).returning(publicColumns);
				return created!;
			});
		},

		async findActiveKey(keyHash: string) {
			const rows = await db
				.select({
					id: apiKeys.id,
					lastUsedAt: apiKeys.lastUsedAt,
					userId: users.id,
					name: users.name,
					email: users.email,
					organizationId: apiKeys.organizationId,
				})
				.from(apiKeys)
				.innerJoin(users, eq(users.id, apiKeys.userId))
				.where(and(eq(apiKeys.keyHash, keyHash), gt(apiKeys.expiresAt, new Date())));
			return rows.at(0);
		},

		async recordUse(id: string) {
			await db.update(apiKeys).set({ lastUsedAt: new Date() }).where(eq(apiKeys.id, id));
		},

		async listKeys(owner: KeyOwner) {
			return db
				.select(publicColumns)
				.from(apiKeys)
				.where(ownedBy(owner))
				.orderBy(desc(apiKeys.createdAt), desc(apiKeys.id));
		},

		async deleteKey(owner: KeyOwner, id: string) {
			const deleted = await db
				.delete(apiKeys)
				.where(and(ownedBy(owner), eq(apiKeys.id, id)))
				.returning({ id: apiKeys.id });
			return deleted.length > 0;
		},
	};
}

export type ApiKeyRepository = ReturnType<typeof createApiKeyRepository>;
