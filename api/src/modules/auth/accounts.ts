import { eq } from 'drizzle-orm';
import { z } from 'zod';
import type { createDatabase } from '../../db/client.ts';
import { memberships, organizations, users } from '../../db/schema.ts';
import { hashPassword } from './password.ts';

type Database = ReturnType<typeof createDatabase>['db'];

export const accountSchema = z.object({
	organizationName: z.string().trim().min(1),
	name: z.string().trim().min(1),
	email: z.string().trim().toLowerCase().pipe(z.email()),
	password: z.string().min(12, 'Use at least 12 characters').max(200),
});

export async function createAccount(db: Database, input: z.input<typeof accountSchema>) {
	const { organizationName, name, email, password } = accountSchema.parse(input);
	const passwordHash = await hashPassword(password);

	return db.transaction(async (tx) => {
		const [existing] = await tx
			.select()
			.from(organizations)
			.where(eq(organizations.name, organizationName));
		const organization =
			existing ??
			(await tx.insert(organizations).values({ name: organizationName }).returning())[0]!;

		const [user] = await tx.insert(users).values({ name, email, passwordHash }).returning();
		await tx.insert(memberships).values({ userId: user!.id, organizationId: organization.id });

		return { userId: user!.id, organizationId: organization.id };
	});
}
