<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { developer } from '#lib/developer.svelte.ts';
	import { settingsWindow } from '#lib/desktop.ts';
	import { m } from '#lib/paraglide/messages.js';
	import type { Snippet } from 'svelte';

	let { children }: { children: Snippet } = $props();

	// One route per pane. The Mac settings window shows them as icon tabs under its title;
	// the web as a list beside the pane, or above it on a phone.
	const all = [
		{ href: '/settings/general', label: m.settings_general() },
		{ href: '/settings/sync', label: m.settings_sync() },
		{ href: '/settings/review', label: m.settings_review() },
		{ href: '/settings/exams', label: m.settings_exams() },
		{ href: '/settings/appearance', label: m.settings_appearance() },
		{ href: '/settings/data', label: m.settings_data() },
		{ href: '/settings/developer', label: m.settings_developer() }
	] as const;
	type Pane = (typeof all)[number];
	const panes = $derived(all.filter((pane) => developer.on || pane.href !== '/settings/developer'));

	const current = (pane: Pane) => page.url.pathname.startsWith(pane.href);
	const open = (pane: Pane) => goto(resolve(pane.href), { replaceState: true });
</script>

{#snippet icon(href: Pane['href'])}
	<svg viewBox="0 0 24 24" aria-hidden="true">
		{#if href === '/settings/general'}
			<rect x="3.5" y="4" width="17" height="16" rx="2.5" />
			<path d="M8 8.5h8M8 12h8M8 15.5h5" />
		{:else if href === '/settings/developer'}
			<path d="M9 7l-5 5 5 5M15 7l5 5-5 5" />
		{:else if href === '/settings/sync'}
			<path d="M4 12a8 8 0 0 1 14-5.3M20 3v4h-4M20 12a8 8 0 0 1-14 5.3M4 21v-4h4" />
		{:else if href === '/settings/exams'}
			<rect x="3.5" y="5" width="17" height="15.5" rx="2" />
			<path d="M3.5 10h17M8 3v4M16 3v4" />
		{:else if href === '/settings/appearance'}
			<circle cx="12" cy="12" r="9" />
			<path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor" />
		{:else if href === '/settings/review'}
			<circle cx="12" cy="12" r="9" />
			<path d="M12 7v5l3 2" />
		{:else}
			<ellipse cx="12" cy="5" rx="8" ry="3" />
			<path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" />
		{/if}
	</svg>
{/snippet}

{#if settingsWindow}
	<!-- The macOS preferences pattern: a centered title over icon tabs, drawn in the overlay
	     title bar beside the window buttons. -->
	<header data-tauri-drag-region>
		<h1 data-tauri-drag-region>{m.settings_title()}</h1>
		<nav data-tauri-drag-region>
			{#each panes as pane (pane.href)}
				<button
					aria-current={current(pane) ? 'page' : undefined}
					onmousedown={() => open(pane)}
					onclick={() => open(pane)}
				>
					{@render icon(pane.href)}
					{pane.label}
				</button>
			{/each}
		</nav>
	</header>
	<div class="window-body">
		<div class="pane">{@render children()}</div>
	</div>
{:else}
	<h1 class="visually-hidden">{m.settings_title()}</h1>
	<div class="web">
		<nav aria-label={m.settings_title()}>
			{#each panes as pane (pane.href)}
				<a href={resolve(pane.href)} aria-current={current(pane) ? 'page' : undefined}>
					{pane.label}
				</a>
			{/each}
		</nav>
		<div class="pane">{@render children()}</div>
	</div>
{/if}

<style>
	/* The panes' forms: one column of rows, the same gap everywhere. */
	.pane {
		display: grid;
		align-content: start;
		gap: var(--space-4);
	}

	.pane :global(h2) {
		margin: 0;
		font-size: var(--text-base);
		font-weight: var(--weight-semibold);
	}

	.pane :global(.group) {
		display: grid;
		gap: var(--space-3);
	}

	.pane :global(.group + .group) {
		padding-top: var(--space-4);
		border-top: 1px solid var(--color-surface);
	}

	.pane :global(.error) {
		color: var(--color-error);
	}

	/* Buttons sit in the control column, under the fields they act on. */
	.pane :global(.buttons:not(dialog *)) {
		justify-self: start;
	}

	/* Web */
	.web {
		display: grid;
		grid-template-columns: 7rem minmax(0, 1fr);
		gap: var(--space-6);
		align-items: start;
		padding-top: var(--space-4);
		padding-bottom: var(--space-8);
	}

	.web nav {
		display: grid;
		gap: var(--space-1);
	}

	.web nav a {
		padding: var(--space-1) 0;
		text-decoration: none;
		color: var(--color-muted);
	}

	.web nav a[aria-current='page'] {
		color: var(--color-text);
		font-weight: var(--weight-medium);
	}

	@media (max-width: 40rem) {
		.web {
			grid-template-columns: minmax(0, 1fr);
			gap: var(--space-4);
		}

		.web nav {
			display: flex;
			gap: var(--space-4);
			overflow-x: auto;
		}

		.web nav a {
			white-space: nowrap;
		}
	}

	/* Settings window. Its toolbar keeps the system's size when the app zooms, lined up
	   with the window buttons, which don't scale. */
	header {
		zoom: var(--window-unzoom, 1);
		flex: none;
		display: grid;
		justify-items: center;
		gap: var(--space-1);
		padding: 0 var(--space-4) var(--space-2);
		border-bottom: 1px solid var(--color-surface);
	}

	/* One line as tall as the window buttons' row, so the title centers on them. */
	header h1 {
		margin: 0;
		font-size: var(--text-md);
		font-weight: var(--weight-semibold);
		line-height: 32px;
	}

	header nav {
		display: flex;
		gap: var(--space-1);
	}

	header nav button {
		display: grid;
		justify-items: center;
		gap: var(--space-1);
		min-width: 4.5rem;
		padding: var(--space-2) var(--space-3);
		font-size: var(--text-sm);
		color: var(--color-muted);
		background: none;
		box-shadow: none;
		min-height: 0;
	}

	header nav button[aria-current='page'] {
		color: var(--color-text);
		background: var(--color-surface);
	}

	header nav svg {
		width: 1.5rem;
		height: 1.5rem;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.5;
		stroke-linejoin: round;
	}

	.window-body {
		flex: 1;
		overflow-y: auto;
		padding: var(--space-6) var(--space-6) var(--space-8);
	}
</style>
