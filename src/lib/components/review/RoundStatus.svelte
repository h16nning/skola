<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';

	// What shows off the card: a round ready to start or resume, a break while missed cards
	// cool down, or the day's review done.
	type Props = {
		state: 'ready' | 'break' | 'done';
		// Cards left in the round, and how many are already reviewed.
		left: number;
		reviewed: number;
		tags: string[];
		waitMinutes: number;
		canUndo: boolean;
		oncarryon: () => void;
		onundo: () => void;
		// Back to every tag, when a round was limited to some.
		onclear: () => void;
	};
	let { state, left, reviewed, tags, waitMinutes, canUndo, oncarryon, onundo, onclear }: Props =
		$props();

	const cards = $derived(left === 1 ? 'card' : 'cards');
	const inTags = $derived(tags.length ? ` in ${tags.join(', ')}` : '');
</script>

<section class="empty-state">
	{#if state === 'ready'}
		{#if reviewed}
			<h1>Paused</h1>
			<p>{left} {cards} left{inTags}.</p>
		{:else}
			<h1>{left} {cards} due</h1>
			<p>{inTags ? `Today's review${inTags}.` : "Today's review."}</p>
		{/if}
		<div class="buttons">
			<button class="primary" onclick={oncarryon}>
				{reviewed ? 'Resume' : 'Start'} <kbd>Space</kbd>
			</button>
		</div>
	{:else if state === 'break'}
		<h1>Take a break</h1>
		<p>
			{left}
			{left === 1 ? 'card comes' : 'cards come'} back in {waitMinutes}
			{waitMinutes === 1 ? 'minute' : 'minutes'}.
		</p>
		<div class="buttons">
			{#if canUndo}<button onclick={onundo}>Undo <kbd>⌘ Z</kbd></button>{/if}
			<button class="primary" onclick={oncarryon}>Review now <kbd>Space</kbd></button>
		</div>
	{:else}
		<h1>{tags.length ? `Done with ${tags.join(', ')} for today` : 'Done for today'}</h1>
		<p>Cards that come due will appear here.</p>
		<div class="buttons">
			{#if tags.length}<button onclick={onclear}>All tags</button>{/if}
			<button onclick={() => goto(resolve('/capture'))}>New card</button>
			{#if canUndo}<button onclick={onundo}>Undo <kbd>⌘ Z</kbd></button>{/if}
		</div>
	{/if}
</section>
