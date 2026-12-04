import type { Snippet } from 'svelte';

// Snippets a page puts in the desktop title bar, either side of the tabs, and a sidebar
// that runs the window's full height at its left, under the window buttons.
export const session = $state<{
	start?: Snippet;
	end?: Snippet;
	// Set while the page has a sidebar to show, open or closed; the title bar toggles it.
	sidebar?: Snippet;
	// Set while reviewing: the title bar drops the tabs and search for this snippet in their
	// place, and the footer hides, so nothing but the card is left in view.
	focus?: boolean;
	title?: Snippet;
}>({});
