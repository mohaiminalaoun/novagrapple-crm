import { Link, NavLink, Outlet, useLoaderData } from 'react-router';
import type { User } from './api/auth';
import { AccountMenu } from './components/AccountMenu';
import { PaletteToggle } from './components/PaletteToggle';
import { Wordmark } from './components/Wordmark';

export function Layout() {
	const user = useLoaderData<User>();

	return (
		<div className="shell">
			<header className="topbar" data-palette="dark">
				<Link className="home" to="/prospects">
					<Wordmark />
				</Link>
				<nav aria-label="Main">
					<NavLink to="/prospects">Prospects</NavLink>
					<NavLink to="/gyms">Gyms</NavLink>
					<PaletteToggle />
					<AccountMenu user={user} />
				</nav>
			</header>
			<main>
				<Outlet />
			</main>
		</div>
	);
}
