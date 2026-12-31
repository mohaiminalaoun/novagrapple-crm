import type { ReactNode } from 'react';
import { Link } from 'react-router';

type PageHeaderProps = {
	title: string;
	back?: { to: string; label: string; state?: unknown };
	details?: ReactNode;
	actions?: ReactNode;
};

export function PageHeader({ title, back, details, actions }: PageHeaderProps) {
	return (
		<header className="page-header">
			{back && (
				<Link className="back" to={back.to} state={back.state}>
					{back.label}
				</Link>
			)}
			<div className="page-title">
				<div>
					<h1>{title}</h1>
					{details && <div className="page-details">{details}</div>}
				</div>
				{actions && <div className="actions">{actions}</div>}
			</div>
		</header>
	);
}
