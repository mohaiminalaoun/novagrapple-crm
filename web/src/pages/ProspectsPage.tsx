import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { fetchAllProspects, SessionExpiredError, type ListedProspect } from '../api/prospects';
import { ButtonLink } from '../components/Button';
import { Card } from '../components/Card';
import { ChoiceGroup } from '../components/ChoiceGroup';
import { FollowUpDate } from '../components/FollowUpDate';
import { LoadError } from '../components/LoadError';
import { PageHeader } from '../components/PageHeader';
import { StageTag } from '../components/StageTag';
import { localDate, STAGE_LABELS, STAGES, type Stage } from '../data/prospects';

type RowProps = { prospect: ListedProspect; today: string };

function DueRow({ prospect, today }: RowProps) {
	const { id, name, gym, city, followUp } = prospect;
	const url = `/prospects/${id}`;
	return (
		<li className="due-row">
			<div className="who">
				<Link className="link" to={url}>
					{name}
				</Link>
				<span>{gym || city}</span>
			</div>
			<FollowUpDate date={followUp} today={today} />
			<ButtonLink
				to={url}
				state={{ openForm: 'outreach' }}
				aria-label={`Log outreach with ${name}`}
			>
				Log outreach
			</ButtonLink>
		</li>
	);
}

function ProspectRow({ prospect, today }: RowProps) {
	const { id, name, gym, city, handle, phone, email, stage, followUp } = prospect;
	return (
		<tr>
			<td className="who">
				<Link className="row-link" to={`/prospects/${id}`}>
					{name}
				</Link>
				<span>{gym || handle || email || phone}</span>
			</td>
			<td>
				<StageTag stage={stage} />
			</td>
			<td className="city">{city}</td>
			<td>
				<FollowUpDate date={followUp} today={today} />
			</td>
		</tr>
	);
}

function stageOptions(prospects: ListedProspect[]) {
	const options = { '': `All ${prospects.length}` } as Record<'' | Stage, string>;
	for (const stage of STAGES) {
		const count = prospects.filter((p) => p.stage === stage).length;
		options[stage] = `${STAGE_LABELS[stage]} ${count}`;
	}
	return options;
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
	const stage = STAGES.find((s) => s === params.get('stage')) ?? '';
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
		return <LoadError message="Could not load prospects." onRetry={retry} />;
	}
	if (!prospects) {
		return <p className="status">Loading...</p>;
	}

	const due = prospects
		.filter((p) => p.followUp && p.followUp <= today)
		.sort((a, b) => a.followUp!.localeCompare(b.followUp!));

	const needle = query.trim().toLowerCase();
	const matches = prospects.filter((p) =>
		[p.name, p.gym, p.city, p.handle, p.phone, p.email].some((v) =>
			v.toLowerCase().includes(needle),
		),
	);
	const visible = matches.filter((p) => !stage || p.stage === stage);

	return (
		<>
			<PageHeader
				title="Prospects"
				actions={
					<>
						<ButtonLink to="/export">Export</ButtonLink>
						<ButtonLink variant="primary" to="/prospects/new">
							New prospect
						</ButtonLink>
					</>
				}
			/>
			<Card title="Follow-ups due" count={due.length}>
				{due.length ? (
					<ul>
						{due.map((p) => (
							<DueRow key={p.id} prospect={p} today={today} />
						))}
					</ul>
				) : (
					<p className="note">Nothing due today.</p>
				)}
			</Card>
			<section className="directory" aria-labelledby="all-heading">
				<div className="directory-head">
					<h2 id="all-heading">
						All prospects <span className="count">{prospects.length}</span>
					</h2>
					<input
						type="search"
						aria-label="Search prospects"
						placeholder="Search name, gym or city"
						value={query}
						onChange={(e) => setFilter('q', e.target.value)}
					/>
				</div>
				<ChoiceGroup
					label="Filter by stage"
					hideLabel
					options={stageOptions(matches)}
					value={stage}
					onChange={(value) => setFilter('stage', value)}
				/>
				{visible.length ? (
					<div className="table-frame">
						<table>
							<thead>
								<tr>
									<th scope="col">Instructor</th>
									<th scope="col">Stage</th>
									<th scope="col" className="city">
										City
									</th>
									<th scope="col">Next follow-up</th>
								</tr>
							</thead>
							<tbody>
								{visible.map((p) => (
									<ProspectRow key={p.id} prospect={p} today={today} />
								))}
							</tbody>
						</table>
					</div>
				) : (
					<p className="note">
						{prospects.length
							? 'No prospects match these filters.'
							: 'No prospects yet.'}
					</p>
				)}
			</section>
		</>
	);
}
