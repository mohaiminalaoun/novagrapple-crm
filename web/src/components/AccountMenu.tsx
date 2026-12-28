import { useId, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { logOut, type User } from '../api/auth';
import { initials } from '../data/format';
import { FormError } from './FormError';
import './AccountMenu.css';

export function AccountMenu({ user }: { user: User }) {
	const navigate = useNavigate();
	const menuId = useId();
	const menu = useRef<HTMLDivElement>(null);
	const [error, setError] = useState('');

	async function handleLogOut() {
		setError('');
		try {
			await logOut();
			navigate('/login', { replace: true });
		} catch {
			setError('Could not log out. Try again.');
		}
	}

	return (
		<div className="account">
			<button
				className="avatar"
				type="button"
				aria-label={`Account: ${user.name}`}
				popoverTarget={menuId}
			>
				<span>{initials(user.name)}</span>
			</button>
			<div ref={menu} className="account-menu" id={menuId} popover="auto">
				<p className="account-menu-name">{user.name}</p>
				<p className="account-menu-email">{user.email}</p>
				<Link to="/ai-access" onClick={() => menu.current!.hidePopover()}>
					AI access
				</Link>
				<button type="button" onClick={handleLogOut}>
					Log out
				</button>
				<FormError message={error} />
			</div>
		</div>
	);
}
