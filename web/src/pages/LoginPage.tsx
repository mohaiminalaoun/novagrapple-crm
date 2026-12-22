import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { logIn } from '../api/auth';
import './LoginPage.css';

export function LoginPage() {
	const navigate = useNavigate();
	const [email, setEmail] = useState('');
	const [password, setPassword] = useState('');
	const [error, setError] = useState('');
	const [isSubmitting, setIsSubmitting] = useState(false);

	async function submit(event: FormEvent) {
		event.preventDefault();
		setError('');
		setIsSubmitting(true);
		try {
			await logIn(email, password);
			navigate('/prospects', { replace: true });
		} catch (failure) {
			setError((failure as Error).message);
			setIsSubmitting(false);
		}
	}

	return (
		<div className="login">
			<div className="login-hero">
				<div className="login-pitch">
					<p className="login-wordmark">Outreach System</p>
					<p className="login-headline">Every prospect. One clear list.</p>
					<p className="login-supporting">
						Track outreach, keep notes and never miss a follow-up.
					</p>
				</div>
			</div>

			<main className="login-panel">
				<div className="login-form">
					<h1>Welcome back</h1>
					<p>Sign in to manage your outreach.</p>
					{error && (
						<p className="login-error" role="alert">
							{error}
						</p>
					)}
					<form onSubmit={submit}>
						<label>
							Email address
							<input
								type="email"
								placeholder="you@example.com"
								autoComplete="email"
								required
								value={email}
								onChange={(e) => setEmail(e.target.value)}
								disabled={isSubmitting}
							/>
						</label>
						<label>
							Password
							<input
								type="password"
								placeholder="••••••••"
								autoComplete="current-password"
								required
								value={password}
								onChange={(e) => setPassword(e.target.value)}
								disabled={isSubmitting}
							/>
						</label>
						<button type="submit" disabled={isSubmitting}>
							{isSubmitting ? 'Signing in...' : 'Continue'}
						</button>
					</form>
				</div>
			</main>
		</div>
	);
}
