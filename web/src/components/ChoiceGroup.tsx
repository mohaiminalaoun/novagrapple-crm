type ChoiceGroupProps<Value extends string> = {
	label: string;
	hideLabel?: boolean;
	options: Record<Value, string>;
	value: Value;
	onChange: (value: Value) => void;
};

export function ChoiceGroup<Value extends string>({
	label,
	hideLabel,
	options,
	value,
	onChange,
}: ChoiceGroupProps<Value>) {
	return (
		<fieldset className="choice-group">
			<legend className={hideLabel ? 'visually-hidden' : undefined}>{label}</legend>
			<div className="choices">
				{(Object.keys(options) as Value[]).map((option) => (
					<button
						key={option}
						className="choice"
						type="button"
						aria-pressed={option === value}
						onClick={() => onChange(option)}
					>
						{options[option]}
					</button>
				))}
			</div>
		</fieldset>
	);
}
