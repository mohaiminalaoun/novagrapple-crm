export type User = {
	id: string;
	name: string;
	email: string;
};

const UNREACHABLE = 'Could not reach the server. Try again.';

export async function getCurrentUser(): Promise<User | null> {
	const response = await fetch('/api/auth/me');
	if (response.status === 401) {
		return null;
	}
	if (!response.ok) {
		throw new Error(UNREACHABLE);
	}
	return (await response.json()).user;
}

function describeWait(seconds: number) {
	const minutes = Math.max(1, Math.ceil(seconds / 60));
	const unit = minutes === 1 ? 'minute' : 'minutes';
	return `Too many attempts. Try again in ${minutes} ${unit}.`;
}

export async function logIn(email: string, password: string): Promise<User> {
	const response = await fetch('/api/auth/login', {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({ email, password }),
	});
	if (response.status === 400 || response.status === 401) {
		throw new Error('Invalid email or password');
	}
	if (response.status === 429) {
		throw new Error(describeWait(Number(response.headers.get('retry-after'))));
	}
	if (response.status === 503) {
		throw new Error('The server is busy. Try again in a few seconds.');
	}
	if (!response.ok) {
		throw new Error(UNREACHABLE);
	}
	return (await response.json()).user;
}

export async function logOut() {
	const response = await fetch('/api/auth/logout', { method: 'POST' });
	if (!response.ok) {
		throw new Error(UNREACHABLE);
	}
}
