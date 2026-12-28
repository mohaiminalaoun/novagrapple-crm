import { sql, type AnyColumn } from 'drizzle-orm';
import { z } from 'zod';
import { decodeCursor } from './cursor.ts';

export const cursorParameter = z
	.string()
	.max(200)
	.transform((value, context) => {
		const cursor = decodeCursor(value);
		if (!cursor) {
			context.addIssue({ code: 'custom', message: 'Invalid cursor' });
			return z.NEVER;
		}
		return cursor;
	});

export const listQuerySchema = z.object({
	limit: z.coerce.number().int().min(1).max(100).default(50),
	cursor: cursorParameter.optional(),
});

// A JavaScript Date keeps only milliseconds, which would make the cursor skip rows.
export function exactTime(column: AnyColumn) {
	return sql<string>`to_char(
		${column} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'
	)`;
}
