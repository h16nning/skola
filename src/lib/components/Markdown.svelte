<script lang="ts">
	import { liveQuery } from 'dexie';
	import { getImages } from '#lib/db/queries.ts';
	import { imageIds, renderMarkdown } from '#lib/markdown.ts';

	let { text, class: className = '' }: { text: string; class?: string } = $props();

	let urls = $state<Record<string, string>>({});

	// Live, so an image that arrives through sync shows up on a card already on screen.
	$effect(() => {
		const ids = imageIds(text);
		let created: string[] = [];
		const revoke = () => created.forEach((url) => URL.revokeObjectURL(url));
		const subscription = liveQuery(() => getImages(ids)).subscribe((images) => {
			revoke();
			const next: Record<string, string> = {};
			for (const image of images) next[image.id] = URL.createObjectURL(image.blob);
			created = Object.values(next);
			urls = next;
		});
		return () => {
			subscription.unsubscribe();
			revoke();
		};
	});

	const html = $derived(renderMarkdown(text, (id) => urls[id]));
</script>

<!-- eslint-disable-next-line svelte/no-at-html-tags -->
<div class="markdown {className}">{@html html}</div>

<style>
	.markdown {
		display: grid;
		gap: var(--space-3);
		overflow-wrap: anywhere;
	}

	.markdown :global(:is(h3, h4, h5)) {
		font-size: 1em;
	}

	.markdown :global(:is(ul, ol)) {
		padding-left: var(--space-6);
	}

	.markdown :global(ul) {
		list-style: disc;
	}

	.markdown :global(ol) {
		list-style: decimal;
	}

	/* Capped in height, so a tall image leaves the rest of the card in view. */
	.markdown :global(img) {
		display: block;
		max-width: 100%;
		max-height: 40vh;
		width: auto;
		height: auto;
		object-fit: contain;
	}

	.markdown :global(pre) {
		padding: var(--space-3);
		background: var(--color-surface);
		overflow-x: auto;
	}

	.markdown :global(code) {
		font-family: var(--font-mono);
		font-size: 0.9em;
	}
</style>
