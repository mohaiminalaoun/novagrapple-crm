export class BusyError extends Error {
	constructor() {
		super('Too many tasks are already waiting');
		this.name = 'BusyError';
	}
}

type Limits = { maxRunning: number; maxWaiting: number };

export function createConcurrencyLimit({ maxRunning, maxWaiting }: Limits) {
	let running = 0;
	const waiting: (() => void)[] = [];

	async function takeSlot() {
		if (running < maxRunning) {
			running += 1;
			return;
		}
		if (waiting.length >= maxWaiting) {
			throw new BusyError();
		}
		await new Promise<void>((resolve) => waiting.push(resolve));
	}

	function releaseSlot() {
		const startNext = waiting.shift();
		if (startNext) {
			// The slot passes straight to the next task, so the running count stays the same.
			startNext();
		} else {
			running -= 1;
		}
	}

	return async function run<Result>(task: () => Promise<Result>) {
		await takeSlot();
		try {
			return await task();
		} finally {
			releaseSlot();
		}
	};
}
