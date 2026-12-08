<script lang="ts">
	import { formatDay, formatRecall } from '#lib/format.ts';
	import type { DayCount } from '#lib/stats.ts';
	import { m } from '#lib/paraglide/messages.js';

	let { calendar, streak }: { calendar: DayCount[]; streak: number } = $props();

	const LEVELS = 4;
	const LEVEL_LIST = Array.from({ length: LEVELS + 1 }, (_, level) => level);

	// On narrow screens the heatmap shows fewer weeks rather than shrinking its cells.
	const MIN_CELL = 10;
	let width = $state(0);

	const year = $derived.by(() => {
		const fullWeeks = Math.ceil(calendar.length / 7);
		const fits = width ? Math.floor((width + 2) / (MIN_CELL + 2)) : fullWeeks;
		const weeks = Math.max(1, Math.min(fullWeeks, fits));
		// The calendar starts on a Monday, so dropping whole weeks keeps the rows aligned.
		const shown = calendar.slice((fullWeeks - weeks) * 7);
		const most = Math.max(1, ...calendar.map((day) => day.reviews));
		const months: { week: number; label: string }[] = [];
		shown.forEach((day, i) => {
			const date = new Date(day.day);
			if (date.getDate() === 1 && i >= 7) {
				months.push({
					week: Math.floor(i / 7),
					label: date.toLocaleDateString(undefined, { month: 'short' })
				});
			}
		});
		const reviews = calendar.reduce((sum, day) => sum + day.reviews, 0);
		const recalled = calendar.reduce((sum, day) => sum + day.recalled, 0);
		const studied = calendar.filter((day) => day.reviews).length;
		const level = (reviews: number) => (reviews ? Math.ceil((reviews / most) * LEVELS) : 0);
		return { shown, weeks, months, reviews, recalled, studied, level };
	});
</script>

<section aria-labelledby="year-heading">
	<h2 id="year-heading" class="visually-hidden">{m.stats_year_heading()}</h2>
	<div class="heatmap" style:--weeks={year.weeks} bind:clientWidth={width}>
		<div class="months" aria-hidden="true">
			{#each year.months as month (month.week)}
				<span style:grid-column="{month.week + 1} / span 4">{month.label}</span>
			{/each}
		</div>
		<div
			class="days"
			role="img"
			aria-label={m.stats_heatmap_label({ days: m.stats_day_count({ count: year.studied }) })}
		>
			{#each year.shown as day, i (day.day)}
				{@const date = formatDay(day.day, { year: 'numeric' })}
				<span
					class="day level-{year.level(day.reviews)}"
					class:today={i === year.shown.length - 1}
					title={day.reviews
						? m.stats_day_reviewed({
								date,
								reviews: m.stats_review_count({ count: day.reviews }),
								recall: formatRecall(day.recalled, day.reviews)
							})
						: m.stats_day_none({ date })}
				></span>
			{/each}
		</div>
	</div>
	<div class="caption">
		<p>
			{#if year.reviews}
				{m.stats_caption_recalled({
					days: m.stats_day_count({ count: year.studied }),
					recall: formatRecall(year.recalled, year.reviews),
					reviews: m.stats_review_count({ count: year.reviews })
				})}
			{:else}
				{m.stats_caption_studied({ days: m.stats_day_count({ count: year.studied }) })}
			{/if}
			{#if streak > 1}{m.stats_streak({ days: m.stats_day_count({ count: streak }) })}{/if}
		</p>
		<span class="legend" aria-hidden="true">
			{m.stats_legend_less()}
			{#each LEVEL_LIST as level (level)}
				<span class="day level-{level}"></span>
			{/each}
			{m.stats_legend_more()}
		</span>
	</div>
</section>

<style>
	section {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-4);
	}

	.heatmap {
		display: grid;
		gap: var(--space-1);
	}

	.months,
	.days {
		display: grid;
		grid-template-columns: repeat(var(--weeks), minmax(0, 1fr));
		column-gap: 2px;
	}

	.months {
		font-size: 0.6875rem;
		color: var(--color-muted);
	}

	.months span {
		white-space: nowrap;
	}

	.days {
		grid-template-rows: repeat(7, auto);
		grid-auto-flow: column;
		row-gap: 2px;
	}

	.day {
		display: block;
		aspect-ratio: 1;
		border-radius: 2px;
	}

	.level-0 {
		background: var(--color-surface);
	}
	.level-1 {
		background: color-mix(in srgb, var(--color-text) 25%, var(--color-surface));
	}
	.level-2 {
		background: color-mix(in srgb, var(--color-text) 45%, var(--color-surface));
	}
	.level-3 {
		background: color-mix(in srgb, var(--color-text) 70%, var(--color-surface));
	}
	.level-4 {
		background: var(--color-text);
	}

	.day.today {
		outline: 1px solid var(--color-text);
		outline-offset: 1px;
	}

	.caption {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		align-items: baseline;
		gap: var(--space-2) var(--space-6);
		font-size: var(--text-sm);
		color: var(--color-muted);
	}

	.legend {
		display: inline-flex;
		align-items: center;
		gap: 2px;
		font-size: 0.6875rem;
	}

	.legend .day {
		width: 0.625rem;
	}

	.legend .day:first-child {
		margin-left: var(--space-1);
	}

	.legend .day:last-of-type {
		margin-right: var(--space-1);
	}
</style>
