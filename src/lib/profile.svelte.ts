// The name the start view greets, kept on this device only.
import { m } from '#lib/paraglide/messages.js';

const NAME_KEY = 'skola.profile.name';

function read() {
	try {
		return localStorage.getItem(NAME_KEY) ?? '';
	} catch {
		return '';
	}
}

export const profile = $state({ name: read() });

export function setName(name: string) {
	profile.name = name;
	try {
		localStorage.setItem(NAME_KEY, name);
	} catch {
		// Kept for this visit only.
	}
}

export function greeting(date = new Date()) {
	const hour = date.getHours();
	if (hour < 5) return m.greeting_night();
	if (hour < 11) return m.greeting_morning();
	if (hour < 18) return m.greeting_afternoon();
	return m.greeting_evening();
}
