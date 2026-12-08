<script lang="ts">
	import { atStartOfStudyDay } from '#lib/core/time.ts';
	import { formatDay } from '#lib/format.ts';
	import { m } from '#lib/paraglide/messages.js';

	let { forecast }: { forecast: number[] } = $props();

	const days = $derived(
		forecast.map((due, i) => {
			const day = atStartOfStudyDay(Date.now(), i + 1);
			return {
				due,
				label:
					i === 0
						? m.stats_tomorrow_short()
						: new Date(day).toLocaleDateString(undefined, { weekday: 'short' }),
				full: i === 0 ? m.stats_tomorrow() : formatDay(day)
			};
		})
	);
	const most = $derived(Math.max(1, ...forecast));
	const week = $derived(forecast.reduce((sum, due) => sum + due, 0));
</script>

<div
	class="forecast"
	style:--days={forecast.length}
	role="img"
	aria-label={m.stats_forecast_label({ cards: m.stats_card_count({ count: week }) })}
>
	{#each days as day, i (i)}
		<div
			class="column"
			title={m.stats_forecast_title({
				day: day.full,
				cards: m.stats_card_count({ count: day.due })
			})}
		>
			<span class="count">{day.due || ''}</span>
			<span class="track">
				<span class="bar" class:empty={!day.due} style:height="{(day.due / most) * 100}%"></span>
			</span>
			<span class="label">{day.label}</span>
		</div>
	{/each}
</div>

<style>
	.forecast {
		display: grid;
		grid-template-columns: repeat(var(--days), 1fr);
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

	.bar {
		width: 100%;
		max-width: 1.5rem;
		min-height: 2px;
		background: var(--color-muted);
		border-radius: 2px 2px 0 0;
	}

	.column:first-child .bar {
		background: var(--color-text);
	}

	.bar.empty {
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
