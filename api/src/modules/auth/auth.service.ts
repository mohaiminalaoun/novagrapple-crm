import { createHash, randomBytes } from 'node:crypto';
import { BusyError, createConcurrencyLimit } from '../shared/concurrencyLimit.ts';
import type { AuthRepository } from './auth.repository.ts';
import type { LoginAttemptRepository } from './loginAttempts.repository.ts';
import { hashPassword, verifyPassword } from './password.ts';

const SESSION_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const TOKEN_BYTES = 32; // 256 bits

// Each password check uses about 128 MB, so a burst of logins could exhaust the server.
const PASSWORD_CHECK_LIMITS = { maxRunning: 2, maxWaiting: 8 };

const MAX_ATTEMPTS_PER_ACCOUNT_AND_ADDRESS = 5;
// Higher, because everyone on the same Wi-Fi usually shares one address.
const MAX_ATTEMPTS_PER_ADDRESS = 30;

type Credentials = { email: string; password: string; ipAddress: string };

// A fast hash is enough here: unlike a password, a random token cannot be guessed.
export function hashSessionToken(token: string) {
	return createHash('sha256').update(token).digest('hex');
}

export function createAuthService(
	repository: AuthRepository,
	loginAttempts: LoginAttemptRepository,
) {
	const limitPasswordChecks = createConcurrencyLimit(PASSWORD_CHECK_LIMITS);
	let decoyHash: Promise<string> | undefined;

	// Unknown emails must cost as much time as wrong passwords,
	// or response times reveal which emails have accounts.
	async function passwordMatches(password: string, storedHash: string | undefined) {
		decoyHash ??= hashPassword(randomBytes(TOKEN_BYTES).toString('hex'));
		const matches = await verifyPassword(password, storedHash ?? (await decoyHash));
		return matches && storedHash !== undefined;
	}

	async function recordAttempts(accountKey: string, addressKey: string) {
		const [account, address] = await Promise.all([
			loginAttempts.recordAttempt(accountKey),
			loginAttempts.recordAttempt(addressKey),
		]);

		const exceeded = [];
		if (account.count > MAX_ATTEMPTS_PER_ACCOUNT_AND_ADDRESS) {
			exceeded.push(account);
		}
		if (address.count > MAX_ATTEMPTS_PER_ADDRESS) {
			exceeded.push(address);
		}
		if (exceeded.length === 0) {
			return { isBlocked: false as const };
		}

		const blockedUntil = Math.max(...exceeded.map(({ expiresAt }) => expiresAt.getTime()));
		const secondsLeft = Math.ceil((blockedUntil - Date.now()) / 1000);
		return { isBlocked: true as const, retryAfterSeconds: Math.max(1, secondsLeft) };
	}

	return {
		async authenticate(token: string) {
			return repository.findActiveSession(hashSessionToken(token));
		},

		async logOut(token: string) {
			await repository.deleteSession(hashSessionToken(token));
		},

		async logIn({ email, password, ipAddress }: Credentials) {
			const accountKey = `${email} ${ipAddress}`;
			const addressKey = ipAddress;

			// Counted before the password check, so simultaneous guesses cannot all get through.
			const attempts = await recordAttempts(accountKey, addressKey);
			if (attempts.isBlocked) {
				return {
					status: 'blocked' as const,
					retryAfterSeconds: attempts.retryAfterSeconds,
				};
			}

			const user = await repository.findUserByEmail(email);
			let isValid: boolean;
			try {
				isValid = await limitPasswordChecks(() =>
					passwordMatches(password, user?.passwordHash),
				);
			} catch (error) {
				if (error instanceof BusyError) {
					await Promise.all([
						loginAttempts.returnAttempt(accountKey),
						loginAttempts.returnAttempt(addressKey),
					]);
				}
				throw error;
			}
			if (!user || !isValid) {
				return { status: 'invalid' as const };
			}

			const token = randomBytes(TOKEN_BYTES).toString('base64url');
			const expiresAt = new Date(Date.now() + SESSION_LIFETIME_MS);
			await repository.insertSession({
				tokenHash: hashSessionToken(token),
				userId: user.id,
				expiresAt,
			});

			// The address counter is not cleared: an attacker could reset it by logging in
			// to an account of their own.
			await Promise.all([
				loginAttempts.clearAttempts(accountKey),
				loginAttempts.returnAttempt(addressKey),
				loginAttempts.deleteExpiredAttempts(),
			]);

			return {
				status: 'success' as const,
				token,
				expiresAt,
				user: { id: user.id, name: user.name, email: user.email },
			};
		},
	};
}

export type AuthService = ReturnType<typeof createAuthService>;
