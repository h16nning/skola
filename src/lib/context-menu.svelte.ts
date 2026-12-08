import type { MenuItem } from './menu.ts';

// The right-click menu on the web, which ContextMenu.svelte in the root layout draws at
// the pointer. The desktop app shows a native menu instead (see menu.ts).
export const contextMenu = $state({
	open: false,
	items: [] as MenuItem[],
	x: 0,
	y: 0,
	openedAt: 0
});

export function showContextMenu(items: MenuItem[], x: number, y: number) {
	contextMenu.items = items;
	contextMenu.x = x;
	contextMenu.y = y;
	contextMenu.openedAt = performance.now();
	contextMenu.open = true;
}
