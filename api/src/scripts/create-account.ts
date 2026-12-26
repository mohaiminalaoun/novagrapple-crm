import { config } from '../config.ts';
import { createDatabase } from '../db/client.ts';
import { createAccount } from '../modules/auth/accounts.ts';
import { describeCreated, describeFailure } from './accountMessages.ts';
import { askForAccount } from './askForAccount.ts';

const database = createDatabase(config.DATABASE_URL);

try {
	console.log(describeCreated(await createAccount(database.db, await askForAccount())));
} catch (error) {
	process.exitCode = 1;
	console.error(describeFailure(error));
} finally {
	await database.close();
}
