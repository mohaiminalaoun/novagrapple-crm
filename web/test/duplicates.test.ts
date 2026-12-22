import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findDuplicates } from '../src/data/duplicates.ts';

const existing = [
	{
		name: 'Alex Sample',
		handle: '@example_alex',
		phone: '(555) 010-0001',
		email: 'alex@example.com',
	},
];
const blank = { name: 'New Person', handle: '', phone: '', email: '' };

test('matches a handle written as @name, bare name or profile URL', () => {
	for (const handle of [
		'@Example_Alex',
		'example_alex',
		'https://www.instagram.com/example_alex/?hl=en',
	]) {
		assert.ok(findDuplicates({ ...blank, handle }, existing).exact, handle);
	}
});

test('matches phone and email despite formatting', () => {
	assert.ok(findDuplicates({ ...blank, phone: '+1 555.010.0001' }, existing).exact);
	assert.ok(findDuplicates({ ...blank, email: ' ALEX@Example.com ' }, existing).exact);
});

test('a matching name alone warns but is not an exact duplicate', () => {
	const result = findDuplicates({ ...blank, name: 'alex  sample' }, existing);
	assert.equal(result.exact, undefined);
	assert.ok(result.sameName);
});

test('empty contact fields never match each other', () => {
	const noContact = [{ ...blank, name: 'Someone Else' }];
	assert.deepEqual(findDuplicates(blank, noContact), {
		exact: undefined,
		sameName: undefined,
	});
});
