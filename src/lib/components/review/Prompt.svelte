<script lang="ts">
	import { resolve } from '$app/paths';
	type Props = {
		tone: 'error' | 'warning' | 'success';
		text: string;
		detail?: string;
		cardId?: string;
	};
	let { tone, text, detail, cardId }: Props = $props();
</script>

<svelte:element
	this={cardId ? 'a' : 'p'}
	href={cardId ? resolve('/cards/[id]', { id: cardId }) : undefined}
	class="prompt {tone}"
	aria-live="polite"
>
	{text}
	{#if detail}<span class="detail">{detail}</span>{/if}
</svelte:element>

<style>
	.prompt {
		position: fixed;
		z-index: 5;
		bottom: calc(var(--tabbar-total, 0px) + 8rem);
		left: 50%;
		translate: -50% 0;
		max-width: calc(100vw - 2 * var(--space-4));
		text-overflow: ellipsis;
		white-space: nowrap;
		text-align: center;
		text-decoration: none;
		font-size: var(--text-md);
		font-weight: normal;
		color: var(--color-warning);
		transform-origin: bottom center;
		animation: pop 0.35s cubic-bezier(0.34, 1.56, 0.64, 1);
	}

	@keyframes pop {
		from {
			opacity: 0;
			transform: translateY(1.5rem) scale(0.8);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.prompt {
			animation: none;
		}
	}

	.detail {
		display: none;
		position: absolute;
		bottom: 100%;
		left: 50%;
		translate: -50% 0;
		width: max-content;
		max-width: calc(100vw - 2 * var(--space-4));
		overflow: hidden;
		text-overflow: ellipsis;
		font-size: var(--text-sm);
		opacity: 0.8;
	}

	a.prompt {
		cursor: pointer;
	}

	a.prompt:hover {
		text-decoration: underline;
	}

	.prompt:hover .detail,
	.prompt:focus-visible .detail,
	.prompt:focus .detail {
		display: block;
	}

	.error {
		color: var(--color-error);
	}

	.success {
		color: var(--color-success);
	}
</style>
