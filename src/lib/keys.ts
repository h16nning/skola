export function isModEnter(event: KeyboardEvent) {
	return event.key === 'Enter' && (event.metaKey || event.ctrlKey);
}

export function isTyping(event: KeyboardEvent) {
	const target = event.target as HTMLElement;
	return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

export function submitOnModEnter(
	event: KeyboardEvent & { currentTarget: HTMLTextAreaElement | HTMLInputElement }
) {
	if (!isModEnter(event)) return;
	event.preventDefault();
	event.currentTarget.form?.requestSubmit();
}

// x, as in review, or ⌘⌫ as in Finder.
export function isRetireKey(event: KeyboardEvent) {
	const mod = event.metaKey || event.ctrlKey;
	return (event.key === 'x' && !mod && !event.altKey) || (event.key === 'Backspace' && mod);
}
