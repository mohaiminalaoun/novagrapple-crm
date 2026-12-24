import { SessionExpiredError } from './prospects';

export type ExportName = 'prospects' | 'messages' | 'gyms';

export async function fetchExport(name: ExportName) {
	const response = await fetch(`/api/exports/${name}.csv`);
	if (response.status === 401) {
		throw new SessionExpiredError();
	}
	if (!response.ok) {
		throw new Error(`Exporting ${name} failed with status ${response.status}`);
	}
	return response.blob();
}
