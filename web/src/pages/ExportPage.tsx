import { useState } from 'react';
import { useNavigate } from 'react-router';
import { fetchExport, type ExportName } from '../api/exports';
import { SessionExpiredError } from '../api/prospects';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { FormError } from '../components/FormError';
import { PageHeader } from '../components/PageHeader';
import { useBackToProspects } from '../data/listView';
import { localDate } from '../data/prospects';

const FILES: { name: ExportName; label: string }[] = [
	{ name: 'prospects', label: 'Download prospects' },
	{ name: 'messages', label: 'Download messages' },
	{ name: 'gyms', label: 'Download gyms' },
];

function saveFile(file: Blob, fileName: string) {
	const url = URL.createObjectURL(file);
	const link = document.createElement('a');
	link.href = url;
	link.download = fileName;
	link.click();
	// Revoking right away can cancel the download in some browsers.
	setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export function ExportPage() {
	const navigate = useNavigate();
	const back = useBackToProspects();
	const [downloading, setDownloading] = useState<ExportName>();
	const [error, setError] = useState('');

	async function download(name: ExportName) {
		setError('');
		setDownloading(name);
		try {
			saveFile(await fetchExport(name), `${name}-${localDate()}.csv`);
		} catch (caught) {
			if (caught instanceof SessionExpiredError) {
				navigate('/login', { replace: true });
				return;
			}
			setError('Could not download the file. Try again.');
		}
		setDownloading(undefined);
	}

	return (
		<>
			<PageHeader title="Export" back={back} />
			<div className="stack">
				<Card title="Download your data">
					<div className="actions">
						{FILES.map(({ name, label }) => (
							<Button
								key={name}
								disabled={downloading !== undefined}
								onClick={() => download(name)}
							>
								{downloading === name ? 'Downloading...' : label}
							</Button>
						))}
					</div>
					<FormError message={error} />
				</Card>
				<Card title="Open it in Google Sheets">
					<p className="note">
						In a blank sheet, choose File, Import, Upload and pick a file. Repeat for
						the other two, choosing "Insert new sheet(s)" so each gets its own tab.
					</p>
				</Card>
			</div>
		</>
	);
}
