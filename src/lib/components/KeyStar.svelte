<script lang="ts">
	import { setKey } from '#lib/actions.ts';
	import { haptics } from '#lib/haptics.ts';
	import { m } from '#lib/paraglide/messages.js';

	// `onchange` is for pages that hold their own copy of the card, like review.
	let {
		id,
		key,
		class: className = '',
		onchange
	}: { id: string; key: boolean; class?: string; onchange?: (key: boolean) => void } = $props();

	let motion = $state<'mark' | 'unmark' | null>(null);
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
		motion = key ? 'unmark' : 'mark';
		haptics.tick();
		void setKey(id, !key);
		onchange?.(!key);
	}}
>
	<svg viewBox="0 0 24 24" aria-hidden="true" class={motion} onanimationend={() => (motion = null)}>
		<path
			d="M12 2.9l2.8 5.7 6.3.9-4.55 4.43 1.07 6.27L12 17.24l-5.62 2.96 1.07-6.27L2.9 9.5l6.3-.9z"
		/>
	</svg>
</button>

<style>
	.key-star {
		display: inline-flex;
		flex: none;
		vertical-align: -0.1em;
		min-width: 0;
		min-height: 0;
		padding: 0 0.15em;
		border: 0;
		box-shadow: none;
		background: none;
		font-size: inherit;
		line-height: inherit;
		color: var(--color-muted);
		cursor: default;
	}

	.key-star.on {
		color: var(--color-text);
	}

	svg {
		width: 1.05em;
		height: 1.05em;
		overflow: visible;
		fill: transparent;
		stroke: currentColor;
		stroke-width: 1.6;
		stroke-linejoin: round;
		transition: fill 0.15s var(--ease-out);
	}

	.on svg {
		fill: currentColor;
	}

	.mark {
		animation: mark 0.45s cubic-bezier(0.3, 1.5, 0.5, 1);
	}

	.unmark {
		animation: unmark 0.25s var(--ease-out);
	}

	@keyframes mark {
		0% {
			transform: scale(0.7);
		}
		55% {
			transform: scale(1.25);
		}
		100% {
			transform: none;
		}
	}

	@keyframes unmark {
		0% {
			transform: scale(0.8);
		}
		100% {
			transform: none;
		}
	}
</style>
