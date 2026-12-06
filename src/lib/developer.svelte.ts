// Developer mode shows the Developer pane in Settings. Kept on this device only.
const KEY = 'skola.developer';

function read() {
	try {
		return localStorage.getItem(KEY) === 'on';
	} catch {
		return false;
	}
}

export const developer = $state({ on: read() });

export function setDeveloper(on: boolean) {
	developer.on = on;
	try {
		if (on) localStorage.setItem(KEY, 'on');
		else localStorage.removeItem(KEY);
	} catch {
		// Kept for this visit only.
	}
}

// Follow a change made in another window, such as the desktop app's Settings window.
export function followDeveloper() {
	const onStorage = (event: StorageEvent) => {
		if (event.key === null || event.key === KEY) developer.on = read();
	};
	addEventListener('storage', onStorage);
	return () => removeEventListener('storage', onStorage);
}
