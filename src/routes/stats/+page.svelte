<script lang="ts">
	import { liveQuery } from 'dexie';
	import CardSplit from '#lib/components/stats/CardSplit.svelte';
	import Forecast from '#lib/components/stats/Forecast.svelte';
	import Heatmap from '#lib/components/stats/Heatmap.svelte';
	import Rework from '#lib/components/stats/Rework.svelte';
	import { strugglingCards } from '#lib/db/queries.ts';
	import { db, withoutSynced } from '#lib/db/schema.ts';
	import { formatRecall } from '#lib/format.ts';
	import { computeStats } from '#lib/stats.ts';
	import { m } from '#lib/paraglide/messages.js';

	const stats = liveQuery(async () => {
		const [events, cards] = await Promise.all([db.events.toArray(), db.cards.toArray()]);
		return computeStats(events.map(withoutSynced), cards);
	});
	const struggling = liveQuery(() => strugglingCards());
</script>

<h1 class="visually-hidden">{m.stats_title()}</h1>

{#if $stats}
	{@const s = $stats}

	<p class="lead">
		{#if s.today.reviews}
			{m.stats_lead_reviewed({
				cards: m.stats_card_count({ count: s.today.reviews }),
				recall: formatRecall(s.today.recalled, s.today.reviews)
			})}
		{:else}
			{m.stats_lead_none()}
		{/if}
		{#if s.today.added}
			{m.stats_lead_added({ cards: m.stats_card_count({ count: s.today.added }) })}
		{/if}
	</p>

	<div class="year">
		<Heatmap calendar={s.calendar} streak={s.streak} />
	</div>

	<div class="pair">
		<section aria-labelledby="cards-heading">
			<h2 id="cards-heading">{m.stats_cards_heading()}</h2>
			<CardSplit cards={s.cards} />
		</section>

		<section aria-labelledby="coming-heading">
			<h2 id="coming-heading">{m.stats_coming_heading()}</h2>
			<Forecast forecast={s.forecast} />
		</section>
	</div>

	{#if $struggling?.length}
		<section class="rework" aria-labelledby="rework-heading">
			<h2 id="rework-heading">{m.stats_rework_heading()}</h2>
			<Rework cards={$struggling} limit={10} />
		</section>
	{/if}

	{#if s.total.reviews}
		<p class="note">
			{m.stats_all_time({
				reviews: m.stats_review_count({ count: s.total.reviews }),
				days: m.stats_study_day_count({ count: s.total.studyDays }),
				recall: formatRecall(s.total.recalled, s.total.reviews)
			})}
			{#if s.cards.retired}
				{m.stats_retired({ cards: m.stats_card_count({ count: s.cards.retired }) })}
			{/if}
		</p>
	{/if}
{/if}

<style>
	section {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		align-content: start;
		gap: var(--space-4);
	}

	h2 {
		font-size: var(--text-md);
		font-weight: var(--weight-semibold);
	}

	.note {
		font-size: var(--text-sm);
		color: var(--color-muted);
	}

	.lead {
		margin-bottom: var(--space-6);
		font-size: var(--text-lg);
	}

	.year,
	.rework {
		margin-bottom: var(--space-12);
	}

	.pair {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(16rem, 1fr));
		gap: var(--space-12) var(--space-8);
		margin-bottom: var(--space-12);
	}
</style>
