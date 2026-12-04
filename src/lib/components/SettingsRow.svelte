<script lang="ts">
	import type { Snippet } from 'svelte';

	// One line of a settings form: a label in a column of its own, the control beside it and,
	// when it needs one, a short hint under the control. Every pane lays out through this, so
	// labels and controls line up from pane to pane, in the window and on the web. A labelled
	// row focuses its field when the label is clicked; `plain` is for rows of buttons, where
	// that would press the first one.
	let {
		label,
		hint,
		plain = false,
		children
	}: { label?: string; hint?: string; plain?: boolean; children: Snippet } = $props();
</script>

<svelte:element this={label && !plain ? 'label' : 'div'} class="row">
	<span class="label">{label ?? ''}</span>
	<span class="control">
		<span class="inputs">{@render children()}</span>
		{#if hint}<small class="muted">{hint}</small>{/if}
	</span>
</svelte:element>

<style>
	.row {
		display: grid;
		grid-template-columns: var(--settings-label, 8rem) minmax(0, 1fr);
		column-gap: var(--space-3);
		align-items: baseline;
	}

	.label {
		justify-self: end;
		text-align: end;
	}

	.label:not(:empty)::after {
		content: ':';
	}

	.control {
		display: grid;
		gap: var(--space-1);
		justify-items: start;
	}

	.inputs {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: var(--space-2);
		max-width: 100%;
	}

	/* A field fills the control column up to a comfortable width; a number keeps its own. */
	.inputs :global(.text-field:not([type='number'], [type='date'])) {
		width: 20rem;
		max-width: 100%;
	}

	small {
		font-size: var(--text-sm);
		max-width: 24rem;
	}

	@media (max-width: 40rem) {
		.row {
			grid-template-columns: minmax(0, 1fr);
			row-gap: var(--space-1);
		}

		.label {
			justify-self: start;
			text-align: start;
			font-size: var(--text-sm);
			color: var(--color-muted);
		}

		.label:not(:empty)::after {
			content: none;
		}
	}
</style>
