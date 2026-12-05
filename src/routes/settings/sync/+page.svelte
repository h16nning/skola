<script lang="ts">
	import { liveQuery } from 'dexie';
	import {
		accountDevices,
		requestSignInLink,
		saveSyncServer,
		signIn,
		signOut,
		signOutDevice,
		syncNow,
		usageOfAccount
	} from '#lib/actions.ts';
	import { syncStatus } from '#lib/db/queries.ts';
	import { desktop } from '#lib/desktop.ts';
	import { formatBytes, formatDateTime } from '#lib/format.ts';
	import type { Device, Usage } from '#lib/account.ts';
	import SettingsRow from '#lib/components/SettingsRow.svelte';
	import { m } from '#lib/paraglide/messages.js';

	const status = liveQuery(() => syncStatus());
	let url = $state('');
	let token = $state('');
	let loaded = false;
	let syncing = $state(false);
	const changed = $derived(
		$status !== undefined && (url.trim() !== $status.url || token.trim() !== $status.token)
	);
	const pending = $derived(($status?.pendingEvents ?? 0) + ($status?.pendingImages ?? 0));
	const email = $derived($status?.email);

	// Signing in: an address, then the link from the mail.
	let address = $state('');
	let sentTo = $state('');
	let link = $state('');
	let busy = $state(false);
	let accountError = $state('');
	let devices = $state<Device[]>();
	let usage = $state<Usage>();

	// Fill the fields once from what is stored, without overwriting what is being typed. An
	// account's server and token are not the user's own, so they never show here.
	$effect(() => {
		if (loaded || !$status) return;
		loaded = true;
		const own = !$status.email;
		url = (own && $status.url) || (desktop ? '' : location.origin);
		token = own ? $status.token : '';
	});

	// Signed in here or in another tab, by the link from the mail.
	$effect(() => {
		if (!email) return;
		sentTo = link = accountError = '';
		void loadDevices();
		void usageOfAccount().then((found) => (usage = found));
	});

	async function run(save: boolean) {
		syncing = true;
		try {
			await (save ? saveSyncServer({ url, token }) : syncNow());
		} finally {
			syncing = false;
		}
	}

	async function account(action: () => Promise<unknown>) {
		busy = true;
		accountError = '';
		try {
			await action();
		} catch (error) {
			accountError = error instanceof Error ? error.message : String(error);
		} finally {
			busy = false;
		}
	}

	const sendLink = () =>
		account(async () => {
			await requestSignInLink(address);
			sentTo = address.trim();
		});

	const loadDevices = () => account(async () => (devices = await accountDevices()));

	const removeDevice = (device: Device) =>
		account(async () => {
			await signOutDevice(device.id);
			devices = await accountDevices();
		});
</script>

{#if email}
	<section class="group">
		<SettingsRow label={m.sync_account()}>
			<span>{email}</span>
		</SettingsRow>
		{#if usage}
			<SettingsRow label={m.sync_plan()}>
				<span class="plan">{usage.plan}</span>
			</SettingsRow>
			<SettingsRow label={m.sync_storage()}>
				<span>
					{m.sync_storage_used({
						used: formatBytes(usage.storage.used),
						limit: formatBytes(usage.storage.limit)
					})}
				</span>
			</SettingsRow>
			<SettingsRow
				label={m.sync_shared_model()}
				hint={usage.model.limit === null
					? undefined
					: m.sync_model_resets({
							time: new Date(usage.model.resetsAt).toLocaleTimeString([], {
								hour: '2-digit',
								minute: '2-digit'
							})
						})}
			>
				<span>
					{usage.model.limit === null
						? m.sync_calls_today_unlimited({ count: usage.model.used })
						: m.sync_calls_today_limited({ used: usage.model.used, limit: usage.model.limit })}
				</span>
			</SettingsRow>
		{/if}
		<SettingsRow plain>
			<span class="buttons">
				<button disabled={syncing} onclick={() => run(false)}>
					{syncing ? m.sync_syncing() : m.sync_now()}
				</button>
				<button disabled={busy} onclick={() => account(signOut)}>{m.sync_sign_out()}</button>
			</span>
		</SettingsRow>
	</section>
	{#if devices}
		<section class="group">
			{#each devices as device, i (device.id)}
				<SettingsRow plain label={i === 0 ? m.sync_devices() : undefined}>
					<span>
						{device.label}
						<small class="muted">
							{device.current
								? m.sync_this_device()
								: device.last_used_at
									? m.sync_device_last_synced({ date: formatDateTime(device.last_used_at) })
									: m.sync_device_not_synced()}
						</small>
					</span>
					{#if !device.current}
						<button disabled={busy} onclick={() => removeDevice(device)}>
							{m.sync_sign_out()}
						</button>
					{/if}
				</SettingsRow>
			{/each}
		</section>
	{/if}
{:else}
	<section class="group">
		<SettingsRow
			label={m.sync_skola_account()}
			hint={sentTo ? m.sync_link_sent({ address: sentTo }) : m.sync_sign_in_hint()}
		>
			<input
				class="text-field"
				type="email"
				bind:value={address}
				placeholder="you@example.com"
				autocomplete="email"
				autocapitalize="off"
				onkeydown={(event) => event.key === 'Enter' && address.trim() && sendLink()}
			/>
		</SettingsRow>
		<SettingsRow plain>
			<span class="buttons">
				<button
					class={sentTo ? undefined : 'primary'}
					disabled={busy || !address.trim()}
					onclick={sendLink}
				>
					{sentTo ? m.sync_send_again() : m.sync_send_link()}
				</button>
			</span>
		</SettingsRow>
		{#if sentTo}
			<SettingsRow
				label={m.sync_link()}
				hint={desktop ? m.sync_link_hint_desktop() : m.sync_link_hint_browser()}
			>
				<input
					class="text-field"
					type="url"
					bind:value={link}
					placeholder="https://app.skola.cards/login?token=…"
					autocomplete="off"
					autocapitalize="off"
					onkeydown={(event) => event.key === 'Enter' && link.trim() && account(() => signIn(link))}
				/>
			</SettingsRow>
			<SettingsRow plain>
				<span class="buttons">
					<button
						class="primary"
						disabled={busy || !link.trim()}
						onclick={() => account(() => signIn(link))}
					>
						{m.sync_sign_in()}
					</button>
				</span>
			</SettingsRow>
		{/if}
	</section>

	<section class="group">
		<SettingsRow label={m.sync_own_server()}>
			<input
				class="text-field"
				type="url"
				bind:value={url}
				placeholder="https://…"
				autocomplete="off"
				autocapitalize="off"
			/>
		</SettingsRow>
		<SettingsRow label={m.sync_token()}>
			<input
				class="text-field"
				type="password"
				bind:value={token}
				placeholder={m.sync_token_placeholder()}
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
						{m.sync_save_and_sync()}
					</button>
				{:else}
					<button disabled={syncing || !$status?.url} onclick={() => run(false)}>
						{syncing ? m.sync_syncing() : m.sync_now()}
					</button>
				{/if}
			</span>
		</SettingsRow>
	</section>
{/if}

<section class="group">
	<SettingsRow>
		{#if $status?.url}
			<small class="muted">
				{$status.lastSyncedAt
					? m.sync_synced_at({ date: formatDateTime($status.lastSyncedAt) })
					: m.sync_not_synced_yet()}
				·
				{pending ? m.sync_changes_waiting({ count: pending }) : m.sync_all_up_to_date()}
			</small>
		{:else}
			<small class="muted">{m.sync_local_only()}</small>
		{/if}
	</SettingsRow>
	{#if $status?.lastError}
		<SettingsRow>
			<small class="error">{m.sync_failed({ error: $status.lastError })}</small>
		</SettingsRow>
	{/if}
	{#if accountError}
		<SettingsRow><small class="error">{accountError}</small></SettingsRow>
	{/if}
</section>

<style>
	.plan {
		text-transform: capitalize;
	}
</style>
