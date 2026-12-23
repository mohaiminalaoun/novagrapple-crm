import { useId, type ReactNode } from 'react';

type CardProps = {
	title: string;
	count?: number;
	tone?: 'danger';
	children: ReactNode;
};

export function Card({ title, count, tone, children }: CardProps) {
	const headingId = useId();
	return (
		<section className="card" data-tone={tone} aria-labelledby={headingId}>
			<h2 id={headingId}>
				{title} {count !== undefined && <span className="count">{count}</span>}
			</h2>
			{children}
		</section>
	);
}
