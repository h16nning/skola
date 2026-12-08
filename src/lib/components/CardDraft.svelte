<script lang="ts">
	import type { CardPart } from '#lib/actions.ts';
	import { submitOnModEnter } from '#lib/keys.ts';
	import MarkdownInput from './MarkdownInput.svelte';
	import { m } from '#lib/paraglide/messages.js';

	type Props = {
		part: CardPart;
		number?: number;
		promptInput?: HTMLElement;
		onremove?: () => void;
	};
	let { part = $bindable(), number, promptInput = $bindable(), onremove }: Props = $props();

	let answerInput = $state<HTMLElement>();
</script>

<fieldset aria-label={number ? m.form_card_number({ number }) : undefined}>
	{#if number}
		<div class="header">
			<span>{m.form_card_number({ number })}</span>
			{#if onremove}
				<button type="button" class="quiet" onclick={onremove}>{m.common_remove()}</button>
			{/if}
		</div>
	{/if}
	<div class="group">
		<MarkdownInput
			bind:element={promptInput}
			bind:value={part.prompt}
			singleLine
			onenter={() => answerInput?.focus()}
			onkeydown={submitOnModEnter}
			class="row prompt"
			placeholder={m.form_prompt()}
			aria-label={number ? m.form_prompt_number({ number }) : m.form_prompt()}
		/>
		<MarkdownInput
			bind:element={answerInput}
			bind:value={part.answer}
			rows={1}
			onkeydown={submitOnModEnter}
			class="row"
			placeholder={m.form_answer()}
			aria-label={number ? m.form_answer_number({ number }) : m.form_answer()}
		/>
	</div>
</fieldset>

<style>
	fieldset {
		display: grid;
		gap: var(--space-1);
		min-width: 0;
		margin: 0;
		padding: 0;
		border: none;
	}

	.header {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		padding-inline: var(--space-3);
		font-size: var(--text-sm);
		color: var(--color-muted);
	}

	.header .quiet {
		padding: 0;
	}

	.group {
		display: grid;
		border-radius: var(--radius-md);
		background: color-mix(in srgb, var(--color-text) 4%, var(--color-background));
		box-shadow: 0 0 0 0.5px color-mix(in srgb, var(--color-text) 12%, transparent);
	}

	.group :global(.row) {
		padding-inline: var(--space-3);
	}

	.group :global(.row + .row)::before {
		content: '';
		position: absolute;
		top: 0;
		left: var(--space-3);
		right: 0;
		border-top: 0.5px solid color-mix(in srgb, var(--color-text) 14%, transparent);
	}

	.group :global(.prompt) {
		font-weight: var(--weight-semibold);
	}
</style>
