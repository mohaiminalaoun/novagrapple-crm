import { useState, type SubmitEvent } from 'react';
import { useNavigate } from 'react-router';
import { fetchAllGyms } from '../api/gyms';
import { SaveProspectError, SessionExpiredError, updateProspect } from '../api/prospects';
import { Button } from '../components/Button';
import { FormError } from '../components/FormError';
import { ProspectFields } from '../components/ProspectFields';
import { matchEditedGym } from '../data/gyms';
import { detailChanges, findDetailsError, trimDetails } from '../data/prospectDetails';
import { useLoaded } from '../data/useLoaded';
import type { ProspectDetail } from './ProspectDetailPage';

type ProfileFormProps = {
	prospect: ProspectDetail;
	onSaved: () => void;
	onCancel: () => void;
};

export function ProfileForm({ prospect, onSaved, onCancel }: ProfileFormProps) {
	const navigate = useNavigate();
	const [details, setDetails] = useState(() => trimDetails(prospect));
	const { data: gyms } = useLoaded(fetchAllGyms);
	const [error, setError] = useState('');
	const [saving, setSaving] = useState(false);

	const gymMatch =
		gyms && details.gym.trim()
			? matchEditedGym(gyms, prospect, details.gym, details.city)
			: undefined;
	const changes = detailChanges(prospect, details, gymMatch);
	const hasChanges = Object.keys(changes).length > 0;

	async function submit(event: SubmitEvent<HTMLFormElement>) {
		event.preventDefault();
		const problem = findDetailsError(trimDetails(details), gymMatch);
		if (problem) {
			return setError(problem);
		}

		setError('');
		setSaving(true);
		try {
			await updateProspect(prospect.id, changes);
			onSaved();
		} catch (caught) {
			if (caught instanceof SessionExpiredError) {
				navigate('/login', { replace: true });
				return;
			}
			setError(
				caught instanceof SaveProspectError
					? caught.message
					: 'Could not save the changes. Try again.',
			);
			setSaving(false);
		}
	}

	return (
		<form className="form" aria-label="Edit profile" onSubmit={submit}>
			<ProspectFields
				details={details}
				onChange={setDetails}
				gyms={gyms}
				gymMatch={gymMatch}
			/>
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
