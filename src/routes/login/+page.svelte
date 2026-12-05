<script lang="ts">
	import { liveQuery } from 'dexie';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { signIn } from '#lib/actions.ts';
	import { syncStatus } from '#lib/db/queries.ts';

	// The link from the sign-in mail. It only signs in on a click, so a link opened in the
	// browser by mistake can still be pasted into the Mac app instead: it works once.
	const status = liveQuery(() => syncStatus());
	const token = page.url.searchParams.get('token') ?? '';
	let busy = $state(false);
	let error = $state('');

	async function go() {
		busy = true;
		error = '';
		try {
			await signIn(token);
			await goto(resolve('/settings/sync'), { replaceState: true });
		} catch (failure) {
			error = failure instanceof Error ? failure.message : String(failure);
		} finally {
			busy = false;
		}
	}
</script>

<section class="login">
	<h1>Sign in</h1>
	{#if !token}
		<p>This link has no sign-in code in it. Ask for a new link in Settings, under Sync.</p>
	{:else}
		<p>Sign in to your Skola account in this browser. Cards already here are added to it.</p>
		{#if $status?.email}
			<p class="muted">
				This browser is signed in as {$status.email}. Signing in again switches it to the account
				the link was sent to.
			</p>
		{/if}
		<span class="buttons">
			<button class="primary" disabled={busy} onclick={go}>
				{busy ? 'Signing in…' : 'Sign in'}
			</button>
		</span>
		{#if error}<p class="error">{error}</p>{/if}
		<p class="muted">
			<small>
				Signing in the Mac app instead? Copy this page's address and paste it in the app under
				Settings, Sync.
			</small>
		</p>
	{/if}
</section>

<style>
	.login {
		display: grid;
		gap: var(--space-3);
		justify-items: start;
		max-width: 28rem;
	}

	h1,
	p {
		margin: 0;
	}

	.error {
		color: var(--color-error);
	}
</style>
