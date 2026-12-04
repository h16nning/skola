const STORAGE_KEY = 'recent-searches';
const LIMIT = 10;

// Newest first, kept on this device only.
export function recentSearches(): string[] {
	try {
		const saved: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
		return Array.isArray(saved) ? saved.filter((item) => typeof item === 'string') : [];
	} catch {
		return [];
	}
}

export function rememberSearch(query: string) {
	const trimmed = query.trim();
	if (!trimmed) return;
	const rest = recentSearches().filter((item) => item !== trimmed);
	localStorage.setItem(STORAGE_KEY, JSON.stringify([trimmed, ...rest].slice(0, LIMIT)));
}

export function clearRecentSearches() {
	localStorage.removeItem(STORAGE_KEY);
}
