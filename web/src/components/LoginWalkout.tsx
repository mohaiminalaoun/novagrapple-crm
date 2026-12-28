import type { CSSProperties } from 'react';
import './LoginWalkout.css';

type LoginWalkoutProps = {
	isCovering: boolean;
	/** Empty until the server has accepted the login. */
	name: string;
};

/** Covers its parent in gold while a login is in progress, then welcomes who logged in. */
export function LoginWalkout({ isCovering, name }: LoginWalkoutProps) {
	return (
		<div
			className={isCovering ? 'login-walkout is-covering' : 'login-walkout'}
			data-palette="dark"
			aria-hidden="true"
		>
			{name ? (
				<div
					className="login-walkout-greeting"
					style={{ '--letters': name.length } as CSSProperties}
				>
					<p className="login-walkout-welcome">Welcome</p>
					<p className="login-walkout-name">
						{Array.from(name, (letter, index) => (
							<span key={index} style={{ '--index': index } as CSSProperties}>
								{letter}
							</span>
						))}
					</p>
				</div>
			) : (
				isCovering && <p className="login-walkout-wait">Signing in...</p>
			)}
		</div>
	);
}
