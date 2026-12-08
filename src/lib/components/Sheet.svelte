<script lang="ts">
	import type { Snippet } from 'svelte';
	import Modal from './Modal.svelte';

	// Without `onsubmit`, Return closes the sheet.
	type Props = {
		title: string;
		hint?: string;
		wide?: boolean;
		onclose: () => void;
		onsubmit?: () => void;
		actions: Snippet;
		children: Snippet;
	};
	let { title, hint, wide = false, onclose, onsubmit, actions, children }: Props = $props();
</script>

<Modal open label={title} {wide} {onclose}>
	<form
		onsubmit={(event) => {
			event.preventDefault();
			(onsubmit ?? onclose)();
		}}
	>
		<header>
			<h2>{title}</h2>
			{#if hint}<p class="muted">{hint}</p>{/if}
		</header>
		<div class="body">{@render children()}</div>
		<div class="buttons">{@render actions()}</div>
	</form>
</Modal>

<style>
	header {
		display: grid;
		gap: var(--space-1);
		min-width: 0;
	}

	header p {
		font-size: var(--text-sm);
		overflow-wrap: anywhere;
	}

	.body {
		display: grid;
		gap: var(--space-4);
		max-height: 60vh;
		margin-inline: calc(-1 * var(--space-1));
		padding: var(--space-1);
		overflow-y: auto;
	}
</style>
