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
		<SettingsRow label="Account">
			<span>{email}</span>
		</SettingsRow>
		{#if usage}
			<SettingsRow label="Plan">
				<span class="plan">{usage.plan}</span>
			</SettingsRow>
			<SettingsRow label="Storage">
				<span>{formatBytes(usage.storage.used)} of {formatBytes(usage.storage.limit)}</span>
			</SettingsRow>
			<SettingsRow
				label="Shared model"
				hint={usage.model.limit === null
					? undefined
					: `Counts start over at ${new Date(usage.model.resetsAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`}
			>
				<span>
					{usage.model.limit === null
						? `${usage.model.used} calls today, no limit`
						: `${usage.model.used} of ${usage.model.limit} calls today`}
				</span>
			</SettingsRow>
		{/if}
		<SettingsRow plain>
			<span class="buttons">
				<button disabled={syncing} onclick={() => run(false)}>
					{syncing ? 'Syncing…' : 'Sync now'}
				</button>
				<button disabled={busy} onclick={() => account(signOut)}>Sign out</button>
			</span>
		</SettingsRow>
	</section>
	{#if devices}
		<section class="group">
			{#each devices as device, i (device.id)}
				<SettingsRow plain label={i === 0 ? 'Devices' : undefined}>
					<span>
						{device.label}
						<small class="muted">
							{device.current
								? 'this device'
								: device.last_used_at
									? `last synced ${formatDateTime(device.last_used_at)}`
									: 'not synced yet'}
						</small>
					</span>
					{#if !device.current}
						<button disabled={busy} onclick={() => removeDevice(device)}>Sign out</button>
					{/if}
				</SettingsRow>
			{/each}
		</section>
	{/if}
{:else}
	<section class="group">
		<SettingsRow
			label="Skola account"
			hint={sentTo
				? `If ${sentTo} has an account, a sign-in link is on its way.`
				: 'We mail you a link that signs this device in. No password.'}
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
					{sentTo ? 'Send again' : 'Send link'}
				</button>
			</span>
		</SettingsRow>
		{#if sentTo}
			<SettingsRow
				label="Link"
				hint={desktop
					? 'Copy the link from the mail and paste it here.'
					: 'Open the link from the mail in this browser, or paste it here.'}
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
						Sign in
					</button>
				</span>
			</SettingsRow>
		{/if}
	</section>

	<section class="group">
		<SettingsRow label="Own server">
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
				placeholder="SKOLA_SYNC_TOKEN on the server"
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
	</section>
{/if}

<section class="group">
	<SettingsRow>
		{#if $status?.url}
			<small class="muted">
				{$status.lastSyncedAt ? `Synced ${formatDateTime($status.lastSyncedAt)}` : 'Not synced yet'}
				·
				{pending ? `${pending} ${pending === 1 ? 'change' : 'changes'} waiting` : 'all up to date'}
			</small>
		{:else}
			<small class="muted">Without an account or a server, cards stay on this device.</small>
		{/if}
	</SettingsRow>
	{#if $status?.lastError}
		<SettingsRow><small class="error">Sync failed: {$status.lastError}</small></SettingsRow>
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
