import { Writable } from 'node:stream';
import { createInterface } from 'node:readline';
import { z } from 'zod';
import { config } from '../config.ts';
import { createDatabase } from '../db/client.ts';
import { createAccount } from '../modules/auth/accounts.ts';

const UNIQUE_VIOLATION = '23505';

let isInputHidden = false;
const output = new Writable({
	write(chunk, _encoding, done) {
		if (!isInputHidden) {
			process.stdout.write(chunk);
		}
		done();
	},
});
const terminal = createInterface({
	input: process.stdin,
	output,
	terminal: process.stdin.isTTY,
});
const lines = terminal[Symbol.asyncIterator]();

async function ask(question: string, { hidden = false } = {}) {
	process.stdout.write(question);
	isInputHidden = hidden;
	const { value } = await lines.next();
	isInputHidden = false;
	if (hidden) {
		process.stdout.write('\n');
	}
	return value ?? '';
}

const input = {
	organizationName: await ask('Organization name: '),
	name: await ask('Your name: '),
	email: await ask('Email: '),
	password: await ask('Password (12+ characters, not shown): ', { hidden: true }),
};
terminal.close();

const database = createDatabase(config.DATABASE_URL);

try {
	await createAccount(database.db, input);
	console.log('Account created');
} catch (error) {
	process.exitCode = 1;
	console.error(describe(error));
} finally {
	await database.close();
}

function describe(error: unknown) {
	if (error instanceof z.ZodError) {
		return z.prettifyError(error);
	}
	const cause = (error as { cause?: { code?: string; message?: string } }).cause;
	if (cause?.code === UNIQUE_VIOLATION) {
		return 'An account with that email already exists';
	}
	return `Could not create the account: ${cause?.message ?? (error as Error).message}`;
}
