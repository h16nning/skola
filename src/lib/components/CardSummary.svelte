<script lang="ts">
	import KeyStar from '#lib/components/KeyStar.svelte';
	import Thumbnail from '#lib/components/Thumbnail.svelte';
	import { getChosenAnswer } from '#lib/core/project.ts';
	import type { Card } from '#lib/core/types.ts';
	import { thumbnailOf } from '#lib/format.ts';
	import { imageIds, toPlainText } from '#lib/markdown.ts';
	import { m } from '#lib/paraglide/messages.js';

	let {
		card,
		detail = '',
		star = true
	}: { card: Card; detail?: string; star?: boolean } = $props();

	const answer = $derived(getChosenAnswer(card)?.text);
	const image = $derived(thumbnailOf(card));
	const prompt = $derived(toPlainText(card.prompt, { images: false }));
</script>

{#if image}<Thumbnail id={image} />{/if}
<span class="text">
	{#if prompt || imageIds(card.prompt).length}
		<span class="line title">
			<span class="clip">{prompt || m.lib_image()}</span>
			{#if star && !card.retired}<KeyStar id={card.id} key={card.key} />{/if}
		</span>
	{/if}
	{#if detail}<span class="muted detail">{detail}</span>{/if}
	<span class="muted line answer">
		{answer ? toPlainText(answer, { images: false }) : m.list_no_answer()}
	</span>
</span>

<style>
	.text {
		flex: 1;
		min-width: 0;
		display: grid;
		grid-template-columns: 1fr auto;
		column-gap: var(--space-4);
		align-items: baseline;
	}

	.line {
		grid-column: 1;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.answer {
		font-size: var(--text-sm);
	}

	.title {
		display: flex;
		align-items: baseline;
		gap: var(--space-1);
	}

	.clip {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.detail {
		grid-column: 2;
		justify-self: end;
		font-size: var(--text-sm);
		white-space: nowrap;
	}
</style>
