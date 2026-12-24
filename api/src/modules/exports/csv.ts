export type CsvValue = string | null;

// Spreadsheets run text starting with these as a formula, and messages can hold text from strangers.
const FORMULA_START = /^\s*[=+\-@]/;

function toField(value: CsvValue) {
	const text = value ?? '';
	const safeText = FORMULA_START.test(text) ? `'${text}` : text;
	return `"${safeText.replaceAll('"', '""')}"`;
}

export function toCsv(headers: string[], rows: CsvValue[][]) {
	return [headers, ...rows].map((row) => `${row.map(toField).join(',')}\r\n`).join('');
}
