<script lang="ts">
	import { liveQuery } from 'dexie';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { multiSelection } from '#lib/cards-view.svelte.ts';
	import { syncStatus } from '#lib/db/queries.ts';
	import { desktop, openSettings } from '#lib/desktop.ts';
	import { formatDateTime } from '#lib/format.ts';
	import { m } from '#lib/paraglide/messages.js';
	import { restart, updater } from '#lib/updater.svelte.ts';

	// What is due and selected at the left, the sync status at the right.
	type Props = { due?: number; online: boolean; syncing: boolean; onsync: () => void };
	let { due, online, syncing, onsync }: Props = $props();

	const sync = liveQuery(() => syncStatus());

	const status = $derived.by(() => {
		if (!online) return { label: m.sidebar_offline(), tone: 'warning' };
		if (!$sync?.url) return undefined;
		if (syncing) return { label: m.sidebar_syncing(), tone: '' };
		if ($sync.lastError) return { label: m.sidebar_sync_failed(), tone: 'error' };
		const pending = $sync.pendingEvents + $sync.pendingImages;
		return pending
			? { label: m.sidebar_to_sync({ count: pending }), tone: '' }
			: { label: m.sidebar_synced(), tone: 'success' };
	});

	const statusDetail = $derived(
		$sync?.lastError ??
			($sync?.lastSyncedAt
				? m.sidebar_last_synced({ time: formatDateTime($sync.lastSyncedAt) })
				: undefined)
	);
</script>

<footer data-tauri-drag-region>
	<span class="stats">
		<a
			href={resolve('/stats')}
			title={m.sidebar_statistics()}
			tabindex="-1"
			onmousedown={(e) => e.preventDefault()}
		>
			{due ? m.sidebar_due_today({ count: due }) : m.sidebar_nothing_due()}
		</a>
		{#if multiSelection.size && page.route.id?.startsWith('/cards')}
			<span>{m.sidebar_selected({ count: multiSelection.size })}</span>
		{/if}
	</span>
	{#if updater.phase === 'ready'}
		<button
			class="quiet update"
			title={updater.version}
			tabindex="-1"
			onmousedown={(e) => e.preventDefault()}
			onclick={restart}
		>
			{m.sidebar_update_ready()}
		</button>
	{/if}
	{#if status}
		<button
			class="quiet status {status.tone}"
			title={statusDetail}
			tabindex="-1"
			onmousedown={(e) => e.preventDefault()}
			onclick={onsync}
		>
			<span class="dot" aria-hidden="true"></span>{status.label}
		</button>
	{:else}
		<button
			class="quiet status"
			tabindex="-1"
			onmousedown={(e) => e.preventDefault()}
			onclick={() => (desktop ? openSettings() : goto(resolve('/settings')))}
		>
			{m.sidebar_set_up_sync()}
		</button>
	{/if}
</footer>

<style>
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

	/* Opaque over the window, which is transparent behind the cards' sidebar. Like the
	   title bar, it keeps the system's size when the app zooms. */
	:global(.desktop.native) footer {
		zoom: var(--window-unzoom, 1);
		background: var(--color-background);
	}

	.stats {
		display: flex;
		gap: var(--space-4);
	}

	.stats a {
		display: inline-flex;
		align-items: baseline;
		text-decoration: none;
		color: inherit;
	}

	.stats a:hover {
		color: var(--color-text);
	}

	.status,
	.update {
		padding: 0;
	}

	.update {
		margin-left: auto;
		margin-right: var(--space-4);
		color: var(--color-text);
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

	:global(.inactive) .status {
		color: var(--color-muted);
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
</style>
