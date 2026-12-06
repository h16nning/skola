<script lang="ts">
	import type { Snippet } from 'svelte';
	import { afterNavigate } from '$app/navigation';
	import { m } from '#lib/paraglide/messages.js';

	let { table, list, detail }: { table: boolean; list: Snippet; detail: Snippet } = $props();

	const LIST_WIDTH_KEY = 'skola.cards.listWidth';
	const MIN_LIST = 240;
	const MIN_DETAIL = 360;

	let splitEl = $state<HTMLElement>();
	let detailEl = $state<HTMLElement>();
	let listWidth = $state<number | null>(Number(localStorage.getItem(LIST_WIDTH_KEY)) || null);
	let resizing = $state(false);

	function clampWidth(width: number) {
		const total = splitEl?.clientWidth ?? window.innerWidth;
		return Math.round(Math.max(MIN_LIST, Math.min(width, total - MIN_DETAIL)));
	}

	function setListWidth(width: number | null) {
		listWidth = width === null ? null : clampWidth(width);
		if (listWidth === null) localStorage.removeItem(LIST_WIDTH_KEY);
		else localStorage.setItem(LIST_WIDTH_KEY, String(listWidth));
	}

	function onpointerdown(event: PointerEvent) {
		if (event.button !== 0 || !splitEl) return;
		event.preventDefault();
		(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
		resizing = true;
	}

	function onpointermove(event: PointerEvent) {
		if (!resizing || !splitEl) return;
		setListWidth(event.clientX - splitEl.getBoundingClientRect().left);
	}

	function onpointerup() {
		resizing = false;
	}

	function onhandlekeydown(event: KeyboardEvent) {
		const step = event.shiftKey ? 64 : 16;
		const current = listWidth ?? splitEl?.querySelector('.list')?.clientWidth ?? 0;
		if (event.key === 'ArrowLeft') setListWidth(current - step);
		else if (event.key === 'ArrowRight') setListWidth(current + step);
		else if (event.key === 'Home') setListWidth(MIN_LIST);
		else if (event.key === 'End') setListWidth(Infinity);
		else return;
		event.preventDefault();
	}

	afterNavigate(({ type }) => {
		if (detailEl && type !== 'popstate') detailEl.scrollTop = 0;
	});
</script>

<div
	class="split"
	class:table
	class:resizing
	class:sized={listWidth !== null}
	bind:this={splitEl}
	style:--list-width={listWidth === null ? undefined : `${listWidth}px`}
>
	<div class="list">
		{@render list()}
	</div>
	<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
	<div
		class="handle"
		role="separator"
		aria-orientation="vertical"
		aria-label={m.cards_resize_list()}
		aria-valuenow={listWidth ?? undefined}
		aria-valuemin={MIN_LIST}
		tabindex="0"
		title={m.cards_resize_hint()}
		{onpointerdown}
		{onpointermove}
		{onpointerup}
		onpointercancel={onpointerup}
		ondblclick={() => setListWidth(null)}
		onkeydown={onhandlekeydown}
	></div>
	<div class="detail" bind:this={detailEl}>
		{@render detail()}
	</div>
</div>

<style>
	.split {
		position: relative;
		display: grid;
		grid-template-columns: minmax(20rem, 2fr) 0 minmax(0, 3fr);
		height: 100%;
	}

	.split.table {
		grid-template-columns: minmax(20rem, 3fr) 0 minmax(0, 2fr);
	}

	.split.table .list {
		padding-left: 0;
		padding-right: 0;
	}

	.split.table .list > :global(.exam-summary) {
		margin: 0 var(--space-4) calc(var(--space-6) + var(--space-3));
	}

	.split.sized {
		grid-template-columns: min(var(--list-width), calc(100% - 22.5rem)) 0 minmax(0, 1fr);
	}

	.split.resizing {
		cursor: col-resize;
		user-select: none;
	}

	.handle {
		position: relative;
		z-index: 1;
		width: 9px;
		margin-left: -5px;
		cursor: col-resize;
		touch-action: none;
	}

	.handle::after {
		content: '';
		position: absolute;
		inset: 0 4px;
		background: transparent;
		transition: background 0.15s;
	}

	.handle:hover::after,
	.handle:focus-visible::after,
	.resizing .handle::after {
		background: var(--color-muted);
	}

	.handle:focus-visible {
		outline: none;
	}

	.list,
	.detail {
		min-height: 0;
		overflow-y: auto;
		overscroll-behavior: none;
		padding: calc(var(--space-6) + var(--under-bar, 0px)) var(--space-6) var(--space-12);
	}

	.list::-webkit-scrollbar,
	.detail::-webkit-scrollbar {
		width: 12px;
	}

	.list::-webkit-scrollbar-track,
	.detail::-webkit-scrollbar-track {
		margin-top: var(--under-bar, 0px);
		background: transparent;
	}

	.list::-webkit-scrollbar-thumb,
	.detail::-webkit-scrollbar-thumb {
		border: 3px solid transparent;
		border-radius: 6px;
		background: color-mix(in srgb, var(--color-text) 28%, transparent);
		background-clip: content-box;
	}

	.list {
		--pane-top: var(--space-2);

		padding-top: calc(var(--pane-top) + var(--under-bar, 0px));
		border-right: 1px solid var(--color-surface);
		padding-left: var(--space-4);
		padding-right: var(--space-4);
	}

	.detail > :global(*) {
		max-width: var(--content-width);
	}

	.detail:has(> :global(.empty-state)) {
		display: flex;
		flex-direction: column;
		padding: var(--under-bar, 0px) 0 0;
	}

	.detail > :global(.empty-state) {
		max-width: none;
	}
</style>
