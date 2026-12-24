import { useState } from 'react';
import { useNavigate } from 'react-router';
import { deleteOutreach, type OutreachEntry } from '../api/outreach';
import { SessionExpiredError } from '../api/prospects';
import { ConfirmDialog } from '../components/ConfirmDialog';

type DeleteEntryDialogProps = {
	prospectId: string;
	entry: OutreachEntry;
	summary: string;
	onDeleted: () => void;
	onClose: () => void;
};

export function DeleteEntryDialog({
	prospectId,
	entry,
	summary,
	onDeleted,
	onClose,
}: DeleteEntryDialogProps) {
	const navigate = useNavigate();
	const [error, setError] = useState('');
	const [deleting, setDeleting] = useState(false);

	async function confirm() {
		setError('');
		setDeleting(true);
		try {
			await deleteOutreach(prospectId, entry.id);
			onDeleted();
		} catch (caught) {
			if (caught instanceof SessionExpiredError) {
				navigate('/login', { replace: true });
				return;
			}
			setError('Could not delete the message. Try again.');
			setDeleting(false);
		}
	}

	return (
		<ConfirmDialog
			title="Delete this message?"
			confirmLabel="Delete message"
			busyLabel="Deleting..."
			isBusy={deleting}
			error={error}
			onConfirm={confirm}
			onClose={onClose}
		>
			<p>{summary}</p>
			{entry.message && <p className="message clipped">{entry.message}</p>}
			<p className="note">This cannot be undone.</p>
		</ConfirmDialog>
	);
}
