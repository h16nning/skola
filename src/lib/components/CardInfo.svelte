<script lang="ts">
	import { formatDate, formatInterval } from '#lib/format.ts';
	import { retrievability } from '#lib/core/scheduler.ts';
	import type { Card } from '#lib/core/types.ts';
	import { m } from '#lib/paraglide/messages.js';

	let { card }: { card: Card } = $props();

	const recall = $derived(card.lastReviewedAt === null ? null : retrievability(card, Date.now()));
</script>

<dl class="inset-group">
	{#if card.lastReviewedAt !== null}
		{#if recall !== null}
			<div>
				<dt title={m.card_recall_title()}>{m.card_recall()}</dt>
				<dd>{Math.round(recall * 100)}%</dd>
			</div>
		{/if}
		<div>
			<dt title={m.card_stability_title()}>{m.card_stability()}</dt>
			<dd>{formatInterval(Math.max(1, Math.round(card.stability)))}</dd>
		</div>
		<div>
			<dt title={m.card_difficulty_title()}>{m.card_difficulty()}</dt>
			<dd>{m.card_difficulty_value({ difficulty: card.difficulty.toFixed(1) })}</dd>
		</div>
		<div>
			<dt>{m.card_reviews()}</dt>
			<dd>
				{card.lapses ? m.card_reviews_missed({ reps: card.reps, lapses: card.lapses }) : card.reps}
			</dd>
		</div>
		<div>
			<dt>{m.card_last_reviewed()}</dt>
			<dd>{formatDate(card.lastReviewedAt)}</dd>
		</div>
	{/if}
	<div>
		<dt>{m.card_created()}</dt>
		<dd>{formatDate(card.createdAt)}</dd>
	</div>
</dl>

<style>
	dl {
		margin: 0;
		font-variant-numeric: tabular-nums;
	}

	dl > div {
		display: flex;
		justify-content: space-between;
		gap: var(--space-4);
		padding-block: var(--space-2);
	}

	dd {
		margin: 0;
		color: var(--color-muted);
		text-align: right;
	}
</style>
