<script lang="ts">
	import { liveQuery } from 'dexie';
	import { cardsView, setSort } from '#lib/cards-view.svelte.ts';
	import { CARD_SORTS, type CardSort } from '#lib/format.ts';
	import Menu from '#lib/components/Menu.svelte';
	import { allTags } from '#lib/db/queries.ts';
	import { tagAncestors, tagName } from '#lib/tags.ts';
	import { m } from '#lib/paraglide/messages.js';

	let { withSidebar }: { withSidebar: boolean } = $props();

	const tags = liveQuery(() => allTags());

	const tagPaths = $derived(
		[...new Set(($tags ?? []).flatMap((tag) => tagAncestors(tag)))].sort((a, b) =>
			a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })
		)
	);

	const filterLabel = $derived(
		cardsView.tags.length === 0
			? m.cards_all_cards()
			: cardsView.tags.length === 1
				? tagName(cardsView.tags[0])
				: m.cards_tag_count({ count: cardsView.tags.length })
	);

	const filters = $derived([
		{
			label: m.cards_all_cards(),
			checked: cardsView.tags.length === 0,
			onSelect: () => (cardsView.tags = [])
		},
		...tagPaths.map((path) => ({
			label: path,
			checked: cardsView.tags.length === 1 && cardsView.tags[0] === path,
			onSelect: () => (cardsView.tags = [path])
		}))
	]);

	const sorts = $derived([
		...(Object.entries(CARD_SORTS) as [CardSort, () => string][]).map(([sort, label]) => ({
			label: label(),
			checked: cardsView.sort === sort,
			onSelect: () => setSort(sort, cardsView.sort === sort && cardsView.reverse)
		})),
		{
			label: m.cards_reverse_order(),
			checked: cardsView.reverse,
			separatorBefore: true,
			onSelect: () => setSort(cardsView.sort, !cardsView.reverse)
		},
		{
			label: m.cards_show_retired(),
			checked: cardsView.includeRetired,
			separatorBefore: true,
			onSelect: () => (cardsView.includeRetired = !cardsView.includeRetired)
		}
	]);
</script>

<div class="filters" data-tauri-drag-region>
	{#if !withSidebar}
		<Menu label={filterLabel} items={filters} triggerClass="quiet" />
	{/if}
	<Menu
		label={m.cards_sort_by({ sort: CARD_SORTS[cardsView.sort]() })}
		items={sorts}
		triggerClass="quiet"
	/>
</div>

<style>
	.filters {
		display: flex;
		gap: var(--space-4);
	}
</style>
