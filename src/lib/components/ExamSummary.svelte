<script lang="ts">
	import { liveQuery } from 'dexie';
	import { cardsView } from '#lib/cards-view.svelte.ts';
	import { examReadiness, type ExamReadiness } from '#lib/db/queries.ts';
	import { examCountdown, formatPercent } from '#lib/format.ts';
	import { m } from '#lib/paraglide/messages.js';

	// Above the list while an exam is picked in the sidebar: how its cards would go on the day.

	const readiness = liveQuery(() => examReadiness());
	const exam = $derived(
		cardsView.tags.length === 1
			? $readiness?.find((exam) => exam.tag === cardsView.tags[0])
			: undefined
	);

	// One short sentence on where you stand, and what helps most from here.
	function verdict({ cards, unseen, recall }: ExamReadiness) {
		if (!cards) return m.misc_exam_no_cards();
		if (unseen / cards > 0.2) return m.misc_exam_unseen({ count: unseen });
		if (recall === null || recall >= 0.9) return m.misc_exam_on_track();
		if (recall >= 0.75) return m.misc_exam_getting_there();
		return m.misc_exam_behind();
	}
</script>

{#if exam}
	<section class="exam-summary" aria-label={m.misc_exam_label()} title={m.misc_exam_recall_title()}>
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
