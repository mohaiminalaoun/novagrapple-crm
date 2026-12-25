import { createHash } from 'node:crypto';
import { and, eq, gt, lte, sql } from 'drizzle-orm';
import type { createDatabase } from '../../db/client.ts';
import { loginAttempts } from '../../db/schema.ts';

type Database = ReturnType<typeof createDatabase>['db'];

// Keys contain emails and IP addresses, so the table stores only their hashes.
function hashKey(key: string) {
	return createHash('sha256').update(key).digest('hex');
}

export function createLoginAttemptRepository(db: Database) {
	const hasExpired = lte(loginAttempts.expiresAt, sql`now()`);

	return {
		// One statement, because separate reads and writes would let simultaneous logins
		// see the same count.
		async recordAttempt(key: string) {
			const [attempts] = await db
				.insert(loginAttempts)
				.values({
					keyHash: hashKey(key),
					count: 1,
					expiresAt: sql`now() + interval '15 minutes'`,
				})
				.onConflictDoUpdate({
					target: loginAttempts.keyHash,
					set: {
						count: sql`case when ${hasExpired} then 1 else ${loginAttempts.count} + 1 end`,
						expiresAt: sql`case when ${hasExpired} then excluded.expires_at else ${loginAttempts.expiresAt} end`,
					},
				})
				.returning({ count: loginAttempts.count, expiresAt: loginAttempts.expiresAt });
			return attempts!;
		},

		async returnAttempt(key: string) {
			await db
				.update(loginAttempts)
				.set({ count: sql`${loginAttempts.count} - 1` })
				.where(and(eq(loginAttempts.keyHash, hashKey(key)), gt(loginAttempts.count, 0)));
		},

		async clearAttempts(key: string) {
			await db.delete(loginAttempts).where(eq(loginAttempts.keyHash, hashKey(key)));
		},

		async deleteExpiredAttempts() {
			await db.delete(loginAttempts).where(hasExpired);
		},
	};
}

export type LoginAttemptRepository = ReturnType<typeof createLoginAttemptRepository>;
