import { z } from 'zod';

// Postgres cannot store NUL characters.
export const text = z
	.string()
	.trim()
	.max(200)
	.refine((value) => !value.includes('\0'));

export const optionalText = text.transform((value) => value || null).nullish();
