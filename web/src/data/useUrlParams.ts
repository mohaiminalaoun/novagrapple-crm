import { useLocation, useSearchParams } from 'react-router';
import { parseSort, type Sort } from './sort';

export function useUrlParams() {
	const [params, setParams] = useSearchParams();
	const { state } = useLocation();

	/** Changes only the given settings. An empty value removes one. */
	function updateParams(changes: Record<string, string>) {
		setParams(
			(current) => {
				const next = new URLSearchParams(current);
				for (const [key, value] of Object.entries(changes)) {
					if (value) {
						next.set(key, value);
					} else {
						next.delete(key);
					}
				}
				return next;
			},
			// Without the state, the page would forget which list view it was opened from.
			{ replace: true, state },
		);
	}

	return { params, updateParams };
}

export function useUrlSort<Key extends string>(columns: Record<Key, unknown>) {
	const { params, updateParams } = useUrlParams();

	function setSort(next: Sort<Key> | null) {
		updateParams({ sort: next?.key ?? '', dir: next?.direction === 'desc' ? 'desc' : '' });
	}

	return { sort: parseSort(params, columns), setSort };
}
