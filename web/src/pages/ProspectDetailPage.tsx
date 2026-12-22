import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router';
import { followUpLabel } from '../data/format';
import { localDate } from '../data/prospects';
import { addNote, setFollowUp, useProspects } from '../data/store';

const timestamp = new Intl.DateTimeFormat('en-US', {
	dateStyle: 'medium',
	timeStyle: 'short',
});

export function ProspectDetailPage() {
	const { id } = useParams();
	const prospect = useProspects().find((p) => p.id === id);
	const [draft, setDraft] = useState('');
	const today = localDate();

	const back = (
		<Link className="back" to="/prospects">
			← Prospects
		</Link>
	);

	if (!prospect) {
		return (
			<>
				{back}
				<h1>Prospect not found</h1>
			</>
		);
	}

	const { name, gym, city, handle, phone, email, stage, followUp, notes } = prospect;

	function submitNote(event: FormEvent) {
		event.preventDefault();
		if (!draft.trim()) {
			return;
		}
		addNote(prospect!.id, draft.trim());
		setDraft('');
	}

	return (
		<>
			{back}
			<h1>{name}</h1>
			<p className="note">
				{[gym, city, handle, phone, email].filter(Boolean).join(' · ')} ·{' '}
				<span className="stage">{stage}</span>
			</p>

			<section className="card" aria-labelledby="follow-up-heading">
				<h2 id="follow-up-heading">Next follow-up</h2>
				<p className={followUp && followUp <= today ? 'due' : 'empty'}>
					{followUp ? followUpLabel(followUp, today) : 'None scheduled.'}
				</p>
				<input
					type="date"
					aria-label="Follow-up date"
					min={today}
					value={followUp ?? ''}
					onChange={(e) => setFollowUp(prospect.id, e.target.value || null)}
				/>
				<div className="chips">
					<button type="button" onClick={() => setFollowUp(prospect.id, localDate(1))}>
						Tomorrow
					</button>
					<button type="button" onClick={() => setFollowUp(prospect.id, localDate(3))}>
						In 3 days
					</button>
					<button type="button" onClick={() => setFollowUp(prospect.id, localDate(7))}>
						In 1 week
					</button>
					{followUp && (
						<button type="button" onClick={() => setFollowUp(prospect.id, null)}>
							Clear
						</button>
					)}
				</div>
			</section>

			<section className="card" aria-labelledby="notes-heading">
				<h2 id="notes-heading">Notes</h2>
				<form onSubmit={submitNote}>
					<textarea
						aria-label="New note"
						placeholder="What happened? What's the next step?"
						rows={3}
						maxLength={2000}
						value={draft}
						onChange={(e) => setDraft(e.target.value)}
					/>
					<div className="chips">
						<button type="submit" disabled={!draft.trim()}>
							Add note
						</button>
					</div>
				</form>
				{notes.length ? (
					<ul>
						{notes.map((n) => (
							<li className="entry" key={n.id}>
								<p>{n.text}</p>
								<time dateTime={n.createdAt}>
									{timestamp.format(new Date(n.createdAt))}
								</time>
							</li>
						))}
					</ul>
				) : (
					<p className="empty">No notes yet.</p>
				)}
			</section>
		</>
	);
}
