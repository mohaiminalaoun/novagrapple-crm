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
