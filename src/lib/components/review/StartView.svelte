<script lang="ts">
	import { liveQuery } from 'dexie';
	import { startOverview, type TagOverview } from '#lib/db/queries.ts';
	import { examCountdown } from '#lib/format.ts';
	import { greeting, profile } from '#lib/profile.svelte.ts';

	// The start of a round: a greeting, every tag with what is due and new in it, and a way
	// to learn all of them at once or just one.
	type Props = {
		left: number;
		reviewed: number;
		pinned: string[];
		onstart: (tags: string[]) => void;
	};
	let { left, reviewed, pinned, onstart }: Props = $props();

	const overview = liveQuery(() => startOverview());
	const title = $derived(
		profile.name.trim() ? `${greeting()}, ${profile.name.trim()}` : greeting()
	);
	const all = $derived($overview?.all);
</script>

<section class="start">
	<header>
		<h1>{title}</h1>
		{#if reviewed}
			<p>{left} {left === 1 ? 'card' : 'cards'} left in this round.</p>
		{:else if all?.due}
			<p>
				{all.due}
				{all.due === 1 ? 'card' : 'cards'} due today{all.fresh ? `, ${all.fresh} of them new` : ''}.
			</p>
		{:else}
			<p>Nothing due today.</p>
		{/if}
	</header>

	{#if reviewed || all?.due}
		<div class="buttons">
			<button class="primary" onclick={() => onstart(reviewed ? pinned : [])}>
				{reviewed ? 'Resume' : 'Start all'} <kbd>Space</kbd>
			</button>
		</div>
	{/if}

	{#snippet counts(entry: TagOverview)}
		<span class="counts">
			{#if entry.fresh}<span class="new">{entry.fresh} new</span>{/if}
			<span>{entry.due} due</span>
		</span>
	{/snippet}

	{#if $overview?.exams.length}
		<h2>Exams</h2>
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
		<h2>Tags</h2>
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
