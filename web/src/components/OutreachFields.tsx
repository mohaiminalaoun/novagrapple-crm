import { CHANNELS, type Direction } from '../api/outreach';
import type { EntryDraft } from '../data/entryDraft';
import { ChoiceGroup } from './ChoiceGroup';
import { Field } from './Field';

const DIRECTIONS: Record<Direction, string> = {
	sent: 'Sent to them',
	received: 'Received from them',
};

const TIMINGS = { now: 'Now', earlier: 'Earlier' };

type OutreachFieldsProps = {
	draft: EntryDraft;
	onChange: (draft: EntryDraft) => void;
	/** A saved message always has a date, so "Now" is not offered. */
	isEditing?: boolean;
};

export function OutreachFields({ draft, onChange, isEditing }: OutreachFieldsProps) {
	const update = (changes: Partial<EntryDraft>) => onChange({ ...draft, ...changes });

	return (
		<>
			<ChoiceGroup
				label="Direction"
				options={DIRECTIONS}
				value={draft.direction}
				onChange={(direction) => update({ direction })}
			/>
			<ChoiceGroup
				label="Channel"
				options={CHANNELS}
				value={draft.channel}
				onChange={(channel) => update({ channel })}
			/>
			{!isEditing && (
				<ChoiceGroup
					label="When"
					options={TIMINGS}
					value={draft.timing}
					onChange={(timing) => update({ timing })}
				/>
			)}
			{draft.timing === 'earlier' && (
				<Field label="Date and time">
					<input
						type="datetime-local"
						required
						value={draft.when}
						onChange={(e) => update({ when: e.target.value })}
					/>
				</Field>
			)}
			<Field label="Message">
				<textarea
					placeholder="Hi Jordan, are you taking new students?"
					rows={3}
					maxLength={5000}
					value={draft.message}
					onChange={(e) => update({ message: e.target.value })}
				/>
			</Field>
			<Field label="Note">
				<textarea
					placeholder="Seemed interested, try again after New Year"
					rows={2}
					maxLength={2000}
					value={draft.note}
					onChange={(e) => update({ note: e.target.value })}
				/>
			</Field>
		</>
	);
}
