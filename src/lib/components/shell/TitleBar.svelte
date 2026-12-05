<script lang="ts" module>
	export type Tab = { href: '/' | '/capture' | '/cards' | '/settings'; label: string };
</script>

<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import SearchField from '#lib/components/SearchField.svelte';
	import { appLayout } from '#lib/layout.svelte.ts';
	import { session } from '#lib/session.svelte.ts';

	// The tabs, with what is due on Review, and either side of them the page's own controls
	// and the search. While reviewing, a title takes the tabs' place.
	type Props = { tabs: readonly Tab[]; due?: number; searchInput?: HTMLInputElement };
	let { tabs, due, searchInput = $bindable() }: Props = $props();

	// Statistics has no tab of its own: in a browser it opens from Settings, which stays lit.
	function isCurrent(href: string) {
		const path = page.url.pathname;
		if (href === '/settings' && path.startsWith('/stats')) return true;
		return href === '/' ? path === '/' : path.startsWith(href);
	}

	// Like a native segmented control, the view switches on press, not release.
	function onTabPress(event: MouseEvent, href: Tab['href']) {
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
</script>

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
					{#if link.href === '/' && due}
						<span class="count">{due}</span>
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

<style>
	header {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		max-width: var(--content-width);
		margin: 0 auto;
		padding-top: calc(max(var(--space-2), env(safe-area-inset-top)) + var(--pwa-top-pad));
		padding-left: max(var(--space-4), env(safe-area-inset-left));
		padding-right: max(var(--space-4), env(safe-area-inset-right));
	}

	nav {
		display: flex;
		align-items: center;
		gap: var(--space-4);
	}

	/* While reviewing, the bar holds the page's own controls either side of a title. */
	:global(.focus) header {
		display: grid;
		grid-template-columns: 1fr auto 1fr;
		align-items: center;
		gap: var(--space-4);
		min-height: 44px;
	}

	:global(.focus) .start,
	:global(.focus) .end {
		display: flex;
		align-items: center;
		min-width: 0;
	}

	:global(.focus) .end {
		justify-content: end;
	}

	:global(.focus) .title {
		min-width: 0;
		font-size: var(--text-sm);
	}

	:global(.inactive.focus) .title {
		opacity: 0.6;
	}

	/* On a phone the four tabs share the bar's width, centered. */
	:global(.shell:not(.desktop)) nav {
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

	/* A page with an .action-bar fills the window; the bar keeps its full width. */
	:global(.shell:has(.action-bar)) header,
	:global(.shell.full-page) header {
		width: 100%;
	}

	:global(.shell.full-page) header {
		flex: none;
	}

	/* In the desktop app the header is the title bar: the window buttons sit at its left,
	   placed by trafficLightPosition in tauri.conf.json. */
	:global(.desktop.native) header {
		--titlebar-height: var(--titlebar-native);

		zoom: var(--window-unzoom, 1);
	}

	:global(.desktop) header {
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
	:global(.desktop) header {
		position: relative;
		z-index: 2;
		transition: background-color 0.2s ease;
	}

	/* The line is its own layer: the blur's reaches below the bar and would cover a border. */
	:global(.desktop) header::after {
		content: '';
		position: absolute;
		inset: auto 0 0 0;
		height: 1px;
		pointer-events: none;
		background: var(--color-surface);
		opacity: 0;
		transition: opacity 0.2s ease;
	}

	:global(.desktop.native) header {
		background: var(--color-background);
	}

	:global(.column.scrolled) header::after {
		opacity: 1;
	}

	:global(.desktop.native .column.scrolled) header {
		background: transparent;
	}

	:global(.desktop) header::before {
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

	:global(.column.scrolled) header::before {
		opacity: 1;
	}

	:global(.desktop) a {
		padding: 0;
	}

	/* Tabs centered in the window, whatever the page puts either side of them. */
	:global(.desktop) header {
		display: grid;
		grid-template-columns: 1fr auto 1fr;
		gap: var(--space-4);
		padding-left: 0;
		padding-right: 0;
	}

	:global(.desktop) .start {
		padding-left: var(--window-buttons-width);
	}

	:global(.desktop) .start,
	:global(.desktop) .end {
		display: flex;
		align-items: center;
		gap: var(--space-4);
		min-width: 0;
	}

	:global(.desktop) .end {
		justify-content: end;
		padding-right: var(--space-4);
	}

	:global(.inactive) a[aria-current='page'] {
		color: var(--color-muted);
	}

	/* The title bar's contents make room for the sidebar's toggle while the sidebar is
	   closed, and move back to the sidebar's edge as it opens. */
	:global(.has-sidebar) .start {
		padding-left: calc(
			(var(--toggle-closed-left) + var(--toggle-size) + var(--space-3)) *
				(1 - var(--sidebar-progress)) + var(--space-4) * var(--sidebar-progress)
		);
	}

	/* The tabs are centered in the column, which the sidebar narrows from the left. Shifting
	   them back by half its width keeps them centered in the window, so they never move. */
	:global(.has-sidebar) nav {
		transform: translateX(calc(var(--sidebar-progress) * var(--sidebar-width) / -2));
	}
</style>
