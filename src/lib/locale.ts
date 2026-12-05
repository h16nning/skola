// The interface language, kept on this device only. Without a choice, it follows the system's
// preferred languages, then English.
import {
	defineCustomClientStrategy,
	getLocale,
	isLocale,
	locales,
	type Locale,
} from "#lib/paraglide/runtime.js";

const LOCALE_KEY = "skola.locale";

export type LocaleChoice = Locale | "system";

export const localeChoices: LocaleChoice[] = ["system", ...locales];

export function chosenLocale(): LocaleChoice {
	try {
		const saved = localStorage.getItem(LOCALE_KEY);
		return isLocale(saved) ? saved : "system";
	} catch {
		return "system";
	}
}

// Paraglide's own localStorage strategy saves whatever it first resolves, so "System" would
// stick to the language detected on the first visit. This one only reads an explicit choice.
export function registerLocaleChoice() {
	defineCustomClientStrategy("custom-choice", {
		getLocale: () => {
			const choice = chosenLocale();
			return choice === "system" ? undefined : choice;
		},
		setLocale: () => {},
	});
}

// Messages render once per document, so a change reloads it.
export function chooseLocale(choice: LocaleChoice) {
	try {
		if (choice === "system") localStorage.removeItem(LOCALE_KEY);
		else localStorage.setItem(LOCALE_KEY, choice);
	} catch {
		return;
	}
	location.reload();
}

// Each language in its own name, so a reader finds theirs: "Deutsch", "Svenska".
export function languageName(locale: Locale) {
	const name =
		new Intl.DisplayNames([locale], { type: "language" }).of(locale) ?? locale;
	return name.charAt(0).toLocaleUpperCase(locale) + name.slice(1);
}

export function followLocale() {
	document.documentElement.lang = getLocale();
	const onStorage = (event: StorageEvent) => {
		if (event.key === LOCALE_KEY) location.reload();
	};
	addEventListener("storage", onStorage);
	return () => removeEventListener("storage", onStorage);
}
