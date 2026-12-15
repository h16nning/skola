<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { daysToCatchUp } from '#lib/core/comeback.ts';
	import { m } from '#lib/paraglide/messages.js';

	// What shows off the card: a round ready to start or resume, a break while missed cards
	// cool down, or the day's review done.
	type Props = {
		state: 'ready' | 'break' | 'done';
		// Cards left in the round, and how many are already reviewed.
		left: number;
		reviewed: number;
		// Cards left for later days in a comeback.
		behind: number;
		tags: string[];
		waitMinutes: number;
		canUndo: boolean;
		oncarryon: () => void;
		// Takes on another day's worth of the cards behind.
		oncatchup: () => void;
		onundo: () => void;
		// Back to every tag, when a round was limited to some.
		onclear: () => void;
	};
	let {
		state,
		left,
		reviewed,
		behind,
		tags,
		waitMinutes,
		canUndo,
		oncarryon,
		oncatchup,
		onundo,
		onclear
	}: Props = $props();

	const tagNames = $derived(tags.join(', '));
</script>

<section class="empty-state">
	{#if state === 'ready'}
		{#if reviewed}
			<h1>{m.review_paused()}</h1>
			<p>
				{tags.length
					? m.review_left_in_tags({ count: left, tags: tagNames })
					: m.review_left({ count: left })}
			</p>
		{:else}
			<h1>{m.review_due_heading({ count: left })}</h1>
			<p>
				{tags.length
					? m.review_todays_review_in_tags({ tags: tagNames })
					: m.review_todays_review()}
			</p>
		{/if}
		<div class="buttons">
			<button class="primary" onclick={oncarryon}>
				{reviewed ? m.start_resume() : m.review_start()} <kbd>Space</kbd>
			</button>
		</div>
	{:else if state === 'break'}
		<h1>{m.review_break_title()}</h1>
		<p>{m.review_break_back({ count: left, minutes: waitMinutes })}</p>
		<div class="buttons">
			{#if canUndo}<button onclick={onundo}>{m.common_undo()} <kbd>⌘ Z</kbd></button>{/if}
			<button class="primary" onclick={oncarryon}>{m.review_review_now()} <kbd>Space</kbd></button>
		</div>
	{:else}
		<h1>
			{tags.length ? m.review_done_in_tags_title({ tags: tagNames }) : m.review_done_title()}
		</h1>
		<p>{behind ? m.comeback_days({ days: daysToCatchUp(behind) }) : m.review_done_hint()}</p>
		<div class="buttons">
			{#if behind}<button onclick={oncatchup}>{m.comeback_keep_going()}</button>{/if}
			{#if tags.length}<button onclick={onclear}>{m.review_all_tags()}</button>{/if}
			<button onclick={() => goto(resolve('/capture'))}>{m.review_new_card()}</button>
			{#if canUndo}<button onclick={onundo}>{m.common_undo()} <kbd>⌘ Z</kbd></button>{/if}
		</div>
	{/if}
</section>
