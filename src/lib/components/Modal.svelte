<script lang="ts">
	import type { Snippet } from 'svelte';

	// A modal window over the page, drawn as a Mac sheet in the desktop app. It shows while
	// `open` is true; Escape, a click on the dimmed page or `onclose` closing it all end in
	// `onclose`, which should set `open` back to false.
	let {
		open,
		label,
		wide = false,
		onclose,
		children
	}: {
		open: boolean;
		label: string;
		wide?: boolean;
		onclose: () => void;
		children: Snippet;
	} = $props();

	let dialog = $state<HTMLDialogElement>();

	$effect(() => {
		if (!dialog) return;
		if (open && !dialog.open) dialog.showModal();
		else if (!open && dialog.open) dialog.close();
	});
</script>

<dialog
	bind:this={dialog}
	class:wide
	aria-label={label}
	onclose={() => {
		// The close event comes a moment later: by then the dialog may be open again.
		if (!dialog?.open && open) onclose();
	}}
	onclick={(event) => event.target === dialog && onclose()}
>
	{@render children()}
</dialog>

<style>
	dialog {
		width: min(26rem, calc(100% - 2 * var(--space-6)));
		height: fit-content;
		max-height: calc(100% - 2 * var(--space-6));
		margin: auto;
		/* A field's completion list may hang below the dialog. */
		overflow: visible;
		padding: var(--space-6);
		border: none;
		border-radius: var(--radius-md);
		/* The page's own background, so fields drawn in the surface colour stand out. */
		background: var(--color-background);
		color: var(--color-text);
		box-shadow:
			0 0 0 0.5px color-mix(in srgb, var(--color-text) 20%, transparent),
			0 12px 40px rgb(0 0 0 / 0.25);
	}

	dialog.wide,
	:global(:root[data-platform='desktop']) dialog.wide {
		width: min(34rem, calc(100% - 2 * var(--space-6)));
	}

	dialog[open] {
		animation: pop var(--duration-enter) var(--ease-out);
	}

	dialog::backdrop {
		background: rgb(0 0 0 / 0.3);
	}

	dialog[open]::backdrop {
		animation: fade var(--duration-enter) var(--ease-out);
	}

	/* A Mac sheet: tighter. */
	:global(:root[data-platform='desktop']) dialog {
		width: min(22rem, calc(100% - 2 * var(--space-6)));
		padding: var(--space-4) var(--space-4) var(--space-3);
		border-radius: 10px;
	}

	/* What goes in one: a form of rows, a heading, and its buttons at the bottom right. */
	dialog :global(form) {
		display: grid;
		gap: var(--space-4);
		margin: 0;
	}

	:global(:root[data-platform='desktop']) dialog :global(form) {
		gap: var(--space-3);
	}

	dialog :global(h2) {
		font-size: var(--text-base);
		font-weight: var(--weight-semibold);
	}

	dialog :global(.buttons) {
		justify-content: flex-end;
	}

	dialog :global(.buttons .default) {
		--button-color-background: var(--color-text);
		--button-color-text: var(--color-background);
	}
</style>
