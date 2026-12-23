import { useState, type SubmitEvent } from 'react';
import { useNavigate } from 'react-router';
import { SaveGymError, type GymDetails } from '../api/gyms';
import { SessionExpiredError } from '../api/prospects';
import { Button } from '../components/Button';
import { Field } from '../components/Field';
import { FormError } from '../components/FormError';

type GymFormProps = {
	initial: GymDetails;
	submitLabel: string;
	onSave: (details: GymDetails) => Promise<void>;
	onClose: () => void;
};

export function GymForm({ initial, submitLabel, onSave, onClose }: GymFormProps) {
	const navigate = useNavigate();
	const [details, setDetails] = useState(initial);
	const [error, setError] = useState('');
	const [saving, setSaving] = useState(false);

	function field(key: keyof GymDetails) {
		return {
			value: details[key],
			onChange: (e: { target: { value: string } }) =>
				setDetails({ ...details, [key]: e.target.value }),
		};
	}

	async function submit(event: SubmitEvent<HTMLFormElement>) {
		event.preventDefault();
		setError('');
		setSaving(true);
		try {
			await onSave(details);
		} catch (caught) {
			if (caught instanceof SessionExpiredError) {
				navigate('/login', { replace: true });
				return;
			}
			setError(
				caught instanceof SaveGymError
					? caught.message
					: 'Could not save the gym. Try again.',
			);
		}
		setSaving(false);
	}

	return (
		<form className="form" onSubmit={submit}>
			<Field label="Name">
				<input
					{...field('name')}
					placeholder="Riverside Jiu-Jitsu"
					required
					maxLength={120}
					autoFocus
				/>
			</Field>
			<Field label="City">
				<input {...field('city')} placeholder="Austin, TX" required maxLength={120} />
			</Field>
			<Field label="Instagram">
				<input
					{...field('handle')}
					placeholder="@riversidebjj"
					maxLength={200}
					autoCapitalize="none"
				/>
			</Field>
			<FormError message={error} />
			<div className="actions">
				<Button variant="primary" type="submit" disabled={saving}>
					{saving ? 'Saving...' : submitLabel}
				</Button>
				<Button onClick={onClose}>Close</Button>
			</div>
		</form>
	);
}
