<script lang="ts">
	import { liveQuery } from 'dexie';
	import { page } from '$app/state';
	import { cardsView, multiSelection } from '#lib/cards-view.svelte.ts';
	import { setTagMenu, tagCards } from '#lib/card-menu.svelte.ts';
	import { desktop } from '#lib/desktop.ts';
	import { getCards } from '#lib/db/queries.ts';

	let { browsing }: { browsing: boolean } = $props();

	const tagTargets = $derived.by(() => {
		if (multiSelection.size) return [...multiSelection];
		const id = page.params.id ?? (browsing ? cardsView.selectedId : null);
		return id ? [id] : [];
	});

	const targetsTagged = $derived.by(() => {
		const ids = tagTargets;
		return liveQuery(async () => (await getCards(ids)).some((card) => card.tags.length > 0));
	});

	$effect(() => {
		void setTagMenu(tagTargets.length > 0, !!$targetsTagged);
		return () => void setTagMenu(false, false);
	});

	$effect(() => {
		if (!desktop) return;
		const stop = import('@tauri-apps/api/event').then(({ listen }) =>
			listen<string>('menu', ({ payload }) => {
				if (payload === 'card:tag') tagCards(tagTargets);
				else if (payload === 'card:untag') tagCards(tagTargets, 'remove');
			})
		);
		return () => void stop.then((unlisten) => unlisten());
	});

	function onkeydown(event: KeyboardEvent) {
		if (
			desktop ||
			!event.shiftKey ||
			!(event.metaKey || event.ctrlKey) ||
			event.code !== 'KeyT' ||
			!tagTargets.length
		)
			return;
		event.preventDefault();
		tagCards(tagTargets, event.altKey ? 'remove' : 'add');
	}
</script>

<svelte:window {onkeydown} />
