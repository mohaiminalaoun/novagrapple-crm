import { useState } from 'react';
import { getPalette, setPalette } from '../palette';

const SUN =
	'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4';
const MOON = 'M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5Z';

export function PaletteToggle() {
	const [palette, setShownPalette] = useState(getPalette);
	const next = palette === 'dark' ? 'light' : 'dark';
	const label = `Switch to ${next} mode`;

	function toggle() {
		setPalette(next);
		setShownPalette(next);
	}

	return (
		<button
			className="palette-toggle"
			type="button"
			aria-label={label}
			title={label}
			onClick={toggle}
		>
			<svg viewBox="0 0 24 24" aria-hidden="true">
				<path d={next === 'light' ? SUN : MOON} />
			</svg>
		</button>
	);
}
