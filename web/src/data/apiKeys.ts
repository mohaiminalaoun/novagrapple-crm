export type ApiKey = {
	id: string;
	name: string;
	expiresAt: string;
	lastUsedAt: string | null;
	createdAt: string;
};

const dateFormat = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium' });

export function formatDate(time: string) {
	return dateFormat.format(new Date(time));
}

export function isExpired({ expiresAt }: ApiKey, now = new Date()) {
	return new Date(expiresAt) <= now;
}
