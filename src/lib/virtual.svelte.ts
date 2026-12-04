// Renders only the rows in or near view, so a list of tens of thousands of cards costs about
// as much as one of fifty. The rows that aren't drawn are stood in for by two spacers, one
// above and one below, as tall as the rows they replace.
//
// Each row is measured once it is drawn and kept by its key, so rows of different heights
// (a thumbnail, a group heading) land where they should. Rows not yet drawn are estimated
// from a drawn row of the same kind, so give rows that differ in height a kind of their own.

import { tick } from 'svelte';
import type { Attachment } from 'svelte/attachments';

export type VirtualItem = { key: string; kind: string };

// How far beyond the visible part rows are drawn, in px, so a fast scroll or the next
// arrow key press finds them there already.
const OVERSCAN = 800;
const FALLBACK_HEIGHT = 40;

export class VirtualRows<T extends VirtualItem> {
	items = $state.raw<T[]>([]);

	// Plain maps: a measurement bumps #version once for a whole batch instead.
	// eslint-disable-next-line svelte/prefer-svelte-reactivity
	#heights = new Map<string, number>();
	// eslint-disable-next-line svelte/prefer-svelte-reactivity
	#byKind = new Map<string, number>();
	// Bumped when a measurement changes the layout, so the offsets are worked out again.
	#version = $state(0);
	// The visible part of the list, in px from its top.
	#top = $state(0);
	#height = $state(0);
	#list: HTMLElement | undefined;
	#scroller: HTMLElement | undefined;
	// eslint-disable-next-line svelte/prefer-svelte-reactivity
	#rows = new Map<Element, VirtualItem>();
	#observer: ResizeObserver | undefined;

	constructor(items: () => T[]) {
		$effect.pre(() => {
			this.items = items();
		});
	}

	#estimate(item: T) {
		return this.#heights.get(item.key) ?? this.#byKind.get(item.kind) ?? FALLBACK_HEIGHT;
	}

	// Where each row starts, and the whole list's height at the end.
	readonly offsets = $derived.by(() => {
		void this.#version;
		const offsets = new Float64Array(this.items.length + 1);
		for (let i = 0; i < this.items.length; i++)
			offsets[i + 1] = offsets[i] + this.#estimate(this.items[i]);
		return offsets;
	});

	readonly range = $derived.by(() => {
		const offsets = this.offsets;
		const count = this.items.length;
		const start = Math.max(0, search(offsets, this.#top - OVERSCAN) - 1);
		const end = Math.min(count, search(offsets, this.#top + this.#height + OVERSCAN) + 1);
		return { start, end };
	});

	readonly visible = $derived(this.items.slice(this.range.start, this.range.end));
	readonly before = $derived(this.offsets[this.range.start]);
	readonly after = $derived(this.offsets[this.items.length] - this.offsets[this.range.end]);

	// On the element that holds the rows and the two spacers.
	list: Attachment<HTMLElement> = (list) => {
		this.#list = list;
		const scroller = scrollingParent(list);
		this.#scroller = scroller;
		const target = scroller === document.scrollingElement ? window : scroller;
		// Scroll events come at most once a frame already.
		const onscroll = () => this.#update();
		target.addEventListener('scroll', onscroll, { passive: true });
		window.addEventListener('resize', onscroll);
		const resize = new ResizeObserver(onscroll);
		resize.observe(scroller);
		resize.observe(list);

		this.#observer = new ResizeObserver((entries) => {
			let changed = false;
			for (const entry of entries) {
				const item = this.#rows.get(entry.target);
				if (!item) continue;
				// Fractional: whole pixels would add up to a drift over thousands of rows.
				const height = entry.borderBoxSize[0]?.blockSize ?? entry.contentRect.height;
				if (!this.#byKind.has(item.kind)) {
					this.#byKind.set(item.kind, height);
					changed = true;
				}
				if (this.#heights.get(item.key) !== height) {
					this.#heights.set(item.key, height);
					changed = true;
				}
			}
			if (changed) this.#version++;
		});
		this.#update();

		return () => {
			target.removeEventListener('scroll', onscroll);
			window.removeEventListener('resize', onscroll);
			resize.disconnect();
			this.#observer?.disconnect();
			this.#rows.clear();
		};
	};

	// On each row, so it is measured.
	row =
		(item: VirtualItem): Attachment<HTMLElement> =>
		(row) => {
			this.#rows.set(row, item);
			this.#observer?.observe(row);
			return () => {
				this.#observer?.unobserve(row);
				this.#rows.delete(row);
			};
		};

	#update() {
		if (!this.#list || !this.#scroller) return;
		const isDocument = this.#scroller === document.scrollingElement;
		const view = isDocument
			? { top: 0, bottom: window.innerHeight }
			: this.#scroller.getBoundingClientRect();
		const list = this.#list.getBoundingClientRect();
		this.#top = Math.max(0, view.top - list.top);
		this.#height = Math.max(0, Math.min(view.bottom, window.innerHeight) - Math.max(view.top, 0));
	}

	// Brings a row into view, drawing it first if it is far away, as scrollIntoView would
	// with { block: 'nearest' }.
	async reveal(key: string, find: () => Element | null | undefined) {
		const found = find();
		if (found) return found.scrollIntoView({ block: 'nearest' });
		const index = this.items.findIndex((item) => item.key === key);
		if (index === -1 || !this.#scroller || !this.#list) return;
		const isDocument = this.#scroller === document.scrollingElement;
		const viewTop = isDocument ? 0 : this.#scroller.getBoundingClientRect().top;
		const listTop = this.#list.getBoundingClientRect().top - viewTop + this.#scroller.scrollTop;
		const rowTop = listTop + this.offsets[index];
		const height = isDocument ? window.innerHeight : this.#scroller.clientHeight;
		this.#scroller.scrollTop =
			rowTop < this.#scroller.scrollTop
				? rowTop
				: rowTop + this.#estimate(this.items[index]) - height;
		this.#update();
		await tick();
		find()?.scrollIntoView({ block: 'nearest' });
	}
}

// The index of the first row that starts after `y`.
function search(offsets: Float64Array, y: number) {
	let low = 0;
	let high = offsets.length - 1;
	while (low < high) {
		const mid = (low + high) >> 1;
		if (offsets[mid] <= y) low = mid + 1;
		else high = mid;
	}
	return low;
}

function scrollingParent(element: HTMLElement): HTMLElement {
	for (let node = element.parentElement; node; node = node.parentElement) {
		const { overflowY } = getComputedStyle(node);
		if (overflowY === 'auto' || overflowY === 'scroll') return node;
	}
	return document.scrollingElement as HTMLElement;
}
