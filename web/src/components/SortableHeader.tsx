import { nextSort, type Sort } from '../data/sort';

type SortableHeaderProps<Key extends string> = {
	label: string;
	sortKey: Key;
	sort: Sort<Key> | null;
	onSort: (sort: Sort<Key> | null) => void;
	className?: string;
};

const ARIA_SORT = { asc: 'ascending', desc: 'descending' } as const;

export function SortableHeader<Key extends string>({
	label,
	sortKey,
	sort,
	onSort,
	className = '',
}: SortableHeaderProps<Key>) {
	const isSorted = sort?.key === sortKey;
	return (
		<th
			scope="col"
			className={`sortable ${className}`.trim()}
			aria-sort={isSorted ? ARIA_SORT[sort.direction] : undefined}
		>
			<button type="button" onClick={() => onSort(nextSort(sort, sortKey))}>
				{label}
				<svg viewBox="0 0 8 12" aria-hidden="true">
					<path className="up" d="M1 4.5 4 1.5l3 3" />
					<path className="down" d="m1 7.5 3 3 3-3" />
				</svg>
			</button>
		</th>
	);
}
