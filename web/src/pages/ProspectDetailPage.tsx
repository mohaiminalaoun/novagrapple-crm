import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { fetchProspect, SessionExpiredError } from '../api/prospects';
import { Button, ButtonLink } from '../components/Button';
import { Card } from '../components/Card';
import { LoadError } from '../components/LoadError';
import { PageHeader } from '../components/PageHeader';
import { StageTag } from '../components/StageTag';
import { instagramDmUrl } from '../data/instagram';
import { useBackToProspects } from '../data/listView';
import { localDate } from '../data/prospects';
import { FollowUpCard } from './FollowUpCard';
import { OutreachSection } from './OutreachSection';
import { ProfileCard } from './ProfileCard';
import { ProfileForm } from './ProfileForm';

type OpenForm = 'outreach' | 'stage' | 'followUp' | 'profile';

export type ProspectDetail = NonNullable<Awaited<ReturnType<typeof fetchProspect>>>;

function useProspect(id: string) {
	const navigate = useNavigate();
	const [prospect, setProspect] = useState<ProspectDetail | null>();
	const [failed, setFailed] = useState(false);
	const [attempt, setAttempt] = useState(0);

	useEffect(() => {
		const controller = new AbortController();
		// A reload keeps the current details on screen, so the page does not flash.
		setProspect((shown) => (shown?.id === id ? shown : undefined));
		setFailed(false);
		fetchProspect(id, controller.signal)
			.then(setProspect)
			.catch((error) => {
				if (controller.signal.aborted) {
					return;
				}
				if (error instanceof SessionExpiredError) {
					navigate('/login', { replace: true });
					return;
				}
				setFailed(true);
			});
		return () => controller.abort();
	}, [id, attempt]);

	return { prospect, failed, reload: () => setAttempt((current) => current + 1) };
}

export function ProspectDetailPage() {
	const { id } = useParams();
	const { prospect, failed, reload } = useProspect(id!);
	const back = useBackToProspects();
	const today = localDate();
	const [openForm, setOpenForm] = useState<OpenForm | undefined>(useLocation().state?.openForm);

	if (failed) {
		return <LoadError message="Could not load this prospect." onRetry={reload} />;
	}
	if (prospect === undefined) {
		return <p className="status">Loading...</p>;
	}
	if (prospect === null) {
		return <PageHeader back={back} title="Prospect not found" />;
	}

	const { name, gym, gymId, city, handle, stage, followUp } = prospect;
	const dmUrl = instagramDmUrl(handle);
	const closeForm = () => setOpenForm(undefined);

	const details = (
		<>
			<StageTag stage={stage} />
			{gymId && (
				<Link className="link" to={`/gyms/${gymId}`}>
					{gym}
				</Link>
			)}
			{city && <span>{city}</span>}
		</>
	);
	const actions = (
		<>
			{!openForm && (
				<Button
					variant={dmUrl ? 'outline' : 'primary'}
					onClick={() => setOpenForm('outreach')}
				>
					Log outreach
				</Button>
			)}
			{dmUrl && (
				<ButtonLink
					// Keep the open form's submit action prominent.
					variant={openForm ? 'outline' : 'primary'}
					to={dmUrl}
					target="_blank"
					rel="noreferrer"
				>
					Open Instagram DM
				</ButtonLink>
			)}
		</>
	);

	return (
		<>
			<PageHeader back={back} title={name} details={details} actions={actions} />
			<div className="record-grid">
				<div className="stack">
					<FollowUpCard
						key={prospect.id}
						prospect={prospect}
						today={today}
						editing={
							openForm === 'stage' || openForm === 'followUp' ? openForm : undefined
						}
						onReschedule={() => setOpenForm('followUp')}
						locked={openForm === 'outreach' || openForm === 'profile'}
						onChanged={reload}
						onClose={closeForm}
					/>
					{openForm === 'profile' ? (
						<Card title="Edit profile">
							<ProfileForm
								prospect={prospect}
								onSaved={() => {
									reload();
									closeForm();
								}}
								onCancel={closeForm}
							/>
						</Card>
					) : (
						<ProfileCard
							prospect={prospect}
							onChangeStage={openForm ? undefined : () => setOpenForm('stage')}
							onEdit={openForm ? undefined : () => setOpenForm('profile')}
						/>
					)}
				</div>
				<OutreachSection
					key={prospect.id}
					prospectId={prospect.id}
					name={name}
					stage={stage}
					followUp={followUp}
					isLogging={openForm === 'outreach'}
					onSaved={reload}
					onClose={closeForm}
				/>
			</div>
		</>
	);
}
