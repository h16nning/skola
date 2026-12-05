import { m } from '#lib/paraglide/messages.js';
import { desktop } from './desktop.ts';

// Asks before something that can't be undone. The desktop app shows the system's own
// alert; on the web ConfirmDialog.svelte, in the root layout, shows the question.

export type Confirmation = {
	title: string;
	message?: string;
	// The button that goes ahead, such as "Delete"; Cancel is always the other one.
	action: string;
};

type Pending = Confirmation & { answer: (yes: boolean) => void };

// The question ConfirmDialog.svelte shows, if any.
export const confirmation = $state({ pending: null as Pending | null });

export async function confirm(question: Confirmation): Promise<boolean> {
	if (desktop) {
		const { ask } = await import('@tauri-apps/plugin-dialog');
		return ask(question.message ?? '', {
			title: question.title,
			kind: 'warning',
			okLabel: question.action,
			cancelLabel: m.common_cancel()
		});
	}
	// A question still open is answered no, so only one shows at a time.
	confirmation.pending?.answer(false);
	return new Promise((resolve) => {
		confirmation.pending = {
			...question,
			answer: (yes) => {
				confirmation.pending = null;
				resolve(yes);
			}
		};
	});
}
