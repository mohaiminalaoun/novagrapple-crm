import { z } from 'zod';
import type { ProspectCursor } from './prospects.repository.ts';

const cursorSchema = z.tuple([z.iso.datetime(), z.uuid()]);

export function encodeCursor({ createdAt, id }: ProspectCursor): string {
	return Buffer.from(JSON.stringify([createdAt, id])).toString('base64url');
}

export function decodeCursor(cursor: string): ProspectCursor | undefined {
	try {
		const json = Buffer.from(cursor, 'base64url').toString();
		const [createdAt, id] = cursorSchema.parse(JSON.parse(json));
		return { createdAt, id };
	} catch {
		return undefined;
	}
}
