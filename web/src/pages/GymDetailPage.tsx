import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { fetchGym, updateGym, type GymDetails } from '../api/gyms';
import { fetchAllProspects, type ListedProspect } from '../api/prospects';
import { Button, ButtonLink } from '../components/Button';
import { Card } from '../components/Card';
import { FollowUpDate } from '../components/FollowUpDate';
import { LoadError } from '../components/LoadError';
import { PageHeader } from '../components/PageHeader';
import { SortableHeader } from '../components/SortableHeader';
import { StageTag } from '../components/StageTag';
import type { Gym } from '../data/gyms';
import { instagramProfileUrl, instagramTaggedUrl, instagramUsername } from '../data/instagram';
import { useListSearch } from '../data/listView';
import { localDate } from '../data/prospects';
import { CONTACT_SORT_COLUMNS, sortRows } from '../data/sort';
import { useLoaded } from '../data/useLoaded';
import { useUrlSort } from '../data/useUrlParams';
import { GymForm } from './GymForm';
import type { NewProspectState } from './NewProspectPage';

function backToGyms(search: string) {
	const city = new URLSearchParams(search).get('city');
	return { to: `/gyms${search}`, label: city ? `Back to gyms in ${city}` : 'Back to gyms' };
}

function GymCard({ gym, onChanged }: { gym: Gym; onChanged: () => void }) {
	const [isEditing, setIsEditing] = useState(false);
	const username = instagramUsername(gym.handle);

	async function save(details: GymDetails) {
		await updateGym(gym.id, details);
		onChanged();
		setIsEditing(false);
	}

	if (isEditing) {
		return (
			<Card title="Edit gym">
				<GymForm
					initial={gym}
					submitLabel="Save"
					onSave={save}
					onClose={() => setIsEditing(false)}
				/>
			</Card>
		);
	}
	return (
		<Card title="Instagram">
			{username ? (
				<>
					<a
						className="link"
						href={instagramProfileUrl(username)}
						target="_blank"
						rel="noreferrer"
					>
						@{username}
					</a>
					<a
						className="link"
						href={instagramTaggedUrl(username)}
						target="_blank"
						rel="noreferrer"
					>
						Posts the gym is tagged in
					</a>
				</>
			) : (
				<p className="note">{gym.handle || 'No Instagram added yet.'}</p>
			)}
			<div className="actions">
				<Button onClick={() => setIsEditing(true)}>Edit gym</Button>
			</div>
		</Card>
	);
}

function ContactTable({ contacts }: { contacts: ListedProspect[] }) {
	const { sort, setSort } = useUrlSort(CONTACT_SORT_COLUMNS);
	const today = localDate();
	return (
		<div className="table-frame">
			<table>
				<thead>
					<tr>
						<SortableHeader label="Name" sortKey="name" sort={sort} onSort={setSort} />
						<SortableHeader
							label="Stage"
							sortKey="stage"
							sort={sort}
							onSort={setSort}
						/>
						<SortableHeader
							label="Next follow-up"
							sortKey="followUp"
							sort={sort}
							onSort={setSort}
						/>
					</tr>
				</thead>
				<tbody>
					{sortRows(contacts, CONTACT_SORT_COLUMNS, sort).map(
						({ id, name, handle, phone, email, stage, followUp }) => (
							<tr key={id}>
								<td className="who">
									<Link className="row-link" to={`/prospects/${id}`}>
										{name}
									</Link>
									<span>{handle || email || phone}</span>
								</td>
								<td>
									<StageTag stage={stage} />
								</td>
								<td>
									<FollowUpDate date={followUp} today={today} />
								</td>
							</tr>
						),
					)}
				</tbody>
			</table>
		</div>
	);
}

function GymDetail({ id }: { id: string }) {
	const listSearch = useListSearch();
	const { data, failed, reload } = useLoaded(async (signal) => {
		const gym = await fetchGym(id, signal);
		return { gym, contacts: gym ? await fetchAllProspects(signal, id) : [] };
	});

	if (failed) {
		return <LoadError message="Could not load this gym." onRetry={reload} />;
	}
	if (!data) {
		return <p className="status">Loading...</p>;
	}
	const { gym, contacts } = data;
	if (!gym) {
		return <PageHeader back={backToGyms(listSearch ?? '')} title="Gym not found" />;
	}

	const citySearch = gym.city ? `?${new URLSearchParams({ city: gym.city })}` : '';
	const username = instagramUsername(gym.handle);
	const isGymAContact =
		username !== null && contacts.some((c) => instagramUsername(c.handle) === username);
	const addPerson: NewProspectState = { gym, listSearch };
	const contactGym: NewProspectState = { gym, listSearch, isGymItself: true };

	return (
		<>
			<PageHeader
				back={backToGyms(listSearch ?? citySearch)}
				title={gym.name}
				details={gym.city}
				actions={
					<>
						{!isGymAContact && (
							<ButtonLink to="/prospects/new" state={contactGym}>
								Contact this gym
							</ButtonLink>
						)}
						<ButtonLink variant="primary" to="/prospects/new" state={addPerson}>
							Add person
						</ButtonLink>
					</>
				}
			/>
			<div className="record-grid">
				<GymCard gym={gym} onChanged={reload} />
				<section className="stack" aria-labelledby="contacts-heading">
					<h2 id="contacts-heading">
						Contacts <span className="count">{contacts.length}</span>
					</h2>
					{contacts.length ? (
						<ContactTable contacts={contacts} />
					) : (
						<p className="note">Nobody added yet.</p>
					)}
				</section>
			</div>
		</>
	);
}

export function GymDetailPage() {
	const { id } = useParams();
	return <GymDetail key={id} id={id!} />;
}
