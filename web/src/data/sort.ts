import type { ListedProspect } from '../api/prospects';
import type { Gym } from './gyms';
import { STAGES } from './prospects.ts';

export type SortDirection = 'asc' | 'desc';

export type Sort<Key extends string> = { key: Key; direction: SortDirection };

type SortValue = string | number | null;

/** For each sortable column, the value its rows are compared by. */
export type SortColumns<Row, Key extends string> = Record<Key, (row: Row) => SortValue>;

export type ProspectSortKey = 'name' | 'stage' | 'city' | 'followUp';

export const PROSPECT_SORT_COLUMNS: SortColumns<ListedProspect, ProspectSortKey> = {
	name: (prospect) => prospect.name,
	stage: (prospect) => STAGES.indexOf(prospect.stage),
	city: (prospect) => prospect.city,
	followUp: (prospect) => prospect.followUp,
};

/** A gym's contacts table has no city column. */
export const CONTACT_SORT_COLUMNS = {
	name: PROSPECT_SORT_COLUMNS.name,
	stage: PROSPECT_SORT_COLUMNS.stage,
	followUp: PROSPECT_SORT_COLUMNS.followUp,
};

export type GymSortKey = 'name' | 'city' | 'contacts';

export function gymSortColumns(contactCounts: Map<string, number>): SortColumns<Gym, GymSortKey> {
	return {
		name: (gym) => gym.name,
		city: (gym) => gym.city,
		contacts: (gym) => contactCounts.get(gym.id) ?? 0,
	};
}

const textOrder = new Intl.Collator(undefined, { sensitivity: 'accent' });

function compareValues(a: string | number, b: string | number) {
	if (typeof a === 'number' && typeof b === 'number') {
		return a - b;
	}
	return textOrder.compare(String(a), String(b));
}

function isBlank(value: SortValue): value is null | '' {
	return value === null || value === '';
}

/** Returns a sorted copy. Blank values stay last in both directions, and ties keep their order. */
export function sortRows<Row, Key extends string>(
	rows: Row[],
	columns: SortColumns<Row, Key>,
	sort: Sort<Key> | null,
) {
	if (!sort) {
		return [...rows];
	}
	const valueOf = columns[sort.key];
	const sign = sort.direction === 'asc' ? 1 : -1;
	return [...rows].sort((rowA, rowB) => {
		const a = valueOf(rowA);
		const b = valueOf(rowB);
		if (isBlank(a) || isBlank(b)) {
			return Number(isBlank(a)) - Number(isBlank(b));
		}
		return sign * compareValues(a, b);
	});
}

/** Reads the sort from the URL. An unknown column means no sort. */
export function parseSort<Key extends string>(
	params: URLSearchParams,
	columns: Record<Key, unknown>,
): Sort<Key> | null {
	const key = params.get('sort');
	if (key === null || !Object.hasOwn(columns, key)) {
		return null;
	}
	return { key: key as Key, direction: params.get('dir') === 'desc' ? 'desc' : 'asc' };
}

/** The sort after a header is clicked: ascending, then descending, then the default order. */
export function nextSort<Key extends string>(
	current: Sort<Key> | null,
	clicked: Key,
): Sort<Key> | null {
	if (current?.key !== clicked) {
		return { key: clicked, direction: 'asc' };
	}
	return current.direction === 'asc' ? { key: clicked, direction: 'desc' } : null;
}
