import assert from 'node:assert/strict';
import { test } from 'node:test';
import { detailChanges, findDetailsError } from '../src/data/prospectDetails.ts';

const saved = {
	name: 'Alex Sample',
	handle: '@example_alex',
	phone: '',
	email: '',
	gym: 'Riverside',
	gymId: 'g1',
	city: 'Austin',
};
const gym = (id: string, city = 'Austin') => ({ id, name: 'Any', city, handle: '' });

test('only changed details are sent, after trimming', () => {
	const match = { status: 'existing', gym: gym('g1') } as const;

	assert.deepEqual(detailChanges(saved, { ...saved, name: ' Alex Sample ' }, match), {});
	assert.deepEqual(detailChanges(saved, { ...saved, handle: '', phone: ' 555 ' }, match), {
		handle: '',
		phone: '555',
	});
});

test('a gym is picked, typed or cleared', () => {
	const other = { status: 'existing', gym: gym('g2', 'Dallas') } as const;
	const typed = { ...saved, gym: 'Lakeside' };

	assert.deepEqual(detailChanges(saved, { ...typed, city: '' }, other), {
		gymId: 'g2',
		city: 'Dallas',
	});
	assert.deepEqual(detailChanges(saved, typed, { status: 'new' }), {
		gym: 'Lakeside',
		city: 'Austin',
	});
	assert.deepEqual(detailChanges(saved, { ...saved, gym: '' }), { gymId: null });
});

test('an untouched gym is kept when the gym list has not loaded', () => {
	assert.deepEqual(detailChanges(saved, saved), {});
	assert.deepEqual(detailChanges(saved, { ...saved, city: 'Dallas' }), { city: 'Dallas' });
});

test('a name, a contact and a clear gym are required', () => {
	assert.equal(findDetailsError(saved), '');
	assert.match(findDetailsError({ ...saved, name: '' }), /name/);
	assert.match(findDetailsError({ ...saved, handle: '' }), /handle, phone number or email/);
	assert.match(findDetailsError(saved, { status: 'ambiguous' }), /city/);
});
