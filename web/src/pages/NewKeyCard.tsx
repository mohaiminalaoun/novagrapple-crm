import { useRef, useState, type SubmitEvent } from 'react';
import { useNavigate } from 'react-router';
import { createApiKey, CreateKeyError } from '../api/apiKeys';
import { SessionExpiredError } from '../api/prospects';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { Field } from '../components/Field';
import { FormError } from '../components/FormError';
import type { ApiKey } from '../data/apiKeys';

export type CreatedKey = { key: string; apiKey: ApiKey };

export function CreateKeyCard({ onCreated }: { onCreated: (created: CreatedKey) => void }) {
	const navigate = useNavigate();
	const [name, setName] = useState('');
	const [error, setError] = useState('');
	const [creating, setCreating] = useState(false);

	async function submit(event: SubmitEvent<HTMLFormElement>) {
		event.preventDefault();
		setError('');
		setCreating(true);
		try {
			onCreated(await createApiKey(name));
		} catch (caught) {
			if (caught instanceof SessionExpiredError) {
				navigate('/login', { replace: true });
				return;
			}
			setError(
				caught instanceof CreateKeyError
					? caught.message
					: 'Could not create the key. Try again.',
			);
			setCreating(false);
		}
	}

	return (
		<Card title="Create a key">
			<p className="note">
				A key lets an AI assistant read your organization's prospects and messages. Give
				each assistant its own, so you can revoke one without affecting the others.
			</p>
			<form className="form" onSubmit={submit}>
				<Field label="Name">
					<input
						value={name}
						onChange={(e) => setName(e.target.value)}
						placeholder="Claude"
						required
						maxLength={120}
					/>
				</Field>
				<FormError message={error} />
				<div className="actions">
					<Button variant="primary" type="submit" disabled={creating}>
						{creating ? 'Creating...' : 'Create key'}
					</Button>
				</div>
			</form>
		</Card>
	);
}

export function CreatedKeyCard({ created, onDone }: { created: CreatedKey; onDone: () => void }) {
	const keyInput = useRef<HTMLInputElement>(null);
	const [copied, setCopied] = useState(false);
	const [error, setError] = useState('');

	async function copy() {
		setError('');
		try {
			await navigator.clipboard.writeText(created.key);
			setCopied(true);
		} catch {
			keyInput.current!.select();
			setError('Could not copy. The key is selected, so copy it with your keyboard.');
		}
	}

	return (
		<Card title={`Copy your "${created.apiKey.name}" key`}>
			<p role="status">
				This is the only time the key is shown. Anyone who has it can read your data, so
				paste it only into the assistant it is for.
			</p>
			<Field label="Key">
				<input
					ref={keyInput}
					className="secret"
					value={created.key}
					readOnly
					onFocus={(e) => e.target.select()}
				/>
			</Field>
			<FormError message={error} />
			<div className="actions">
				<Button variant="primary" autoFocus onClick={copy}>
					{copied ? 'Copied' : 'Copy key'}
				</Button>
				<Button onClick={onDone}>Done</Button>
			</div>
		</Card>
	);
}
