import { useState, type SubmitEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { createProspect, CreateProspectError, SessionExpiredError } from '../api/prospects';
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
			<Link className="back" to="/prospects">
				← Prospects
			</Link>
			<h1>New prospect</h1>

			<form className="card" onSubmit={submit}>
				<label>
					Name
					<input
						{...field('name')}
						placeholder="Jordan Silva"
						required
						maxLength={120}
						autoFocus
					/>
				</label>
				<fieldset>
					<legend>Contact (at least one)</legend>
					<label>
						Instagram or other handle
						<input
							{...field('handle')}
							placeholder="@jordansilva.bjj"
							maxLength={200}
							autoCapitalize="none"
						/>
					</label>
					<label>
						Phone
						<input
							{...field('phone')}
							placeholder="(555) 010-0142"
							type="tel"
							maxLength={30}
						/>
					</label>
					<label>
						Email
						<input
							{...field('email')}
							placeholder="jordan@example.com"
							type="email"
							maxLength={254}
						/>
					</label>
				</fieldset>
				<label>
					Gym
					<input {...field('gym')} placeholder="Riverside Jiu-Jitsu" maxLength={120} />
				</label>
				<label>
					City
					<input {...field('city')} placeholder="Austin, TX" maxLength={120} />
				</label>
				<label>
					Stage
					<select value={stage} onChange={(e) => setStage(e.target.value as Stage)}>
						{STAGES.map((s) => (
							<option key={s}>{s}</option>
						))}
					</select>
				</label>
				{error && (
					<p className="due" role="alert">
						{error}
					</p>
				)}

				<button className="primary" type="submit" disabled={saving}>
					{saving ? 'Saving...' : 'Save prospect'}
				</button>
			</form>
		</>
	);
}
