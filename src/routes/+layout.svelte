<script lang="ts">
	import '../app.css';
	import { liveQuery } from 'dexie';
	import { tick } from 'svelte';
	import { afterNavigate, goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import favicon from '#lib/assets/favicon.svg';
	import { pinnedTags, syncStatus, todaysQueue } from '#lib/db/queries.ts';
	import { applyStoredSettings, removeUnusedImages, startAutoSync, syncNow } from '#lib/actions.ts';
	import { desktop, openSettings, sideWindow } from '#lib/desktop.ts';
	import { formatDateTime } from '#lib/format.ts';
	import {
		multiSelection,
		setSidebarWidth,
		sidebar,
		SIDEBAR_WIDTH,
		toggleSidebar,
		wideScreen
	} from '#lib/cards-view.svelte.ts';
	import SearchField from '#lib/components/SearchField.svelte';
	import { session } from '#lib/session.svelte.ts';
	import { cardDrag } from '#lib/card-drag.svelte.ts';
	import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
	import ContextMenu from '#lib/components/ContextMenu.svelte';
	import { appLayout } from '#lib/layout.svelte.ts';
	import { followAppearance } from '#lib/appearance.svelte.ts';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	// A side window shows no count, so it skips reading the queue.
	const due = liveQuery(async () => (sideWindow ? [] : todaysQueue(await pinnedTags())));
	let online = $state(navigator.onLine);
	let syncing = $state(false);
	let scroller = $state<HTMLElement>();
	// The title bar's line and blur show only while content scrolls beneath it.
	let scrolled = $state(false);
	let active = $state(true);
	let searchInput = $state<HTMLInputElement>();
	const sync = liveQuery(() => syncStatus());

	const status = $derived.by(() => {
		if (!online) return { label: 'offline', tone: 'warning' };
		if (!$sync?.url) return undefined;
		if (syncing) return { label: 'syncing', tone: '' };
		if ($sync.lastError) return { label: 'sync failed', tone: 'error' };
		const pending = $sync.pendingEvents + $sync.pendingImages;
		return pending
			? { label: `${pending} to sync`, tone: '' }
			: { label: 'synced', tone: 'success' };
	});

	const statusDetail = $derived(
		$sync?.lastError ??
			($sync?.lastSyncedAt ? `Last synced ${formatDateTime($sync.lastSyncedAt)}` : undefined)
	);

	async function runSync() {
		syncing = true;
		try {
			await syncNow();
		} finally {
			syncing = false;
		}
	}

	$effect(() => {
		void navigator.storage?.persist();
		// Settings may have changed elsewhere since this device last applied them.
		void applyStoredSettings();
		if (sideWindow) return;
		startAutoSync();
		void removeUnusedImages();
	});

	const links = [
		{ href: '/', label: 'Review' },
		{ href: '/capture', label: 'Capture' },
		{ href: '/cards', label: 'Cards' },
		{ href: '/settings', label: 'Settings' }
	] as const;

	const tabs = $derived(desktop ? links.filter((link) => link.href !== '/settings') : links);

	// The cards split into list and card fill the window and scroll inside.
	const fullPage = $derived(
		wideScreen.current && (page.route.id === '/cards' || page.route.id === '/cards/[id]')
	);

	// A page's sidebar, such as the cards' tags, beside everything else from top to bottom.
	const withSidebar = $derived(!!session.sidebar && appLayout.current && !sideWindow);
	const sidebarOpen = $derived(withSidebar && sidebar.open);

	// The sidebar's right edge drags to resize it; a double-click goes back to the default.
	let resizingSidebar = $state(false);

	function onSidebarEdgeDown(event: PointerEvent) {
		if (event.button !== 0) return;
		event.preventDefault();
		(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
		resizingSidebar = true;
	}

	function onSidebarEdgeMove(event: PointerEvent) {
		if (resizingSidebar) setSidebarWidth(event.clientX);
	}

	function onSidebarEdgeKey(event: KeyboardEvent) {
		const step = event.shiftKey ? 64 : 16;
		const width = sidebar.width ?? SIDEBAR_WIDTH.default;
		if (event.key === 'ArrowLeft') setSidebarWidth(width - step);
		else if (event.key === 'ArrowRight') setSidebarWidth(width + step);
		else return;
		event.preventDefault();
	}

	// Statistics has no tab of its own: in a browser it opens from Settings, which stays lit.
	function isCurrent(href: string) {
		const path = page.url.pathname;
		if (href === '/settings' && path.startsWith('/stats')) return true;
		return href === '/' ? path === '/' : path.startsWith(href);
	}

	// Menu items in src-tauri/src/lib.rs send their id: a route, "new", "sync" or "sidebar".
	// Settings… opens its own window from Rust and never arrives here.
	function onMenu(id: string) {
		if (id === 'sync') return void runSync();
		if (id === 'sidebar') {
			toggleSidebar();
			if (!page.route.id?.startsWith('/cards')) void goto(resolve('/cards'));
			return;
		}
		const href =
			id === 'new'
				? '/capture'
				: id === '/stats'
					? id
					: links.find((link) => link.href === id)?.href;
		if (href) void goto(resolve(href));
	}

	// Like a native segmented control, the view switches on press, not release.
	function onTabPress(event: MouseEvent, href: (typeof links)[number]['href']) {
		if (
			!appLayout.current ||
			event.button !== 0 ||
			event.metaKey ||
			event.ctrlKey ||
			event.shiftKey
		)
			return;
		event.preventDefault();
		void goto(resolve(href));
	}

	function onTabClick(event: MouseEvent) {
		if (appLayout.current && event.detail > 0) event.preventDefault();
	}

	// The title bar's search is there on every tab; ⌘F reaches it
	// and opens the cards, so what you find is in view.
	function onkeydown(event: KeyboardEvent) {
		if (!appLayout.current || sideWindow) return;
		if (event.key !== 'f' || !(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey)
			return;
		event.preventDefault();
		if (!page.route.id?.startsWith('/cards')) void goto(resolve('/cards'), { reset: false });
		searchInput?.select();
	}

	// The app is not a web page: no Back, Reload or Inspect Element on right-click, and no
	// ⌘R or F5. Text fields and selected text keep their menus, for Copy and Paste. The
	// cards' own menus run first and have already taken the click.
	function oncontextmenu(event: MouseEvent) {
		if (!desktop || event.defaultPrevented) return;
		const target = event.target as HTMLElement;
		if (target.closest('input, textarea, [contenteditable="true"]')) return;
		if (getSelection()?.toString()) return;
		event.preventDefault();
	}

	function blockBrowserKeys(event: KeyboardEvent) {
		if (!desktop) return;
		const reload = event.key === 'F5' || (event.key === 'r' && (event.metaKey || event.ctrlKey));
		if (reload) event.preventDefault();
	}

	// The View menu's Zoom In is ⌘+, which a keyboard without its own + key types as ⌘=.
	function zoomKeys(event: KeyboardEvent) {
		if (!desktop || !event.metaKey || event.ctrlKey || event.altKey) return;
		if (event.key !== '=' && event.key !== '+') return;
		event.preventDefault();
		void import('@tauri-apps/api/core').then(({ invoke }) => invoke('zoom', { action: 'zoom:in' }));
	}

	function onwindowkeydown(event: KeyboardEvent) {
		blockBrowserKeys(event);
		zoomKeys(event);
		onkeydown(event);
	}

	$effect(followAppearance);

	// Each pane that scrolls counts for itself, so one at the top doesn't hide the line
	// while another is scrolled, and a scroll event from anything else is ignored.
	const scrolledPanes = new Set<HTMLElement>();

	function panes() {
		return scroller ? [scroller, ...scroller.querySelectorAll<HTMLElement>('.list, .detail')] : [];
	}

	function onScroll(event: Event) {
		const target = event.target;
		if (!(target instanceof HTMLElement) || !panes().includes(target)) return;
		if (target.scrollTop > 0) scrolledPanes.add(target);
		else scrolledPanes.delete(target);
		scrolled = scrolledPanes.size > 0;
	}

	afterNavigate(({ type }) => {
		// The panes keep their place across a card opening, a new page starts at the top.
		tick().then(() => {
			scrolledPanes.clear();
			for (const pane of panes()) if (pane.scrollTop > 0) scrolledPanes.add(pane);
			scrolled = scrolledPanes.size > 0;
		});
		if (appLayout.current && scroller && type !== 'popstate') scroller.scrollTop = 0;
	});

	$effect(() => {
		if (!desktop || sideWindow) return;
		const stop = import('@tauri-apps/api/event').then(({ listen }) =>
			listen<string>('menu', (event) => onMenu(event.payload))
		);
		return () => void stop.then((unlisten) => unlisten());
	});

	$effect(() => {
		const count = $due?.length;
		if (!desktop || sideWindow || count === undefined) return;
		void import('@tauri-apps/api/window').then(({ getCurrentWindow }) =>
			getCurrentWindow().setBadgeCount(count || undefined)
		);
	});
</script>

<svelte:head>
	<title>Duva</title>
	<link rel="icon" href={favicon} />
</svelte:head>

<svelte:window
	ononline={() => (online = true)}
	onoffline={() => (online = false)}
	onfocus={() => (active = true)}
	onblur={() => (active = false)}
	onkeydown={onwindowkeydown}
	{oncontextmenu}
/>

<div
	class="shell"
	class:desktop={appLayout.current}
	class:native={desktop}
	class:inactive={desktop && !active}
	class:full-page={fullPage}
	class:focus={session.focus}
	class:has-sidebar={withSidebar}
	class:sidebar-open={sidebarOpen}
	class:resizing-sidebar={resizingSidebar}
	style:--sidebar-width={`${sidebar.width ?? SIDEBAR_WIDTH.default}px`}
>
	{#if withSidebar}
		<!-- As macOS places it: at the sidebar's right edge in the title bar while it is open,
		     right of the window buttons while it is closed. The icon is SF Symbols'
		     sidebar.left, drawn to match. -->
		<button
			type="button"
			class="sidebar-toggle"
			aria-label={sidebar.open ? 'Hide Sidebar' : 'Show Sidebar'}
			aria-pressed={sidebar.open}
			title={desktop ? `${sidebar.open ? 'Hide' : 'Show'} Sidebar (⌃⌘S)` : undefined}
			onclick={() => toggleSidebar()}
		>
			<svg viewBox="0 0 20 16" aria-hidden="true">
				<rect x="1" y="1" width="18" height="14" rx="3.25" />
				<path d="M7.25 1v14M3.5 4.25h1.75M3.5 6.5h1.75M3.5 8.75h1.75" />
			</svg>
		</button>
	{/if}
	<ConfirmDialog />
	{#if !desktop}<ContextMenu />{/if}
	{#if cardDrag.active}
		<!-- What cards or a tag dragged toward a tag show beside the pointer. -->
		<div
			class="drag-label"
			style:translate={`${cardDrag.x + 12}px ${cardDrag.y + 10}px`}
			aria-hidden="true"
		>
			{cardDrag.label}
		</div>
	{/if}
	{#if withSidebar}
		<aside class="sidebar-column" inert={!sidebar.open} aria-hidden={!sidebar.open}>
			<div class="sidebar-inner">
				<div class="sidebar-titlebar" data-tauri-drag-region></div>
				{@render session.sidebar?.()}
			</div>
			<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
			<div
				class="sidebar-edge"
				role="separator"
				aria-orientation="vertical"
				aria-label="Resize sidebar"
				aria-valuenow={sidebar.width ?? SIDEBAR_WIDTH.default}
				aria-valuemin={SIDEBAR_WIDTH.min}
				aria-valuemax={SIDEBAR_WIDTH.max}
				tabindex="0"
				onpointerdown={onSidebarEdgeDown}
				onpointermove={onSidebarEdgeMove}
				onpointerup={() => (resizingSidebar = false)}
				onpointercancel={() => (resizingSidebar = false)}
				ondblclick={() => setSidebarWidth(null)}
				onkeydown={onSidebarEdgeKey}
			></div>
		</aside>
	{/if}
	<div class="column" class:scrolled onscrollcapture={onScroll}>
		{#if !sideWindow}
			<header data-tauri-drag-region>
				{#if appLayout.current || session.focus}
					<div class="start" data-tauri-drag-region>{@render session.start?.()}</div>
				{/if}
				{#if session.focus}
					<div class="title" data-tauri-drag-region>{@render session.title?.()}</div>
				{:else}
					<nav data-tauri-drag-region>
						{#each tabs as link (link.href)}
							<a
								href={resolve(link.href)}
								aria-current={isCurrent(link.href) ? 'page' : undefined}
								onmousedown={(event) => onTabPress(event, link.href)}
								onclick={onTabClick}
							>
								{link.label}
								{#if link.href === '/' && $due?.length}
									<span class="count">{$due.length}</span>
								{/if}
							</a>
						{/each}
					</nav>
				{/if}
				{#if appLayout.current || session.focus}
					<div class="end" data-tauri-drag-region>
						{@render session.end?.()}
						{#if !session.focus}<SearchField bind:input={searchInput} />{/if}
					</div>
				{/if}
			</header>
		{/if}

		<main
			class:window={sideWindow}
			class:full-page={fullPage}
			class:under-bar={!sideWindow}
			bind:this={scroller}
		>
			{@render children()}
		</main>

		{#if appLayout.current && !sideWindow && !session.focus}
			<footer data-tauri-drag-region>
				<span class="stats">
					<a href={resolve('/stats')} title="Statistics">
						{$due?.length ? `${$due.length} due today` : 'Nothing due'}
					</a>
					{#if multiSelection.size && page.route.id?.startsWith('/cards')}
						<span>{multiSelection.size} selected</span>
					{/if}
				</span>
				{#if status}
					<button class="quiet status {status.tone}" title={statusDetail} onclick={runSync}>
						<span class="dot" aria-hidden="true"></span>{status.label}
					</button>
				{:else}
					<button
						class="quiet status"
						onclick={() => (desktop ? openSettings() : goto(resolve('/settings')))}
					>
						Set up sync
					</button>
				{/if}
			</footer>
		{/if}
	</div>
</div>

<style>
	header,
	main {
		max-width: var(--content-width);
		margin: 0 auto;
		padding-left: max(var(--space-4), env(safe-area-inset-left));
		padding-right: max(var(--space-4), env(safe-area-inset-right));
	}

	header {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		padding-top: max(var(--space-2), env(safe-area-inset-top));
	}

	nav {
		display: flex;
		align-items: center;
		gap: var(--space-4);
	}

	/* While reviewing, the bar holds the page's own controls either side of a title. */
	.focus header {
		display: grid;
		grid-template-columns: 1fr auto 1fr;
		align-items: center;
		gap: var(--space-4);
		min-height: 44px;
	}

	.focus header .start,
	.focus header .end {
		display: flex;
		align-items: center;
		min-width: 0;
	}

	.focus header .end {
		justify-content: end;
	}

	.focus header .title {
		min-width: 0;
		font-size: var(--text-sm);
	}

	.inactive.focus header .title {
		opacity: 0.6;
	}

	/* On a phone the four tabs share the bar's width, centered. */
	.shell:not(.desktop) nav {
		flex: 1;
		justify-content: space-evenly;
		gap: 0;
	}

	a {
		display: inline-flex;
		align-items: baseline;
		gap: var(--space-1);
		padding: var(--space-3) 0;
		text-decoration: none;
		color: var(--color-muted);
	}

	a[aria-current='page'] {
		color: var(--color-text);
	}

	.count {
		font-size: 0.8em;
		font-variant-numeric: tabular-nums;
	}

	.dot {
		display: inline-block;
		width: 0.5em;
		height: 0.5em;
		margin-right: 0.4em;
		border-radius: 50%;
		background: currentColor;
		vertical-align: 0.1em;
	}

	.status.error {
		color: var(--color-error);
	}

	.status.warning {
		color: var(--color-warning);
	}

	.status.success {
		color: var(--color-success);
	}

	main {
		padding-top: var(--space-6);
		padding-bottom: max(var(--space-12), env(safe-area-inset-bottom));
	}

	/* A page with an .action-bar fills the window, so its primary button sits at the
	   bottom whatever the length of the card. */
	.shell:has(:global(.action-bar)) {
		display: flex;
		flex-direction: column;
		min-height: 100dvh;
	}

	.shell:has(:global(.action-bar)) :is(header, main) {
		width: 100%;
	}

	main:has(:global(.action-bar)) {
		flex: 1;
		display: flex;
		flex-direction: column;
		padding-bottom: 0;
	}

	/* In the desktop app the header is the title bar: the window buttons sit at its left,
	   placed by trafficLightPosition in tauri.conf.json. Only main scrolls, and nothing
	   bounces at the ends: not the window, not main. */
	:global(html:has(.desktop)),
	:global(body:has(.desktop)) {
		overscroll-behavior: none;
	}

	/* In a browser there are no window buttons to leave room for, and the bar is shorter. */
	.desktop {
		--titlebar-height: 44px;
		--window-buttons-width: var(--space-4);

		display: flex;
		flex-direction: column;
		height: 100dvh;
		overflow: hidden;
	}

	/* The app zooms the page but not the window buttons, so the title bar keeps the
	   system's size at every zoom, as Safari's toolbar does: the bar un-zooms itself, and
	   the page under it leaves room for 52 unzoomed points. */
	.desktop.native {
		--titlebar-native: 52px;
		--titlebar-height: calc(var(--titlebar-native) / var(--window-zoom, 1));
		--window-buttons-width: 100px;
	}

	.desktop.native header {
		--titlebar-height: var(--titlebar-native);

		zoom: var(--window-unzoom, 1);
	}

	/* Opaque over the window, which is transparent behind the cards' sidebar. Like the
	   title bar, it keeps the system's size when the app zooms. */
	.desktop.native footer {
		zoom: var(--window-unzoom, 1);
		background: var(--color-background);
	}

	.desktop header {
		flex: none;
		flex-wrap: nowrap;
		width: 100%;
		max-width: none;
		height: var(--titlebar-height);
		padding-top: 0;
		justify-content: center;
		padding-left: var(--window-buttons-width);
		padding-right: var(--window-buttons-width);
	}

	/* The page scrolls up under the title bar. Once it has, the bar fades in a light blur
	   over it, with its line; at rest the page starts below the bar and there is neither. */
	.desktop header {
		position: relative;
		z-index: 2;
		transition: background-color 0.2s ease;
	}

	/* The line is its own layer: the blur's reaches below the bar and would cover a border. */
	.desktop header::after {
		content: '';
		position: absolute;
		inset: auto 0 0 0;
		height: 1px;
		pointer-events: none;
		background: var(--color-surface);
		opacity: 0;
		transition: opacity 0.2s ease;
	}

	.desktop.native header {
		background: var(--color-background);
	}

	.column.scrolled :global(header::after) {
		opacity: 1;
	}

	.desktop.native .column.scrolled :global(header) {
		background: transparent;
	}

	.desktop header::before {
		content: '';
		position: absolute;
		z-index: -1;
		inset: 0 0 calc(-1 * var(--space-4)) 0;
		pointer-events: none;
		background: color-mix(in srgb, var(--color-background) 65%, transparent);
		-webkit-backdrop-filter: blur(10px);
		backdrop-filter: blur(10px);
		mask-image: linear-gradient(to bottom, #000 var(--titlebar-height), transparent);
		opacity: 0;
		transition: opacity 0.2s ease;
	}

	.column.scrolled :global(header::before) {
		opacity: 1;
	}

	.desktop header a {
		padding: 0;
	}

	/* Tabs centered in the window, whatever the page puts either side of them. */
	.desktop header {
		display: grid;
		grid-template-columns: 1fr auto 1fr;
		gap: var(--space-4);
		padding-left: 0;
		padding-right: 0;
	}

	.desktop header .start {
		padding-left: var(--window-buttons-width);
	}

	.desktop header .start,
	.desktop header .end {
		display: flex;
		align-items: center;
		gap: var(--space-4);
		min-width: 0;
	}

	.desktop header .end {
		justify-content: end;
		padding-right: var(--space-4);
	}

	.inactive header a[aria-current='page'],
	.inactive footer .status {
		color: var(--color-muted);
	}

	.desktop main {
		flex: 1;
		overflow-y: auto;
		overscroll-behavior: none;
		max-width: none;
		margin: 0;
		padding-left: max(var(--space-4), calc((100% - var(--content-width)) / 2 + var(--space-4)));
		padding-right: max(var(--space-4), calc((100% - var(--content-width)) / 2 + var(--space-4)));
	}

	/* An empty view's placeholder sits in the middle of the window, not at its top. */
	/* The card table runs the window's full width, not the reading column. */
	.desktop main:has(:global(.card-table)) {
		padding-left: 0;
		padding-right: 0;
	}

	.desktop main:has(> :global(.empty-state)) {
		display: flex;
		flex-direction: column;
		padding-top: 0;
		padding-bottom: 0;
	}

	.desktop main.window {
		display: flex;
		flex-direction: column;
		overflow: hidden;
		padding: 0;
	}

	/* The page runs up behind the title bar and starts below it. A full-page main has no
	   padding of its own: its panes add the bar's height to theirs. */
	.desktop.shell main.under-bar {
		--under-bar: var(--titlebar-height);

		margin-top: calc(-1 * var(--titlebar-height));
	}

	/* The scrollbar starts below the title bar instead of running up behind it. It is the
	   styled one, as the system's overlay scrollbar can't be inset. */
	.desktop.shell main.under-bar::-webkit-scrollbar {
		width: 12px;
	}

	.desktop.shell main.under-bar::-webkit-scrollbar-track {
		margin-top: var(--titlebar-height);
		background: transparent;
	}

	.desktop.shell main.under-bar::-webkit-scrollbar-thumb {
		border: 3px solid transparent;
		border-radius: 6px;
		background: color-mix(in srgb, var(--color-text) 28%, transparent);
		background-clip: content-box;
	}

	.desktop.shell main.under-bar:not(.full-page) {
		padding-top: calc(var(--titlebar-height) + var(--space-6));
	}

	.desktop.shell main.under-bar:has(> :global(.empty-state)) {
		padding-top: var(--titlebar-height);
	}

	.shell.full-page {
		display: flex;
		flex-direction: column;
		height: 100dvh;
	}

	.shell.full-page header {
		flex: none;
		width: 100%;
	}

	main.full-page,
	.desktop main.full-page {
		flex: 1;
		min-height: 0;
		width: 100%;
		max-width: none;
		margin: 0;
		padding: 0;
		overflow: hidden;
	}

	/* With a sidebar the window splits in two columns: the sidebar from top to bottom with
	   the window buttons over it, and the title bar, page and footer beside it. Without
	   one, the column is no box of its own and the shell lays out its children directly. */
	.column {
		display: contents;
	}

	/* The sidebar's progress, 0 closed to 1 open. It is the only thing that transitions: the
	   column, toggle, title bar and tabs all derive from it, so they move in lockstep on the
	   same frame instead of each running its own transition. */
	@property --sidebar-progress {
		syntax: '<number>';
		inherits: true;
		initial-value: 0;
	}

	.shell.has-sidebar {
		--sidebar-progress: 0;
		transition: --sidebar-progress var(--sidebar-ease);
		/* Eases in and out, but lands a little before the end instead of creeping through
		   the last pixels, which made the list beside it re-wrap a fraction at a time. */
		--sidebar-ease: 0.26s
			linear(0, 0.04 10%, 0.16 20%, 0.38 32%, 0.64 45%, 0.84 58%, 0.95 70%, 0.99 80%, 1 86%, 1 100%);
		--toggle-size: 28px;
		--toggle-closed-left: calc(var(--window-buttons-width) + 2px);

		display: flex;
		flex-direction: row;
		height: 100dvh;
		overflow: hidden;
	}

	.native.has-sidebar {
		--toggle-closed-left: 84px;
	}

	.shell.has-sidebar.sidebar-open {
		--sidebar-progress: 1;
	}

	.has-sidebar .column {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
	}

	/* Closed, the column narrows to nothing and its contents slide out to the left at
	   their full width, rather than squeezing. */
	.sidebar-column {
		position: relative;
		flex: none;
		width: calc(var(--sidebar-progress) * var(--sidebar-width));
		overflow: hidden;
		background: color-mix(in srgb, var(--color-surface) 55%, var(--color-background));
	}

	.sidebar-inner {
		display: flex;
		flex-direction: column;
		width: var(--sidebar-width);
		height: 100%;
		transform: translateX(calc((1 - var(--sidebar-progress)) * var(--sidebar-width) / -3));
	}

	.resizing-sidebar.has-sidebar {
		transition: none;
	}

	.resizing-sidebar {
		cursor: col-resize;
		user-select: none;
	}

	.sidebar-titlebar {
		flex: none;
		height: var(--titlebar-height);
	}

	.sidebar-inner > :global(.sidebar) {
		flex: 1;
		min-height: 0;
	}

	/* A strip over the sidebar's border, wider than it looks so it is easy to grab. */
	.sidebar-edge {
		position: absolute;
		z-index: 1;
		top: 0;
		right: 0;
		bottom: 0;
		width: 8px;
		cursor: col-resize;
		touch-action: none;
	}

	/* The sidebar's border, drawn inside it so it takes no room: closing never jumps a
	   pixel, and it is clipped away with the rest. */
	.sidebar-edge::after {
		content: '';
		position: absolute;
		top: 0;
		right: 0;
		bottom: 0;
		width: 1px;
		background: var(--color-surface);
	}

	.native .sidebar-edge::after {
		background: color-mix(in srgb, var(--color-text) 10%, transparent);
	}

	.sidebar-edge:focus-visible {
		outline: none;
	}

	.sidebar-edge:focus-visible::after {
		width: 3px;
		background: var(--color-muted);
	}

	/* A plain title bar button: just the icon, with a quiet backing under the pointer. */
	.sidebar-toggle {
		position: fixed;
		/* Above the title bar, which sits at 2 and comes later in the page. */
		z-index: 3;
		top: calc(var(--titlebar-height) / 2);
		left: calc(
			var(--toggle-closed-left) * (1 - var(--sidebar-progress)) +
				(var(--sidebar-width) - var(--toggle-size) - 10px) * var(--sidebar-progress)
		);
		transform: translateY(-50%);
		display: grid;
		place-items: center;
		width: var(--toggle-size);
		height: var(--toggle-size);
		padding: 0;
		border: 0;
		border-radius: 6px;
		background: none;
		color: var(--color-muted);
		cursor: default;
		box-shadow: none;
		min-width: 0;
		min-height: 0;
	}

	.native .sidebar-toggle {
		--titlebar-height: var(--titlebar-native);

		zoom: var(--window-unzoom, 1);
		/* The sidebar is page, and zooms: its width in the toggle's unzoomed points. */
		left: calc(
			var(--toggle-closed-left) * (1 - var(--sidebar-progress)) +
				(var(--sidebar-width) * var(--window-zoom, 1) - var(--toggle-size) - 10px) *
				var(--sidebar-progress)
		);
	}

	.sidebar-toggle:hover {
		background: color-mix(in srgb, var(--color-text) 8%, transparent);
		color: var(--color-text);
	}

	.sidebar-toggle:active {
		background: color-mix(in srgb, var(--color-text) 14%, transparent);
	}

	.sidebar-toggle:focus-visible {
		outline: 2px solid var(--color-muted);
		outline-offset: 1px;
	}

	.sidebar-toggle svg {
		width: 17px;
		height: 14px;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.4;
		stroke-linecap: round;
	}

	/* The title bar's contents make room for the toggle while the sidebar is closed, and
	   move back to the sidebar's edge as it opens. */
	.has-sidebar header .start {
		padding-left: calc(
			(var(--toggle-closed-left) + var(--toggle-size) + var(--space-3)) *
				(1 - var(--sidebar-progress)) + var(--space-4) * var(--sidebar-progress)
		);
	}

	/* The tabs are centered in the column, which the sidebar narrows from the left. Shifting
	   them back by half its width keeps them centered in the window, so they never move. */
	.has-sidebar header nav {
		transform: translateX(calc(var(--sidebar-progress) * var(--sidebar-width) / -2));
	}

	/* In the Mac app the window's own sidebar material shows through, untinted: the window
	   is transparent behind the page (see tauri.conf.json), and everything but the sidebar
	   paints the page's background over it. */
	:global(html:has(.has-sidebar.native)),
	:global(body:has(.has-sidebar.native)) {
		background: transparent;
	}

	/* A tint of the page's own colour over the glass keeps it from going washed out: darker
	   in dark mode, whiter in light. */
	.has-sidebar.native .sidebar-column {
		background: color-mix(in srgb, var(--color-background) 55%, transparent);
	}

	.has-sidebar.native main {
		background: var(--color-background);
	}

	.drag-label {
		position: fixed;
		z-index: 10;
		top: 0;
		left: 0;
		max-width: 16rem;
		padding: var(--space-1) var(--space-3);
		overflow: hidden;
		border-radius: var(--radius-sm);
		background: var(--color-background);
		box-shadow:
			0 0 0 0.5px color-mix(in srgb, var(--color-text) 18%, transparent),
			0 4px 14px color-mix(in srgb, black 14%, transparent);
		font-size: var(--text-sm);
		white-space: nowrap;
		text-overflow: ellipsis;
		pointer-events: none;
	}

	/* While cards or a tag are dragged nothing under the pointer reacts as it would to a
	   hover; over a row that would take them the pointer shows it. */
	:global(.dragging-cards),
	:global(.dragging-cards *) {
		cursor: default !important;
		user-select: none !important;
		-webkit-user-select: none !important;
	}

	:global(.dragging-cards .drop-target),
	:global(.dragging-cards .drop-target *) {
		cursor: copy !important;
	}

	footer {
		flex: none;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-4);
		padding: var(--space-2) var(--space-4);
		font-size: var(--text-sm);
		color: var(--color-muted);
		border-top: 1px solid var(--color-surface);
	}

	footer .status {
		padding: 0;
	}

	footer .stats {
		display: flex;
		gap: var(--space-4);
	}

	footer .stats a {
		padding: 0;
		color: inherit;
	}

	footer .stats a:hover {
		color: var(--color-text);
	}
</style>
