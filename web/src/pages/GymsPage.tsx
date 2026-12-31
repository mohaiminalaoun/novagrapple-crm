import { useState } from 'react';
import { Link } from 'react-router';
import { createGym, fetchAllGyms, type GymDetails } from '../api/gyms';
import { fetchAllProspects } from '../api/prospects';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { Field } from '../components/Field';
import { LoadError } from '../components/LoadError';
import { PageHeader } from '../components/PageHeader';
import { SortableHeader } from '../components/SortableHeader';
import { gymCities, isSameCity, type Gym } from '../data/gyms';
import { useListViewState } from '../data/listView';
import { gymSortColumns, sortRows } from '../data/sort';
import { useLoaded } from '../data/useLoaded';
import { useUrlParams, useUrlSort } from '../data/useUrlParams';
import { GymForm } from './GymForm';

async function loadGyms(signal: AbortSignal) {
	const [gyms, prospects] = await Promise.all([fetchAllGyms(signal), fetchAllProspects(signal)]);
	const contactCounts = new Map<string, number>();
	for (const { gymId } of prospects) {
		if (gymId) {
			contactCounts.set(gymId, (contactCounts.get(gymId) ?? 0) + 1);
		}
	}
	return { gyms, contactCounts };
}

function AddGymCard({
	city,
	onAdded,
	onClose,
}: {
	city: string;
	onAdded: () => void;
	onClose: () => void;
}) {
	const [lastAdded, setLastAdded] = useState<Gym>();
	const listView = useListViewState();

	async function save(details: GymDetails) {
		setLastAdded(await createGym(details));
		onAdded();
	}

	return (
		<Card title="Add a gym">
			{lastAdded && (
				<p className="note" role="status">
					Added{' '}
					<Link className="link" to={`/gyms/${lastAdded.id}`} state={listView}>
						{lastAdded.name}
					</Link>
					.
				</p>
			)}
			<GymForm
				// A new form after each save, keeping the city, so gyms can be added in a row.
				key={lastAdded?.id}
				initial={{ name: '', city: lastAdded?.city ?? city, handle: '' }}
				submitLabel="Add gym"
				onSave={save}
				onClose={onClose}
			/>
		</Card>
	);
}

function GymTable({ gyms, contactCounts }: { gyms: Gym[]; contactCounts: Map<string, number> }) {
	const columns = gymSortColumns(contactCounts);
	const { sort, setSort } = useUrlSort(columns);
	const listView = useListViewState();
	return (
		<div className="table-frame">
			<table>
				<thead>
					<tr>
						<SortableHeader label="Gym" sortKey="name" sort={sort} onSort={setSort} />
						<SortableHeader label="City" sortKey="city" sort={sort} onSort={setSort} />
						<SortableHeader
							label="Contacts"
							sortKey="contacts"
							sort={sort}
							onSort={setSort}
						/>
					</tr>
				</thead>
				<tbody>
					{sortRows(gyms, columns, sort).map(({ id, name, city, handle }) => (
						<tr key={id}>
							<td className="who">
								<Link className="row-link" to={`/gyms/${id}`} state={listView}>
									{name}
								</Link>
								<span>{handle}</span>
							</td>
							<td>{city}</td>
							<td>{contactCounts.get(id) ?? 'None yet'}</td>
						</tr>
					))}
				</tbody>
			</table>
		</div>
	);
}

export function GymsPage() {
	const { data, failed, reload } = useLoaded(loadGyms);
	const { params, updateParams } = useUrlParams();
	const [isAdding, setIsAdding] = useState(false);

	if (failed) {
		return <LoadError message="Could not load gyms." onRetry={reload} />;
	}
	if (!data) {
		return <p className="status">Loading...</p>;
	}

	const { gyms, contactCounts } = data;
	const cities = gymCities(gyms);
	const city = cities.find((option) => isSameCity(option, params.get('city') ?? '')) ?? '';
	const visible = gyms.filter((gym) => !city || isSameCity(gym.city, city));

	return (
		<>
			<PageHeader
				title="Gyms"
				actions={
					!isAdding && (
						<Button variant="primary" onClick={() => setIsAdding(true)}>
							Add gym
						</Button>
					)
				}
			/>
			<div className="stack">
				{isAdding && (
					<AddGymCard city={city} onAdded={reload} onClose={() => setIsAdding(false)} />
				)}
				<Field label="Filter by city">
					<select value={city} onChange={(e) => updateParams({ city: e.target.value })}>
						<option value="">All cities</option>
						{cities.map((option) => (
							<option key={option} value={option}>
								{option}
							</option>
						))}
					</select>
				</Field>
				{visible.length ? (
					<GymTable gyms={visible} contactCounts={contactCounts} />
				) : (
					<p className="note">No gyms yet.</p>
				)}
			</div>
		</>
	);
}
