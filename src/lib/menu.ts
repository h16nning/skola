import { showContextMenu } from './context-menu.svelte.ts';
import { desktop } from './desktop.ts';

export type MenuItem = {
	label: string;
	shortcut?: string;
	// Set for an item that is on or off; true draws a checkmark.
	checked?: boolean;
	// Greyed out, as for a heading such as "Recent Searches".
	disabled?: boolean;
	// Draws a line above the item.
	separatorBefore?: boolean;
	onSelect: () => void;
};

// A menu at a point in the window: native in the desktop app, drawn by the page on the web.
export async function showMenu(items: MenuItem[], x: number, y: number) {
	if (!desktop) return showContextMenu(items, x, y);
	const [{ Menu, MenuItem, CheckMenuItem, PredefinedMenuItem }, { LogicalPosition }] =
		await Promise.all([import('@tauri-apps/api/menu'), import('@tauri-apps/api/dpi')]);
	const menu = await Menu.new({
		items: (
			await Promise.all(
				items.map(async (item) => {
					const options = {
						text: item.label,
						accelerator: item.shortcut?.toUpperCase(),
						enabled: !item.disabled,
						action: item.onSelect
					};
					const entry = await (item.checked === undefined
						? MenuItem.new(options)
						: CheckMenuItem.new({ ...options, checked: item.checked }));
					return item.separatorBefore
						? [await PredefinedMenuItem.new({ item: 'Separator' }), entry]
						: [entry];
				})
			)
		).flat()
	});
	await menu.popup(new LogicalPosition(x, y));
}
