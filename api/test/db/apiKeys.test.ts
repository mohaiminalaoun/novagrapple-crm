import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { after, before, test } from 'node:test';
import { and, eq } from 'drizzle-orm';
import { apiKeys, memberships, organizations, users } from '../../src/db/schema.ts';
import { createApiKeyRepository } from '../../src/modules/apiKeys/apiKeys.repository.ts';
import {
	createApiKeyService,
	hashApiKey,
	MAX_KEYS_PER_OWNER,
} from '../../src/modules/apiKeys/apiKeys.service.ts';
import { createAccount } from '../../src/modules/auth/accounts.ts';
import { createTestDatabase } from './testDatabase.ts';

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let service: ReturnType<typeof createApiKeyService>;
let accountCount = 0;

before(async () => {
	database = await createTestDatabase();
	service = createApiKeyService(createApiKeyRepository(database.db));
});

after(async () => {
	await database?.destroy();
});

async function createOwner(organizationName: string) {
	accountCount += 1;
	const { userId, organizationId } = await createAccount(database.db, {
		organizationName,
		name: 'Sample User',
		email: `user${accountCount}@example.com`,
		password: randomBytes(18).toString('base64'),
	});
	return { userId, organizationId };
}

async function createKey(...args: Parameters<typeof service.createKey>) {
	const result = await service.createKey(...args);
	assert.ok(result.status === 'created');
	return result;
}

async function readRow(id: string) {
	const [row] = await database.db.select().from(apiKeys).where(eq(apiKeys.id, id));
	return row;
}

async function changeRow(id: string, changes: Partial<typeof apiKeys.$inferInsert>) {
	await database.db.update(apiKeys).set(changes).where(eq(apiKeys.id, id));
}

test('stores only the hash of a new key, which lasts 90 days', async () => {
	const owner = await createOwner('Storage Org');
	const { key, details } = await createKey(owner, 'Claude');
	const row = await readRow(details.id);

	assert.match(key, /^ngcrm_[A-Za-z0-9_-]{43}$/);
	assert.equal(row!.keyHash, hashApiKey(key));
	assert.ok(!JSON.stringify(row).includes(key));
	assert.ok(!('keyHash' in details));

	const lifetime = row!.expiresAt.getTime() - Date.now();
	assert.ok(Math.abs(lifetime - 90 * DAY_MS) < 60_000);
});

test('a key identifies its user and organization', async () => {
	const owner = await createOwner('Identity Org');
	const { key } = await createKey(owner, 'Claude');
	const auth = await service.authenticate(key);

	assert.equal(auth!.userId, owner.userId);
	assert.equal(auth!.organizationId, owner.organizationId);
	assert.deepEqual(Object.keys(auth!).sort(), ['email', 'name', 'organizationId', 'userId']);
});

test('a key keeps its own organization when its user belongs to several', async () => {
	const owner = await createOwner('First Org');
	const [second] = await database.db
		.insert(organizations)
		.values({ name: 'Second Org' })
		.returning();
	const secondOwner = { userId: owner.userId, organizationId: second!.id };
	await database.db.insert(memberships).values(secondOwner);

	const first = await createKey(owner, 'First');
	const other = await createKey(secondOwner, 'Second');

	assert.equal((await service.authenticate(first.key))!.organizationId, owner.organizationId);
	assert.equal((await service.authenticate(other.key))!.organizationId, second!.id);
	assert.deepEqual(
		(await service.listKeys(owner)).map(({ name }) => name),
		['First'],
	);
});

test('simultaneous requests cannot pass the limit, and revoking makes room', async () => {
	const owner = await createOwner('Limit Org');
	const colleague = await createOwner('Limit Org');
	const attempts = Array.from({ length: MAX_KEYS_PER_OWNER + 5 }, (_, index) =>
		service.createKey(owner, `Key ${index}`),
	);
	const created = (await Promise.all(attempts)).filter(({ status }) => status === 'created');

	const keys = await service.listKeys(owner);
	assert.equal(created.length, MAX_KEYS_PER_OWNER);
	assert.equal(keys.length, MAX_KEYS_PER_OWNER);
	await createKey(colleague, 'Claude');

	await service.revokeKey(owner, keys[0]!.id);
	await createKey(owner, 'Replacement');
});

test('rejects unknown, altered and stored-hash values', async () => {
	const { key } = await createKey(await createOwner('Unknown Org'), 'Claude');

	for (const value of ['', 'ngcrm_', 'ngcrm_made-up', `${key}x`, hashApiKey(key)]) {
		assert.equal(await service.authenticate(value), undefined);
	}
});

test('rejects an expired key but still lists it', async () => {
	const owner = await createOwner('Expiry Org');
	const { key, details } = await createKey(owner, 'Claude');
	await changeRow(details.id, { expiresAt: new Date(Date.now() - 1000) });

	assert.equal(await service.authenticate(key), undefined);
	assert.equal((await service.listKeys(owner)).length, 1);
});

test('a revoked key stops working at once and leaves other keys alone', async () => {
	const owner = await createOwner('Revoke Org');
	const revoked = await createKey(owner, 'Old laptop');
	const kept = await createKey(owner, 'Claude');
	assert.ok(await service.authenticate(revoked.key));

	assert.equal(await service.revokeKey(owner, revoked.details.id), true);

	assert.equal(await service.authenticate(revoked.key), undefined);
	assert.ok(await service.authenticate(kept.key));
	assert.equal(await service.revokeKey(owner, revoked.details.id), false);
});

test('nobody can list or revoke keys that are not theirs', async () => {
	const owner = await createOwner('Private Org');
	const colleague = await createOwner('Private Org');
	const outsider = await createOwner('Outside Org');
	const { key, details } = await createKey(owner, 'Claude');
	assert.equal(colleague.organizationId, owner.organizationId);

	for (const other of [colleague, outsider]) {
		assert.deepEqual(await service.listKeys(other), []);
		assert.equal(await service.revokeKey(other, details.id), false);
	}
	assert.ok(await service.authenticate(key));
});

test('leaving an organization deletes the keys for it', async () => {
	const owner = await createOwner('Leaving Org');
	const { key, details } = await createKey(owner, 'Claude');

	await database.db
		.delete(memberships)
		.where(
			and(
				eq(memberships.userId, owner.userId),
				eq(memberships.organizationId, owner.organizationId),
			),
		);

	assert.equal(await service.authenticate(key), undefined);
	assert.equal(await readRow(details.id), undefined);
});

test('deleting a user deletes their keys', async () => {
	const owner = await createOwner('Deleted User Org');
	const { details } = await createKey(owner, 'Claude');

	await database.db.delete(users).where(eq(users.id, owner.userId));

	assert.equal(await readRow(details.id), undefined);
});

test('the database refuses a key for an organization the user is not in', async () => {
	const owner = await createOwner('Member Org');
	const outsider = await createOwner('Other Org');

	await assert.rejects(
		createKey({ ...owner, organizationId: outsider.organizationId }, 'Claude'),
		(error: Error) =>
			(error.cause as { constraint?: string }).constraint === 'api_keys_membership_fk',
	);
});

test('last use is recorded at most once an hour', async () => {
	const { key, details } = await createKey(await createOwner('Usage Org'), 'Claude');
	assert.equal(details.lastUsedAt, null);

	await service.authenticate(key);
	assert.ok((await readRow(details.id))!.lastUsedAt);

	const recent = new Date(Date.now() - HOUR_MS / 2);
	await changeRow(details.id, { lastUsedAt: recent });
	await service.authenticate(key);
	assert.deepEqual((await readRow(details.id))!.lastUsedAt, recent);

	const old = new Date(Date.now() - 2 * HOUR_MS);
	await changeRow(details.id, { lastUsedAt: old });
	await service.authenticate(key);
	assert.ok((await readRow(details.id))!.lastUsedAt! > recent);
});
