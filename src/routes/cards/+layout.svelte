<script lang="ts">
	import { liveQuery } from 'dexie';
	import { afterNavigate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import {
		cardsView,
		multiSelection,
		setLayout,
		setSort,
		sidebar,
		wideScreen,
		type CardsLayout
	} from '#lib/cards-view.svelte.ts';
	import { CARD_SORTS, type CardSort } from '#lib/format.ts';
	import { setTagMenu, tagCards } from '#lib/card-menu.svelte.ts';
	import TagsDialog from '#lib/components/TagsDialog.svelte';
	import CardList from '#lib/components/CardList.svelte';
	import { desktop } from '#lib/desktop.ts';
	import CardTable from '#lib/components/CardTable.svelte';
	import ExamSummary from '#lib/components/ExamSummary.svelte';
	import TagSuggestions from '#lib/components/TagSuggestions.svelte';
	import Menu from '#lib/components/Menu.svelte';
	import SearchField from '#lib/components/SearchField.svelte';
	import TagSidebar from '#lib/components/TagSidebar.svelte';
	import { allTags, getCards } from '#lib/db/queries.ts';
	import { tagAncestors, tagName } from '#lib/tags.ts';
	import { appLayout } from '#lib/layout.svelte.ts';
	import { session } from '#lib/session.svelte.ts';
	import { m } from '#lib/paraglide/messages.js';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	const tags = liveQuery(() => allTags());
	let searchInput = $state<HTMLInputElement>();

	// On a wide screen the list stays at the left and an open card shows beside it.
	const split = $derived(
		wideScreen.current && (page.route.id === '/cards' || page.route.id === '/cards/[id]')
	);
	const browsing = $derived(split || page.route.id === '/cards');
	// The table needs the room of a desktop window; a phone keeps the list.
	const table = $derived(cardsView.layout === 'table' && appLayout.current);
	// Beside the list and the open card, the tags get a sidebar; narrower, a menu.
	const withSidebar = $derived(split && appLayout.current && sidebar.open);

	// Switching between list and table keeps the open card.
	function showLayout(event: MouseEvent, layout: CardsLayout) {
		setLayout(layout);
		event.preventDefault();
	}
	let detail = $state<HTMLElement>();

	let views = $state<HTMLElement>();
	let thumbReady = $state(false);
	$effect(() => {
		void table;
		const current = views?.querySelector<HTMLElement>('[aria-current="page"]');
		if (!views || !current) return;
		views.style.setProperty('--thumb-x', `${current.offsetLeft}px`);
		views.style.setProperty('--thumb-w', `${current.offsetWidth}px`);
		if (!thumbReady) requestAnimationFrame(() => (thumbReady = true));
	});

	// The list's width in the split view, dragged with the handle between the panes
	// and kept between visits. Null leaves it at its default share of the window.
	const LIST_WIDTH_KEY = 'skola.cards.listWidth';
	const MIN_LIST = 240;
	const MIN_DETAIL = 360;
	let splitEl = $state<HTMLElement>();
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
		if (detail && type !== 'popstate') detail.scrollTop = 0;
	});

	// The menu lists every tag by its full path, parents included, so a level can be picked
	// as a whole. Several picked in the sidebar show as a count.
	const tagPaths = $derived(
		[...new Set(($tags ?? []).flatMap((tag) => tagAncestors(tag)))].sort((a, b) =>
			a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })
		)
	);

	const filterLabel = $derived(
		cardsView.tags.length === 0
			? m.cards_all_cards()
			: cardsView.tags.length === 1
				? tagName(cardsView.tags[0])
				: m.cards_tag_count({ count: cardsView.tags.length })
	);

	const filters = $derived([
		{
			label: m.cards_all_cards(),
			checked: cardsView.tags.length === 0,
			onSelect: () => (cardsView.tags = [])
		},
		...tagPaths.map((path) => ({
			label: path,
			checked: cardsView.tags.length === 1 && cardsView.tags[0] === path,
			onSelect: () => (cardsView.tags = [path])
		}))
	]);

	const sorts = $derived([
		...(Object.entries(CARD_SORTS) as [CardSort, () => string][]).map(([sort, label]) => ({
			label: label(),
			checked: cardsView.sort === sort,
			onSelect: () => setSort(sort, cardsView.sort === sort && cardsView.reverse)
		})),
		{
			label: m.cards_reverse_order(),
			checked: cardsView.reverse,
			separatorBefore: true,
			onSelect: () => setSort(cardsView.sort, !cardsView.reverse)
		},
		{
			label: m.cards_show_retired(),
			checked: cardsView.includeRetired,
			separatorBefore: true,
			onSelect: () => (cardsView.includeRetired = !cardsView.includeRetired)
		}
	]);

	// The tag sidebar runs the window's full height, so the root layout places it. It stays
	// mounted while closed, so it can slide in and out.
	$effect(() => {
		if (!split || !appLayout.current) return;
		session.sidebar = tagSidebar;
		return () => {
			session.sidebar = undefined;
		};
	});

	$effect(() => {
		if (!appLayout.current || !browsing) return;
		session.start = filter;
		session.end = tools;
		return () => {
			session.start = undefined;
			session.end = undefined;
		};
	});

	// The cards Add Tags works on: the selection, else the open or picked card.
	const tagTargets = $derived.by(() => {
		if (multiSelection.size) return [...multiSelection];
		const id = page.params.id ?? (browsing ? cardsView.selectedId : null);
		return id ? [id] : [];
	});

	// Read from the database, so Remove Tags follows the tags as they change.
	const targetsTagged = $derived.by(() => {
		const ids = tagTargets;
		return liveQuery(async () => (await getCards(ids)).some((card) => card.tags.length > 0));
	});

	$effect(() => {
		void setTagMenu(tagTargets.length > 0, !!$targetsTagged);
		return () => void setTagMenu(false, false);
	});

	$effect(() => {
		if (!desktop) return;
		const stop = import('@tauri-apps/api/event').then(({ listen }) =>
			listen<string>('menu', ({ payload }) => {
				if (payload === 'card:tag') tagCards(tagTargets);
				else if (payload === 'card:untag') tagCards(tagTargets, 'remove');
			})
		);
		return () => void stop.then((unlisten) => unlisten());
	});

	function onkeydown(event: KeyboardEvent) {
		// In the browser there is no Card menu, so ⇧⌘T and ⌥⇧⌘T are handled here.
		if (
			!desktop &&
			event.shiftKey &&
			(event.metaKey || event.ctrlKey) &&
			event.code === 'KeyT' &&
			tagTargets.length
		) {
			event.preventDefault();
			tagCards(tagTargets, event.altKey ? 'remove' : 'add');
			return;
		}
		// In the desktop app the search sits in the title bar, and the root layout handles ⌘F.
		if (appLayout.current || !browsing || event.key !== 'f' || !(event.metaKey || event.ctrlKey))
			return;
		event.preventDefault();
		searchInput?.select();
	}
</script>

<svelte:window {onkeydown} />

<TagsDialog />

{#snippet tagSidebar()}
	<TagSidebar />
{/snippet}

{#snippet filter()}
	<div class="filters" data-tauri-drag-region>
		{#if !withSidebar}
			<Menu label={filterLabel} items={filters} triggerClass="quiet" />
		{/if}
		<Menu
			label={m.cards_sort_by({ sort: CARD_SORTS[cardsView.sort]() })}
			items={sorts}
			triggerClass="quiet"
		/>
	</div>
{/snippet}

{#snippet tools()}
	<!-- The view switch appears only where there is more than one view: a phone keeps the
	     list, so its lone "List" is left out. -->
	{#if appLayout.current}
		<nav class="views" class:ready={thumbReady} bind:this={views} aria-label={m.cards_view_label()}>
			<a
				href={resolve('/cards')}
				aria-current={table ? undefined : 'page'}
				onclick={(event) => showLayout(event, 'list')}
			>
				{m.cards_view_list()}
			</a>
			<a
				href={resolve('/cards')}
				aria-current={table ? 'page' : undefined}
				onclick={(event) => showLayout(event, 'table')}
			>
				{m.cards_view_table()}
			</a>
		</nav>
	{:else}
		<SearchField bind:input={searchInput} wide />
	{/if}
{/snippet}

{#snippet toolbar()}
	{#if browsing && !appLayout.current}
		<div class="toolbar">
			{@render tools()}
			{@render filter()}
		</div>
	{/if}
{/snippet}

{#if split}
	<div
		class="split"
		class:table
		class:resizing
		class:sized={listWidth !== null}
		bind:this={splitEl}
		style:--list-width={listWidth === null ? undefined : `${listWidth}px`}
	>
		<div class="list">
			{@render toolbar()}
			<TagSuggestions />
			<ExamSummary />
			{#if table}<CardTable split />{:else}<CardList split />{/if}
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
		<div class="detail" bind:this={detail}>
			<!-- Several cards picked in the list: the pane says so instead of showing one. -->
			{#if multiSelection.size}
				<div class="empty-state">
					<p>{m.cards_selected_count({ count: multiSelection.size })}</p>
				</div>
			{:else}
				{@render children()}
			{/if}
		</div>
	</div>
{:else}
	<div class="cards">
		{@render toolbar()}
		{#if browsing}<TagSuggestions /><ExamSummary />{/if}
		{@render children()}
	</div>
{/if}

<style>
	/* A segmented control: a recessed track with the current view raised out of it.
	   Skola's own neutrals rather than the system accent. */
	.views {
		position: relative;
		display: inline-flex;
		align-self: center;
		box-sizing: border-box;
		/* As tall as the search field beside it: its line height plus its padding. */
		height: calc(var(--text-base) * 1.6 + 2 * var(--space-1));
		padding: 2px;
		gap: 2px;
		border-radius: var(--radius-md);
		background: var(--color-surface);
		font-size: var(--text-sm);
		line-height: 1;
	}

	.views::before {
		content: '';
		position: absolute;
		inset: 2px auto 2px 0;
		width: var(--thumb-w, 0);
		transform: translateX(var(--thumb-x, 0));
		border-radius: calc(var(--radius-md) - 2px);
		background: var(--color-background);
		box-shadow:
			0 0 0 0.5px color-mix(in srgb, var(--color-text) 12%, transparent),
			0 1px 2px color-mix(in srgb, var(--color-text) 10%, transparent);
	}

	.views.ready::before {
		transition:
			transform 0.14s var(--ease-out),
			width 0.14s var(--ease-out);
	}

	.views a {
		position: relative;
		display: flex;
		align-items: center;
		padding: 0 0.85em;
		border-radius: calc(var(--radius-md) - 2px);
		color: var(--color-muted);
		text-decoration: none;
		white-space: nowrap;
		cursor: default;
		transition:
			color 0.15s,
			background 0.15s;
	}

	.views a:hover {
		color: var(--color-text);
	}

	.views a[aria-current='page'] {
		color: var(--color-text);
	}

	.views a:focus-visible {
		outline: 2px solid var(--color-muted);
		outline-offset: 1px;
	}

	@media (prefers-color-scheme: dark) {
		.views {
			background: color-mix(in srgb, var(--color-surface) 70%, var(--color-background));
		}

		.views::before {
			background: color-mix(in srgb, var(--color-surface) 60%, var(--color-muted) 40%);
		}
	}

	/* On a phone the tools sit above the list: search across the top, then the
	   filter at the left and the view switch at the right. */
	.toolbar {
		display: grid;
		grid-template-columns: 1fr auto;
		align-items: center;
		margin-bottom: var(--space-4);
	}

	.toolbar > :global(.search) {
		grid-row: 1;
		grid-column: 1 / -1;
	}

	.toolbar .views {
		grid-row: 2;
		grid-column: 2;
	}

	.filters {
		display: flex;
		gap: var(--space-4);
	}

	.toolbar .filters {
		justify-self: start;
	}

	/* Each pane scrolls on its own, so the list keeps its place while cards open. */
	.split {
		position: relative;
		display: grid;
		grid-template-columns: minmax(20rem, 2fr) 0 minmax(0, 3fr);
		height: 100%;
	}

	/* The table gets the larger share, for its columns. */
	.split.table {
		grid-template-columns: minmax(20rem, 3fr) 0 minmax(0, 2fr);
	}

	/* The table runs edge to edge; its cells keep the text in from the sides. */
	.split.table .list {
		padding-left: 0;
		padding-right: 0;
	}

	/* The table runs edge to edge and pulls itself up under the title bar; the exam's summary
	   keeps the list's inset and leaves the table room below it. */
	.split.table .list > :global(.exam-summary) {
		margin: 0 var(--space-4) calc(var(--space-6) + var(--space-3));
	}

	/* A dragged width, still leaving the open card room if the window narrows. */
	.split.sized {
		grid-template-columns: min(var(--list-width), calc(100% - 22.5rem)) 0 minmax(0, 1fr);
	}

	.split.resizing {
		cursor: col-resize;
		user-select: none;
	}

	/* A thin strip over the border between the panes; wider than it looks so it is
	   easy to grab. */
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
		/* No elastic bounce at the ends, however fast you scroll. */
		overscroll-behavior: none;
		/* Below the title bar, which the panes scroll up under. */
		padding: calc(var(--space-6) + var(--under-bar, 0px)) var(--space-6) var(--space-12);
	}

	/* The scrollbar starts below the title bar instead of running up behind it. It is the
	   styled one, as the system's overlay scrollbar can't be inset. */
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
		border-right: 1px solid var(--color-surface);
		/* The list sits closer to its edges than the open card; the rows' fill reaches a
		   little further out still. */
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
