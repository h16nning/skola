// Pure black in Dark Mode, for OLED screens: kept on this device only, since one device's
// screen says nothing about another's. app.html reads the same key before the first paint.
const OLED_KEY = 'duva.appearance.oled';
const DARK = '#161513';
const BLACK = '#000000';

function savedOled(): boolean {
	try {
		return localStorage.getItem(OLED_KEY) === 'on';
	} catch {
		return false;
	}
}

export const appearance = $state({ oled: savedOled() });

function apply() {
	const root = document.documentElement;
	if (appearance.oled) root.dataset.oled = '';
	else delete root.dataset.oled;
	document
		.querySelector('meta[name="theme-color"][media*="dark"]')
		?.setAttribute('content', appearance.oled ? BLACK : DARK);
}

export function setOled(oled: boolean) {
	appearance.oled = oled;
	try {
		if (oled) localStorage.setItem(OLED_KEY, 'on');
		else localStorage.removeItem(OLED_KEY);
	} catch {
		// Kept for this visit only.
	}
	apply();
}

// Follow a change made in another window, such as the desktop app's Settings window.
export function followAppearance() {
	apply();
	const onStorage = (event: StorageEvent) => {
		if (event.key !== OLED_KEY && event.key !== null) return;
		appearance.oled = savedOled();
		apply();
	};
	addEventListener('storage', onStorage);
	return () => removeEventListener('storage', onStorage);
}
