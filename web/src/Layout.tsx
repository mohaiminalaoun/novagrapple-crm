import { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router';
import { logOut } from './api/auth';
import { PaletteToggle } from './components/PaletteToggle';
import { Wordmark } from './components/Wordmark';

export function Layout() {
	const navigate = useNavigate();
	const [hasLogOutFailed, setHasLogOutFailed] = useState(false);

	async function handleLogOut() {
		try {
			await logOut();
			navigate('/login', { replace: true });
		} catch {
			setHasLogOutFailed(true);
		}
	}

	return (
		<div className="shell">
			<header className="topbar" data-palette="dark">
				<Link className="home" to="/prospects">
					<Wordmark />
				</Link>
				<nav aria-label="Main">
					<NavLink to="/prospects">Prospects</NavLink>
					<NavLink to="/gyms">Gyms</NavLink>
					<button type="button" onClick={handleLogOut}>
						{hasLogOutFailed ? 'Log out failed, retry' : 'Log out'}
					</button>
					<PaletteToggle />
				</nav>
			</header>
			<main>
				<Outlet />
			</main>
		</div>
	);
}
