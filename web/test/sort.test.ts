import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ListedProspect } from '../src/api/prospects.ts';
import {
	CONTACT_SORT_COLUMNS,
	gymSortColumns,
	nextSort,
	parseSort,
	PROSPECT_SORT_COLUMNS,
	sortRows,
	type ProspectSortKey,
	type SortDirection,
} from '../src/data/sort.ts';

const prospect = (id: string, details: Partial<ListedProspect> = {}): ListedProspect => ({
	id,
	name: 'Sam Sample',
	gym: '',
	gymId: null,
	city: '',
	handle: '',
	phone: '',
	email: '',
	stage: 'New',
	followUp: null,
	...details,
});

function sortedIds(prospects: ListedProspect[], key: ProspectSortKey, direction: SortDirection) {
	const sorted = sortRows(prospects, PROSPECT_SORT_COLUMNS, { key, direction });
	return sorted.map(({ id }) => id).join(' ');
}

test('names sort alphabetically, ignoring case', () => {
	const prospects = [
		prospect('c', { name: 'Cleo' }),
		prospect('b', { name: 'bruno' }),
		prospect('a', { name: 'Ana' }),
	];
	assert.equal(sortedIds(prospects, 'name', 'asc'), 'a b c');
	assert.equal(sortedIds(prospects, 'name', 'desc'), 'c b a');
});

test('stages sort in pipeline order', () => {
	const prospects = [
		prospect('lost', { stage: 'Lost' }),
		prospect('contacted', { stage: 'Contacted' }),
		prospect('won', { stage: 'Won' }),
		prospect('new', { stage: 'New' }),
		prospect('interested', { stage: 'Interested' }),
		prospect('replied', { stage: 'Replied' }),
	];
	const pipeline = ['new', 'contacted', 'replied', 'interested', 'won', 'lost'];
	assert.equal(sortedIds(prospects, 'stage', 'asc'), pipeline.join(' '));
	assert.equal(sortedIds(prospects, 'stage', 'desc'), pipeline.reverse().join(' '));
});

test('blank dates and cities stay last in both directions', () => {
	const prospects = [
		prospect('blank'),
		prospect('late', { followUp: '2027-01-05', city: 'Dallas' }),
		prospect('early', { followUp: '2026-12-31', city: 'Austin' }),
	];
	for (const key of ['followUp', 'city'] as const) {
		assert.equal(sortedIds(prospects, key, 'asc'), 'early late blank');
		assert.equal(sortedIds(prospects, key, 'desc'), 'late early blank');
	}
});

test('ties keep their original order in both directions', () => {
	const prospects = [
		prospect('first', { city: 'Austin' }),
		prospect('second', { city: 'austin' }),
		prospect('third', { city: 'Austin' }),
	];
	assert.equal(sortedIds(prospects, 'city', 'asc'), 'first second third');
	assert.equal(sortedIds(prospects, 'city', 'desc'), 'first second third');
});

test('gyms sort by number of contacts, counting a missing count as zero', () => {
	const gyms = ['ten', 'none', 'nine'].map((id) => ({ id, name: id, city: '', handle: '' }));
	const columns = gymSortColumns(
		new Map([
			['ten', 10],
			['nine', 9],
		]),
	);
	const sorted = (direction: SortDirection) =>
		sortRows(gyms, columns, { key: 'contacts', direction }).map(({ id }) => id);
	assert.deepEqual(sorted('asc'), ['none', 'nine', 'ten']);
	assert.deepEqual(sorted('desc'), ['ten', 'nine', 'none']);
});

test('sorting leaves the given rows alone, and no sort keeps their order', () => {
	const prospects = [prospect('b', { name: 'Bruno' }), prospect('a', { name: 'Ana' })];
	const original = [...prospects];
	sortedIds(prospects, 'name', 'asc');
	assert.deepEqual(prospects, original);
	assert.deepEqual(sortRows(prospects, PROSPECT_SORT_COLUMNS, null), original);
});

test('the sort is read from the URL, ignoring values it does not know', () => {
	const parse = (query: string) => parseSort(new URLSearchParams(query), PROSPECT_SORT_COLUMNS);
	assert.deepEqual(parse('sort=followUp&dir=desc'), { key: 'followUp', direction: 'desc' });
	assert.deepEqual(parse('sort=name'), { key: 'name', direction: 'asc' });
	assert.deepEqual(parse('sort=name&dir=sideways'), { key: 'name', direction: 'asc' });
	for (const query of ['', 'dir=desc', 'sort=', 'sort=email', 'sort=toString']) {
		assert.equal(parse(query), null);
	}
	assert.equal(parseSort(new URLSearchParams('sort=city'), CONTACT_SORT_COLUMNS), null);
});

test('clicking a header goes ascending, descending, then back to the default', () => {
	const ascending = nextSort<ProspectSortKey>(null, 'name');
	assert.deepEqual(ascending, { key: 'name', direction: 'asc' });
	const descending = nextSort(ascending, 'name');
	assert.deepEqual(descending, { key: 'name', direction: 'desc' });
	assert.equal(nextSort(descending, 'name'), null);
	assert.deepEqual(nextSort(descending, 'city'), { key: 'city', direction: 'asc' });
});
