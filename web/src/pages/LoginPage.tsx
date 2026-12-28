import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { logIn } from '../api/auth';
import { Button } from '../components/Button';
import { Field } from '../components/Field';
import { FormError } from '../components/FormError';
import { LoginWalkout } from '../components/LoginWalkout';
import { PaletteToggle } from '../components/PaletteToggle';
import { Wordmark } from '../components/Wordmark';
import { firstName } from '../data/format';
import './LoginPage.css';

const SWEEP_MS = 350;
const NAME_MS = 1000;

function wait(ms: number) {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

export function LoginPage() {
	const navigate = useNavigate();
	const [email, setEmail] = useState('');
	const [password, setPassword] = useState('');
	const [error, setError] = useState('');
	const [isSubmitting, setIsSubmitting] = useState(false);
	const [welcomeName, setWelcomeName] = useState('');

	async function submit(event: FormEvent) {
		event.preventDefault();
		setError('');
		setIsSubmitting(true);
		const sweep = wait(SWEEP_MS);
		try {
			const user = await logIn(email, password);
			if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
				await sweep;
				setWelcomeName(firstName(user.name));
				await wait(NAME_MS);
			}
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
				<LoginWalkout isCovering={isSubmitting} name={welcomeName} />
			</main>
		</div>
	);
}
