export type Gym = {
	id: string;
	name: string;
	city: string;
	handle: string;
};

const normalize = (value: string) => value.trim().toLowerCase();

export type GymMatch =
	{ status: 'existing'; gym: Gym } | { status: 'ambiguous' } | { status: 'new' };

/** Finds the gym meant by a typed name. Without a city, only a name used once is certain. */
export function matchGym(gyms: Gym[], name: string, city: string): GymMatch {
	const sameName = gyms.filter((gym) => normalize(gym.name) === normalize(name));
	const candidates = normalize(city)
		? sameName.filter((gym) => normalize(gym.city) === normalize(city))
		: sameName;
	if (candidates.length > 1) {
		return { status: 'ambiguous' };
	}
	return candidates[0] ? { status: 'existing', gym: candidates[0] } : { status: 'new' };
}

type SavedLink = { gymId: string | null; city: string };

/**
 * Finds the gym meant while editing a prospect. Their own gym stays unless the edit clearly
 * points to another one, because a prospect's city can differ from their gym's.
 */
export function matchEditedGym(
	gyms: Gym[],
	saved: SavedLink,
	name: string,
	city: string,
): GymMatch {
	const current = gyms.find((gym) => gym.id === saved.gymId);
	if (!current || normalize(current.name) !== normalize(name)) {
		return matchGym(gyms, name, city);
	}
	const match = matchGym(gyms, name, city);
	const isMove = !isSameCity(city, saved.city) && match.status === 'existing';
	return isMove ? match : { status: 'existing', gym: current };
}

/** Each city once, however it was capitalized, in alphabetical order. */
export function gymCities(gyms: Gym[]) {
	const cities = new Map<string, string>();
	for (const { city } of gyms) {
		if (city && !cities.has(normalize(city))) {
			cities.set(normalize(city), city);
		}
	}
	return [...cities.values()].sort((a, b) => a.localeCompare(b));
}

export function isSameCity(a: string, b: string) {
	return normalize(a) === normalize(b);
}
