import { useState, type SubmitEvent } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { fetchAllGyms } from '../api/gyms';
import { createProspect, SaveProspectError, SessionExpiredError } from '../api/prospects';
import { Button } from '../components/Button';
import { Field } from '../components/Field';
import { FormError } from '../components/FormError';
import { OutreachFields } from '../components/OutreachFields';
import { PageHeader } from '../components/PageHeader';
import { ProspectFields } from '../components/ProspectFields';
import { StageField } from '../components/StageField';
import { matchGym, type Gym } from '../data/gyms';
import { draftDate, emptyDraft, toNewEntry } from '../data/entryDraft';
import { useBackToProspects, useListSearch } from '../data/listView';
import { findDetailsError, trimDetails, type ProspectDetails } from '../data/prospectDetails';
import type { Stage } from '../data/prospects';
import { suggestFollowUp, suggestStage } from '../data/standing';
import { useLoaded } from '../data/useLoaded';

const empty: ProspectDetails = {
	name: '',
	handle: '',
	phone: '',
	email: '',
	gym: '',
	city: '',
};

/** Passed by the gym page, to start from that gym. */
export type NewProspectState = { gym: Gym; isGymItself?: boolean; listSearch?: string };

function initialForm({ gym, isGymItself }: Partial<NewProspectState>) {
	return {
		...empty,
		name: (isGymItself && gym?.name) || '',
		handle: (isGymItself && gym?.handle) || '',
		gym: gym?.name ?? '',
		city: gym?.city ?? '',
	};
}

export function NewProspectPage() {
	const navigate = useNavigate();
	const startedFrom: Partial<NewProspectState> = useLocation().state ?? {};
	const listView = { listSearch: useListSearch() };
	const backToProspects = useBackToProspects();
	const [form, setForm] = useState(() => initialForm(startedFrom));
	// Without the list, a typed name still works: the API matches it to a saved gym.
	const { data: gyms } = useLoaded(fetchAllGyms);
	// Undefined until the user picks a value, so the suggestion can follow the message.
	const [chosenStage, setChosenStage] = useState<Stage>();
	const [chosenFollowUp, setChosenFollowUp] = useState<string>();
	const [hasMessage, setHasMessage] = useState(startedFrom.isGymItself ?? false);
	const [draft, setDraft] = useState(emptyDraft);
	const [error, setError] = useState('');
	const [saving, setSaving] = useState(false);

	const gymMatch = gyms && form.gym.trim() ? matchGym(gyms, form.gym, form.city) : undefined;
	const stage = chosenStage ?? (hasMessage ? suggestStage('New', draft.direction) : 'New');
	const followUp =
		chosenFollowUp ??
		suggestFollowUp({
			current: null,
			direction: draft.direction,
			currentStage: 'New',
			nextStage: stage,
			occurredOn: draftDate(draft),
		});

	async function submit(event: SubmitEvent<HTMLFormElement>) {
		event.preventDefault();
		const details = trimDetails(form);
		const problem = findDetailsError(details, gymMatch);
		if (problem) {
			return setError(problem);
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
			navigate(next, { replace: true, state: listView });
		} catch (caught) {
			if (caught instanceof SessionExpiredError) {
				navigate('/login', { replace: true });
				return;
			}
			setError(
				caught instanceof SaveProspectError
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
								state: listView,
							}
						: backToProspects
				}
				title="New prospect"
			/>

			<form className="card form new-prospect" onSubmit={submit}>
				<ProspectFields
					details={form}
					onChange={(details) => {
						setForm(details);
						setError('');
					}}
					gyms={gyms}
					gymMatch={gymMatch}
				/>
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
							onChange={(e) => setChosenFollowUp(e.target.value)}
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
