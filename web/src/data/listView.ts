import { useLocation } from 'react-router';

export type ListViewState = { listSearch: string };

/** Link state for leaving a list, so the next page can link back to the same view. */
export function useListViewState(): ListViewState {
	return { listSearch: useLocation().search };
}

/** The search, filters and sort of the list this page was opened from, if any. */
export function useListSearch(): string | undefined {
	const state: Partial<ListViewState> | null = useLocation().state;
	return state?.listSearch;
}

export function useBackToProspects() {
	return { to: `/prospects${useListSearch() ?? ''}`, label: 'Back to prospects' };
}
