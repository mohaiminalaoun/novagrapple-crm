import { useState } from 'react';
import { fetchApiKeys } from '../api/apiKeys';
import { Button } from '../components/Button';
import { LoadError } from '../components/LoadError';
import { PageHeader } from '../components/PageHeader';
import { formatDate, isExpired, type ApiKey } from '../data/apiKeys';
import { useLoaded } from '../data/useLoaded';
import { CreatedKeyCard, CreateKeyCard, type CreatedKey } from './NewKeyCard';
import { RevokeKeyDialog } from './RevokeKeyDialog';

function KeyTable({ apiKeys, onRevoke }: { apiKeys: ApiKey[]; onRevoke: (key: ApiKey) => void }) {
	return (
		<div className="table-frame">
			<table>
				<thead>
					<tr>
						<th scope="col">Key</th>
						<th scope="col">Last used</th>
						<th scope="col">Expires</th>
						<th scope="col">
							<span className="visually-hidden">Actions</span>
						</th>
					</tr>
				</thead>
				<tbody>
					{apiKeys.map((apiKey) => (
						<tr key={apiKey.id}>
							<td className="who">
								<strong>{apiKey.name}</strong>
								<span>Created {formatDate(apiKey.createdAt)}</span>
							</td>
							<td>{apiKey.lastUsedAt ? formatDate(apiKey.lastUsedAt) : 'Never'}</td>
							<td>
								{isExpired(apiKey) ? (
									<span className="error">Expired</span>
								) : (
									formatDate(apiKey.expiresAt)
								)}
							</td>
							<td className="row-action">
								<button
									className="link"
									type="button"
									aria-label={`Revoke ${apiKey.name}`}
									onClick={() => onRevoke(apiKey)}
								>
									Revoke
								</button>
							</td>
						</tr>
					))}
				</tbody>
			</table>
		</div>
	);
}

export function AiAccessPage() {
	const { data: apiKeys, failed, reload } = useLoaded(fetchApiKeys);
	const [created, setCreated] = useState<CreatedKey>();
	const [revoking, setRevoking] = useState<ApiKey>();

	function showCreated(newKey: CreatedKey) {
		setCreated(newKey);
		reload();
	}

	function finishRevoking() {
		if (created?.apiKey.id === revoking?.id) {
			setCreated(undefined);
		}
		setRevoking(undefined);
		reload();
	}

	return (
		<>
			<PageHeader title="AI access" />
			<div className="stack">
				{created ? (
					<CreatedKeyCard created={created} onDone={() => setCreated(undefined)} />
				) : (
					<CreateKeyCard onCreated={showCreated} />
				)}
				{/* Kept apart from the card above, so a failed reload cannot hide a new key. */}
				{failed && <LoadError message="Could not load your keys." onRetry={reload} />}
				{!failed && !apiKeys && <p className="status">Loading...</p>}
				{!failed && apiKeys?.length === 0 && <p className="note">No keys yet.</p>}
				{!failed && apiKeys && apiKeys.length > 0 && (
					<KeyTable apiKeys={apiKeys} onRevoke={setRevoking} />
				)}
			</div>
			{revoking && (
				<RevokeKeyDialog
					apiKey={revoking}
					onRevoked={finishRevoking}
					onClose={() => setRevoking(undefined)}
				/>
			)}
		</>
	);
}
