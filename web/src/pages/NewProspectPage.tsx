import { useState, type SubmitEvent } from 'react';
import { useNavigate } from 'react-router';
import { createProspect, CreateProspectError, SessionExpiredError } from '../api/prospects';
import { Button } from '../components/Button';
import { Field } from '../components/Field';
import { FormError } from '../components/FormError';
import { OutreachFields } from '../components/OutreachFields';
import { PageHeader } from '../components/PageHeader';
import { StageField } from '../components/StageField';
import { emptyDraft, toNewEntry } from '../data/entryDraft';
import type { Stage } from '../data/prospects';
import { suggestStage } from '../data/standing';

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
	// Undefined until the user picks a stage, so the suggestion can follow the message.
	const [chosenStage, setChosenStage] = useState<Stage>();
	const [hasMessage, setHasMessage] = useState(false);
	const [draft, setDraft] = useState(emptyDraft);
	const [followUp, setFollowUp] = useState('');
	const [error, setError] = useState('');
	const [saving, setSaving] = useState(false);

	const stage = chosenStage ?? (hasMessage ? suggestStage('New', draft.direction) : 'New');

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
			const id = await createProspect({
				...details,
				stage,
				followUpOn: (hasMessage && followUp) || undefined,
				outreach: hasMessage ? toNewEntry(draft) : undefined,
			});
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
			<PageHeader
				back={{ to: '/prospects', label: 'Back to prospects' }}
				title="New prospect"
			/>

			<form className="card form new-prospect" onSubmit={submit}>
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
				{hasMessage && (
					<fieldset>
						<legend>First message</legend>
						<OutreachFields draft={draft} onChange={setDraft} />
					</fieldset>
				)}
				<div className="actions">
					<Button onClick={() => setHasMessage(!hasMessage)}>
						{hasMessage ? 'Remove message' : 'Add a message'}
					</Button>
				</div>
				<StageField value={stage} onChange={setChosenStage} />
				{hasMessage && (
					<Field label="Next follow-up">
						<input
							type="date"
							min="2000-01-01"
							value={followUp}
							onChange={(e) => setFollowUp(e.target.value)}
						/>
					</Field>
				)}
				<FormError message={error} />

				<div className="actions">
					<Button variant="primary" type="submit" disabled={saving}>
						{saving ? 'Saving...' : 'Save prospect'}
					</Button>
				</div>
			</form>
		</>
	);
}
