import { z } from 'zod';

// A calendar date with no time zone. Null clears the follow-up.
export const followUpOnSchema = z.iso
	.date()
	.refine((date) => date >= '2000-01-01')
	.nullable();
