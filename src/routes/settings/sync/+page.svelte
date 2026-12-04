<script lang="ts">
	import { liveQuery } from 'dexie';
	import { saveSyncServer, syncNow } from '#lib/actions.ts';
	import { syncStatus } from '#lib/db/queries.ts';
	import { desktop } from '#lib/desktop.ts';
	import { formatDateTime } from '#lib/format.ts';
	import SettingsRow from '#lib/components/SettingsRow.svelte';

	const status = liveQuery(() => syncStatus());
	let url = $state('');
	let token = $state('');
	let loaded = false;
	let syncing = $state(false);
	const changed = $derived(
		$status !== undefined && (url.trim() !== $status.url || token.trim() !== $status.token)
	);
	const pending = $derived(($status?.pendingEvents ?? 0) + ($status?.pendingImages ?? 0));

	// Fill the fields once from what is stored, without overwriting what is being typed.
	$effect(() => {
		if (loaded || !$status) return;
		loaded = true;
		url = $status.url || (desktop ? '' : location.origin);
		token = $status.token;
	});

	async function run(save: boolean) {
		syncing = true;
		try {
			await (save ? saveSyncServer({ url, token }) : syncNow());
		} finally {
			syncing = false;
		}
	}
</script>

<section class="group">
	<SettingsRow label="Server">
		<input
			class="text-field"
			type="url"
			bind:value={url}
			placeholder="https://…"
			autocomplete="off"
			autocapitalize="off"
		/>
	</SettingsRow>
	<SettingsRow label="Token">
		<input
			class="text-field"
			type="password"
			bind:value={token}
			placeholder="DUVA_SYNC_TOKEN on the server"
			autocomplete="off"
		/>
	</SettingsRow>
	<SettingsRow>
		<span class="buttons">
			{#if changed}
				<button
					class="primary"
					disabled={syncing || !url.trim() || !token.trim()}
					onclick={() => run(true)}
				>
					Save and sync
				</button>
			{:else}
				<button disabled={syncing || !$status?.url} onclick={() => run(false)}>
					{syncing ? 'Syncing…' : 'Sync now'}
				</button>
			{/if}
		</span>
	</SettingsRow>
	<SettingsRow>
		{#if $status?.url}
			<small class="muted">
				{$status.lastSyncedAt ? `Synced ${formatDateTime($status.lastSyncedAt)}` : 'Not synced yet'}
				·
				{pending ? `${pending} ${pending === 1 ? 'change' : 'changes'} waiting` : 'all up to date'}
			</small>
		{:else}
			<small class="muted">Without a server, cards stay on this device.</small>
		{/if}
	</SettingsRow>
	{#if $status?.lastError}
		<SettingsRow><small class="error">Sync failed: {$status.lastError}</small></SettingsRow>
	{/if}
</section>
