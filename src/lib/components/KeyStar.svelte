<script lang="ts">
	import { setKey } from '#lib/actions.ts';
	import { m } from '#lib/paraglide/messages.js';

	// A star beside a card's prompt: filled for a key card, one you must know, which aims for
	// higher recall. Clicking it marks or unmarks the card without opening it.
	// `onchange` is for pages that hold their own copy of the card, like review.
	let {
		id,
		key,
		class: className = '',
		onchange
	}: { id: string; key: boolean; class?: string; onchange?: (key: boolean) => void } = $props();
</script>

<button
	type="button"
	class="key-star {className}"
	class:on={key}
	aria-pressed={key}
	aria-label={m.misc_key_card_label()}
	title={key ? m.misc_key_card_unmark() : m.misc_key_card_mark()}
	tabindex="-1"
	onpointerdown={(event) => event.stopPropagation()}
	ondblclick={(event) => event.stopPropagation()}
	onclick={(event) => {
		event.preventDefault();
		event.stopPropagation();
		void setKey(id, !key);
		onchange?.(!key);
	}}
>
	{key ? '★' : '☆'}
</button>

<style>
	/* Text, not a button: it sits on the line of the prompt beside it. Size and line height
	   come from there, or from .prompt-text when the star sits beside a prompt. */
	.key-star {
		display: inline;
		flex: none;
		/* Not a push button: none of the desktop's minimum button size. */
		min-width: 0;
		min-height: 0;
		padding: 0 0.15em;
		border: 0;
		box-shadow: none;
		background: none;
		color: var(--color-muted);
		cursor: default;
	}

	.key-star:not(.prompt-text) {
		font-size: inherit;
		font-weight: inherit;
		line-height: inherit;
	}

	.key-star.on {
		color: var(--color-text);
	}
</style>
