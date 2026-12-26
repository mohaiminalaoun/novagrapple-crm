// Runs inside AWS, started by create-account-on-aws.ts.
import { config } from '../config.ts';
import { createDatabase } from '../db/client.ts';
import { saveAccount } from '../modules/auth/accounts.ts';
import { describeCreated, describeFailure } from './accountMessages.ts';

const database = createDatabase(config.DATABASE_URL);

try {
	const account = JSON.parse(process.env.NEW_ACCOUNT!);
	console.log(describeCreated(await saveAccount(database.db, account)));
} catch (error) {
	process.exitCode = 1;
	console.error(describeFailure(error));
} finally {
	await database.close();
}
