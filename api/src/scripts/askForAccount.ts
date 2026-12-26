import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';

export async function askForAccount() {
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

	const account = {
		organizationName: await ask('Organization name: '),
		name: await ask('Name: '),
		email: await ask('Email: '),
		password: await ask('Password (12+ characters, not shown): ', { hidden: true }),
	};
	const repeatedPassword = await ask('Password again: ', { hidden: true });
	terminal.close();

	// There is no way to reset a password yet, so a typo would lock the person out.
	if (repeatedPassword !== account.password) {
		throw new Error('The passwords do not match');
	}
	return account;
}
