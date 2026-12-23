import { z } from 'zod';

export type PageCursor = { time: string; id: string };

const cursorSchema = z.tuple([z.iso.datetime(), z.uuid()]);

export function encodeCursor({ time, id }: PageCursor): string {
	return Buffer.from(JSON.stringify([time, id])).toString('base64url');
}

export function decodeCursor(cursor: string): PageCursor | undefined {
	try {
		const json = Buffer.from(cursor, 'base64url').toString();
		const [time, id] = cursorSchema.parse(JSON.parse(json));
		return { time, id };
	} catch {
		return undefined;
	}
}
