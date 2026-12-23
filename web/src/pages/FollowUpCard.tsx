import { useState } from 'react';
import { useNavigate } from 'react-router';
import { SessionExpiredError, updateProspect } from '../api/prospects';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { FollowUpDate } from '../components/FollowUpDate';
import { FormError } from '../components/FormError';
import { followUpStatus } from '../data/format';
import type { ProspectDetail } from './ProspectDetailPage';
import { StandingForm } from './StandingForm';

type FollowUpCardProps = {
	prospect: ProspectDetail;
	today: string;
	/** The field to edit first, when the form is open. */
	editing?: 'stage' | 'followUp';
	/** Hides the actions while another form is open, so they cannot discard it. */
	locked: boolean;
	onReschedule: () => void;
	onChanged: () => void;
	onClose: () => void;
};

export function FollowUpCard({
	prospect,
	today,
	editing,
	locked,
	onReschedule,
	onChanged,
	onClose,
}: FollowUpCardProps) {
	const { id, stage, followUp } = prospect;
	const navigate = useNavigate();
	const [error, setError] = useState('');
	const [saving, setSaving] = useState(false);
	const isLate = followUp !== null && followUpStatus(followUp, today) === 'late';

	async function markDone() {
		setError('');
		setSaving(true);
		try {
			await updateProspect(id, { followUp: null });
			onChanged();
		} catch (caught) {
			if (caught instanceof SessionExpiredError) {
				navigate('/login', { replace: true });
				return;
			}
			setError('Could not save. Try again.');
		}
		setSaving(false);
	}

	if (editing) {
		return (
			<Card title="Stage and follow-up">
				<StandingForm
					key={editing}
					prospectId={id}
					stage={stage}
					followUp={followUp}
					focusOn={editing}
					onSaved={() => {
						onChanged();
						onClose();
					}}
					onCancel={onClose}
				/>
			</Card>
		);
	}

	return (
		<Card title="Next follow-up" tone={isLate ? 'danger' : undefined}>
			{followUp ? (
				<FollowUpDate date={followUp} today={today} detailed />
			) : (
				<p className="note">None scheduled.</p>
			)}
			<FormError message={error} />
			{!locked && (
				<div className="actions">
					{followUp && (
						<Button onClick={markDone} disabled={saving}>
							{saving ? 'Saving...' : 'Mark done'}
						</Button>
					)}
					<Button onClick={onReschedule}>{followUp ? 'Reschedule' : 'Schedule'}</Button>
				</div>
			)}
		</Card>
	);
}
