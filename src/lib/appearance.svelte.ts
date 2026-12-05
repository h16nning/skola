// Appearance preferences, kept on this device only, since one device's screen says nothing
// about another's. app.html reads the same keys before the first paint.

// Pure black in Dark Mode, for OLED screens.
const OLED_KEY = 'skola.appearance.oled';
// The alt (serif) face for card prompts and large headers; off falls back to the system face.
const ALT_FONT_KEY = 'skola.appearance.altFont';
const DARK = '#161513';
const BLACK = '#000000';

function read(key: string): string | null {
	try {
		return localStorage.getItem(key);
	} catch {
		return null;
	}
}

function write(key: string, value: string | null) {
	try {
		if (value === null) localStorage.removeItem(key);
		else localStorage.setItem(key, value);
	} catch {
		// Kept for this visit only.
	}
}

const savedOled = () => read(OLED_KEY) === 'on';
const savedAltFont = () => read(ALT_FONT_KEY) !== 'off';

export const appearance = $state({ oled: savedOled(), altFont: savedAltFont() });

function apply() {
	const root = document.documentElement;
	if (appearance.oled) root.dataset.oled = '';
	else delete root.dataset.oled;
	if (appearance.altFont) delete root.dataset.plainFont;
	else root.dataset.plainFont = '';
	document
		.querySelector('meta[name="theme-color"][media*="dark"]')
		?.setAttribute('content', appearance.oled ? BLACK : DARK);
}

export function setOled(oled: boolean) {
	appearance.oled = oled;
	write(OLED_KEY, oled ? 'on' : null);
	apply();
}

export function setAltFont(altFont: boolean) {
	appearance.altFont = altFont;
	write(ALT_FONT_KEY, altFont ? null : 'off');
	apply();
}

// Follow a change made in another window, such as the desktop app's Settings window.
export function followAppearance() {
	apply();
	const onStorage = (event: StorageEvent) => {
		if (event.key !== null && event.key !== OLED_KEY && event.key !== ALT_FONT_KEY) return;
		appearance.oled = savedOled();
		appearance.altFont = savedAltFont();
		apply();
	};
	addEventListener('storage', onStorage);
	return () => removeEventListener('storage', onStorage);
}
