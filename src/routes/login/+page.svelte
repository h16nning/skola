<script lang="ts">
	import { liveQuery } from 'dexie';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { signIn } from '#lib/actions.ts';
	import { syncStatus } from '#lib/db/queries.ts';
	import { m } from '#lib/paraglide/messages.js';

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
	<h1>{m.capture_sign_in()}</h1>
	{#if !token}
		<p>{m.capture_login_no_code()}</p>
	{:else}
		<p>{m.capture_login_intro()}</p>
		{#if $status?.email}
			<p class="muted">
				{m.capture_login_signed_in_as({ email: $status?.email ?? '' })}
			</p>
		{/if}
		<span class="buttons">
			<button class="primary" disabled={busy} onclick={go}>
				{busy ? m.capture_sign_in_busy() : m.capture_sign_in()}
			</button>
		</span>
		{#if error}<p class="error">{error}</p>{/if}
		<p class="muted">
			<small>
				{m.capture_login_mac_app()}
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
