import { createHash, randomBytes } from 'node:crypto';
import type { ApiKeyRepository, KeyOwner } from './apiKeys.repository.ts';

// Makes a leaked key easy to recognize and search for.
const KEY_PREFIX = 'ngcrm_';
const KEY_BYTES = 32; // 256 bits
const KEY_LIFETIME_MS = 90 * 24 * 60 * 60 * 1000; // 90 days
// Expired keys count too, until they are revoked.
export const MAX_KEYS_PER_OWNER = 10;
const USE_RECORDING_INTERVAL_MS = 60 * 60 * 1000; // 1 hour

// A fast hash is enough here: unlike a password, a random key cannot be guessed.
export function hashApiKey(key: string) {
	return createHash('sha256').update(key).digest('hex');
}

function isUseOutdated(lastUsedAt: Date | null) {
	return !lastUsedAt || Date.now() - lastUsedAt.getTime() >= USE_RECORDING_INTERVAL_MS;
}

export function createApiKeyService(repository: ApiKeyRepository) {
	return {
		// The key itself is returned only here. Afterwards only its hash exists.
		async createKey({ userId, organizationId }: KeyOwner, name: string) {
			const key = KEY_PREFIX + randomBytes(KEY_BYTES).toString('base64url');
			const details = await repository.insertKey(
				{
					userId,
					organizationId,
					name,
					keyHash: hashApiKey(key),
					expiresAt: new Date(Date.now() + KEY_LIFETIME_MS),
				},
				MAX_KEYS_PER_OWNER,
			);
			if (!details) {
				return { status: 'limit-reached' as const };
			}
			return { status: 'created' as const, key, details };
		},

		async authenticate(key: string) {
			if (!key.startsWith(KEY_PREFIX)) {
				return undefined;
			}
			const found = await repository.findActiveKey(hashApiKey(key));
			if (!found) {
				return undefined;
			}

			const { id, lastUsedAt, ...auth } = found;
			// Recorded at most hourly, so that reading data does not cause a write every time.
			if (isUseOutdated(lastUsedAt)) {
				await repository.recordUse(id);
			}
			return auth;
		},

		listKeys(owner: KeyOwner) {
			return repository.listKeys(owner);
		},

		revokeKey(owner: KeyOwner, id: string) {
			return repository.deleteKey(owner, id);
		},
	};
}

export type ApiKeyService = ReturnType<typeof createApiKeyService>;
