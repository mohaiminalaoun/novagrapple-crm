import { STAGE_LABELS, STAGES, type Stage } from '../data/prospects';
import { Field } from './Field';

type StageFieldProps = {
	value: Stage;
	onChange: (stage: Stage) => void;
	autoFocus?: boolean;
};

export function StageField({ value, onChange, autoFocus }: StageFieldProps) {
	return (
		<Field label="Stage">
			<select
				autoFocus={autoFocus}
				value={value}
				onChange={(e) => onChange(e.target.value as Stage)}
			>
				{STAGES.map((stage) => (
					<option key={stage} value={stage}>
						{STAGE_LABELS[stage]}
					</option>
				))}
			</select>
		</Field>
	);
}
