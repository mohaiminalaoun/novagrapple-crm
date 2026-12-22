import { useState, type SubmitEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { findDuplicates } from '../data/duplicates';
import { STAGES, type Stage } from '../data/prospects';
import { addNote, addProspect, useProspects } from '../data/store';

const empty = {
	name: '',
	handle: '',
	phone: '',
	email: '',
	gym: '',
	city: '',
	note: '',
};

export function NewProspectPage() {
	const prospects = useProspects();
	const navigate = useNavigate();
	const [form, setForm] = useState(empty);
	const [stage, setStage] = useState<Stage>('New');
	const [error, setError] = useState('');
	const { exact, sameName } = findDuplicates(form, prospects);

	function field(key: keyof typeof empty) {
		return {
			value: form[key],
			onChange: (e: { target: { value: string } }) => {
				setForm({ ...form, [key]: e.target.value });
				setError('');
			},
		};
	}

	function submit(event: SubmitEvent<HTMLFormElement>) {
		event.preventDefault();
		if (exact) {
			return;
		}
		const trimmed = Object.fromEntries(
			Object.entries(form).map(([k, v]) => [k, v.trim()]),
		) as typeof empty;
		const { note, ...details } = trimmed;
		if (!details.name) {
			return setError('Enter a name.');
		}
		if (!details.handle && !details.phone && !details.email) {
			return setError('Add a handle, phone number or email.');
		}
		const id = addProspect({ ...details, stage });
		if (note) {
			addNote(id, note);
		}
		navigate(`/prospects/${id}`, { replace: true });
	}

	return (
		<>
			<Link className="back" to="/prospects">
				← Prospects
			</Link>
			<h1>New prospect</h1>
			<p className="note">Sample data only for now: refreshing the page erases it.</p>

			<form className="card" onSubmit={submit}>
				<label>
					Name
					<input {...field('name')} required maxLength={120} autoFocus />
				</label>
				<fieldset>
					<legend>Contact (at least one)</legend>
					<label>
						Instagram or other handle
						<input {...field('handle')} maxLength={200} autoCapitalize="none" />
					</label>
					<label>
						Phone
						<input {...field('phone')} type="tel" maxLength={30} />
					</label>
					<label>
						Email
						<input {...field('email')} type="email" maxLength={254} />
					</label>
				</fieldset>
				<label>
					Gym
					<input {...field('gym')} maxLength={120} />
				</label>
				<label>
					City
					<input {...field('city')} maxLength={120} />
				</label>
				<label>
					Stage
					<select value={stage} onChange={(e) => setStage(e.target.value as Stage)}>
						{STAGES.map((s) => (
							<option key={s}>{s}</option>
						))}
					</select>
				</label>
				<label>
					First note
					<textarea {...field('note')} rows={3} maxLength={2000} />
				</label>

				{exact ? (
					<p className="due" role="alert">
						Already added: <Link to={`/prospects/${exact.id}`}>{exact.name}</Link> has
						this handle, phone or email.
					</p>
				) : (
					sameName && (
						<p className="warning" role="status">
							A prospect with this name exists:{' '}
							<Link to={`/prospects/${sameName.id}`}>{sameName.name}</Link>. Check it
							isn't the same person.
						</p>
					)
				)}
				{error && (
					<p className="due" role="alert">
						{error}
					</p>
				)}

				<button className="primary" type="submit" disabled={Boolean(exact)}>
					Save prospect
				</button>
			</form>
		</>
	);
}
