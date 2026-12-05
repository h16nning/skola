// How long a spoken answer should take. Kept on this device only, like the appearance: it is a
// habit of speaking, not part of the cards, and changing it reschedules nothing.
const TARGET_KEY = 'skola.voice.target';

export const VOICE_TARGET_RANGE = { min: 10, max: 180 };
export const DEFAULT_VOICE_TARGET = 45;

function savedTarget(): number {
	try {
		const value = Number(localStorage.getItem(TARGET_KEY));
		return Number.isInteger(value) &&
			value >= VOICE_TARGET_RANGE.min &&
			value <= VOICE_TARGET_RANGE.max
			? value
			: DEFAULT_VOICE_TARGET;
	} catch {
		return DEFAULT_VOICE_TARGET;
	}
}

export const voice = $state({ target: savedTarget() });

export function setVoiceTarget(seconds: number) {
	if (
		!Number.isInteger(seconds) ||
		seconds < VOICE_TARGET_RANGE.min ||
		seconds > VOICE_TARGET_RANGE.max
	) {
		return;
	}
	voice.target = seconds;
	try {
		if (seconds === DEFAULT_VOICE_TARGET) localStorage.removeItem(TARGET_KEY);
		else localStorage.setItem(TARGET_KEY, String(seconds));
	} catch {
		// Kept for this visit only.
	}
}

// Quiet at first, then single taps that come faster as the target nears, closing in on one a
// second; from the target on, a double tap every second until you let go.
const QUIET_MS = 15_000;
const FIRST_GAP_MS = 10_000;
const LAST_GAP_MS = 1_000;

export type Nudge = { at: number; taps: 1 | 2 };

// The nudge after one at `last` ms into the recording, or the first with null.
export function nextNudge(last: number | null, targetMs: number): Nudge {
	const quiet = Math.min(QUIET_MS, targetMs / 3);
	if (last === null) return { at: quiet, taps: 1 };
	if (last >= targetMs) return { at: last + LAST_GAP_MS, taps: 2 };
	const left = 1 - (last - quiet) / (targetMs - quiet);
	const firstGap = Math.min(FIRST_GAP_MS, (targetMs - quiet) / 3);
	const gap = LAST_GAP_MS + (firstGap - LAST_GAP_MS) * left * left;
	const at = last + Math.max(LAST_GAP_MS, gap);
	return at >= targetMs - LAST_GAP_MS / 2 ? { at: targetMs, taps: 2 } : { at, taps: 1 };
}
