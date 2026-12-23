import { z } from 'zod';
import { outreachChannel, outreachDirection } from '../../db/schema.ts';

const EARLIEST = Date.parse('2000-01-01T00:00:00Z');
// Allows for a user's clock running slightly ahead of the server's.
const FUTURE_TOLERANCE_MS = 5 * 60 * 1000;

// Postgres cannot store NUL characters.
function optionalText(maxLength: number) {
	return z
		.string()
		.trim()
		.max(maxLength)
		.refine((value) => !value.includes('\0'))
		.transform((value) => value || null)
		.nullish();
}

const occurredAt = z.iso
	.datetime({ offset: true })
	.transform((value) => new Date(value))
	.refine(
		(date) => date.getTime() >= EARLIEST && date.getTime() <= Date.now() + FUTURE_TOLERANCE_MS,
	);

export const newEntrySchema = z.object({
	channel: z.enum(outreachChannel.enumValues),
	direction: z.enum(outreachDirection.enumValues),
	occurredAt: occurredAt.optional(),
	message: optionalText(5000),
	note: optionalText(2000),
});
