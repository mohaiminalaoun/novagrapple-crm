import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setImmediate as settle } from 'node:timers/promises';
import { BusyError, createConcurrencyLimit } from '../src/modules/shared/concurrencyLimit.ts';

function createManualTasks() {
	const started: number[] = [];
	const finish: (() => void)[] = [];

	function task(id: number) {
		return () => {
			started.push(id);
			return new Promise<number>((resolve) => {
				finish[id] = () => resolve(id);
			});
		};
	}

	return { started, finish, task };
}

test('extra tasks wait, start in order, and the overflow is rejected', async () => {
	const run = createConcurrencyLimit({ maxRunning: 2, maxWaiting: 2 });
	const { started, finish, task } = createManualTasks();

	const accepted = [0, 1, 2, 3].map((id) => run(task(id)));
	await assert.rejects(run(task(4)), BusyError);
	assert.deepEqual(started, [0, 1]);

	finish[1]!();
	await settle();
	assert.deepEqual(started, [0, 1, 2]);

	finish[0]!();
	await settle();
	assert.deepEqual(started, [0, 1, 2, 3]);

	finish[2]!();
	finish[3]!();
	assert.deepEqual(await Promise.all(accepted), [0, 1, 2, 3]);
});

test('a failed task gives its slot back', async () => {
	const run = createConcurrencyLimit({ maxRunning: 1, maxWaiting: 0 });

	await assert.rejects(
		run(async () => {
			throw new Error('hash failed');
		}),
		/hash failed/,
	);
	assert.equal(await run(async () => 'ok'), 'ok');
});
