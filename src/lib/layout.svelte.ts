import { MediaQuery } from 'svelte/reactivity';
import { desktop } from './desktop';

const wide = new MediaQuery('min-width: 640px');

// The desktop app's window layout: a bar on top with the tabs and search, a footer with
// what's due and the sync status, and only the content between them scrolling. The web
// uses it too once the window is wide enough; on a phone the page keeps its own layout.
export const appLayout = {
	get current() {
		return desktop || wide.current;
	}
};
