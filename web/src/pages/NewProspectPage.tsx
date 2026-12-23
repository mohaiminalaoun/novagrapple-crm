import { useState, type SubmitEvent } from 'react';
import { useNavigate } from 'react-router';
import { createProspect, CreateProspectError, SessionExpiredError } from '../api/prospects';
import { Button } from '../components/Button';
import { Field } from '../components/Field';
import { PageHeader } from '../components/PageHeader';
import { STAGES, type Stage } from '../data/prospects';

const empty = {
	name: '',
	handle: '',
	phone: '',
	email: '',
	gym: '',
	city: '',
};

export function NewProspectPage() {
	const navigate = useNavigate();
	const [form, setForm] = useState(empty);
	const [stage, setStage] = useState<Stage>('New');
	const [error, setError] = useState('');
	const [saving, setSaving] = useState(false);

	function field(key: keyof typeof empty) {
		return {
			value: form[key],
			onChange: (e: { target: { value: string } }) => {
				setForm({ ...form, [key]: e.target.value });
				setError('');
			},
		};
	}

	async function submit(event: SubmitEvent<HTMLFormElement>) {
		event.preventDefault();
		const details = Object.fromEntries(
			Object.entries(form).map(([k, v]) => [k, v.trim()]),
		) as typeof empty;
		if (!details.name) {
			return setError('Enter a name.');
		}
		if (!details.handle && !details.phone && !details.email) {
			return setError('Add a handle, phone number or email.');
		}

		setError('');
		setSaving(true);
		try {
			const id = await createProspect({ ...details, stage });
			navigate(`/prospects/${id}`, { replace: true });
		} catch (caught) {
			if (caught instanceof SessionExpiredError) {
				navigate('/login', { replace: true });
				return;
			}
			setError(
				caught instanceof CreateProspectError
					? caught.message
					: 'Could not save the prospect. Try again.',
			);
			setSaving(false);
		}
	}

	return (
		<>
			<PageHeader back={{ to: '/prospects', label: 'Prospects' }} title="New prospect" />

			<form className="card" onSubmit={submit}>
				<Field label="Name">
					<input
						{...field('name')}
						placeholder="Jordan Silva"
						required
						maxLength={120}
						autoFocus
					/>
				</Field>
				<fieldset>
					<legend>Contact (at least one)</legend>
					<Field label="Instagram or other handle">
						<input
							{...field('handle')}
							placeholder="@jordansilva.bjj"
							maxLength={200}
							autoCapitalize="none"
						/>
					</Field>
					<Field label="Phone">
						<input
							{...field('phone')}
							placeholder="(555) 010-0142"
							type="tel"
							maxLength={30}
						/>
					</Field>
					<Field label="Email">
						<input
							{...field('email')}
							placeholder="jordan@example.com"
							type="email"
							maxLength={254}
						/>
					</Field>
				</fieldset>
				<Field label="Gym">
					<input {...field('gym')} placeholder="Riverside Jiu-Jitsu" maxLength={120} />
				</Field>
				<Field label="City">
					<input {...field('city')} placeholder="Austin, TX" maxLength={120} />
				</Field>
				<Field label="Stage">
					<select value={stage} onChange={(e) => setStage(e.target.value as Stage)}>
						{STAGES.map((s) => (
							<option key={s}>{s}</option>
						))}
					</select>
				</Field>
				{error && (
					<p className="due" role="alert">
						{error}
					</p>
				)}

				<div className="actions">
					<Button variant="primary" type="submit" disabled={saving}>
						{saving ? 'Saving...' : 'Save prospect'}
					</Button>
				</div>
			</form>
		</>
	);
}
