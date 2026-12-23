import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gymCities, matchGym } from '../src/data/gyms.ts';

const gym = (id: string, name: string, city: string) => ({ id, name, city, handle: '' });

const gyms = [
	gym('1', 'Riverside', 'Austin'),
	gym('2', 'Riverside', 'Dallas'),
	gym('3', 'Lakeside', 'austin'),
];

test('a typed gym matches by name and city, ignoring case and spaces', () => {
	assert.deepEqual(matchGym(gyms, ' riverside ', 'DALLAS'), { status: 'existing', gym: gyms[1] });
	assert.deepEqual(matchGym(gyms, 'Riverside', 'Houston'), { status: 'new' });
	assert.deepEqual(matchGym(gyms, 'Unknown', 'Austin'), { status: 'new' });
});

test('without a city, only a name used once is matched', () => {
	assert.deepEqual(matchGym(gyms, 'Lakeside', ''), { status: 'existing', gym: gyms[2] });
	assert.deepEqual(matchGym(gyms, 'Riverside', ' '), { status: 'ambiguous' });
});

test('each city is listed once and gyms without one are skipped', () => {
	assert.deepEqual(gymCities([...gyms, gym('4', 'Nowhere', '')]), ['Austin', 'Dallas']);
});
