import { useState, type SubmitEvent } from 'react';
import { useNavigate } from 'react-router';
import { SessionExpiredError, updateProspect } from '../api/prospects';
import { Button } from '../components/Button';
import { Field } from '../components/Field';
import { FormError } from '../components/FormError';
import { StageField } from '../components/StageField';
import type { Stage } from '../data/prospects';
import { closesLead } from '../data/standing';

type StandingFormProps = {
	prospectId: string;
	stage: Stage;
	followUp: string | null;
	focusOn: 'stage' | 'followUp';
	onSaved: () => void;
	onCancel: () => void;
};

export function StandingForm({
	prospectId,
	stage,
	followUp,
	focusOn,
	onSaved,
	onCancel,
}: StandingFormProps) {
	const navigate = useNavigate();
	const [nextStage, setNextStage] = useState(stage);
	// Undefined until the user picks a date, so closing the lead can clear it.
	const [chosenFollowUp, setChosenFollowUp] = useState<string>();
	const [error, setError] = useState('');
	const [saving, setSaving] = useState(false);

	const nextFollowUp = chosenFollowUp ?? (closesLead(stage, nextStage) ? '' : (followUp ?? ''));
	const stageChanged = nextStage !== stage;
	const followUpChanged = nextFollowUp !== (followUp ?? '');

	async function submit(event: SubmitEvent<HTMLFormElement>) {
		event.preventDefault();
		setError('');
		setSaving(true);
		try {
			// Only changes are sent, so an untouched field cannot overwrite a newer value.
			await updateProspect(prospectId, {
				stage: stageChanged ? nextStage : undefined,
				followUp: followUpChanged ? nextFollowUp || null : undefined,
			});
			onSaved();
		} catch (caught) {
			if (caught instanceof SessionExpiredError) {
				navigate('/login', { replace: true });
				return;
			}
			setError('Could not save. Check the date and try again.');
			setSaving(false);
		}
	}

	return (
		<form className="form" aria-label="Change stage or follow-up" onSubmit={submit}>
			<StageField autoFocus={focusOn === 'stage'} value={nextStage} onChange={setNextStage} />
			<Field label="Next follow-up">
				<input
					type="date"
					autoFocus={focusOn === 'followUp'}
					value={nextFollowUp}
					onChange={(e) => setChosenFollowUp(e.target.value)}
				/>
			</Field>
			<FormError message={error} />
			<div className="actions">
				<Button
					variant="primary"
					type="submit"
					disabled={saving || (!stageChanged && !followUpChanged)}
				>
					{saving ? 'Saving...' : 'Save'}
				</Button>
				<Button onClick={onCancel}>Cancel</Button>
			</div>
		</form>
	);
}
