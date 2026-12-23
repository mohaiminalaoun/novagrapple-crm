import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { logIn } from '../api/auth';
import { Button } from '../components/Button';
import { Field } from '../components/Field';
import { FormError } from '../components/FormError';
import { PaletteToggle } from '../components/PaletteToggle';
import { Wordmark } from '../components/Wordmark';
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
			<div className="login-hero" data-palette="dark">
				<div className="login-pitch">
					<Wordmark />
					<p className="login-headline">The outreach notebook.</p>
					<p className="login-supporting">Prospects, conversations and follow-ups.</p>
				</div>
			</div>

			<main className="login-panel">
				<PaletteToggle />
				<div className="login-form">
					<h1>Welcome back</h1>
					<p>Sign in to manage your outreach.</p>
					<form className="form" onSubmit={submit}>
						<Field label="Email address">
							<input
								type="email"
								placeholder="you@example.com"
								autoComplete="email"
								required
								value={email}
								onChange={(e) => setEmail(e.target.value)}
								disabled={isSubmitting}
							/>
						</Field>
						<Field label="Password">
							<input
								type="password"
								placeholder="••••••••"
								autoComplete="current-password"
								required
								value={password}
								onChange={(e) => setPassword(e.target.value)}
								disabled={isSubmitting}
							/>
						</Field>
						<FormError message={error} />
						<Button variant="primary" type="submit" disabled={isSubmitting}>
							{isSubmitting ? 'Signing in...' : 'Continue'}
						</Button>
					</form>
				</div>
			</main>
		</div>
	);
}
