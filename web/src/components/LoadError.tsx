import { Button } from './Button';

export function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
	return (
		<div className="status" role="alert">
			<p>{message}</p>
			<Button onClick={onRetry}>Try again</Button>
		</div>
	);
}
