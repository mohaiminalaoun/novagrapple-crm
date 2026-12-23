import type { ReactNode } from 'react';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { instagramProfileUrl, instagramUsername } from '../data/instagram';
import { STAGE_LABELS } from '../data/prospects';
import type { ProspectDetail } from './ProspectDetailPage';

const addedFormat = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium' });

function ProfileRow({ label, children }: { label: string; children: ReactNode }) {
	return (
		<div className="profile-row">
			<dt>{label}</dt>
			<dd>{children}</dd>
		</div>
	);
}

type ProfileCardProps = {
	prospect: ProspectDetail;
	/** Both are left out while a form is open, so switching cannot discard it. */
	onChangeStage?: () => void;
	onEdit?: () => void;
};

export function ProfileCard({ prospect, onChangeStage, onEdit }: ProfileCardProps) {
	const { stage, handle, phone, email, addedAt } = prospect;
	const username = instagramUsername(handle);

	return (
		<Card title="Profile">
			<dl>
				<ProfileRow label="Stage">
					{STAGE_LABELS[stage]}{' '}
					{onChangeStage && (
						<button
							className="link"
							type="button"
							aria-label="Change stage"
							onClick={onChangeStage}
						>
							Change
						</button>
					)}
				</ProfileRow>
				{username && (
					<ProfileRow label="Instagram">
						<a
							className="link"
							href={instagramProfileUrl(username)}
							target="_blank"
							rel="noreferrer"
						>
							@{username}
						</a>
					</ProfileRow>
				)}
				{handle && !username && <ProfileRow label="Handle">{handle}</ProfileRow>}
				{phone && (
					<ProfileRow label="Phone">
						<a className="link" href={`tel:${phone}`}>
							{phone}
						</a>
					</ProfileRow>
				)}
				{email && (
					<ProfileRow label="Email">
						<a className="link" href={`mailto:${email}`}>
							{email}
						</a>
					</ProfileRow>
				)}
				<ProfileRow label="Added">
					<time dateTime={addedAt}>{addedFormat.format(new Date(addedAt))}</time>
				</ProfileRow>
			</dl>
			{onEdit && (
				<div className="actions">
					<Button onClick={onEdit}>Edit profile</Button>
				</div>
			)}
		</Card>
	);
}
