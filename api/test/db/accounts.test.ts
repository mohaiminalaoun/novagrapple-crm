import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { after, before, test } from 'node:test';
import { createAccount } from '../../src/modules/auth/accounts.ts';
import { verifyPassword } from '../../src/modules/auth/password.ts';
import { memberships, organizations, users } from '../../src/db/schema.ts';
import { createTestDatabase } from './testDatabase.ts';

const password = randomBytes(18).toString('base64');
let database: Awaited<ReturnType<typeof createTestDatabase>>;

function account(email: string, organizationName = 'Example Org') {
	return { organizationName, name: 'Sample User', email, password };
}

before(async () => {
	database = await createTestDatabase();
});

after(async () => {
	await database?.destroy();
});

test('stores a verifiable hash, never the password', async () => {
	await createAccount(database.db, account('first@example.com'));
	const [user] = await database.db.select().from(users);

	assert.ok(!user!.passwordHash.includes(password));
	assert.equal(await verifyPassword(password, user!.passwordHash), true);
	assert.equal(await verifyPassword(`${password}x`, user!.passwordHash), false);
});

test('a second user joins the same organization', async () => {
	await createAccount(database.db, account('second@example.com'));

	assert.equal((await database.db.select().from(organizations)).length, 1);
	assert.equal((await database.db.select().from(memberships)).length, 2);
});

test('a duplicate email leaves nothing half-created', async () => {
	await assert.rejects(createAccount(database.db, account('FIRST@example.com', 'Other Org')));

	assert.equal((await database.db.select().from(organizations)).length, 1);
	assert.equal((await database.db.select().from(users)).length, 2);
});

test('rejects a short password', async () => {
	await assert.rejects(
		createAccount(database.db, { ...account('third@example.com'), password: 'short' }),
	);
});
