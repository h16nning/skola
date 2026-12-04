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
