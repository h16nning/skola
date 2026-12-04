<script lang="ts">
	import { fade } from 'svelte/transition';
	import Markdown from '#lib/components/Markdown.svelte';
	import { checkAnswer, planCheck, planLine, type Check } from '#lib/model.ts';

	type Props = {
		prompt: string;
		// The answer typed, trimmed, and the card's own; empty when there is none.
		typed: string;
		reference: string;
		previousMistake?: string;
	};
	let { prompt, typed, reference, previousMistake }: Props = $props();

	// What the model makes of the typed answer, where there is one: said in a line, and never
	// a grade. Only strings are read here, so grading, which changes the step and may refold
	// the card, neither asks again nor brings the line back in afresh.
	const plan = $derived(reference && typed ? planCheck(reference, typed) : null);
	let check = $state<Check | null>(null);
	$effect(() => {
		check = null;
		if (!plan || 'line' in plan) return;
		let stale = false;
		void checkAnswer(prompt, plan.reference, plan.typed).then((result) => {
			if (!stale) check = result;
		});
		return () => {
			stale = true;
		};
	});
	const checkSays = $derived(plan ? planLine(plan, check) : '');
</script>

<div class="compare" in:fade={{ duration: 160 }}>
	<section>
		<h2 class="muted">Your answer</h2>
		{#if typed}
			<Markdown text={typed} />
		{:else}
			<p class="muted">No answer</p>
		{/if}
	</section>
	<section>
		<h2 class="muted">Answer</h2>
		{#if reference}
			<Markdown text={reference} />
		{:else}
			<p class="muted">No answer yet. Yours becomes the reference.</p>
		{/if}
	</section>
	{#if checkSays}
		<p class="check muted" in:fade={{ duration: 160 }}>{checkSays}</p>
	{/if}
	{#if previousMistake}
		<section>
			<h2 class="muted">Last time you got wrong</h2>
			<Markdown text={previousMistake} />
		</section>
	{/if}
</div>

<style>
	.compare {
		display: grid;
		gap: var(--space-6);
		margin-bottom: var(--space-8);
	}

	/* Answers read one step larger than the rest of the page. */
	section {
		font-size: var(--text-md);
	}

	h2 {
		font-size: var(--text-sm);
		margin-bottom: var(--space-1);
	}

	/* The model's reading of the answer: one quiet line, not a grade. */
	.check {
		font-size: var(--text-sm);
	}
</style>
