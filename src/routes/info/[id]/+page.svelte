<script lang="ts">
	import { liveQuery } from 'dexie';
	import CardInfo from '#lib/components/CardInfo.svelte';
	import { getCard } from '#lib/db/queries.ts';
	import { desktop } from '#lib/desktop.ts';
	import { toPlainText } from '#lib/markdown.ts';
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	// The desktop app's Get Info window for one card (⌘I), kept up to date as you review it.
	let { params }: PageProps = $props();

	const card = $derived(liveQuery(async () => (await getCard(params.id)) ?? null));

	// Titled like a Finder info window: the card's prompt, then "Info".
	const title = $derived(
		$card ? m.card_info_title({ prompt: toPlainText($card.prompt) }) : m.card_info_window_title()
	);
	$effect(() => {
		const text = title;
		if (!desktop) return;
		void import('@tauri-apps/api/window').then(({ getCurrentWindow }) =>
			getCurrentWindow().setTitle(text)
		);
	});

	// Esc and ⌘W close it, as they close an info window on the Mac.
	function onkeydown(event: KeyboardEvent) {
		if (!desktop || event.key !== 'Escape') return;
		void import('@tauri-apps/api/window').then(({ getCurrentWindow }) =>
			getCurrentWindow().close()
		);
	}
</script>

<svelte:head>
	<title>{title}</title>
</svelte:head>

<svelte:window {onkeydown} />

<div class="panel">
	{#if $card === null}
		<p class="muted">{m.card_not_found()}</p>
	{:else if $card}
		<p class="prompt">{toPlainText($card.prompt)}</p>
		<CardInfo card={$card} />
	{/if}
</div>

<style>
	.panel {
		display: grid;
		gap: var(--space-4);
		padding: var(--space-4) var(--space-6) var(--space-6);
		overflow: auto;
	}

	.prompt {
		margin: 0;
		font-weight: var(--weight-semibold);
		overflow-wrap: anywhere;
		display: -webkit-box;
		-webkit-line-clamp: 3;
		line-clamp: 3;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}
</style>
