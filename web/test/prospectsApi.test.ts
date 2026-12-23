import assert from 'node:assert/strict';
import { afterEach, mock, test } from 'node:test';
import { fetchAllProspects, SessionExpiredError } from '../src/api/prospects.ts';

const apiProspect = {
	id: '1',
	name: 'Alex Sample',
	gym: null,
	city: null,
	handle: '@example_alex',
	phone: null,
	email: null,
	stage: 'contacted',
	followUpOn: '2026-01-31',
};

afterEach(() => mock.restoreAll());

test('every page is fetched by following the cursor', async () => {
	const requested: string[] = [];
	mock.method(globalThis, 'fetch', async (url: string) => {
		requested.push(url);
		const isFirst = requested.length === 1;
		return Response.json({
			prospects: [{ ...apiProspect, id: String(requested.length) }],
			nextCursor: isFirst ? 'next' : null,
		});
	});

	const prospects = await fetchAllProspects();

	assert.deepEqual(requested, [
		'/api/prospects?limit=100',
		'/api/prospects?limit=100&cursor=next',
	]);
	assert.deepEqual(
		prospects.map(({ id }) => id),
		['1', '2'],
	);
	assert.deepEqual(prospects[0], {
		id: '1',
		name: 'Alex Sample',
		gym: '',
		city: '',
		handle: '@example_alex',
		phone: '',
		email: '',
		stage: 'Contacted',
		followUp: '2026-01-31',
	});
});

test('an expired session and a server error are told apart', async () => {
	const fetchMock = mock.method(
		globalThis,
		'fetch',
		async () => new Response(null, { status: 401 }),
	);
	await assert.rejects(fetchAllProspects(), SessionExpiredError);

	fetchMock.mock.mockImplementation(async () => new Response(null, { status: 500 }));
	await assert.rejects(fetchAllProspects(), /status 500/);
});
