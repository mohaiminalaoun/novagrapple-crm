import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router';
import { logOut } from './api/auth';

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
			<header className="topbar">
				<span className="wordmark">Outreach System</span>
				<nav aria-label="Main">
					<NavLink to="/prospects">Prospects</NavLink>
					<button type="button" onClick={handleLogOut}>
						{hasLogOutFailed ? 'Log out failed, retry' : 'Log out'}
					</button>
				</nav>
			</header>
			<main>
				<Outlet />
			</main>
		</div>
	);
}
