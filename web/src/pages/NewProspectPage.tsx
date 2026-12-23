import { useState, type SubmitEvent } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { fetchAllGyms } from '../api/gyms';
import { createProspect, CreateProspectError, SessionExpiredError } from '../api/prospects';
import { Button } from '../components/Button';
import { Field } from '../components/Field';
import { FormError } from '../components/FormError';
import { OutreachFields } from '../components/OutreachFields';
import { PageHeader } from '../components/PageHeader';
import { StageField } from '../components/StageField';
import { matchGym, type Gym, type GymMatch } from '../data/gyms';
import { emptyDraft, toNewEntry } from '../data/entryDraft';
import type { Stage } from '../data/prospects';
import { suggestStage } from '../data/standing';
import { useLoaded } from '../data/useLoaded';

const empty = {
	name: '',
	handle: '',
	phone: '',
	email: '',
	gym: '',
	city: '',
};

/** Passed by the gym page, to start from that gym. */
export type NewProspectState = { gym: Gym; isGymItself?: boolean };

function initialForm({ gym, isGymItself }: Partial<NewProspectState>) {
	return {
		...empty,
		name: (isGymItself && gym?.name) || '',
		handle: (isGymItself && gym?.handle) || '',
		gym: gym?.name ?? '',
		city: gym?.city ?? '',
	};
}

function gymHint(match: GymMatch, city: string) {
	if (match.status === 'existing') {
		return `Saved gym${match.gym.city && ` in ${match.gym.city}`}.`;
	}
	if (match.status === 'ambiguous') {
		return 'Several saved gyms have this name. Enter the city.';
	}
	return city ? `New gym in ${city}.` : 'New gym. Enter the city to save it with the gym.';
}

export function NewProspectPage() {
	const navigate = useNavigate();
	const startedFrom: Partial<NewProspectState> = useLocation().state ?? {};
	const [form, setForm] = useState(() => initialForm(startedFrom));
	// Without the list, a typed name still works: the API matches it to a saved gym.
	const { data: gyms } = useLoaded(fetchAllGyms);
	// Undefined until the user picks a stage, so the suggestion can follow the message.
	const [chosenStage, setChosenStage] = useState<Stage>();
	const [hasMessage, setHasMessage] = useState(startedFrom.isGymItself ?? false);
	const [draft, setDraft] = useState(emptyDraft);
	const [followUp, setFollowUp] = useState('');
	const [error, setError] = useState('');
	const [saving, setSaving] = useState(false);

	const gymMatch = gyms && form.gym.trim() ? matchGym(gyms, form.gym, form.city) : undefined;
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

		if (gymMatch?.status === 'ambiguous') {
			return setError('Enter the city of the gym.');
		}
		const existingGym = gymMatch?.status === 'existing' ? gymMatch.gym : undefined;

		setError('');
		setSaving(true);
		try {
			const id = await createProspect({
				...details,
				gym: existingGym ? '' : details.gym,
				gymId: existingGym?.id,
				city: details.city || (existingGym?.city ?? ''),
				stage,
				followUpOn: (hasMessage && followUp) || undefined,
				outreach: hasMessage ? toNewEntry(draft) : undefined,
			});
			const next = startedFrom.gym ? `/gyms/${startedFrom.gym.id}` : `/prospects/${id}`;
			navigate(next, { replace: true });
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
				back={
					startedFrom.gym
						? {
								to: `/gyms/${startedFrom.gym.id}`,
								label: `Back to ${startedFrom.gym.name}`,
							}
						: { to: '/prospects', label: 'Back to prospects' }
				}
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
					<input
						{...field('gym')}
						placeholder="Riverside Jiu-Jitsu"
						maxLength={120}
						list="saved-gyms"
						aria-describedby="gym-hint"
					/>
					<datalist id="saved-gyms">
						{gyms?.map(({ id, name, city }) => (
							<option key={id} value={name}>
								{city}
							</option>
						))}
					</datalist>
				</Field>
				<Field label="City">
					<input {...field('city')} placeholder="Austin, TX" maxLength={120} />
				</Field>
				<p id="gym-hint" className="note gym-hint" role="status">
					{gymMatch && gymHint(gymMatch, form.city.trim())}
				</p>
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
