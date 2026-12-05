// Haptic feedback on the web. iOS Safari has no vibration API, but toggling a native
// `<input type="checkbox" switch>` (iOS 17.4+) taps the Taptic Engine. So a hidden switch
// is clicked through its label. WebKit only does this inside a user gesture, so call these
// straight from a click or key handler, never after an await or timer.
// Elsewhere (Android) navigator.vibrate is used; desktop browsers do nothing.

let label: HTMLLabelElement | undefined;

function switchLabel() {
	if (label?.isConnected) return label;
	label = document.createElement('label');
	label.setAttribute('aria-hidden', 'true');
	label.style.cssText =
		'position:fixed;left:-100px;top:0;width:1px;height:1px;opacity:0;pointer-events:none;overflow:hidden';
	const input = document.createElement('input');
	input.type = 'checkbox';
	input.setAttribute('switch', '');
	input.tabIndex = -1;
	label.append(input);
	document.body.append(label);
	return label;
}

const iosSwitch =
	typeof document !== 'undefined' &&
	typeof CSS !== 'undefined' &&
	CSS.supports('-webkit-touch-callout', 'none');
const canVibrate = typeof navigator !== 'undefined' && 'vibrate' in navigator;

const tauri = typeof globalThis !== 'undefined' && '__TAURI_INTERNALS__' in globalThis;

function tap() {
	if (iosSwitch) switchLabel().click();
	else if (canVibrate) navigator.vibrate(10);
}

function pattern(ms: number[]) {
	// Android takes a vibration pattern; iOS gets one tap per pulse, spaced out.
	if (!iosSwitch && canVibrate) return void navigator.vibrate(ms);
	tap();
	// Later pulses leave the gesture, so iOS may drop them; the first one always lands.
	ms.forEach(
		(_, i) =>
			i % 2 === 1 &&
			setTimeout(
				tap,
				ms.slice(0, i + 1).reduce((a, b) => a + b, 0)
			)
	);
}

export const haptics = {
	/** A light tick: selecting, revealing. */
	tick: tap,
	/** Something went right. */
	success: () => pattern([10, 40, 10]),
	/** Something went wrong, or a card was missed. */
	error: () => pattern([30, 50, 30, 50, 30]),
	/** n taps in a row, e.g. to count off time while recording. Outside a gesture iOS drops them. */
	pulses: (n: number) => {
		const one = tauri
			? () => void import('@tauri-apps/api/core').then(({ invoke }) => invoke('haptic_tap'))
			: tap;
		if (!tauri && !iosSwitch && canVibrate) {
			return void navigator.vibrate(
				Array.from({ length: n * 2 - 1 }, (_, i) => (i % 2 ? 120 : 40))
			);
		}
		for (let i = 0; i < n; i++) setTimeout(one, i * 160);
	},
	/** A swipe passed the point where letting go acts: the trackpad in the Mac app, a tick elsewhere. */
	edge: () => {
		if (tauri) void import('@tauri-apps/api/core').then(({ invoke }) => invoke('haptic_tap'));
		else tap();
	}
};
