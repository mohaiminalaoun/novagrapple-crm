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
import { Card } from '../components/Card';
import { ChoiceGroup } from '../components/ChoiceGroup';
import { Field } from '../components/Field';
import { FormError } from '../components/FormError';
import { LoadError } from '../components/LoadError';
import { StageField } from '../components/StageField';
import { localDate, type Stage } from '../data/prospects';
import { suggestFollowUp, suggestStage } from '../data/standing';

const DIRECTIONS: Record<Direction, string> = {
	sent: 'Sent by you',
	received: 'Received from them',
};

const TIMINGS = { now: 'Now', earlier: 'Earlier' };

type Timing = keyof typeof TIMINGS;

const CONTACT_VERBS: Record<Channel, string> = {
	instagram: 'messaged on Instagram',
	email: 'emailed',
	phone: 'got in touch by phone',
	in_person: 'talked in person',
	other: 'got in touch',
};

function formatEntryTime(occurredAt: string) {
	const date = new Date(occurredAt);
	return date.toLocaleString('en-US', {
		year: date.getFullYear() === new Date().getFullYear() ? undefined : 'numeric',
		month: 'short',
		day: 'numeric',
		hour: 'numeric',
		minute: '2-digit',
	});
}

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
			// The input's value starts with its local date.
			occurredOn: timing === 'earlier' ? when.slice(0, 10) : localDate(),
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
		<form className="form" aria-label="Log outreach" onSubmit={submit}>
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
			<StageField value={nextStage} onChange={setChosenStage} />
			<Field label="Next follow-up">
				<input
					type="date"
					value={nextFollowUp}
					onChange={(e) => setChosenFollowUp(e.target.value)}
				/>
			</Field>
			<FormError message={error} />
			<div className="actions">
				<Button variant="primary" type="submit" disabled={saving}>
					{saving ? 'Saving...' : 'Save'}
				</Button>
				<Button onClick={onCancel}>Cancel</Button>
			</div>
		</form>
	);
}

function Entry({ entry, firstName }: { entry: OutreachEntry; firstName: string }) {
	const { direction, channel, occurredAt, message, note } = entry;
	return (
		<li className="entry">
			<div className="entry-head">
				<p>
					<strong>{direction === 'sent' ? 'We' : firstName}</strong>{' '}
					{CONTACT_VERBS[channel]}
				</p>
				<time dateTime={occurredAt}>{formatEntryTime(occurredAt)}</time>
			</div>
			{message && <p className="message">{message}</p>}
			{note && <p className="note">Note: {note}</p>}
		</li>
	);
}

type OutreachSectionProps = Standing & {
	prospectId: string;
	name: string;
	isLogging: boolean;
	onSaved: () => void;
	onClose: () => void;
};

export function OutreachSection({
	prospectId,
	name,
	stage,
	followUp,
	isLogging,
	onSaved,
	onClose,
}: OutreachSectionProps) {
	const { page, failed, loadingOlder, loadOlder, reload } = useOutreach(prospectId);
	const firstName = name.trim().split(/\s+/)[0]!;

	function handleAdded() {
		reload();
		onSaved();
		onClose();
	}

	return (
		<div className="stack">
			{isLogging && (
				<Card title="Log outreach">
					<OutreachForm
						prospectId={prospectId}
						stage={stage}
						followUp={followUp}
						onAdded={handleAdded}
						onCancel={onClose}
					/>
				</Card>
			)}
			<Card title="History">
				{failed && <LoadError message="Could not load the history." onRetry={reload} />}
				{!page && !failed && <p className="note">Loading...</p>}
				{page && !page.entries.length && <p className="note">Nothing logged yet.</p>}
				{page && page.entries.length > 0 && (
					<ul>
						{page.entries.map((entry) => (
							<Entry key={entry.id} entry={entry} firstName={firstName} />
						))}
					</ul>
				)}
				{page?.nextCursor && (
					<div className="actions">
						<Button onClick={loadOlder} disabled={loadingOlder}>
							{loadingOlder ? 'Loading...' : 'Load older'}
						</Button>
					</div>
				)}
			</Card>
		</div>
	);
}
