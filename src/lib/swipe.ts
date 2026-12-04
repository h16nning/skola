import type { Attachment } from 'svelte/attachments';
import { haptics } from './haptics.ts';

// Swipe a row left for its action, as in Mail: two fingers on a trackpad, one on a touch
// screen. The row follows the fingers. Let go part of the way and it stays open on the
// action's button, to click or to close again; pull it most of the way, or flick it,
// and the button stretches across the row and the action runs once you let go. Swiping
// back, scrolling, or clicking anywhere else closes it. A mouse drag is left alone: on
// the card list it picks cards and carries them to tags.
//
// Attach to the row's container. Its first child slides; a `[data-swipe-action]` button
// inside it runs the action. The row gets `--swipe` (px revealed), `.swiping` while
// anything is revealed and `.armed` while letting go would run the action.

const OPEN = 108; // px revealed while the row rests open
const OPEN_FROM = 28; // px of swipe that is enough to leave it open
const START = 10; // px a finger moves before the gesture is a swipe or a scroll
const WHEEL_END = 120; // ms without a wheel event that ends a swipe the trackpad doesn't end

// One row is open at a time; opening another, or a click elsewhere, closes it.
let closeOpen: (() => void) | null = null;

export function swipeAction(onaction: () => void): Attachment<HTMLElement> {
	return (row) => {
		const content = row.firstElementChild as HTMLElement | null;
		if (!content) return;

		let offset = 0;
		let armed = false;
		let busy = false;

		// Most of the way across, though never so little that an open row arms itself.
		const armAt = () => Math.max(OPEN + 100, row.clientWidth * 0.55);

		function set(px: number, animate = false) {
			offset = Math.max(0, Math.min(px, row.clientWidth));
			content!.style.transition = animate
				? 'translate 0.25s cubic-bezier(0.2, 0.8, 0.2, 1)'
				: 'none';
			content!.style.translate = offset ? `${-offset}px 0` : '';
			row.style.setProperty('--swipe', `${offset}px`);
			row.classList.toggle('swiping', offset > 0 || animate);
			const nowArmed = offset >= armAt();
			if (nowArmed !== armed) {
				armed = nowArmed;
				row.classList.toggle('armed', armed);
				// The point of no return is felt as well as seen, as in Mail.
				if (armed && !animate) haptics.edge();
			}
		}

		function close() {
			if (closeOpen === close) closeOpen = null;
			document.removeEventListener('pointerdown', onoutside, true);
			if (!offset) return;
			set(0, true);
			setTimeout(() => {
				if (!offset) row.classList.remove('swiping');
			}, 260);
		}

		function open() {
			if (closeOpen && closeOpen !== close) closeOpen();
			closeOpen = close;
			set(OPEN, true);
			document.addEventListener('pointerdown', onoutside, true);
		}

		function run() {
			busy = true;
			if (closeOpen === close) closeOpen = null;
			document.removeEventListener('pointerdown', onoutside, true);
			set(row.clientWidth, true);
			// Quick, so the action follows the letting go.
			content!.style.transitionDuration = '0.16s';
			setTimeout(() => {
				onaction();
				// A row that stays in the list (retired cards are shown) closes once it has run.
				setTimeout(() => {
					busy = false;
					armed = false;
					row.classList.remove('armed');
					set(0);
					row.classList.remove('swiping');
				}, 80);
			}, 160);
		}

		// Where a swipe ends decides what happens: run, rest open, or close.
		function settle() {
			if (armed) run();
			else if (offset >= OPEN_FROM) open();
			else close();
		}

		// A click outside the open row's button closes it; on the row itself it only closes.
		function onoutside(event: PointerEvent) {
			const target = event.target as Element;
			if (target.closest('[data-swipe-action]') && row.contains(target)) return;
			if (row.contains(target)) swallowClick();
			close();
		}

		function onactionclick(event: MouseEvent) {
			if (!(event.target as Element).closest('[data-swipe-action]')) return;
			event.preventDefault();
			event.stopPropagation();
			if (!busy) run();
		}

		// A finger: horizontal it swipes, vertical the list scrolls.
		function onpointerdown(down: PointerEvent) {
			if (down.pointerType !== 'touch' || busy) return;
			const [x0, y0, from] = [down.clientX, down.clientY, offset];
			let swiping = false;

			function onmove(move: PointerEvent) {
				const dx = move.clientX - x0;
				const dy = move.clientY - y0;
				if (!swiping) {
					if (Math.abs(dy) > START && Math.abs(dy) > Math.abs(dx)) return stop();
					if (Math.abs(dx) < START || Math.abs(dx) < Math.abs(dy)) return;
					swiping = true;
					try {
						row.setPointerCapture(move.pointerId);
					} catch {
						// The pointer is gone already; its up or cancel ends the swipe.
					}
				}
				set(from - dx);
			}

			function onup(up: PointerEvent) {
				stop();
				if (!swiping) return;
				swallowClick();
				if (up.type === 'pointercancel') close();
				else settle();
			}

			function stop() {
				row.removeEventListener('pointermove', onmove);
				row.removeEventListener('pointerup', onup);
				row.removeEventListener('pointercancel', onup);
			}

			row.addEventListener('pointermove', onmove);
			row.addEventListener('pointerup', onup);
			row.addEventListener('pointercancel', onup);
		}

		// Two fingers on a trackpad arrive as wheel events; leftward ones have a positive
		// deltaX. WebKit lets a page take over a gesture only from its first event, so that
		// one decides: sideways it is a swipe to the end, up or down it scrolls. The swipe
		// ends when the fingers lift: the Mac app hears that from AppKit, which also drops
		// the glide macOS adds after it; in a browser a glide is told from its steady slowdown.
		let gesture: 'swipe' | 'scroll' | 'over' | null = null;
		let wheelTimer: ReturnType<typeof setTimeout> | undefined;
		const glide = new Glide();
		function onwheel(event: WheelEvent) {
			if (busy) return void event.preventDefault();
			if (!gesture) {
				// The event that says the fingers lifted moves nothing; it starts nothing either.
				if (!event.deltaX && !event.deltaY) return;
				const sideways = Math.abs(event.deltaX) > Math.abs(event.deltaY);
				gesture = sideways && (offset > 0 || event.deltaX > 0) ? 'swipe' : 'scroll';
				// Scrolling the list closes an open row, as in Mail.
				if (gesture === 'scroll' && offset) close();
				if (gesture === 'swipe') {
					glide.reset();
					trackpad.watch(lifted);
				}
			}
			clearTimeout(wheelTimer);
			wheelTimer = setTimeout(() => end(false), WHEEL_END);
			if (gesture === 'scroll') return;
			event.preventDefault();
			if (gesture === 'over') return;
			// The fingers lifted and macOS glides on: the row stays where they left it.
			if (!trackpad.native && glide.feed(event)) return end(true);
			set(offset + event.deltaX);
		}

		// After the glide was spotted, the rest of it still arrives and is let go by.
		function end(glideFollows: boolean) {
			const was = gesture;
			trackpad.unwatch(lifted);
			if (glideFollows) gesture = 'over';
			else {
				clearTimeout(wheelTimer);
				gesture = null;
			}
			if (was === 'swipe') settle();
		}

		function lifted() {
			end(false);
		}

		function swallowClick() {
			const swallow = (click: MouseEvent) => {
				click.preventDefault();
				click.stopPropagation();
			};
			window.addEventListener('click', swallow, { capture: true, once: true });
			setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 0);
		}

		// Horizontal moves come to the page instead of panning anything.
		content.style.touchAction = 'pan-y';
		row.addEventListener('pointerdown', onpointerdown);
		row.addEventListener('wheel', onwheel, { passive: false });
		row.addEventListener('click', onactionclick);
		return () => {
			clearTimeout(wheelTimer);
			trackpad.unwatch(lifted);
			if (closeOpen === close) closeOpen = null;
			document.removeEventListener('pointerdown', onoutside, true);
			row.removeEventListener('pointerdown', onpointerdown);
			row.removeEventListener('wheel', onwheel);
			row.removeEventListener('click', onactionclick);
		};
	};
}

// The fingers on the trackpad, in the Mac app: AppKit says when they lift.
const trackpad = (() => {
	const native = typeof globalThis !== 'undefined' && '__TAURI_INTERNALS__' in globalThis;
	let onlift: (() => void) | null = null;
	const invoke = (on: boolean) =>
		void import('@tauri-apps/api/core').then((core) => core.invoke('trackpad_swiping', { on }));
	if (native)
		void import('@tauri-apps/api/event').then((events) =>
			events.listen('trackpad-lifted', () => onlift?.())
		);
	return {
		native,
		watch(lifted: () => void) {
			if (!native) return;
			onlift = lifted;
			invoke(true);
		},
		unwatch(lifted: () => void) {
			if (onlift !== lifted) return;
			onlift = null;
			invoke(false);
		}
	};
})();

// In a browser, nothing says which wheel events are the fingers and which the glide macOS
// adds once they lift. The glide slows by a few per cent every frame and never speeds up;
// fingers move unevenly. So a steady slowdown over several events, well below the swipe's
// top speed, is taken for the glide.
class Glide {
	#recent: { dx: number; at: number }[] = [];
	#speed = 0;
	#peak = 0;
	#slowing = 0;

	reset() {
		this.#recent = [];
		this.#speed = this.#peak = this.#slowing = 0;
	}

	feed(event: WheelEvent): boolean {
		this.#recent = [...this.#recent, { dx: Math.abs(event.deltaX), at: event.timeStamp }].slice(-4);
		if (this.#recent.length < 4) return false;
		const span = Math.max(8, this.#recent[3].at - this.#recent[0].at);
		const speed = this.#recent.slice(1).reduce((sum, e) => sum + e.dx, 0) / span;
		this.#slowing = speed < this.#speed * 0.985 ? this.#slowing + 1 : 0;
		this.#speed = speed;
		this.#peak = Math.max(this.#peak, speed);
		return this.#slowing >= 4 && speed < this.#peak * 0.75 && this.#peak > 0.15;
	}
}
