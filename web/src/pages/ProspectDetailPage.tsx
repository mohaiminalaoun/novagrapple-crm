import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { fetchProspect, SessionExpiredError } from '../api/prospects';
import { followUpLabel } from '../data/format';
import { instagramDmUrl } from '../data/instagram';
import { localDate } from '../data/prospects';
import { OutreachSection } from './OutreachSection';

const addedTime = new Intl.DateTimeFormat('en-US', {
	dateStyle: 'medium',
	timeStyle: 'short',
});

type ProspectDetail = NonNullable<Awaited<ReturnType<typeof fetchProspect>>>;

function useProspect(id: string) {
	const navigate = useNavigate();
	const [prospect, setProspect] = useState<ProspectDetail | null>();
	const [failed, setFailed] = useState(false);
	const [attempt, setAttempt] = useState(0);

	useEffect(() => {
		const controller = new AbortController();
		setProspect(undefined);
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

	return { prospect, failed, retry: () => setAttempt((current) => current + 1) };
}

const back = (
	<Link className="back" to="/prospects">
		← Prospects
	</Link>
);

export function ProspectDetailPage() {
	const { id } = useParams();
	const { prospect, failed, retry } = useProspect(id!);
	const today = localDate();

	if (failed) {
		return (
			<div className="status" role="alert">
				<p>Could not load this prospect.</p>
				<button type="button" onClick={retry}>
					Try again
				</button>
			</div>
		);
	}
	if (prospect === undefined) {
		return <p className="status">Loading...</p>;
	}
	if (prospect === null) {
		return (
			<>
				{back}
				<h1>Prospect not found</h1>
			</>
		);
	}

	const { name, gym, city, handle, phone, email, stage, followUp, addedAt } = prospect;
	const dmUrl = instagramDmUrl(handle);

	return (
		<>
			{back}
			<h1>{name}</h1>
			<p className="note">
				{[gym, city, handle, phone, email].filter(Boolean).join(' · ')} ·{' '}
				<span className="stage">{stage}</span>
			</p>
			<p className="note">
				Added <time dateTime={addedAt}>{addedTime.format(new Date(addedAt))}</time>
			</p>
			{dmUrl && (
				<p>
					<a className="primary" href={dmUrl} target="_blank" rel="noreferrer">
						Open Instagram DM
					</a>
				</p>
			)}

			<section className="card" aria-labelledby="follow-up-heading">
				<h2 id="follow-up-heading">Next follow-up</h2>
				<p className={followUp && followUp <= today ? 'due' : 'empty'}>
					{followUp ? followUpLabel(followUp, today) : 'None scheduled.'}
				</p>
			</section>
			<OutreachSection key={prospect.id} prospectId={prospect.id} />
		</>
	);
}
