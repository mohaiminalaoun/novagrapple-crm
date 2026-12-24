import { useEffect, useId, useRef, type ReactNode } from 'react';
import { Button } from './Button';
import { FormError } from './FormError';

type ConfirmDialogProps = {
	title: string;
	confirmLabel: string;
	busyLabel: string;
	isBusy: boolean;
	error: string;
	onConfirm: () => void;
	onClose: () => void;
	children: ReactNode;
};

export function ConfirmDialog({
	title,
	confirmLabel,
	busyLabel,
	isBusy,
	error,
	onConfirm,
	onClose,
	children,
}: ConfirmDialogProps) {
	const dialog = useRef<HTMLDialogElement>(null);
	const headingId = useId();

	useEffect(() => {
		if (!dialog.current!.open) {
			dialog.current!.showModal();
		}
	}, []);

	return (
		<dialog
			ref={dialog}
			className="dialog"
			aria-labelledby={headingId}
			onClose={onClose}
			onCancel={(event) => {
				if (isBusy) {
					event.preventDefault();
				}
			}}
		>
			<div className="dialog-body">
				<h2 id={headingId}>{title}</h2>
				{children}
				<FormError message={error} />
				<div className="actions">
					{/* First, so it has the focus and Enter does not confirm by accident. */}
					<Button disabled={isBusy} onClick={() => dialog.current!.close()}>
						Cancel
					</Button>
					<Button variant="danger" disabled={isBusy} onClick={onConfirm}>
						{isBusy ? busyLabel : confirmLabel}
					</Button>
				</div>
			</div>
		</dialog>
	);
}
