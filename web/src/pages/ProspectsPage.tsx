import { Link, useSearchParams } from 'react-router';
import { followUpLabel } from '../data/format';
import { localDate, STAGES, type Prospect } from '../data/prospects';
import { useProspects } from '../data/store';

function ProspectRow({ prospect, today }: { prospect: Prospect; today: string }) {
	const { id, name, gym, city, handle, phone, email, stage, followUp } = prospect;
	return (
		<li>
			<Link className="row" to={`/prospects/${id}`}>
				<span className="avatar" aria-hidden="true">
					{name[0]}
				</span>
				<div className="who">
					<strong>{name}</strong>
					<span>{[gym, city].filter(Boolean).join(' · ')}</span>
					<span>{handle || email || phone}</span>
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

export function ProspectsPage() {
	const prospects = useProspects();
	// Filters live in the URL so they survive refresh and can be shared.
	const [params, setParams] = useSearchParams();
	const query = params.get('q') ?? '';
	const stage = params.get('stage') ?? '';
	const today = localDate();

	function setFilter(key: string, value: string) {
		setParams(
			(current) => {
				const next = new URLSearchParams(current);
				if (value) next.set(key, value);
				else next.delete(key);
				return next;
			},
			{ replace: true },
		);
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
			<div className="heading">
				<h1>Prospects</h1>
				<Link className="primary" to="/prospects/new">
					New prospect
				</Link>
			</div>
			<p className="note">Sample data. Nothing here is saved or sent.</p>

			<section className="card" aria-labelledby="due-heading">
				<h2 id="due-heading">Follow-ups due ({due.length})</h2>
				{due.length ? (
					<ul>
						{due.map((p) => (
							<ProspectRow key={p.id} prospect={p} today={today} />
						))}
					</ul>
				) : (
					<p className="empty">You're all caught up.</p>
				)}
			</section>

			<section className="card" aria-labelledby="all-heading">
				<h2 id="all-heading">All prospects</h2>
				<input
					type="search"
					aria-label="Search prospects"
					placeholder="Search name, gym, city or contact"
					value={query}
					onChange={(e) => setFilter('q', e.target.value)}
				/>
				<div className="chips" role="group" aria-label="Filter by stage">
					{['', ...STAGES].map((s) => (
						<button
							key={s}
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
					<p className="empty">No prospects match these filters.</p>
				)}
			</section>
		</>
	);
}
