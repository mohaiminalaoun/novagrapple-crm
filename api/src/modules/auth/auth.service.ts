import { createHash, randomBytes } from 'node:crypto';
import { createConcurrencyLimit } from '../shared/concurrencyLimit.ts';
import type { AuthRepository } from './auth.repository.ts';
import { hashPassword, verifyPassword } from './password.ts';

const SESSION_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const TOKEN_BYTES = 32; // 256 bits

// Each password check uses about 128 MB, so a burst of logins could exhaust the server.
const PASSWORD_CHECK_LIMITS = { maxRunning: 2, maxWaiting: 8 };

// A fast hash is enough here: unlike a password, a random token cannot be guessed.
export function hashSessionToken(token: string) {
	return createHash('sha256').update(token).digest('hex');
}

export function createAuthService(repository: AuthRepository) {
	const limitPasswordChecks = createConcurrencyLimit(PASSWORD_CHECK_LIMITS);
	let decoyHash: Promise<string> | undefined;

	// Unknown emails must cost as much time as wrong passwords,
	// or response times reveal which emails have accounts.
	async function passwordMatches(password: string, storedHash: string | undefined) {
		decoyHash ??= hashPassword(randomBytes(TOKEN_BYTES).toString('hex'));
		const matches = await verifyPassword(password, storedHash ?? (await decoyHash));
		return matches && storedHash !== undefined;
	}

	return {
		async authenticate(token: string) {
			return repository.findActiveSession(hashSessionToken(token));
		},

		async logOut(token: string) {
			await repository.deleteSession(hashSessionToken(token));
		},

		async logIn(email: string, password: string) {
			const user = await repository.findUserByEmail(email);
			const isValid = await limitPasswordChecks(() =>
				passwordMatches(password, user?.passwordHash),
			);
			if (!user || !isValid) {
				return null;
			}

			const token = randomBytes(TOKEN_BYTES).toString('base64url');
			const expiresAt = new Date(Date.now() + SESSION_LIFETIME_MS);
			await repository.insertSession({
				tokenHash: hashSessionToken(token),
				userId: user.id,
				expiresAt,
			});

			return {
				token,
				expiresAt,
				user: { id: user.id, name: user.name, email: user.email },
			};
		},
	};
}

export type AuthService = ReturnType<typeof createAuthService>;
