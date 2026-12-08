const KEY = 'skola.prompts';

function read() {
	try {
		return localStorage.getItem(KEY) !== 'off';
	} catch {
		return true;
	}
}

export const prompts = $state({ on: read() });

export function setPrompts(on: boolean) {
	prompts.on = on;
	try {
		if (on) localStorage.removeItem(KEY);
		else localStorage.setItem(KEY, 'off');
	} catch {
		// Kept for this visit only.
	}
}

if (typeof addEventListener === 'function') {
	addEventListener('storage', (event) => {
		if (event.key === null || event.key === KEY) prompts.on = read();
	});
}
