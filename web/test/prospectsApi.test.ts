import assert from 'node:assert/strict';
import { afterEach, mock, test } from 'node:test';
import {
	createProspect,
	SaveProspectError,
	fetchAllProspects,
	SessionExpiredError,
	updateProspect,
} from '../src/api/prospects.ts';

const apiProspect = {
	id: '1',
	name: 'Alex Sample',
	gym: null,
	gymId: null,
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
		gymId: null,
		city: '',
		handle: '@example_alex',
		phone: '',
		email: '',
		stage: 'Contacted',
		followUp: '2026-01-31',
	});
});

test('prospects can be limited to one gym', async () => {
	const fetchMock = mock.method(globalThis, 'fetch', async () =>
		Response.json({ prospects: [{ ...apiProspect, gymId: 'g1' }], nextCursor: null }),
	);

	const [prospect] = await fetchAllProspects(undefined, 'g1');

	assert.equal(prospect!.gymId, 'g1');
	const [url] = fetchMock.mock.calls[0].arguments as unknown as [string];
	assert.equal(url, '/api/prospects?limit=100&gymId=g1');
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

const newProspect = {
	name: 'Alex Sample',
	gym: '',
	city: '',
	handle: '@example_alex',
	phone: '',
	email: '',
	stage: 'Contacted',
} as const;

test('a new prospect is posted to the API with a lowercase stage', async () => {
	const fetchMock = mock.method(globalThis, 'fetch', async () =>
		Response.json({ prospect: apiProspect }, { status: 201 }),
	);

	assert.equal(await createProspect(newProspect), '1');

	const [url, options] = fetchMock.mock.calls[0].arguments as unknown as [string, RequestInit];
	assert.equal(url, '/api/prospects');
	assert.equal(options.method, 'POST');
	assert.deepEqual(JSON.parse(options.body as string), { ...newProspect, stage: 'contacted' });
});

test('a first message and follow-up date are posted with the prospect', async () => {
	const fetchMock = mock.method(globalThis, 'fetch', async () =>
		Response.json({ prospect: apiProspect }, { status: 201 }),
	);
	const outreach = { channel: 'email', direction: 'sent', message: 'Hello', note: '' } as const;

	await createProspect({ ...newProspect, followUpOn: '2026-01-31', outreach });

	const [, options] = fetchMock.mock.calls[0].arguments as unknown as [string, RequestInit];
	const body = JSON.parse(options.body as string);
	assert.equal(body.followUpOn, '2026-01-31');
	assert.deepEqual(body.outreach, outreach);
});

test('a rejected message and rejected contact details are told apart', async () => {
	const fetchMock = mock.method(globalThis, 'fetch', async () =>
		Response.json({ error: 'Invalid outreach entry' }, { status: 400 }),
	);
	await assert.rejects(createProspect(newProspect), /Check the date of the message/);

	fetchMock.mock.mockImplementation(async () =>
		Response.json({ error: 'A name is required' }, { status: 400 }),
	);
	await assert.rejects(createProspect(newProspect), /Enter a name/);
});

test('a duplicate names the matching field', async () => {
	mock.method(globalThis, 'fetch', async () =>
		Response.json({ field: 'handle' }, { status: 409 }),
	);

	await assert.rejects(createProspect(newProspect), (error) => {
		assert(error instanceof SaveProspectError);
		assert.match(error.message, /this handle already exists/);
		return true;
	});
});

test('an update sends only the changed fields, and null clears the follow-up', async () => {
	const fetchMock = mock.method(globalThis, 'fetch', async () =>
		Response.json({ prospect: apiProspect }),
	);

	await updateProspect('1', { stage: 'Lost' });
	await updateProspect('1', { followUp: null });
	await updateProspect('1', { phone: '', gymId: null });

	const sent = fetchMock.mock.calls.map((call) => {
		const [url, options] = call.arguments as unknown as [string, RequestInit];
		return [url, options.method, JSON.parse(options.body as string)];
	});
	assert.deepEqual(sent, [
		['/api/prospects/1', 'PATCH', { stage: 'lost' }],
		['/api/prospects/1', 'PATCH', { followUpOn: null }],
		['/api/prospects/1', 'PATCH', { phone: '', gymId: null }],
	]);
});

test('an update that duplicates another prospect names the matching field', async () => {
	mock.method(globalThis, 'fetch', async () =>
		Response.json({ field: 'phone' }, { status: 409 }),
	);

	await assert.rejects(updateProspect('1', { phone: '1' }), /this phone already exists/);
});
