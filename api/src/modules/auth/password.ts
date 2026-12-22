import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto';

const COST = 2 ** 17;
const BLOCK_SIZE = 8;
const PARALLELIZATION = 1;
const KEY_LENGTH = 64;
const SALT_LENGTH = 16;

function deriveKey(password: string, salt: Buffer, options: ScryptOptions) {
	const memoryNeeded = 128 * options.N! * options.r!;
	return new Promise<Buffer>((resolve, reject) => {
		scrypt(
			password,
			salt,
			KEY_LENGTH,
			{ ...options, maxmem: 2 * memoryNeeded },
			(error, key) => {
				if (error) {
					reject(error);
				} else {
					resolve(key);
				}
			},
		);
	});
}

export async function hashPassword(password: string) {
	const salt = randomBytes(SALT_LENGTH);
	const key = await deriveKey(password, salt, {
		N: COST,
		r: BLOCK_SIZE,
		p: PARALLELIZATION,
	});
	const settings = [COST, BLOCK_SIZE, PARALLELIZATION].join('$');
	return `scrypt$${settings}$${salt.toString('base64')}$${key.toString('base64')}`;
}

export async function verifyPassword(password: string, storedHash: string) {
	const [, cost, blockSize, parallelization, salt, key] = storedHash.split('$');
	const expected = Buffer.from(key!, 'base64');
	const actual = await deriveKey(password, Buffer.from(salt!, 'base64'), {
		N: Number(cost),
		r: Number(blockSize),
		p: Number(parallelization),
	});
	return timingSafeEqual(actual, expected);
}
