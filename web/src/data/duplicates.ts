// Matching rules for duplicate prevention. The backend must enforce the same rules.
export interface ContactFields {
	name: string;
	handle: string;
	phone: string;
	email: string;
}

/** "@Name", "name" and "https://instagram.com/name/" all compare equal. */
export function normalizeHandle(value: string) {
	return value
		.trim()
		.toLowerCase()
		.replace(/^(https?:\/\/)?(www\.)?instagram\.com\//, '')
		.replace(/[/?#].*$/, '')
		.replace(/^@+/, '');
}

export const normalizeEmail = (value: string) => value.trim().toLowerCase();

/** Digits only, ignoring a leading US country code. */
export function normalizePhone(value: string) {
	const digits = value.replace(/\D/g, '');
	return digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : digits;
}

const normalizeName = (value: string) => value.trim().toLowerCase().replace(/\s+/g, ' ');

export function findDuplicates<T extends ContactFields>(input: ContactFields, existing: T[]) {
	const same = (normalize: (v: string) => string, a: string, b: string) =>
		normalize(a) !== '' && normalize(a) === normalize(b);

	const exact = existing.find(
		(p) =>
			same(normalizeHandle, input.handle, p.handle) ||
			same(normalizeEmail, input.email, p.email) ||
			same(normalizePhone, input.phone, p.phone),
	);
	const sameName = existing.find((p) => same(normalizeName, input.name, p.name));
	return { exact, sameName };
}
