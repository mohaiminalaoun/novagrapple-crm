import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { fetchProspect, SessionExpiredError } from '../api/prospects';
import { Button } from '../components/Button';
import { PageHeader } from '../components/PageHeader';
import { followUpLabel } from '../data/format';
import { instagramDmUrl } from '../data/instagram';
import { localDate } from '../data/prospects';
import { OutreachSection } from './OutreachSection';
import { StandingForm } from './StandingForm';

const addedTime = new Intl.DateTimeFormat('en-US', {
	month: 'short',
	day: 'numeric',
});

type ProspectDetail = NonNullable<Awaited<ReturnType<typeof fetchProspect>>>;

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

const back = { to: '/prospects', label: 'Prospects' };

export function ProspectDetailPage() {
	const { id } = useParams();
	const { prospect, failed, reload } = useProspect(id!);
	const today = localDate();
	const [openForm, setOpenForm] = useState<'outreach' | 'standing'>();

	if (failed) {
		return (
			<div className="status" role="alert">
				<p>Could not load this prospect.</p>
				<Button onClick={reload}>Try again</Button>
			</div>
		);
	}
	if (prospect === undefined) {
		return <p className="status">Loading...</p>;
	}
	if (prospect === null) {
		return <PageHeader back={back} title="Prospect not found" />;
	}

	const { name, gym, city, handle, phone, email, stage, followUp, addedAt } = prospect;
	const dmUrl = instagramDmUrl(handle);
	// Only one gold button may show, and the open form brings its own.
	const dmVariant = openForm ? 'outline' : 'primary';

	const details = (
		<>
			<span className="stage">{stage}</span>{' '}
			{[gym, city, handle, phone, email].filter(Boolean).join(' · ')} · Added{' '}
			<time dateTime={addedAt}>{addedTime.format(new Date(addedAt))}</time>
		</>
	);
	const actions = (
		<>
			{dmUrl && (
				<a className={`button ${dmVariant}`} href={dmUrl} target="_blank" rel="noreferrer">
					Open Instagram DM
				</a>
			)}
			{!openForm && (
				<Button
					variant={dmUrl ? 'outline' : 'primary'}
					onClick={() => setOpenForm('outreach')}
				>
					Log outreach
				</Button>
			)}
		</>
	);

	return (
		<>
			<PageHeader back={back} title={name} details={details} actions={actions} />
			<section className="section" aria-labelledby="follow-up-heading">
				<h2 id="follow-up-heading">Next follow-up</h2>
				<p className={followUp && followUp <= today ? 'due' : 'empty'}>
					{followUp ? followUpLabel(followUp, today) : 'None scheduled.'}
				</p>
				{openForm === 'standing' ? (
					<StandingForm
						key={prospect.id}
						prospectId={prospect.id}
						stage={stage}
						followUp={followUp}
						onSaved={() => {
							reload();
							setOpenForm(undefined);
						}}
						onCancel={() => setOpenForm(undefined)}
					/>
				) : (
					!openForm && (
						<Button onClick={() => setOpenForm('standing')}>
							Change stage or follow-up
						</Button>
					)
				)}
			</section>
			<OutreachSection
				key={prospect.id}
				prospectId={prospect.id}
				stage={stage}
				followUp={followUp}
				isLogging={openForm === 'outreach'}
				onSaved={reload}
				onClose={() => setOpenForm(undefined)}
			/>
		</>
	);
}
