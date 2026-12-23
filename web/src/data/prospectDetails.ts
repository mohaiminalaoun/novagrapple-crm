import type { DetailChanges } from '../api/prospects';
import type { GymMatch } from './gyms';

export type ProspectDetails = {
	name: string;
	handle: string;
	phone: string;
	email: string;
	gym: string;
	city: string;
};

export function trimDetails({ name, handle, phone, email, gym, city }: ProspectDetails) {
	return {
		name: name.trim(),
		handle: handle.trim(),
		phone: phone.trim(),
		email: email.trim(),
		gym: gym.trim(),
		city: city.trim(),
	};
}

/** Expects trimmed details. */
export function findDetailsError(
	{ name, handle, phone, email }: ProspectDetails,
	match?: GymMatch,
) {
	if (!name) {
		return 'Enter a name.';
	}
	if (!handle && !phone && !email) {
		return 'Add a handle, phone number or email.';
	}
	return match?.status === 'ambiguous' ? 'Enter the city of the gym.' : '';
}

type SavedDetails = ProspectDetails & { gymId: string | null };

function gymChanges(
	saved: SavedDetails,
	details: ProspectDetails,
	match?: GymMatch,
): DetailChanges {
	if (!details.gym) {
		return saved.gymId ? { gymId: null } : {};
	}
	if (match?.status === 'existing') {
		const { id, city } = match.gym;
		return id === saved.gymId ? {} : { gymId: id, city: details.city || city };
	}
	// The gym list may not have loaded, so an untouched name must not count as a change.
	if (!match && details.gym === saved.gym) {
		return {};
	}
	// The API matches or creates a typed gym together with its city.
	return { gym: details.gym, city: details.city };
}

/** Only what changed, so saving cannot overwrite someone else's edit to another field. */
export function detailChanges(
	saved: SavedDetails,
	edited: ProspectDetails,
	match?: GymMatch,
): DetailChanges {
	const details = trimDetails(edited);
	const changes: DetailChanges = {};
	for (const key of ['name', 'handle', 'phone', 'email', 'city'] as const) {
		if (details[key] !== saved[key]) {
			changes[key] = details[key];
		}
	}
	return { ...changes, ...gymChanges(saved, details, match) };
}
