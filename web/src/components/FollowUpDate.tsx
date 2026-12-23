import { followUpLabel, followUpStatus, formatDay } from '../data/format';

type FollowUpDateProps = {
	date: string | null;
	today: string;
	/** Adds the due date to a late follow-up. */
	detailed?: boolean;
};

export function FollowUpDate({ date, today, detailed }: FollowUpDateProps) {
	if (!date) {
		return <span className="follow-up">None</span>;
	}
	const status = followUpStatus(date, today);
	return (
		<time className="follow-up" data-status={status} dateTime={date}>
			{followUpLabel(date, today)}
			{detailed && status === 'late' && `, due ${formatDay(date)}`}
		</time>
	);
}
