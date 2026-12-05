<script lang="ts">
	import { untrack } from 'svelte';
	import { extendCard } from '#lib/actions.ts';
	import { submitOnModEnter } from '#lib/keys.ts';
	import MarkdownInput from './MarkdownInput.svelte';
	import { m } from '#lib/paraglide/messages.js';

	type Props = { cardId: string; prompt?: string; ondone: () => void; oncancel: () => void };
	let { cardId, prompt: initialPrompt = '', ondone, oncancel }: Props = $props();

	let prompt = $state(untrack(() => initialPrompt));
	let answer = $state('');
	let promptInput = $state<HTMLTextAreaElement>();
	let answerInput = $state<HTMLTextAreaElement>();

	$effect(() => promptInput?.focus());

	async function save(event: SubmitEvent) {
		event.preventDefault();
		if (!prompt.trim()) return;
		await extendCard(cardId, { prompt: prompt.trim(), answer: answer.trim() });
		ondone();
	}
</script>

<form onsubmit={save}>
	<h2>{m.form_follow_up_card()}</h2>
	<MarkdownInput
		bind:element={promptInput}
		bind:value={prompt}
		singleLine
		onenter={() => answerInput?.focus()}
		onkeydown={submitOnModEnter}
		class="prompt-text"
		placeholder={m.form_prompt()}
		aria-label={m.form_prompt()}
	/>
	<MarkdownInput
		bind:element={answerInput}
		bind:value={answer}
		onkeydown={submitOnModEnter}
		placeholder={m.form_answer()}
		aria-label={m.form_answer()}
	/>
	<div class="buttons">
		<button class="primary" disabled={!prompt.trim()}>
			{m.form_add_card()} <kbd>⌘ Enter</kbd>
		</button>
		<button type="button" onclick={oncancel}>{m.common_cancel()}</button>
	</div>
</form>

<style>
	form {
		display: grid;
		gap: var(--space-4);
	}
</style>
