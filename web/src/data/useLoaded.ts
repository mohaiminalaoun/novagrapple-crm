import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { SessionExpiredError } from '../api/prospects';

/** Loads once when the component mounts. Reloading keeps the current data on screen. */
export function useLoaded<Data>(load: (signal: AbortSignal) => Promise<Data>) {
	const navigate = useNavigate();
	const [data, setData] = useState<Data>();
	const [failed, setFailed] = useState(false);
	const [attempt, setAttempt] = useState(0);

	useEffect(() => {
		const controller = new AbortController();
		setFailed(false);
		load(controller.signal)
			.then(setData)
			.catch((error) => {
				if (controller.signal.aborted) {
					return;
				}
				if (error instanceof SessionExpiredError) {
					navigate('/login', { replace: true });
					return;
				}
				setFailed(true);
			});
		return () => controller.abort();
	}, [attempt]);

	return { data, failed, reload: () => setAttempt((current) => current + 1) };
}
