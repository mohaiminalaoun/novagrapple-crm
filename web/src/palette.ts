export type Palette = 'light' | 'dark';

// index.html reads the same key before the first paint, so the page does not flash.
const STORAGE_KEY = 'ng-app-palette';

export function getPalette(): Palette {
	return document.documentElement.dataset.palette === 'light' ? 'light' : 'dark';
}

export function setPalette(palette: Palette) {
	document.documentElement.dataset.palette = palette;
	try {
		localStorage.setItem(STORAGE_KEY, palette);
	} catch {
		// Storage can be blocked. The choice then lasts until the next reload.
	}
}
