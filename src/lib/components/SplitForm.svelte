<script lang="ts">
	import { untrack } from 'svelte';
	import { splitCard, type CardPart } from '#lib/actions.ts';
	import { getChosenAnswer } from '#lib/core/project.ts';
	import type { Card } from '#lib/core/types.ts';
	import { submitOnModEnter } from '#lib/keys.ts';
	import MarkdownInput from './MarkdownInput.svelte';
	import { m } from '#lib/paraglide/messages.js';

	type Props = { card: Card; ondone: () => void; oncancel: () => void };
	let { card, ondone, oncancel }: Props = $props();

	let parts = $state<CardPart[]>(
		untrack(() => [
			{ prompt: card.prompt, answer: getChosenAnswer(card)?.text ?? '' },
			{ prompt: '', answer: '' }
		])
	);
	let prompts = $state<HTMLTextAreaElement[]>([]);
	let answers = $state<HTMLTextAreaElement[]>([]);

	const filled = $derived(parts.filter((part) => part.prompt.trim()));

	$effect(() => prompts[1]?.focus());

	async function save(event: SubmitEvent) {
		event.preventDefault();
		if (filled.length < 2) return;
		const trimmed = filled.map((part) => ({
			prompt: part.prompt.trim(),
			answer: part.answer.trim()
		}));
		await splitCard(card.id, trimmed, card.tags);
		ondone();
	}
</script>

<form onsubmit={save}>
	<h2>{m.form_split_into_cards()}</h2>
	{#each parts as part, i (i)}
		<fieldset>
			<legend class="muted">{m.form_card_number({ number: i + 1 })}</legend>
			<MarkdownInput
				bind:element={prompts[i]}
				bind:value={part.prompt}
				singleLine
				onenter={() => answers[i]?.focus()}
				onkeydown={submitOnModEnter}
				class="prompt-text"
				placeholder={m.form_prompt()}
				aria-label={m.form_prompt_number({ number: i + 1 })}
			/>
			<MarkdownInput
				bind:element={answers[i]}
				bind:value={part.answer}
				onkeydown={submitOnModEnter}
				placeholder={m.form_answer()}
				aria-label={m.form_answer_number({ number: i + 1 })}
			/>
		</fieldset>
	{/each}
	<div class="buttons">
		<button type="button" onclick={() => parts.push({ prompt: '', answer: '' })}>
			{m.form_add_card()}
		</button>
	</div>
	<div class="buttons">
		<button class="primary" disabled={filled.length < 2}>
			{m.form_split()} <kbd>⌘ Enter</kbd>
		</button>
		<button type="button" onclick={oncancel}>{m.common_cancel()}</button>
	</div>
</form>

<style>
	form {
		display: grid;
		gap: var(--space-6);
	}

	fieldset {
		display: grid;
		gap: var(--space-2);
	}

	fieldset,
	legend {
		border: none;
		padding: 0;
	}
</style>
