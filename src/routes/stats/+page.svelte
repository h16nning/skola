<script lang="ts">
	import { liveQuery } from 'dexie';
	import { db, withoutSynced } from '#lib/db/schema.ts';
	import { atStartOfStudyDay } from '#lib/core/time.ts';
	import { formatPercent } from '#lib/format.ts';
	import { computeStats, MATURE_DAYS } from '#lib/stats.ts';

	const stats = liveQuery(async () => {
		const [events, cards] = await Promise.all([db.events.toArray(), db.cards.toArray()]);
		return computeStats(events.map(withoutSynced), cards);
	});

	const recall = (recalled: number, reviews: number) =>
		reviews ? formatPercent(recalled / reviews) : '–';

	const plural = (count: number, one: string, many = `${one}s`) =>
		`${count.toLocaleString()} ${count === 1 ? one : many}`;

	const LEVELS = 4;
	const LEVEL_LIST = Array.from({ length: LEVELS + 1 }, (_, level) => level);

	// On narrow screens the heatmap shows fewer weeks rather than shrinking its cells.
	const MIN_CELL = 10;
	let heatmapWidth = $state(0);

	const year = $derived.by(() => {
		const full = $stats?.calendar ?? [];
		const fullWeeks = Math.ceil(full.length / 7);
		const fits = heatmapWidth ? Math.floor((heatmapWidth + 2) / (MIN_CELL + 2)) : fullWeeks;
		const weeks = Math.max(1, Math.min(fullWeeks, fits));
		// The calendar starts on a Monday, so dropping whole weeks keeps the rows aligned.
		const calendar = full.slice((fullWeeks - weeks) * 7);
		const most = Math.max(1, ...full.map((day) => day.reviews));
		// A month is labelled above the first week that contains its 1st.
		const months: { week: number; label: string }[] = [];
		calendar.forEach((day, i) => {
			const date = new Date(day.day);
			if (date.getDate() === 1 && i >= 7) {
				months.push({
					week: Math.floor(i / 7),
					label: date.toLocaleDateString(undefined, { month: 'short' })
				});
			}
		});
		const reviews = full.reduce((sum, day) => sum + day.reviews, 0);
		const recalled = full.reduce((sum, day) => sum + day.recalled, 0);
		const studied = full.filter((day) => day.reviews).length;
		const level = (reviews: number) => (reviews ? Math.ceil((reviews / most) * LEVELS) : 0);
		return { calendar, weeks, months, reviews, recalled, studied, level };
	});

	const dayLabel = (day: number, options: Intl.DateTimeFormatOptions = {}) =>
		new Date(day).toLocaleDateString(undefined, {
			weekday: 'short',
			day: 'numeric',
			month: 'short',
			...options
		});

	const forecastDays = $derived(
		($stats?.forecast ?? []).map((due, i) => {
			const day = atStartOfStudyDay(Date.now(), i + 1);
			return {
				due,
				label: i === 0 ? 'Tmrw' : new Date(day).toLocaleDateString(undefined, { weekday: 'short' }),
				full: i === 0 ? 'Tomorrow' : dayLabel(day)
			};
		})
	);
	const forecastMost = $derived(Math.max(1, ...forecastDays.map((day) => day.due)));
</script>

<h1 class="visually-hidden">Statistics</h1>

{#if $stats}
	{@const s = $stats}
	{@const active = s.cards.active || 1}

	<p class="lead">
		{#if s.today.reviews}
			Today you reviewed {plural(s.today.reviews, 'card')} and recalled {recall(
				s.today.recalled,
				s.today.reviews
			)}.
		{:else}
			Nothing reviewed today yet.
		{/if}
		{#if s.today.added}
			{plural(s.today.added, 'card')} added.
		{/if}
	</p>

	<section class="year" aria-labelledby="year-heading">
		<h2 id="year-heading" class="visually-hidden">The past year</h2>
		<div class="heatmap" style:--weeks={year.weeks} bind:clientWidth={heatmapWidth}>
			<div class="months" aria-hidden="true">
				{#each year.months as month (month.week)}
					<span style:grid-column="{month.week + 1} / span 4">{month.label}</span>
				{/each}
			</div>
			<div
				class="days"
				role="img"
				aria-label="Reviews per day over the past year: studied on {year.studied} days"
			>
				{#each year.calendar as day, i (day.day)}
					<span
						class="day level-{year.level(day.reviews)}"
						class:today={i === year.calendar.length - 1}
						title="{dayLabel(day.day, { year: 'numeric' })}: {day.reviews
							? `${plural(day.reviews, 'review')}, ${recall(day.recalled, day.reviews)} recalled`
							: 'no reviews'}"
					></span>
				{/each}
			</div>
		</div>
		<div class="caption">
			<p>
				Studied on {plural(year.studied, 'day')} in the past year{#if year.reviews}, recalling {recall(
						year.recalled,
						year.reviews
					)} of {plural(year.reviews, 'review')}{/if}.
				{#if s.streak > 1}{s.streak} days in a row.{/if}
			</p>
			<span class="legend" aria-hidden="true">
				Less
				{#each LEVEL_LIST as level (level)}
					<span class="day level-{level}"></span>
				{/each}
				More
			</span>
		</div>
	</section>

	<div class="pair">
		<section aria-labelledby="cards-heading">
			<h2 id="cards-heading">Cards</h2>
			{#if s.cards.active}
				<div
					class="split"
					role="img"
					aria-label="Of {s.cards.active} cards in review: {s.cards.new} new, {s.cards
						.learning} learning, {s.cards.mature} known well"
				>
					<span class="new" style:flex-grow={s.cards.new / active}></span>
					<span class="learning" style:flex-grow={s.cards.learning / active}></span>
					<span class="mature" style:flex-grow={s.cards.mature / active}></span>
				</div>
				<ul class="key">
					<li><span class="swatch new"></span>{s.cards.new} new</li>
					<li><span class="swatch learning"></span>{s.cards.learning} learning</li>
					<li title="Remembered for {MATURE_DAYS} days or more">
						<span class="swatch mature"></span>{s.cards.mature} known well
					</li>
				</ul>
				{#if s.cards.struggling}
					<p class="note" title="Missed on three study days since last reworded">
						{plural(s.cards.struggling, 'card')} keep slipping and may need rewording.
					</p>
				{/if}
			{:else}
				<p class="note">No cards in review yet.</p>
			{/if}
		</section>

		<section aria-labelledby="coming-heading">
			<h2 id="coming-heading">Coming up</h2>
			<div
				class="forecast"
				role="img"
				aria-label="{plural(s.upcoming.week, 'card')} due over the next week"
			>
				{#each forecastDays as day, i (i)}
					<div class="column" title="{day.full}: {plural(day.due, 'card')} due">
						<span class="count">{day.due || ''}</span>
						<span class="track">
							<span
								class="bar"
								class:empty={!day.due}
								style:height="{(day.due / forecastMost) * 100}%"
							></span>
						</span>
						<span class="label">{day.label}</span>
					</div>
				{/each}
			</div>
		</section>
	</div>

	{#if s.total.reviews}
		<p class="note all-time">
			{plural(s.total.reviews, 'review')} over {plural(s.total.studyDays, 'study day')} in all, {recall(
				s.total.recalled,
				s.total.reviews
			)} recalled.{#if s.cards.retired}
				{plural(s.cards.retired, 'card')} retired.{/if}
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

	/* Heatmap */

	.year {
		margin-bottom: var(--space-12);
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

	/* Cards and forecast */

	.pair {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(16rem, 1fr));
		gap: var(--space-12) var(--space-8);
		margin-bottom: var(--space-12);
	}

	.split {
		display: flex;
		gap: 2px;
		height: 0.75rem;
	}

	.split span {
		flex-basis: 0;
		border-radius: 2px;
	}

	.new {
		background: var(--color-surface);
	}
	.learning {
		background: color-mix(in srgb, var(--color-text) 45%, var(--color-surface));
	}
	.mature {
		background: var(--color-text);
	}

	.key {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-1) var(--space-4);
		padding: 0;
		list-style: none;
		font-size: var(--text-sm);
	}

	.key li {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
	}

	.swatch {
		width: 0.625rem;
		aspect-ratio: 1;
		border-radius: 2px;
	}

	.forecast {
		display: grid;
		grid-template-columns: repeat(7, 1fr);
		gap: var(--space-1);
		height: 6rem;
	}

	.column {
		display: flex;
		flex-direction: column;
		justify-content: end;
		align-items: center;
		gap: var(--space-1);
		min-height: 0;
	}

	.track {
		flex: 1;
		display: flex;
		align-items: end;
		justify-content: center;
		width: 100%;
	}

	.column .bar {
		width: 100%;
		max-width: 1.5rem;
		min-height: 2px;
		background: var(--color-muted);
		border-radius: 2px 2px 0 0;
	}

	.column:first-child .bar {
		background: var(--color-text);
	}

	.column .bar.empty {
		background: var(--color-surface);
	}

	.count,
	.label {
		font-size: 0.6875rem;
		font-variant-numeric: tabular-nums;
		color: var(--color-muted);
		line-height: 1;
	}
</style>
