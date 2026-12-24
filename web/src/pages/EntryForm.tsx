import { useState, type SubmitEvent } from 'react';
import { useNavigate } from 'react-router';
import { updateOutreach, type OutreachEntry } from '../api/outreach';
import { SessionExpiredError } from '../api/prospects';
import { Button } from '../components/Button';
import { FormError } from '../components/FormError';
import { OutreachFields } from '../components/OutreachFields';
import { entryChanges, toDraft } from '../data/entryEdit';

type EntryFormProps = {
	prospectId: string;
	entry: OutreachEntry;
	onSaved: (entry: OutreachEntry) => void;
	onCancel: () => void;
};

export function EntryForm({ prospectId, entry, onSaved, onCancel }: EntryFormProps) {
	const navigate = useNavigate();
	// Compared with the message as it was opened: a refresh meanwhile may bring a teammate's edit.
	const [original] = useState(entry);
	const [draft, setDraft] = useState(() => toDraft(original));
	const [error, setError] = useState('');
	const [saving, setSaving] = useState(false);

	const changes = entryChanges(original, draft);
	const hasChanges = Object.keys(changes).length > 0;

	async function submit(event: SubmitEvent<HTMLFormElement>) {
		event.preventDefault();
		setError('');
		setSaving(true);
		try {
			const saved = await updateOutreach(prospectId, entry.id, changes);
			onSaved({ ...entry, ...saved });
		} catch (caught) {
			if (caught instanceof SessionExpiredError) {
				navigate('/login', { replace: true });
				return;
			}
			setError('Could not save. Check the date and try again.');
			setSaving(false);
		}
	}

	return (
		<form className="form" aria-label="Edit message" onSubmit={submit}>
			<OutreachFields draft={draft} onChange={setDraft} isEditing />
			<FormError message={error} />
			<div className="actions">
				<Button variant="primary" type="submit" disabled={saving || !hasChanges}>
					{saving ? 'Saving...' : 'Save'}
				</Button>
				<Button onClick={onCancel}>Cancel</Button>
			</div>
		</form>
	);
}
