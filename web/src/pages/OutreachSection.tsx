import { useEffect, useRef, useState, type SubmitEvent } from 'react';
import { useNavigate } from 'react-router';
import {
	addOutreach,
	fetchOutreach,
	type Channel,
	type OutreachEntry,
	type OutreachPage,
} from '../api/outreach';
import { SessionExpiredError } from '../api/prospects';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { Field } from '../components/Field';
import { FormError } from '../components/FormError';
import { LoadError } from '../components/LoadError';
import { OutreachFields } from '../components/OutreachFields';
import { StageField } from '../components/StageField';
import { draftDate, emptyDraft, toNewEntry } from '../data/entryDraft';
import { firstName } from '../data/format';
import type { Stage } from '../data/prospects';
import { suggestFollowUp, suggestStage } from '../data/standing';
import { DeleteEntryDialog } from './DeleteEntryDialog';
import { EntryForm } from './EntryForm';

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
	const isRefreshing = useRef(false);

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
		isRefreshing.current = true;
		fetchOutreach(prospectId, null, controller.signal)
			.then(setPage)
			.catch((error) => {
				if (!controller.signal.aborted) {
					handleError(error);
				}
			})
			.finally(() => {
				if (!controller.signal.aborted) {
					isRefreshing.current = false;
				}
			});
		return () => controller.abort();
	}, [prospectId, version]);

	useEffect(() => {
		if (page?.nextCursor && !page.entries.length) {
			// Every loaded entry was deleted, but older ones remain.
			reload();
		}
	}, [page]);

	async function loadOlder() {
		const cursor = page!.nextCursor;
		setFailed(false);
		setLoadingOlder(true);
		try {
			const older = await fetchOutreach(prospectId, cursor);
			setPage((current) =>
				// After a refresh, these entries may no longer follow the ones shown.
				current!.nextCursor === cursor
					? {
							entries: [...current!.entries, ...older.entries],
							nextCursor: older.nextCursor,
						}
					: current,
			);
		} catch (error) {
			handleError(error);
		}
		setLoadingOlder(false);
	}

	// Reloading from the top puts a backdated entry in its right place.
	function reload() {
		setVersion((current) => current + 1);
	}

	function changeEntries(change: (entries: OutreachEntry[]) => OutreachEntry[]) {
		setPage((current) => ({ ...current!, entries: change(current!.entries) }));
		if (isRefreshing.current) {
			// The refresh under way may have read the history before this change.
			reload();
		}
	}

	function replaceEntry(edited: OutreachEntry) {
		const shown = page!.entries.find(({ id }) => id === edited.id);
		changeEntries((entries) =>
			entries.map((entry) => (entry.id === edited.id ? edited : entry)),
		);
		if (shown?.occurredAt !== edited.occurredAt) {
			// A new time can move the entry to another place or page.
			reload();
		}
	}

	function removeEntry(id: string) {
		changeEntries((entries) => entries.filter((entry) => entry.id !== id));
	}

	return { page, failed, loadingOlder, loadOlder, reload, replaceEntry, removeEntry };
}

type Standing = { stage: Stage; followUp: string | null };

type OutreachFormProps = Standing & {
	prospectId: string;
	onAdded: () => void;
	onCancel: () => void;
};

function OutreachForm({ prospectId, stage, followUp, onAdded, onCancel }: OutreachFormProps) {
	const navigate = useNavigate();
	const [draft, setDraft] = useState(emptyDraft);
	const [error, setError] = useState('');
	const [saving, setSaving] = useState(false);
	// Undefined until the user picks a value, so the suggestion can follow the other fields.
	const [chosenStage, setChosenStage] = useState<Stage>();
	const [chosenFollowUp, setChosenFollowUp] = useState<string>();

	const nextStage = chosenStage ?? suggestStage(stage, draft.direction);
	const nextFollowUp =
		chosenFollowUp ??
		suggestFollowUp({
			current: followUp,
			direction: draft.direction,
			currentStage: stage,
			nextStage,
			occurredOn: draftDate(draft),
		});

	async function submit(event: SubmitEvent<HTMLFormElement>) {
		event.preventDefault();
		setError('');
		setSaving(true);
		try {
			await addOutreach(prospectId, {
				...toNewEntry(draft),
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
			<OutreachFields draft={draft} onChange={setDraft} />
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

type EntryProps = {
	entry: OutreachEntry;
	prospectId: string;
	prospectName: string;
	onEdited: (entry: OutreachEntry) => void;
	onDeleted: (id: string) => void;
};

function Entry({ entry, prospectId, prospectName, onEdited, onDeleted }: EntryProps) {
	const [isEditing, setIsEditing] = useState(false);
	const [isDeleting, setIsDeleting] = useState(false);
	const { direction, channel, occurredAt, message, note, loggedByName } = entry;
	const author = direction === 'sent' ? (loggedByName ?? 'We') : prospectName;
	const time = formatEntryTime(occurredAt);
	return (
		<li className="entry">
			<div className="entry-head">
				<p>
					<strong>{firstName(author)}</strong> {CONTACT_VERBS[channel]}
				</p>
				<div className="entry-meta">
					<time dateTime={occurredAt}>{time}</time>
					{!isEditing && (
						<>
							<button
								type="button"
								className="link"
								aria-label={`Edit message from ${time}`}
								onClick={() => setIsEditing(true)}
							>
								Edit
							</button>
							<button
								type="button"
								className="link"
								aria-label={`Delete message from ${time}`}
								onClick={() => setIsDeleting(true)}
							>
								Delete
							</button>
						</>
					)}
				</div>
			</div>
			{isDeleting && (
				<DeleteEntryDialog
					prospectId={prospectId}
					entry={entry}
					summary={`${firstName(author)} ${CONTACT_VERBS[channel]}, ${time}`}
					onDeleted={() => onDeleted(entry.id)}
					onClose={() => setIsDeleting(false)}
				/>
			)}
			{isEditing ? (
				<EntryForm
					prospectId={prospectId}
					entry={entry}
					onSaved={(edited) => {
						setIsEditing(false);
						onEdited(edited);
					}}
					onCancel={() => setIsEditing(false)}
				/>
			) : (
				<>
					{message && <p className="message">{message}</p>}
					{note && <p className="note">Note: {note}</p>}
				</>
			)}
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
	const { page, failed, loadingOlder, loadOlder, reload, replaceEntry, removeEntry } =
		useOutreach(prospectId);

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
				{page && !page.entries.length && !page.nextCursor && (
					<p className="note">Nothing logged yet.</p>
				)}
				{page && page.entries.length > 0 && (
					<ul>
						{page.entries.map((entry) => (
							<Entry
								key={entry.id}
								entry={entry}
								prospectId={prospectId}
								prospectName={name}
								onEdited={replaceEntry}
								onDeleted={removeEntry}
							/>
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
