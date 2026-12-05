import { desktop, sideWindow } from './desktop.ts';
import { m } from './paraglide/messages.js';

type Phase = 'idle' | 'checking' | 'downloading' | 'ready' | 'current' | 'failed';

export const updater = $state<{ phase: Phase; version?: string }>({ phase: 'idle' });

const HOUR = 60 * 60 * 1000;

type Update = NonNullable<Awaited<ReturnType<typeof import('@tauri-apps/plugin-updater').check>>>;
let pending: Update | undefined;

// Looks for a newer release and downloads it quietly. It installs on restart().
export async function checkForUpdate() {
	if (!desktop || sideWindow) return;
	if (updater.phase === 'checking' || updater.phase === 'downloading') return;
	if (updater.phase === 'ready') return;
	updater.phase = 'checking';
	try {
		const { check } = await import('@tauri-apps/plugin-updater');
		const update = await check();
		if (!update) {
			updater.phase = 'current';
			return;
		}
		updater.version = update.version;
		updater.phase = 'downloading';
		await update.download();
		pending = update;
		updater.phase = 'ready';
	} catch {
		updater.phase = 'failed';
	}
}

// The menu item: unlike the quiet checks, it always answers.
export async function checkManually() {
	if (!desktop) return;
	if (updater.phase !== 'downloading') await checkForUpdate();
	if (updater.phase === 'ready' || updater.phase === 'checking') return;
	const { message } = await import('@tauri-apps/plugin-dialog');
	const text =
		updater.phase === 'failed'
			? m.update_failed()
			: updater.phase === 'downloading'
				? m.update_downloading({ version: updater.version ?? '' })
				: m.update_current();
	await message(text, { title: 'Skola' });
}

export async function restart() {
	if (!pending) return;
	await pending.install();
	const { relaunch } = await import('@tauri-apps/plugin-process');
	await relaunch();
}

// Checks at launch and every few hours after.
export function startAutoUpdate() {
	if (!desktop || sideWindow) return () => {};
	void checkForUpdate();
	const timer = setInterval(() => void checkForUpdate(), 6 * HOUR);
	return () => clearInterval(timer);
}
