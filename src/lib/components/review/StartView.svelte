<script lang="ts">
	import { liveQuery } from 'dexie';
	import Forecast from '#lib/components/stats/Forecast.svelte';
	import { startOverview, upcomingForecast, type TagOverview } from '#lib/db/queries.ts';
	import { daysToCatchUp } from '#lib/core/comeback.ts';
	import { examCountdown } from '#lib/format.ts';
	import { greeting, profile } from '#lib/profile.svelte.ts';
	import { m } from '#lib/paraglide/messages.js';

	type Props = {
		left: number;
		reviewed: number;
		// Cards left for later days in a comeback; the backlog itself stays out of sight.
		behind: number;
		pinned: string[];
		onstart: (tags: string[]) => void;
	};
	let { left, reviewed, behind, pinned, onstart }: Props = $props();

	const overview = liveQuery(() => startOverview());
	const forecast = liveQuery(() => upcomingForecast());
	const title = $derived(
		profile.name.trim()
			? m.greeting_named({ greeting: greeting(), name: profile.name.trim() })
			: greeting()
	);
	const all = $derived($overview?.all);
</script>

<section class="start">
	<header>
		<h1>{title}</h1>
		{#if reviewed}
			<p>{m.start_left({ count: left })}</p>
		{:else if behind}
			<p>
				{m.comeback_today({ count: left })}
				{m.comeback_days({ days: daysToCatchUp(behind) })}
			</p>
		{:else if all?.due}
			<p>
				{all.fresh
					? m.start_due_fresh({ count: all.due, fresh: all.fresh })
					: m.start_due({ count: all.due })}
			</p>
		{:else}
			<p>{m.start_nothing_due()}</p>
		{/if}
	</header>

	{#if reviewed || all?.due}
		<div class="buttons">
			<button class="primary" onclick={() => onstart(reviewed ? pinned : [])}>
				{reviewed ? m.start_resume() : m.start_all()} <kbd>Space</kbd>
			</button>
		</div>
	{/if}

	{#snippet counts(entry: TagOverview)}
		<span class="counts">
			{#if entry.fresh}<span class="new">{m.review_new_count({ count: entry.fresh })}</span>{/if}
			<span>{m.review_due_count({ count: entry.due })}</span>
		</span>
	{/snippet}

	{#if $overview?.exams.length}
		<h2>{m.review_exams_heading()}</h2>
		<ul class="tags">
			{#each $overview.exams as entry (entry.tag)}
				<li>
					<button class="tag" disabled={!entry.due} onclick={() => onstart([entry.tag])}>
						<span class="label">
							<span class="name">{entry.exam.name}</span>
							<span class="when">{examCountdown(entry.exam)}</span>
						</span>
						{@render counts(entry)}
					</button>
				</li>
			{/each}
		</ul>
	{/if}

	{#if $overview?.tags.some((entry) => entry.due)}
		<h2>{m.review_tags_heading()}</h2>
		<ul class="tags">
			{#each $overview.tags.filter((entry) => entry.due) as entry (entry.tag)}
				<li>
					<button class="tag" onclick={() => onstart([entry.tag])}>
						<span class="label"><span class="name">{entry.tag}</span></span>
						{@render counts(entry)}
					</button>
				</li>
			{/each}
		</ul>
	{/if}

	{#if $forecast?.some(Boolean)}
		<h2>{m.stats_coming_heading()}</h2>
		<div class="block"><Forecast forecast={$forecast} /></div>
	{/if}
</section>

<style>
	.start {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--space-4);
		padding: var(--space-12) var(--space-4);
		user-select: none;
		-webkit-user-select: none;
	}

	header {
		text-align: center;
		display: grid;
		gap: var(--space-2);
	}

	h1 {
		font-family: var(--font-alt);
		font-size: var(--text-xl);
		font-weight: var(--weight-medium);
	}

	:global(:root[data-plain-font]) h1 {
		font-size: var(--text-lg);
		font-weight: var(--weight-semibold);
	}

	header p {
		color: var(--color-muted);
	}

	.buttons {
		display: flex;
		justify-content: center;
	}

	.buttons > .primary {
		width: auto;
	}

	.tags {
		list-style: none;
		margin: 0;
		padding: 0;
		width: 100%;
		max-width: 40rem;
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
		gap: var(--space-2);
	}

	.block {
		display: grid;
		gap: var(--space-2);
		width: 100%;
		max-width: 40rem;
	}

	.tags li {
		display: flex;
	}

	.tag {
		width: 100%;
		height: 100%;
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--space-3);
		padding: var(--space-3);
		text-align: left;
		background: var(--color-surface);
		box-shadow: none;
		border: 0;
		border-radius: var(--radius, 8px);
	}

	.label {
		display: grid;
		min-width: 0;
	}

	.tag:hover:not(:disabled) {
		background: color-mix(in srgb, var(--color-text) 8%, var(--color-surface));
	}

	.tag:disabled .counts {
		color: var(--color-muted);
	}

	h2 {
		align-self: center;
		width: 100%;
		max-width: 40rem;
		margin: var(--space-6) 0 calc(-1 * var(--space-2));
		font-size: var(--text-sm);
		font-weight: var(--weight-semibold, 600);
		color: var(--color-muted);
	}

	.when {
		font-size: var(--text-sm);
		color: var(--color-muted);
	}

	.name {
		font-weight: var(--weight-semibold, 600);
		overflow-wrap: break-word;
		hyphens: auto;
	}

	.counts {
		display: flex;
		flex-shrink: 0;
		white-space: nowrap;
		gap: var(--space-2);
		font-variant-numeric: tabular-nums;
	}

	.new {
		font-weight: 600;
	}
</style>
