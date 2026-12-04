<script lang="ts">
	import { liveQuery } from 'dexie';
	import { getImages } from '#lib/db/queries.ts';

	let { id }: { id: string } = $props();

	let url = $state<string>();

	// Live, so an image that arrives through sync fills in a row already on screen.
	$effect(() => {
		let created: string | undefined;
		const subscription = liveQuery(() => getImages([id])).subscribe(([image]) => {
			if (created) URL.revokeObjectURL(created);
			created = image && URL.createObjectURL(image.blob);
			url = created;
		});
		return () => {
			subscription.unsubscribe();
			if (created) URL.revokeObjectURL(created);
		};
	});
</script>

<span class="thumbnail">
	{#if url}<img src={url} alt="" decoding="async" />{/if}
</span>

<style>
	.thumbnail {
		flex: none;
		width: 2.5rem;
		height: 2.5rem;
		overflow: hidden;
		border-radius: var(--radius-sm);
		background: var(--color-surface);
	}

	img {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
</style>
