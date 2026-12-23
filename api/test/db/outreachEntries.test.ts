import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { eq } from 'drizzle-orm';
import { organizations, outreachEntries, prospects, users } from '../../src/db/schema.ts';
import { createTestDatabase } from './testDatabase.ts';

const FOREIGN_KEY_VIOLATION = '23503';
const CHECK_VIOLATION = '23514';

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let firstOrg = '';
let secondOrg = '';

before(async () => {
	database = await createTestDatabase();
	const rows = await database.db
		.insert(organizations)
		.values([{ name: 'First' }, { name: 'Second' }])
		.returning();
	[firstOrg, secondOrg] = rows.map((row) => row.id) as [string, string];
});

after(async () => {
	await database?.destroy();
});

async function createProspect(handle: string) {
	const [prospect] = await database.db
		.insert(prospects)
		.values({ organizationId: firstOrg, name: 'Sample', handle })
		.returning();
	return prospect!.id;
}

function log(prospectId: string, values: Partial<typeof outreachEntries.$inferInsert> = {}) {
	return database.db
		.insert(outreachEntries)
		.values({
			organizationId: firstOrg,
			prospectId,
			channel: 'instagram',
			direction: 'sent',
			...values,
		})
		.returning();
}

function violates(code: string) {
	return (error: { cause?: { code?: string } }) => error.cause?.code === code;
}

test("an entry cannot point at another organization's prospect", async () => {
	const prospectId = await createProspect('@example_owner');

	await assert.rejects(
		log(prospectId, { organizationId: secondOrg }),
		violates(FOREIGN_KEY_VIOLATION),
	);
});

test('a message and a note may be left out but not be blank', async () => {
	const prospectId = await createProspect('@example_note');

	await log(prospectId);
	await log(prospectId, { message: 'Sample message', note: 'Sample note' });
	await assert.rejects(log(prospectId, { message: '  ' }), violates(CHECK_VIOLATION));
	await assert.rejects(log(prospectId, { note: '  ' }), violates(CHECK_VIOLATION));
});

test('deleting a prospect deletes its entries', async () => {
	const prospectId = await createProspect('@example_deleted');
	await log(prospectId);

	await database.db.delete(prospects).where(eq(prospects.id, prospectId));

	const left = await database.db
		.select()
		.from(outreachEntries)
		.where(eq(outreachEntries.prospectId, prospectId));
	assert.equal(left.length, 0);
});

test('deleting a user keeps the entries they logged', async () => {
	const prospectId = await createProspect('@example_author');
	const [user] = await database.db
		.insert(users)
		.values({ name: 'Sample User', email: 'author@example.com', passwordHash: 'unused' })
		.returning();
	const [entry] = await log(prospectId, { loggedBy: user!.id });

	await database.db.delete(users).where(eq(users.id, user!.id));

	const [kept] = await database.db
		.select()
		.from(outreachEntries)
		.where(eq(outreachEntries.id, entry!.id));
	assert.equal(kept!.loggedBy, null);
});
