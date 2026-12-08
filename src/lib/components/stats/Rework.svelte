<script lang="ts">
	import { resolve } from '$app/paths';
	import CardSummary from '#lib/components/CardSummary.svelte';
	import type { Card } from '#lib/core/types.ts';
	import { m } from '#lib/paraglide/messages.js';

	let { cards, limit }: { cards: Card[]; limit: number } = $props();

	let expanded = $state(false);
	const shown = $derived(expanded ? cards : cards.slice(0, limit));
</script>

<p class="note">{m.stats_rework_note()}</p>
<ul class="inset-group">
	{#each shown as card (card.id)}
		<li>
			<a href={resolve('/cards/[id]', { id: card.id })}>
				<CardSummary {card} star={false} detail={m.stats_rework_missed({ count: card.missDays })} />
			</a>
		</li>
	{/each}
</ul>
{#if cards.length > shown.length}
	<button type="button" class="quiet" onclick={() => (expanded = true)}>
		{m.stats_rework_more({ count: cards.length - shown.length })}
	</button>
{/if}

<style>
	.note {
		font-size: var(--text-sm);
		color: var(--color-muted);
	}

	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}

	a {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		padding-block: var(--space-2);
		color: inherit;
		text-decoration: none;
	}

	button {
		justify-self: start;
	}
</style>
