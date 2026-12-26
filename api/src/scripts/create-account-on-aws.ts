// The database on AWS cannot be reached from outside, so a one-time job saves the
// account. The password is hashed here first and never leaves this computer.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { hashAccount } from '../modules/auth/accounts.ts';
import { describeFailure } from './accountMessages.ts';
import { askForAccount } from './askForAccount.ts';

const CLUSTER = 'novagrapple';
const API_SERVICE = 'novagrapple-api';
const JOB = 'novagrapple-create-account';
const PARAMETER = '/novagrapple/new-account';

function aws(args: string[]) {
	const output = execFileSync('aws', [...args, '--region', 'us-east-1', '--output', 'json'], {
		encoding: 'utf8',
	});
	return output ? JSON.parse(output) : undefined;
}

// Other programs on this computer can read a command's arguments, but not this file.
function awsWithInput(args: string[], input: object) {
	const folder = mkdtempSync(join(tmpdir(), 'novagrapple-'));
	try {
		const file = join(folder, 'input.json');
		writeFileSync(file, JSON.stringify(input), { mode: 0o600 });
		return aws([...args, '--cli-input-json', `file://${file}`]);
	} finally {
		rmSync(folder, { recursive: true });
	}
}

// Refuses to overwrite, because a job that is still running may need what is stored.
function storeForJob(account: object) {
	try {
		awsWithInput(['ssm', 'put-parameter'], {
			Name: PARAMETER,
			Type: 'SecureString',
			Value: JSON.stringify(account),
		});
	} catch (error) {
		if (String((error as { stderr?: string }).stderr).includes('ParameterAlreadyExists')) {
			throw new Error(
				'Another account is being created, or an earlier run was interrupted. ' +
					'If nobody else is running this, clear it and try again:\n' +
					`aws ssm delete-parameter --region us-east-1 --name ${PARAMETER}`,
			);
		}
		throw error;
	}
}

function runJob() {
	const { services } = aws([
		'ecs',
		'describe-services',
		'--cluster',
		CLUSTER,
		'--services',
		API_SERVICE,
	]);
	const { tasks, failures } = awsWithInput(['ecs', 'run-task'], {
		cluster: CLUSTER,
		taskDefinition: JOB,
		launchType: 'FARGATE',
		networkConfiguration: services[0].networkConfiguration,
	});
	if (!tasks[0]) {
		throw new Error(`AWS did not start the job: ${failures[0]?.reason}`);
	}
	const { taskArn } = tasks[0];
	aws(['ecs', 'wait', 'tasks-stopped', '--cluster', CLUSTER, '--tasks', taskArn]);

	const { tasks: stopped } = aws([
		'ecs',
		'describe-tasks',
		'--cluster',
		CLUSTER,
		'--tasks',
		taskArn,
	]);
	const { exitCode } = stopped[0].containers[0];
	if (exitCode === undefined) {
		throw new Error(`The job did not start: ${stopped[0].stoppedReason}`);
	}
	return { exitCode, taskId: taskArn.split('/').pop() };
}

function readLogs(taskId: string) {
	const { events } = aws([
		'logs',
		'get-log-events',
		'--log-group-name',
		'/novagrapple/api',
		'--log-stream-name',
		`create-account/create-account/${taskId}`,
	]);
	return events.map((event: { message: string }) => event.message).join('\n');
}

try {
	// Checked first, so nobody types everything in only to find they are signed out.
	aws(['sts', 'get-caller-identity']);
	const account = await hashAccount(await askForAccount());
	console.log('Saving the account on AWS. This takes about a minute.');

	storeForJob(account);
	try {
		const { exitCode, taskId } = runJob();
		console.log(readLogs(taskId));
		process.exitCode = exitCode;
	} finally {
		aws(['ssm', 'delete-parameter', '--name', PARAMETER]);
	}
} catch (error) {
	process.exitCode = 1;
	console.error(describeFailure(error));
}
