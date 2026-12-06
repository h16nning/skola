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
