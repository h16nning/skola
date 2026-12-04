type Internals = { metadata?: { currentWindow?: { label?: string } } };

const internals = (globalThis as { __TAURI_INTERNALS__?: Internals }).__TAURI_INTERNALS__;

export const desktop = internals !== undefined;

const label = internals?.metadata?.currentWindow?.label;

export const settingsWindow = label === 'settings';

// Settings or a card's Get Info: a small window of its own, without tabs, search or footer.
export const sideWindow = label !== undefined && label !== 'main';

export async function openSettings() {
	const { invoke } = await import('@tauri-apps/api/core');
	await invoke('open_settings');
}

// One window per card, as Get Info opens one per file in the Finder.
export async function openCardInfo(id: string) {
	const { invoke } = await import('@tauri-apps/api/core');
	await invoke('open_card_info', { id });
}

// The app is not a web page: no Back, Reload or Inspect Element on right-click. Text fields
// and selected text keep their menus, for Copy and Paste. The cards' own menus run first and
// have already taken the click.
export function blockPageMenu(event: MouseEvent) {
	if (!desktop || event.defaultPrevented) return;
	const target = event.target as HTMLElement;
	if (target.closest('input, textarea, [contenteditable="true"]')) return;
	if (getSelection()?.toString()) return;
	event.preventDefault();
}

// No ⌘R or F5 either; and the View menu's Zoom In is ⌘+, which a keyboard without its own
// + key types as ⌘=.
export function windowKeys(event: KeyboardEvent) {
	if (!desktop) return;
	if (event.key === 'F5' || (event.key === 'r' && (event.metaKey || event.ctrlKey))) {
		event.preventDefault();
		return;
	}
	if (!event.metaKey || event.ctrlKey || event.altKey) return;
	if (event.key !== '=' && event.key !== '+') return;
	event.preventDefault();
	void import('@tauri-apps/api/core').then(({ invoke }) => invoke('zoom', { action: 'zoom:in' }));
}
