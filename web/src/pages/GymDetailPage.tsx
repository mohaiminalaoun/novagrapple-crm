import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { fetchGym, updateGym, type GymDetails } from '../api/gyms';
import { fetchAllProspects, type ListedProspect } from '../api/prospects';
import { Button, ButtonLink } from '../components/Button';
import { Card } from '../components/Card';
import { FollowUpDate } from '../components/FollowUpDate';
import { LoadError } from '../components/LoadError';
import { PageHeader } from '../components/PageHeader';
import { StageTag } from '../components/StageTag';
import type { Gym } from '../data/gyms';
import { instagramProfileUrl, instagramTaggedUrl, instagramUsername } from '../data/instagram';
import { localDate } from '../data/prospects';
import { useLoaded } from '../data/useLoaded';
import { GymForm } from './GymForm';
import type { NewProspectState } from './NewProspectPage';

const back = { to: '/gyms', label: 'Back to gyms' };

const backToCity = (city: string) => ({
	to: `/gyms?${new URLSearchParams({ city })}`,
	label: `Back to gyms in ${city}`,
});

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
	const today = localDate();
	return (
		<div className="table-frame">
			<table>
				<thead>
					<tr>
						<th scope="col">Name</th>
						<th scope="col">Stage</th>
						<th scope="col">Next follow-up</th>
					</tr>
				</thead>
				<tbody>
					{contacts.map(({ id, name, handle, phone, email, stage, followUp }) => (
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
					))}
				</tbody>
			</table>
		</div>
	);
}

function GymDetail({ id }: { id: string }) {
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
		return <PageHeader back={back} title="Gym not found" />;
	}

	const username = instagramUsername(gym.handle);
	const isGymAContact =
		username !== null && contacts.some((c) => instagramUsername(c.handle) === username);
	const addPerson: NewProspectState = { gym };
	const contactGym: NewProspectState = { gym, isGymItself: true };

	return (
		<>
			<PageHeader
				back={gym.city ? backToCity(gym.city) : back}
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
