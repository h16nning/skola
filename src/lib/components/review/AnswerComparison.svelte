<script lang="ts">
	import { fade } from 'svelte/transition';
	import EditableAnswer from '#lib/components/EditableAnswer.svelte';
	import Markdown from '#lib/components/Markdown.svelte';
	import { hasVoice } from '#lib/markdown.ts';
	import { checkAnswer, planCheck, planLine, type Check } from '#lib/model.ts';
	import { m } from '#lib/paraglide/messages.js';

	type Props = {
		prompt: string;
		// The answer typed, trimmed, and the card's own; empty when there is none.
		typed: string;
		reference: string;
		previousMistake?: string;
		// Saves a corrected answer; without it the answer can't be edited.
		onedit?: (text: string) => void;
	};
	let { prompt, typed, reference, previousMistake, onedit }: Props = $props();

	// What the model makes of the typed answer, where there is one: said in a line, and never
	// a grade. Only strings are read here, so grading, which changes the step and may refold
	// the card, neither asks again nor brings the line back in afresh.
	// A spoken answer is not checked: the learner judges it alone.
	const voice = $derived(hasVoice(typed));
	const plan = $derived(reference && typed && !voice ? planCheck(reference, typed) : null);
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
		<h2 class="muted">{m.prompt_your_answer()}</h2>
		{#if typed}
			<Markdown text={typed} />
		{:else}
			<p class="muted">{m.prompt_no_answer()}</p>
		{/if}
	</section>
	<section>
		<h2 class="muted">{m.prompt_answer()}</h2>
		{#if reference}
			<EditableAnswer text={reference} onsave={onedit} />
		{:else}
			<p class="muted">
				{voice ? m.prompt_no_answer_add_one() : m.prompt_no_answer_yours_reference()}
			</p>
		{/if}
	</section>
	{#if checkSays}
		<p class="check muted" in:fade={{ duration: 160 }}>{checkSays}</p>
	{/if}
	{#if previousMistake}
		<section>
			<h2 class="muted">{m.prompt_last_mistake()}</h2>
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
