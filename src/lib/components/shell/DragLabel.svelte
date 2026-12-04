<script lang="ts">
	import { cardDrag } from '#lib/card-drag.svelte.ts';
</script>

{#if cardDrag.active}
	<!-- What cards or a tag dragged toward a tag show beside the pointer. -->
	<div
		class="drag-label"
		style:translate={`${cardDrag.x + 12}px ${cardDrag.y + 10}px`}
		aria-hidden="true"
	>
		{cardDrag.label}
	</div>
{/if}

<style>
	.drag-label {
		position: fixed;
		z-index: 10;
		top: 0;
		left: 0;
		max-width: 16rem;
		padding: var(--space-1) var(--space-3);
		overflow: hidden;
		border-radius: var(--radius-sm);
		background: var(--color-background);
		box-shadow:
			0 0 0 0.5px color-mix(in srgb, var(--color-text) 18%, transparent),
			0 4px 14px color-mix(in srgb, black 14%, transparent);
		font-size: var(--text-sm);
		white-space: nowrap;
		text-overflow: ellipsis;
		pointer-events: none;
	}

	/* While cards or a tag are dragged nothing under the pointer reacts as it would to a
	   hover; over a row that would take them the pointer shows it. */
	:global(.dragging-cards),
	:global(.dragging-cards *) {
		cursor: default !important;
		user-select: none !important;
		-webkit-user-select: none !important;
	}

	:global(.dragging-cards .drop-target),
	:global(.dragging-cards .drop-target *) {
		cursor: copy !important;
	}
</style>
