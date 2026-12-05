import { describe, expect, it } from 'vitest';
import { nextNudge, type Nudge } from './voice.svelte';

function nudges(targetMs: number, untilMs: number) {
	const all: Nudge[] = [];
	let nudge = nextNudge(null, targetMs);
	while (nudge.at <= untilMs) {
		all.push(nudge);
		nudge = nextNudge(nudge.at, targetMs);
	}
	return all;
}

describe('nudges while speaking', () => {
	const all = nudges(45_000, 50_000);

	it('stay quiet for 15 seconds, then single taps up to the target', () => {
		expect(all[0]).toEqual({ at: 15_000, taps: 1 });
		const before = all.filter((n) => n.at < 45_000);
		expect(before.every((n) => n.taps === 1)).toBe(true);
	});

	it('come faster as the target nears, never more than once a second', () => {
		// The last step lands on the target itself, so it may run a little long.
		const before = all.filter((n) => n.at < 45_000);
		const gaps = before.slice(1).map((n, i) => n.at - before[i].at);
		gaps.slice(1).forEach((gap, i) => expect(gap).toBeLessThanOrEqual(gaps[i]));
		expect(Math.min(...gaps)).toBeGreaterThanOrEqual(500);
		expect(gaps[0]).toBe(10_000);
	});

	it('double tap at the target and every second after it', () => {
		const after = all.filter((n) => n.at >= 45_000);
		expect(after.map((n) => n.at)).toEqual([45_000, 46_000, 47_000, 48_000, 49_000, 50_000]);
		expect(after.every((n) => n.taps === 2)).toBe(true);
	});

	it('scale down for a short target', () => {
		const short = nudges(12_000, 12_000);
		expect(short[0].at).toBe(4_000);
		expect(short.at(-1)).toEqual({ at: 12_000, taps: 2 });
	});
});
