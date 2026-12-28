export type LogFields = Record<string, string | number | boolean | undefined>;
export type Log = (level: 'info' | 'error', message: string, fields?: LogFields) => void;

export const writeLog: Log = (level, message, fields) => {
	const line = JSON.stringify({ time: new Date().toISOString(), level, message, ...fields });
	if (level === 'error') {
		console.error(line);
	} else {
		console.log(line);
	}
};

/** Full database errors include query parameters and row values, so only these are safe to log. */
export function describeError(error: unknown): LogFields {
	const { name, code, constraint } = ((error as Error)?.cause ?? error ?? {}) as LogFields;
	return { name, code, constraint };
}
