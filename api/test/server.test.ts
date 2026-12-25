import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { Agent, get, type IncomingMessage } from 'node:http';
import { createServer, type AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';

const LOAD_BALANCER_IDLE_TIMEOUT_SECONDS = 60;

const agent = new Agent({ keepAlive: true });
let api: ChildProcess;
let port: number;

async function findFreePort() {
	const server = createServer().listen(0, '127.0.0.1');
	await once(server, 'listening');
	const { port: freePort } = server.address() as AddressInfo;
	server.close();
	await once(server, 'close');
	return freePort;
}

async function waitUntilListening() {
	for await (const output of api.stdout!) {
		if (String(output).includes('API listening')) {
			return;
		}
	}
	throw new Error('The API stopped before it started listening');
}

before(async () => {
	port = await findFreePort();
	api = spawn(process.execPath, ['src/server.ts'], {
		env: {
			...process.env,
			HOST: '127.0.0.1',
			PORT: String(port),
			// Nothing listens here: these tests do not need a database.
			DATABASE_URL: 'postgresql://nobody@127.0.0.1:1/none',
		},
		stdio: ['ignore', 'pipe', 'ignore'],
	});
	await waitUntilListening();
});

after(() => {
	agent.destroy();
	api?.kill('SIGKILL');
});

async function openIdleConnection() {
	const request = get({ port, host: '127.0.0.1', path: '/health/live', agent });
	const [response] = (await once(request, 'response')) as [IncomingMessage];
	response.resume();
	await once(response, 'end');
	return response;
}

test('idle connections outlast the load balancer and do not delay shutdown', async () => {
	const response = await openIdleConnection();
	assert.equal(response.statusCode, 200);

	const idleSeconds = Number(String(response.headers['keep-alive']).match(/timeout=(\d+)/)?.[1]);
	assert.ok(idleSeconds > LOAD_BALANCER_IDLE_TIMEOUT_SECONDS);

	const stoppedAt = Date.now();
	api.kill('SIGTERM');
	const [exitCode] = await once(api, 'exit');
	assert.equal(exitCode, 0);
	assert.ok(Date.now() - stoppedAt < 5_000);
});
