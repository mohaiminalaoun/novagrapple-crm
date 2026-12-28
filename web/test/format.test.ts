import assert from 'node:assert/strict';
import { test } from 'node:test';
import { followUpLabel, followUpStatus, initials } from '../src/data/format.ts';

test('a late follow-up says how many days late it is', () => {
	assert.equal(followUpLabel('2026-12-22', '2026-12-23'), '1 day late');
	assert.equal(followUpLabel('2026-12-20', '2026-12-23'), '3 days late');
	assert.equal(followUpLabel('2026-12-30', '2027-01-02'), '3 days late');
});

test('days late are whole numbers across a clock change', () => {
	assert.equal(followUpLabel('2026-03-07', '2026-03-09'), '2 days late');
});

test('a follow-up due today or later shows the day', () => {
	assert.equal(followUpLabel('2026-12-23', '2026-12-23'), 'Today');
	assert.equal(followUpLabel('2026-12-28', '2026-12-23'), 'Mon, Dec 28');
});

test('follow-up status compares calendar dates', () => {
	assert.equal(followUpStatus('2026-12-22', '2026-12-23'), 'late');
	assert.equal(followUpStatus('2026-12-23', '2026-12-23'), 'today');
	assert.equal(followUpStatus('2026-12-24', '2026-12-23'), 'later');
});

test('initials use the first and last name', () => {
	assert.equal(initials('Sam Rivera'), 'SR');
	assert.equal(initials('Sam de la Cruz'), 'SC');
	assert.equal(initials('  sam '), 'S');
});
