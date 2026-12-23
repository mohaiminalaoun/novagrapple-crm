import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { fetchAllProspects, SessionExpiredError, type ListedProspect } from '../api/prospects';
import { Button } from '../components/Button';
import { PageHeader } from '../components/PageHeader';
import { followUpLabel } from '../data/format';
import { localDate, STAGES } from '../data/prospects';

function ProspectRow({ prospect, today }: { prospect: ListedProspect; today: string }) {
	const { id, name, gym, city, handle, phone, email, stage, followUp } = prospect;
	return (
		<li>
			<Link className="row" to={`/prospects/${id}`}>
				<span className="avatar" aria-hidden="true">
					{name[0]}
				</span>
				<div className="who">
					<strong>{name}</strong>
					<span>{gym || city || handle || email || phone}</span>
				</div>
				<div className="meta">
					<span className="stage">{stage}</span>
					{followUp && (
						<span className={followUp <= today ? 'due' : 'later'}>
							{followUpLabel(followUp, today)}
						</span>
					)}
				</div>
			</Link>
		</li>
	);
}

function useAllProspects() {
	const navigate = useNavigate();
	const [prospects, setProspects] = useState<ListedProspect[]>();
	const [failed, setFailed] = useState(false);
	const [attempt, setAttempt] = useState(0);

	useEffect(() => {
		const controller = new AbortController();
		setFailed(false);
		fetchAllProspects(controller.signal)
			.then(setProspects)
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
		// navigate changes identity on every URL change, which would refetch on each keystroke.
	}, [attempt]);

	return { prospects, failed, retry: () => setAttempt((current) => current + 1) };
}

export function ProspectsPage() {
	const { prospects, failed, retry } = useAllProspects();
	const [params, setParams] = useSearchParams();
	const query = params.get('q') ?? '';
	const stage = params.get('stage') ?? '';
	const today = localDate();

	function setFilter(key: string, value: string) {
		setParams(
			(current) => {
				const next = new URLSearchParams(current);
				if (value) {
					next.set(key, value);
				} else {
					next.delete(key);
				}
				return next;
			},
			{ replace: true },
		);
	}

	if (failed) {
		return (
			<div className="status" role="alert">
				<p>Could not load prospects.</p>
				<Button onClick={retry}>Try again</Button>
			</div>
		);
	}
	if (!prospects) {
		return <p className="status">Loading...</p>;
	}

	const due = prospects
		.filter((p) => p.followUp && p.followUp <= today && p.stage !== 'Won' && p.stage !== 'Lost')
		.sort((a, b) => a.followUp!.localeCompare(b.followUp!));

	const needle = query.trim().toLowerCase();
	const visible = prospects.filter(
		(p) =>
			(!stage || p.stage === stage) &&
			[p.name, p.gym, p.city, p.handle, p.phone, p.email].some((v) =>
				v.toLowerCase().includes(needle),
			),
	);

	return (
		<>
			<PageHeader
				title="Prospects"
				actions={
					<Link className="button primary" to="/prospects/new">
						New prospect
					</Link>
				}
			/>
			<section className="section" aria-labelledby="due-heading">
				<h2 id="due-heading">Follow-ups due ({due.length})</h2>
				{due.length ? (
					<ul>
						{due.map((p) => (
							<ProspectRow key={p.id} prospect={p} today={today} />
						))}
					</ul>
				) : (
					<p className="empty">Nothing due today.</p>
				)}
			</section>

			<section className="section" aria-labelledby="all-heading">
				<h2 id="all-heading">All prospects</h2>
				<input
					type="search"
					aria-label="Search prospects"
					placeholder="Search name, gym, city or contact"
					value={query}
					onChange={(e) => setFilter('q', e.target.value)}
				/>
				<div className="choices" role="group" aria-label="Filter by stage">
					{['', ...STAGES].map((s) => (
						<button
							key={s}
							className="choice"
							type="button"
							aria-pressed={stage === s}
							onClick={() => setFilter('stage', s)}
						>
							{s || 'All'}
						</button>
					))}
				</div>
				{visible.length ? (
					<ul>
						{visible.map((p) => (
							<ProspectRow key={p.id} prospect={p} today={today} />
						))}
					</ul>
				) : (
					<p className="empty">
						{prospects.length
							? 'No prospects match these filters.'
							: 'No prospects yet.'}
					</p>
				)}
			</section>
		</>
	);
}
