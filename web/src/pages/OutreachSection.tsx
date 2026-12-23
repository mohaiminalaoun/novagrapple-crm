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
import { Button } from '../components/Button';
import { ChoiceGroup } from '../components/ChoiceGroup';
import { Field } from '../components/Field';
import { localDate, STAGES, type Stage } from '../data/prospects';
import { suggestFollowUp, suggestStage } from '../data/standing';

const DIRECTIONS: Record<Direction, string> = {
	sent: 'Sent by you',
	received: 'Received from them',
};

const TIMINGS = { now: 'Now', earlier: 'Earlier' };

type Timing = keyof typeof TIMINGS;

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

type Standing = { stage: Stage; followUp: string | null };

type OutreachFormProps = Standing & {
	prospectId: string;
	onAdded: () => void;
	onCancel: () => void;
};

function OutreachForm({ prospectId, stage, followUp, onAdded, onCancel }: OutreachFormProps) {
	const navigate = useNavigate();
	const [channel, setChannel] = useState<Channel>('instagram');
	const [direction, setDirection] = useState<Direction>('sent');
	const [timing, setTiming] = useState<Timing>('now');
	const [when, setWhen] = useState('');
	const [message, setMessage] = useState('');
	const [note, setNote] = useState('');
	const [error, setError] = useState('');
	const [saving, setSaving] = useState(false);
	// Undefined until the user picks a value, so the suggestion can follow the other fields.
	const [chosenStage, setChosenStage] = useState<Stage>();
	const [chosenFollowUp, setChosenFollowUp] = useState<string>();

	const nextStage = chosenStage ?? suggestStage(stage, direction);
	const nextFollowUp =
		chosenFollowUp ??
		suggestFollowUp({
			current: followUp,
			direction,
			currentStage: stage,
			nextStage,
			today: localDate(),
		});

	async function submit(event: SubmitEvent<HTMLFormElement>) {
		event.preventDefault();
		setError('');
		setSaving(true);
		try {
			await addOutreach(prospectId, {
				channel,
				direction,
				// The input gives local time; the API expects UTC.
				occurredAt: timing === 'earlier' ? new Date(when).toISOString() : undefined,
				message,
				note,
				// Only changes are sent, so an untouched field cannot overwrite a newer value.
				stage:
					nextStage === stage ? undefined : (nextStage.toLowerCase() as Lowercase<Stage>),
				followUpOn: nextFollowUp === (followUp ?? '') ? undefined : nextFollowUp || null,
			});
			onAdded();
		} catch (caught) {
			if (caught instanceof SessionExpiredError) {
				navigate('/login', { replace: true });
				return;
			}
			setError('Could not save. Check the dates and try again.');
		}
		setSaving(false);
	}

	return (
		<form className="card" aria-label="Log outreach" onSubmit={submit}>
			<ChoiceGroup
				label="Direction"
				options={DIRECTIONS}
				value={direction}
				onChange={setDirection}
			/>
			<ChoiceGroup label="Channel" options={CHANNELS} value={channel} onChange={setChannel} />
			<ChoiceGroup label="When" options={TIMINGS} value={timing} onChange={setTiming} />
			{timing === 'earlier' && (
				<Field label="Date and time">
					<input
						type="datetime-local"
						required
						value={when}
						onChange={(e) => setWhen(e.target.value)}
					/>
				</Field>
			)}
			<Field label="Message">
				<textarea
					placeholder="Hi Jordan, are you taking new students?"
					rows={3}
					maxLength={5000}
					value={message}
					onChange={(e) => setMessage(e.target.value)}
				/>
			</Field>
			<Field label="Note">
				<textarea
					placeholder="Seemed interested, try again after New Year"
					rows={2}
					maxLength={2000}
					value={note}
					onChange={(e) => setNote(e.target.value)}
				/>
			</Field>
			<Field label="Stage">
				<select value={nextStage} onChange={(e) => setChosenStage(e.target.value as Stage)}>
					{STAGES.map((option) => (
						<option key={option}>{option}</option>
					))}
				</select>
			</Field>
			<Field label="Next follow-up">
				<input
					type="date"
					value={nextFollowUp}
					onChange={(e) => setChosenFollowUp(e.target.value)}
				/>
			</Field>
			{error && (
				<p className="due" role="alert">
					{error}
				</p>
			)}
			<div className="actions">
				<Button variant="primary" type="submit" disabled={saving}>
					{saving ? 'Saving...' : 'Save'}
				</Button>
				<Button onClick={onCancel}>Cancel</Button>
			</div>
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

type OutreachSectionProps = Standing & {
	prospectId: string;
	isLogging: boolean;
	onSaved: () => void;
	onClose: () => void;
};

export function OutreachSection({
	prospectId,
	stage,
	followUp,
	isLogging,
	onSaved,
	onClose,
}: OutreachSectionProps) {
	const { page, failed, loadingOlder, loadOlder, reload } = useOutreach(prospectId);

	function handleAdded() {
		reload();
		onSaved();
		onClose();
	}

	return (
		<section className="section" aria-labelledby="outreach-heading">
			<h2 id="outreach-heading">History</h2>
			{isLogging && (
				<OutreachForm
					prospectId={prospectId}
					stage={stage}
					followUp={followUp}
					onAdded={handleAdded}
					onCancel={onClose}
				/>
			)}
			{failed && (
				<div role="alert">
					<p className="due">Could not load the history.</p>
					<Button onClick={reload}>Try again</Button>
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
				<Button onClick={loadOlder} disabled={loadingOlder}>
					{loadingOlder ? 'Loading...' : 'Load older'}
				</Button>
			)}
		</section>
	);
}
