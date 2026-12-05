<script lang="ts">
	import { untrack } from 'svelte';
	import KeyStar from '#lib/components/KeyStar.svelte';
	import Markdown from '#lib/components/Markdown.svelte';
	import MarkdownInput from '#lib/components/MarkdownInput.svelte';
	import type { Card } from '#lib/core/types.ts';
	import { isModEnter } from '#lib/keys.ts';
	import { m } from '#lib/paraglide/messages.js';

	type Props = {
		card: Card;
		// True while the prompt is edited in place; it is saved when the field loses focus.
		editing: boolean;
		// Asks to edit: the page decides whether it may, and sets editing.
		onedit: () => void;
		onsave: (prompt: string) => void;
		onkeychange: (key: boolean) => void;
	};
	let { card, editing = $bindable(), onedit, onsave, onkeychange }: Props = $props();

	let draft = $state('');
	let input = $state<HTMLTextAreaElement>();

	$effect(() => {
		if (!editing) return;
		draft = untrack(() => card.prompt);
		input?.focus();
	});

	function onkeydown(event: KeyboardEvent & { currentTarget: HTMLTextAreaElement }) {
		if (event.key !== 'Escape' && !isModEnter(event)) return;
		event.preventDefault();
		event.stopPropagation();
		if (event.key === 'Escape') draft = card.prompt;
		event.currentTarget.blur();
	}
</script>

<div class="prompt">
	{#if editing}
		<MarkdownInput
			bind:element={input}
			bind:value={draft}
			singleLine
			onenter={() => input?.blur()}
			oncommit={onsave}
			{onkeydown}
			onblur={() => (editing = false)}
			class="prompt-text"
			aria-label={m.prompt_label()}
		/>
	{:else}
		<!-- svelte-ignore a11y_click_events_have_key_events -->
		<div
			class="prompt-view"
			role="button"
			tabindex="-1"
			title={m.prompt_click_to_edit()}
			onclick={(event) => {
				if (!(event.target as HTMLElement).closest('a, img')) onedit();
			}}
		>
			<Markdown class="prompt-text" text={card.prompt} />
		</div>
		<!-- Right after the prompt, as in the card list: filled for a key card. -->
		<span class="star-size">
			<KeyStar id={card.id} key={card.key} onchange={onkeychange} />
		</span>
	{/if}
</div>

<style>
	/* The prompt and its star on one line; the field takes the line while it is edited. */
	.prompt {
		display: flex;
		align-items: baseline;
		gap: var(--space-2);
		margin-bottom: var(--space-8);
	}

	/* Same box as the textarea it turns into, so clicking to edit doesn't shift the text. */
	.prompt-view {
		min-width: 0;
		padding-block: var(--space-2);
		cursor: text;
	}

	.prompt > :global(:not(.prompt-view, .star-size)) {
		flex: 1;
		min-width: 0;
	}

	/* Smaller than the prompt, raised to sit level with it. */
	.star-size {
		flex: none;
		position: relative;
		top: -0.15em;
		font-size: calc(var(--text-xl) * 0.75);
	}

	/* An empty star shows only while you point at the prompt. */
	@media (hover: hover) {
		.prompt:not(:hover) :global(.key-star:not(.on)) {
			visibility: hidden;
		}
	}

	@media (hover: none) {
		.prompt :global(.key-star:not(.on)) {
			display: none;
		}
	}
</style>
