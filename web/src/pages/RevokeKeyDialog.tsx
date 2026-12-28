import { useState } from 'react';
import { useNavigate } from 'react-router';
import { revokeApiKey } from '../api/apiKeys';
import { SessionExpiredError } from '../api/prospects';
import { ConfirmDialog } from '../components/ConfirmDialog';
import type { ApiKey } from '../data/apiKeys';

type RevokeKeyDialogProps = {
	apiKey: ApiKey;
	onRevoked: () => void;
	onClose: () => void;
};

export function RevokeKeyDialog({ apiKey, onRevoked, onClose }: RevokeKeyDialogProps) {
	const navigate = useNavigate();
	const [error, setError] = useState('');
	const [revoking, setRevoking] = useState(false);

	async function confirm() {
		setError('');
		setRevoking(true);
		try {
			await revokeApiKey(apiKey.id);
			onRevoked();
		} catch (caught) {
			if (caught instanceof SessionExpiredError) {
				navigate('/login', { replace: true });
				return;
			}
			setError('Could not revoke the key. Try again.');
			setRevoking(false);
		}
	}

	return (
		<ConfirmDialog
			title={`Revoke "${apiKey.name}"?`}
			confirmLabel="Revoke key"
			busyLabel="Revoking..."
			isBusy={revoking}
			error={error}
			onConfirm={confirm}
			onClose={onClose}
		>
			<p>Anything using this key loses access right away.</p>
			<p className="note">This cannot be undone.</p>
		</ConfirmDialog>
	);
}
