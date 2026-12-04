<script lang="ts">
	import { liveQuery } from 'dexie';
	import { cardsView } from '#lib/cards-view.svelte.ts';
	import { examReadiness, type ExamReadiness } from '#lib/db/queries.ts';
	import { examCountdown, formatPercent } from '#lib/format.ts';

	// Above the list while an exam is picked in the sidebar: how its cards would go on the day.

	const readiness = liveQuery(() => examReadiness());
	const exam = $derived(
		cardsView.tags.length === 1
			? $readiness?.find((exam) => exam.tag === cardsView.tags[0])
			: undefined
	);

	// One short sentence on where you stand, and what helps most from here.
	function verdict({ cards, unseen, recall }: ExamReadiness) {
		if (!cards) return 'No cards yet. Drop cards on the exam to add them.';
		if (unseen / cards > 0.2)
			return `${unseen} ${unseen === 1 ? 'card' : 'cards'} still to learn. Start them soon.`;
		if (recall === null || recall >= 0.9) return 'On track. Keep up the daily reviews.';
		if (recall >= 0.75) return 'Getting there. Review what is due each day.';
		return 'Behind for now. Review what is due each day.';
	}
</script>

{#if exam}
	<section class="exam-summary" aria-label="Exam" title="Expected recall on the day of the exam">
		{#if exam.recall !== null}
			<span class="percent">{formatPercent(exam.recall)}</span>
		{/if}
		<p>
			<span class="muted">{exam.name}, {examCountdown(exam)}</span>
			<span>{verdict(exam)}</span>
		</p>
	</section>
{/if}

<style>
	.exam-summary {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		margin-bottom: var(--space-4);
		padding: var(--space-2) var(--space-3);
		border-radius: 8px;
		background: var(--color-surface);
		font-size: var(--text-sm);
	}

	p {
		display: grid;
		min-width: 0;
		margin: 0;
	}

	p > span {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.percent {
		font-size: var(--text-lg);
		font-weight: var(--weight-medium);
		font-variant-numeric: tabular-nums;
	}
</style>
