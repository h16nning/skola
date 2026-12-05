<script lang="ts">
	import { formatDate, formatInterval } from '#lib/format.ts';
	import { retrievability } from '#lib/core/scheduler.ts';
	import type { Card } from '#lib/core/types.ts';
	import { m } from '#lib/paraglide/messages.js';

	let { card }: { card: Card } = $props();

	const recall = $derived(card.lastReviewedAt === null ? null : retrievability(card, Date.now()));
</script>

<!-- Laid out as a Mac Get Info panel: labels right-aligned against their values. -->
<dl class="info">
	{#if card.lastReviewedAt !== null}
		{#if recall !== null}
			<dt title={m.card_recall_title()}>{m.card_recall()}</dt>
			<dd>{Math.round(recall * 100)}%</dd>
		{/if}
		<dt title={m.card_stability_title()}>{m.card_stability()}</dt>
		<dd>{formatInterval(Math.max(1, Math.round(card.stability)))}</dd>
		<dt title={m.card_difficulty_title()}>{m.card_difficulty()}</dt>
		<dd>{m.card_difficulty_value({ difficulty: card.difficulty.toFixed(1) })}</dd>
		<dt>{m.card_reviews()}</dt>
		<dd>
			{card.lapses ? m.card_reviews_missed({ reps: card.reps, lapses: card.lapses }) : card.reps}
		</dd>
		<dt>{m.card_last_reviewed()}</dt>
		<dd>{formatDate(card.lastReviewedAt)}</dd>
	{/if}
	<dt>{m.card_created()}</dt>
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
