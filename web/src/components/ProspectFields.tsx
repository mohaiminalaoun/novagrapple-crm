import type { Gym, GymMatch } from '../data/gyms';
import type { ProspectDetails } from '../data/prospectDetails';
import { Field } from './Field';

function gymHint(match: GymMatch, city: string) {
	if (match.status === 'existing') {
		return `Saved gym${match.gym.city && ` in ${match.gym.city}`}.`;
	}
	if (match.status === 'ambiguous') {
		return 'Several saved gyms have this name. Enter the city.';
	}
	return city ? `New gym in ${city}.` : 'New gym. Enter the city to save it with the gym.';
}

type ProspectFieldsProps = {
	details: ProspectDetails;
	onChange: (details: ProspectDetails) => void;
	/** Undefined until the list has loaded. */
	gyms?: Gym[];
	gymMatch?: GymMatch;
};

export function ProspectFields({ details, onChange, gyms, gymMatch }: ProspectFieldsProps) {
	function field(key: keyof ProspectDetails) {
		return {
			value: details[key],
			onChange: (e: { target: { value: string } }) =>
				onChange({ ...details, [key]: e.target.value }),
		};
	}

	return (
		<>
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
				{gymMatch && gymHint(gymMatch, details.city.trim())}
			</p>
		</>
	);
}
