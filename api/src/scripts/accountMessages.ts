import { z } from 'zod';

const UNIQUE_VIOLATION = '23505';

// Says which it was, because a misspelled name would hide everyone else's data.
export function describeCreated({ isNewOrganization }: { isNewOrganization: boolean }) {
	return isNewOrganization
		? 'Account created in a new organization'
		: 'Account added to the existing organization';
}

export function describeFailure(error: unknown) {
	if (error instanceof z.ZodError) {
		return z.prettifyError(error);
	}
	const cause = (error as { cause?: { code?: string; message?: string } }).cause;
	if (cause?.code === UNIQUE_VIOLATION) {
		return 'An account with that email already exists';
	}
	return `Could not create the account: ${cause?.message ?? (error as Error).message}`;
}
