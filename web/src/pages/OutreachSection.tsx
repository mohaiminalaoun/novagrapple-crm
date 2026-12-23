import { useEffect, useState, type SubmitEvent } from 'react';
import { useNavigate } from 'react-router';
import {
	addOutreach,
	CHANNELS,
	fetchOutreach,
	type Channel,
	type Direction,
	type OutreachEntry,
	type OutreachPage,
} from '../api/outreach';
import { SessionExpiredError } from '../api/prospects';

const entryTime = new Intl.DateTimeFormat('en-US', {
	dateStyle: 'medium',
	timeStyle: 'short',
});

function useOutreach(prospectId: string) {
	const navigate = useNavigate();
	const [page, setPage] = useState<OutreachPage>();
	const [failed, setFailed] = useState(false);
	const [loadingOlder, setLoadingOlder] = useState(false);
	const [version, setVersion] = useState(0);

	function handleError(error: unknown) {
		if (error instanceof SessionExpiredError) {
			navigate('/login', { replace: true });
			return;
		}
		setFailed(true);
	}

	useEffect(() => {
		const controller = new AbortController();
		setFailed(false);
		fetchOutreach(prospectId, null, controller.signal)
			.then(setPage)
			.catch((error) => {
				if (!controller.signal.aborted) {
					handleError(error);
				}
			});
		return () => controller.abort();
	}, [prospectId, version]);

	async function loadOlder() {
		setFailed(false);
		setLoadingOlder(true);
		try {
			const older = await fetchOutreach(prospectId, page!.nextCursor);
			setPage({
				entries: [...page!.entries, ...older.entries],
				nextCursor: older.nextCursor,
			});
		} catch (error) {
			handleError(error);
		}
		setLoadingOlder(false);
	}

	// Reloading from the top puts a backdated entry in its right place.
	const reload = () => setVersion((current) => current + 1);

	return { page, failed, loadingOlder, loadOlder, reload };
}

function OutreachForm({ prospectId, onAdded }: { prospectId: string; onAdded: () => void }) {
	const navigate = useNavigate();
	const [channel, setChannel] = useState<Channel>('instagram');
	const [direction, setDirection] = useState<Direction>('sent');
	const [when, setWhen] = useState('');
	const [message, setMessage] = useState('');
	const [note, setNote] = useState('');
	const [error, setError] = useState('');
	const [saving, setSaving] = useState(false);

	async function submit(event: SubmitEvent<HTMLFormElement>) {
		event.preventDefault();
		setError('');
		setSaving(true);
		try {
			await addOutreach(prospectId, {
				channel,
				direction,
				// The input gives local time; the API expects UTC.
				occurredAt: when ? new Date(when).toISOString() : undefined,
				message,
				note,
			});
			setWhen('');
			setMessage('');
			setNote('');
			onAdded();
		} catch (caught) {
			if (caught instanceof SessionExpiredError) {
				navigate('/login', { replace: true });
				return;
			}
			setError('Could not save. Check the date is not in the future and try again.');
		}
		setSaving(false);
	}

	return (
		<form onSubmit={submit}>
			<label>
				Direction
				<select
					value={direction}
					onChange={(e) => setDirection(e.target.value as Direction)}
				>
					<option value="sent">Sent by you</option>
					<option value="received">Received from them</option>
				</select>
			</label>
			<label>
				Channel
				<select value={channel} onChange={(e) => setChannel(e.target.value as Channel)}>
					{Object.entries(CHANNELS).map(([value, label]) => (
						<option key={value} value={value}>
							{label}
						</option>
					))}
				</select>
			</label>
			<label>
				When (leave blank for now)
				<input
					type="datetime-local"
					value={when}
					onChange={(e) => setWhen(e.target.value)}
				/>
			</label>
			<label>
				Message
				<textarea
					placeholder="Hi Jordan, are you taking new students?"
					rows={3}
					maxLength={5000}
					value={message}
					onChange={(e) => setMessage(e.target.value)}
				/>
			</label>
			<label>
				Note
				<textarea
					placeholder="Seemed interested, try again after New Year"
					rows={2}
					maxLength={2000}
					value={note}
					onChange={(e) => setNote(e.target.value)}
				/>
			</label>
			{error && (
				<p className="due" role="alert">
					{error}
				</p>
			)}
			<button className="primary" type="submit" disabled={saving}>
				{saving ? 'Saving...' : 'Log it'}
			</button>
		</form>
	);
}

function Entry({ entry }: { entry: OutreachEntry }) {
	const { direction, channel, occurredAt, message, note } = entry;
	return (
		<li className="entry">
			<p>
				<strong>{direction === 'sent' ? 'Sent' : 'Received'}</strong> · {CHANNELS[channel]}
			</p>
			{message && <p>{message}</p>}
			{note && <p className="note">Note: {note}</p>}
			<time dateTime={occurredAt}>{entryTime.format(new Date(occurredAt))}</time>
		</li>
	);
}

export function OutreachSection({ prospectId }: { prospectId: string }) {
	const { page, failed, loadingOlder, loadOlder, reload } = useOutreach(prospectId);

	return (
		<section className="card" aria-labelledby="outreach-heading">
			<h2 id="outreach-heading">Outreach</h2>
			<OutreachForm prospectId={prospectId} onAdded={reload} />
			{failed && (
				<div role="alert">
					<p className="due">Could not load the history.</p>
					<button type="button" onClick={reload}>
						Try again
					</button>
				</div>
			)}
			{!page && !failed && <p className="empty">Loading...</p>}
			{page && !page.entries.length && <p className="empty">Nothing logged yet.</p>}
			{page && page.entries.length > 0 && (
				<ul>
					{page.entries.map((entry) => (
						<Entry key={entry.id} entry={entry} />
					))}
				</ul>
			)}
			{page?.nextCursor && (
				<button type="button" onClick={loadOlder} disabled={loadingOlder}>
					{loadingOlder ? 'Loading...' : 'Load older'}
				</button>
			)}
		</section>
	);
}
