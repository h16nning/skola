<script lang="ts">
	import { formatDate, formatInterval } from '#lib/format.ts';
	import { retrievability } from '#lib/core/scheduler.ts';
	import type { Card } from '#lib/core/types.ts';

	let { card }: { card: Card } = $props();

	const recall = $derived(card.lastReviewedAt === null ? null : retrievability(card, Date.now()));
</script>

<!-- Laid out as a Mac Get Info panel: labels right-aligned against their values. -->
<dl class="info">
	{#if card.lastReviewedAt !== null}
		{#if recall !== null}
			<dt title="The chance of recalling it now">Recall</dt>
			<dd>{Math.round(recall * 100)}%</dd>
		{/if}
		<dt title="How long until recall drops to 90%">Stability</dt>
		<dd>{formatInterval(Math.max(1, Math.round(card.stability)))}</dd>
		<dt title="From 1 (easy) to 10 (hard)">Difficulty</dt>
		<dd>{card.difficulty.toFixed(1)} of 10</dd>
		<dt>Reviews</dt>
		<dd>{card.reps}{card.lapses ? `, ${card.lapses} missed` : ''}</dd>
		<dt>Last reviewed</dt>
		<dd>{formatDate(card.lastReviewedAt)}</dd>
	{/if}
	<dt>Created</dt>
	<dd>{formatDate(card.createdAt)}</dd>
</dl>

<style>
	.info {
		display: grid;
		grid-template-columns: auto 1fr;
		gap: var(--space-1) var(--space-3);
		margin: 0;
		font-size: var(--text-sm);
		font-variant-numeric: tabular-nums;
	}

	dt {
		color: var(--color-muted);
		text-align: right;
	}

	dt::after {
		content: ':';
	}

	dd {
		margin: 0;
	}
</style>
