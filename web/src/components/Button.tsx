import type { ComponentProps } from 'react';

type ButtonProps = ComponentProps<'button'> & { variant?: 'primary' | 'outline' };

export function Button({ variant = 'outline', type = 'button', ...props }: ButtonProps) {
	return <button className={`button ${variant}`} type={type} {...props} />;
}
