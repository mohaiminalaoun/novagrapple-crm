import { NavLink, Outlet } from 'react-router';

export function Layout() {
	return (
		<div className="shell">
			<header className="topbar">
				<span className="wordmark">novagrapple</span>
				<nav aria-label="Main">
					<NavLink to="/prospects">Prospects</NavLink>
				</nav>
			</header>
			<main>
				<Outlet />
			</main>
		</div>
	);
}
