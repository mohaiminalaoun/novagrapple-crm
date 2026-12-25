import { writeLog, type Log } from '../src/log.ts';

export const logFailures: Log = (level, message, fields) => {
	if (level === 'error') {
		writeLog(level, message, fields);
	}
};
