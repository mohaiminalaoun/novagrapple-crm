import type { ComponentProps } from 'react';
import { Link } from 'react-router';

type Variant = { variant?: 'primary' | 'outline' | 'danger' };

export function Button({
	variant = 'outline',
	type = 'button',
	...props
}: ComponentProps<'button'> & Variant) {
	return <button className={`button ${variant}`} type={type} {...props} />;
}

export function ButtonLink({
	variant = 'outline',
	...props
}: ComponentProps<typeof Link> & Variant) {
	return <Link className={`button ${variant}`} {...props} />;
}
