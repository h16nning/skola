<script lang="ts">
	import type { Snippet } from 'svelte';

	type Props = {
		open?: boolean;
		title: string;
		hint?: string;
		wide?: boolean;
		// For a long list. Off by default, so a field's completion list can hang below.
		scroll?: boolean;
		onclose: () => void;
		onsubmit?: () => void;
		actions: Snippet;
		children?: Snippet;
	};
	let {
		open = true,
		title,
		hint,
		wide = false,
		scroll = false,
		onclose,
		onsubmit,
		actions,
		children
	}: Props = $props();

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
	aria-label={title}
	onclose={() => {
		if (!dialog?.open && open) onclose();
	}}
	onclick={(event) => event.target === dialog && onclose()}
>
	{#if open}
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
			{#if children}
				<div class="body" class:scroll>{@render children()}</div>
			{/if}
			<div class="buttons">{@render actions()}</div>
		</form>
	{/if}
</dialog>

<style>
	/* Centered in the part of the window in view, which the phone keyboard shortens. */
	dialog {
		inset-block: var(--visible-top, 0px) var(--visible-bottom, 0px);
		width: min(26rem, calc(100% - 2 * var(--space-6)));
		height: fit-content;
		max-height: calc(
			100% - var(--visible-top, 0px) - var(--visible-bottom, 0px) - 2 * var(--space-6)
		);
		margin: auto;
		overflow: visible;
		padding: var(--space-6);
		border: none;
		border-radius: var(--radius-md);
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

	:global(:root[data-platform='desktop']) dialog {
		width: min(22rem, calc(100% - 2 * var(--space-6)));
		padding: var(--space-4) var(--space-4) var(--space-3);
		border-radius: 10px;
	}

	form {
		display: grid;
		gap: var(--space-4);
		margin: 0;
	}

	header {
		display: grid;
		gap: var(--space-1);
		min-width: 0;
	}

	h2 {
		font-size: var(--text-base);
		font-weight: var(--weight-semibold);
	}

	header p {
		font-size: var(--text-sm);
		overflow-wrap: anywhere;
	}

	.body {
		display: grid;
		gap: var(--space-4);
		min-width: 0;
	}

	.body.scroll {
		max-height: 60vh;
		margin-inline: calc(-1 * var(--space-1));
		padding: var(--space-1);
		overflow-y: auto;
	}

	.buttons {
		justify-content: flex-end;
	}

	.buttons :global(.default) {
		--button-color-background: var(--color-text);
		--button-color-text: var(--color-background);
	}
</style>
