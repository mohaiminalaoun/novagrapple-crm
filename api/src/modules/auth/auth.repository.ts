import { and, asc, eq, gt, sql } from 'drizzle-orm';
import type { createDatabase } from '../../db/client.ts';
import { memberships, sessions, users } from '../../db/schema.ts';

type Database = ReturnType<typeof createDatabase>['db'];

export function createAuthRepository(db: Database) {
	return {
		async findUserByEmail(email: string) {
			const rows = await db
				.select()
				.from(users)
				.where(sql`lower(${users.email}) = ${email}`);
			return rows.at(0);
		},

		async findActiveSession(tokenHash: string) {
			const rows = await db
				.select({
					userId: users.id,
					name: users.name,
					email: users.email,
					organizationId: memberships.organizationId,
				})
				.from(sessions)
				.innerJoin(users, eq(users.id, sessions.userId))
				.innerJoin(memberships, eq(memberships.userId, users.id))
				.where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, new Date())))
				.orderBy(asc(memberships.createdAt))
				.limit(1);
			return rows.at(0);
		},

		async deleteSession(tokenHash: string) {
			await db.delete(sessions).where(eq(sessions.tokenHash, tokenHash));
		},

		async insertSession(session: typeof sessions.$inferInsert) {
			await db.insert(sessions).values(session);
		},
	};
}

export type AuthRepository = ReturnType<typeof createAuthRepository>;
