<script lang="ts">
	import '@fontsource-variable/newsreader/opsz.css';
	import '../app.css';
	import { liveQuery } from 'dexie';
	import { tick } from 'svelte';
	import { afterNavigate, goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import favicon from '#lib/assets/favicon.svg';
	import { pinnedTags, todaysRound } from '#lib/db/queries.ts';
	import { startAutoTag } from '#lib/autotag.ts';
	import { applyStoredSettings, removeUnusedImages, startAutoSync, syncNow } from '#lib/actions.ts';
	import { blockPageMenu, desktop, sideWindow, windowKeys } from '#lib/desktop.ts';
	import { sidebar, SIDEBAR_WIDTH, toggleSidebar, wideScreen } from '#lib/cards-view.svelte.ts';
	import { session } from '#lib/session.svelte.ts';
	import { checkManually, startAutoUpdate } from '#lib/updater.svelte.ts';
	import CardInfoSheet from '#lib/components/CardInfoSheet.svelte';
	import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
	import ContextMenu from '#lib/components/ContextMenu.svelte';
	import BottomTabBar from '#lib/components/shell/BottomTabBar.svelte';
	import DragLabel from '#lib/components/shell/DragLabel.svelte';
	import SidebarColumn from '#lib/components/shell/SidebarColumn.svelte';
	import StatusFooter from '#lib/components/shell/StatusFooter.svelte';
	import TitleBar from '#lib/components/shell/TitleBar.svelte';
	import { appLayout } from '#lib/layout.svelte.ts';
	import { followAppearance } from '#lib/appearance.svelte.ts';
	import { followDeveloper } from '#lib/developer.svelte.ts';
	import { followLocale } from '#lib/locale.ts';
	import { m } from '#lib/paraglide/messages.js';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	// A side window shows no count, so it skips reading the queue.
	const due = liveQuery(async () =>
		sideWindow ? [] : (await todaysRound(await pinnedTags())).cards
	);
	let online = $state(navigator.onLine);
	let syncing = $state(false);
	let scroller = $state<HTMLElement>();
	// The title bar's line and blur show only while content scrolls beneath it.
	let scrolled = $state(false);
	let active = $state(true);
	let searchInput = $state<HTMLInputElement>();
	let resizingSidebar = $state(false);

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
		startAutoTag();
		void removeUnusedImages();
	});

	const links = [
		{ href: '/', label: m.nav_review() },
		{ href: '/capture', label: m.nav_capture() },
		{ href: '/cards', label: m.nav_cards() },
		{ href: '/settings', label: m.nav_settings() }
	] as const;

	const tabs = $derived(desktop ? links.filter((link) => link.href !== '/settings') : links);

	// The cards split into list and card fill the window and scroll inside.
	const fullPage = $derived(
		wideScreen.current && (page.route.id === '/cards' || page.route.id === '/cards/[id]')
	);

	// A page's sidebar, such as the cards' tags, beside everything else from top to bottom.
	const withSidebar = $derived(!!session.sidebar && appLayout.current && !sideWindow);
	const sidebarOpen = $derived(withSidebar && sidebar.open);

	// Menu items in src-tauri/src/lib.rs send their id: a route, "new", "sync", "update", "find", "submit" or "sidebar".
	// Settings… opens its own window from Rust and never arrives here.
	function onMenu(id: string) {
		if (id === 'sync') return void runSync();
		if (id === 'update') return void checkManually();
		if (id === 'find') return void find();
		// ⌘↵ as a menu item no longer reaches the page as a key, so hand it to the focused field.
		if (id === 'submit') {
			return void document.activeElement?.dispatchEvent(
				new KeyboardEvent('keydown', {
					key: 'Enter',
					metaKey: true,
					bubbles: true,
					cancelable: true
				})
			);
		}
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

	// The title bar's search is there on every tab; ⌘F reaches it
	// and opens the cards, so what you find is in view.
	function find() {
		if (!appLayout.current || sideWindow) return;
		if (!page.route.id?.startsWith('/cards')) void goto(resolve('/cards'), { reset: false });
		searchInput?.select();
	}

	function findKey(event: KeyboardEvent) {
		if (event.key !== 'f' || !(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey)
			return;
		if (!appLayout.current || sideWindow) return;
		event.preventDefault();
		find();
	}

	function onkeydown(event: KeyboardEvent) {
		windowKeys(event);
		findKey(event);
	}

	$effect(followAppearance);
	$effect(followDeveloper);
	$effect(followLocale);

	// Each pane that scrolls counts for itself, so one at the top doesn't hide the line
	// while another is scrolled, and a scroll event from anything else is ignored.
	// Plain, not reactive: only the count read off it below is state.
	// eslint-disable-next-line svelte/prefer-svelte-reactivity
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
		void tick().then(() => {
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

	$effect(startAutoUpdate);

	$effect(() => {
		const count = $due?.length;
		if (!desktop || sideWindow || count === undefined) return;
		void import('@tauri-apps/api/window').then(({ getCurrentWindow }) =>
			getCurrentWindow().setBadgeCount(count || undefined)
		);
	});
</script>

<svelte:head>
	<title>Skola</title>
	<link rel="icon" href={favicon} />
</svelte:head>

<svelte:window
	ononline={() => (online = true)}
	onoffline={() => (online = false)}
	onfocus={() => (active = true)}
	onblur={() => (active = false)}
	{onkeydown}
	oncontextmenu={blockPageMenu}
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
	<ConfirmDialog />
	<CardInfoSheet />
	{#if !desktop}<ContextMenu />{/if}
	<DragLabel />
	{#if withSidebar}
		<SidebarColumn bind:resizing={resizingSidebar} />
	{/if}
	<div class="column" class:scrolled onscrollcapture={onScroll}>
		{#if !sideWindow && (appLayout.current || session.focus)}
			<TitleBar {tabs} due={$due?.length} bind:searchInput />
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
			<StatusFooter due={$due?.length} {online} {syncing} onsync={runSync} />
		{/if}

		{#if !appLayout.current && !sideWindow && !session.focus}
			<BottomTabBar {tabs} due={$due?.length} />
		{/if}
	</div>
</div>

<style>
	main {
		max-width: var(--content-width);
		margin: 0 auto;
		padding-top: var(--space-6);
		padding-left: max(var(--space-4), env(safe-area-inset-left));
		padding-right: max(var(--space-4), env(safe-area-inset-right));
		padding-bottom: max(var(--space-12), env(safe-area-inset-bottom));
	}

	/* On a phone the tabs live in a fixed bar at the bottom. Its height, plus whatever the
	   home indicator needs beneath it. */
	.shell:not(.desktop) {
		--tabbar-content: 58px;
		--tabbar-total: calc(var(--tabbar-content) + env(safe-area-inset-bottom));
	}

	/* With no top bar on a phone, the page itself clears the notch (and the iOS blur strip),
	   and leaves room at the bottom for the fixed tab bar. */
	.shell:not(.desktop):not(.focus) main {
		padding-top: calc(env(safe-area-inset-top) + var(--space-6) + var(--pwa-top-pad));
		padding-bottom: calc(var(--tabbar-total) + var(--space-6));
	}

	/* An action bar sticks just above the tab bar; the bar below it already clears the home
	   indicator, so the action bar carries no inset of its own. */
	.shell:not(.desktop):not(.focus) main:has(:global(.action-bar)) {
		padding-bottom: 0;
	}

	.shell:not(.desktop):not(.focus) :global(.action-bar) {
		bottom: var(--tabbar-total);
		padding-bottom: var(--space-4);
	}

	/* A page with an .action-bar fills the window, so its primary button sits at the
	   bottom whatever the length of the card. */
	.shell:has(:global(.action-bar)) {
		display: flex;
		flex-direction: column;
		min-height: var(--page-height);
	}

	main:has(:global(.action-bar)) {
		width: 100%;
		flex: 1;
		display: flex;
		flex-direction: column;
		padding-bottom: 0;
	}

	/* While reviewing on a phone the page is exactly the window: nothing drags or bounces,
	   and a long card scrolls inside main. */
	:global(html:has(.shell.focus:not(.desktop))),
	:global(body:has(.shell.focus:not(.desktop))) {
		overflow: hidden;
		overscroll-behavior: none;
	}

	.shell.focus:not(.desktop) {
		display: flex;
		flex-direction: column;
		height: var(--page-height);
		overflow: hidden;
	}

	.shell.focus:not(.desktop) main {
		min-height: 0;
		overflow-y: auto;
		overscroll-behavior: none;
	}

	/* In the desktop app only main scrolls, and nothing bounces at the ends: not the window,
	   not main. */
	:global(html:has(.desktop)),
	:global(body:has(.desktop)) {
		overscroll-behavior: none;
	}

	/* In a browser there are no window buttons to leave room for, and the bar is shorter. */
	.desktop {
		--titlebar-height: 52px;
		--window-buttons-width: var(--space-4);

		display: flex;
		flex-direction: column;
		height: var(--page-height);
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

	.desktop main {
		flex: 1;
		overflow-y: auto;
		overscroll-behavior: none;
		max-width: none;
		margin: 0;
		padding-left: max(var(--space-4), calc((100% - var(--content-width)) / 2 + var(--space-4)));
		padding-right: max(var(--space-4), calc((100% - var(--content-width)) / 2 + var(--space-4)));
	}

	/* The card table runs the window's full width, not the reading column. */
	.desktop main:has(:global(.card-table)) {
		padding-left: 0;
		padding-right: 0;
	}

	/* An empty view's placeholder sits in the middle of the window, not at its top. */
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
		height: var(--page-height);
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
		height: var(--page-height);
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

	.resizing-sidebar.has-sidebar {
		transition: none;
	}

	.resizing-sidebar {
		cursor: col-resize;
		user-select: none;
	}

	/* In the Mac app the window's own sidebar material shows through, untinted: the window
	   is transparent behind the page (see tauri.conf.json), and everything but the sidebar
	   paints the page's background over it. */
	:global(html:has(.has-sidebar.native)),
	:global(body:has(.has-sidebar.native)) {
		background: transparent;
	}

	.has-sidebar.native main {
		background: var(--color-background);
	}
</style>
