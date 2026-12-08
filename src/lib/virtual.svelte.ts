// Draws only the rows near view; two spacers stand in for the rest. Rows not yet drawn are
// estimated from a drawn row of the same kind, so rows of a different height need their own kind.

import { tick } from 'svelte';
import type { Attachment } from 'svelte/attachments';

export type VirtualItem = { key: string; kind: string };

const OVERSCAN = 800;
const FALLBACK_HEIGHT = 40;

export class VirtualRows<T extends VirtualItem> {
	items = $state.raw<T[]>([]);

	// eslint-disable-next-line svelte/prefer-svelte-reactivity
	#heights = new Map<string, number>();
	// eslint-disable-next-line svelte/prefer-svelte-reactivity
	#byKind = new Map<string, number>();
	#version = $state(0);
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

	list: Attachment<HTMLElement> = (list) => {
		this.#list = list;
		const scroller = scrollingParent(list);
		this.#scroller = scroller;
		const target = scroller === document.scrollingElement ? window : scroller;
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
				// Fractional, or whole pixels drift over thousands of rows.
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

	// The web's page `zoom` (app.css) scales getBoundingClientRect, not ResizeObserver.
	#zoom() {
		const list = this.#list;
		if (!list?.offsetHeight) return 1;
		return list.getBoundingClientRect().height / list.offsetHeight || 1;
	}

	#update() {
		if (!this.#list || !this.#scroller) return;
		const isDocument = this.#scroller === document.scrollingElement;
		const view = isDocument
			? { top: 0, bottom: window.innerHeight }
			: this.#scroller.getBoundingClientRect();
		const list = this.#list.getBoundingClientRect();
		const zoom = this.#zoom();
		const top = Math.max(view.top, 0);
		this.#top = Math.max(0, (top - list.top) / zoom);
		this.#height = Math.max(0, (Math.min(view.bottom, window.innerHeight) - top) / zoom);
	}

	async reveal(key: string, find: () => Element | null | undefined) {
		const found = find();
		if (found) return found.scrollIntoView({ block: 'nearest' });
		const index = this.items.findIndex((item) => item.key === key);
		if (index === -1 || !this.#scroller || !this.#list) return;
		const isDocument = this.#scroller === document.scrollingElement;
		const zoom = this.#zoom();
		const viewTop = isDocument ? 0 : this.#scroller.getBoundingClientRect().top;
		const listTop =
			(this.#list.getBoundingClientRect().top - viewTop) / zoom + this.#scroller.scrollTop;
		const rowTop = listTop + this.offsets[index];
		const height = isDocument ? window.innerHeight / zoom : this.#scroller.clientHeight;
		this.#scroller.scrollTop =
			rowTop < this.#scroller.scrollTop
				? rowTop
				: rowTop + this.#estimate(this.items[index]) - height;
		this.#update();
		await tick();
		find()?.scrollIntoView({ block: 'nearest' });
	}
}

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
