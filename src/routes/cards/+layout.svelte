<script lang="ts">
	import { page } from '$app/state';
	import { cardsView, multiSelection, sidebar, wideScreen } from '#lib/cards-view.svelte.ts';
	import CardFilters from '#lib/components/cards/CardFilters.svelte';
	import CardTagging from '#lib/components/cards/CardTagging.svelte';
	import SplitPane from '#lib/components/cards/SplitPane.svelte';
	import ViewSwitch from '#lib/components/cards/ViewSwitch.svelte';
	import TagsDialog from '#lib/components/TagsDialog.svelte';
	import CardList from '#lib/components/CardList.svelte';
	import CardTable from '#lib/components/CardTable.svelte';
	import ExamSummary from '#lib/components/ExamSummary.svelte';
	import TagSuggestions from '#lib/components/TagSuggestions.svelte';
	import SearchField from '#lib/components/SearchField.svelte';
	import TagSidebar from '#lib/components/TagSidebar.svelte';
	import { desktop } from '#lib/desktop.ts';
	import { appLayout } from '#lib/layout.svelte.ts';
	import { session } from '#lib/session.svelte.ts';
	import { m } from '#lib/paraglide/messages.js';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	let searchInput = $state<HTMLInputElement>();

	const split = $derived(
		wideScreen.current && (page.route.id === '/cards' || page.route.id === '/cards/[id]')
	);
	const browsing = $derived(split || page.route.id === '/cards');
	const table = $derived(cardsView.layout === 'table' && appLayout.current);
	const withSidebar = $derived(split && appLayout.current && sidebar.open);

	// The sidebar stays mounted while closed, so it can slide in and out.
	$effect(() => {
		if (!split || !appLayout.current) return;
		session.sidebar = tagSidebar;
		return () => {
			session.sidebar = undefined;
		};
	});

	$effect(() => {
		if (!appLayout.current || !browsing) return;
		session.start = filter;
		session.end = tools;
		return () => {
			session.start = undefined;
			session.end = undefined;
		};
	});

	// In the desktop app the search sits in the title bar, and the root layout handles ⌘F.
	function onkeydown(event: KeyboardEvent) {
		if (
			desktop ||
			appLayout.current ||
			!browsing ||
			event.key !== 'f' ||
			!(event.metaKey || event.ctrlKey)
		)
			return;
		event.preventDefault();
		searchInput?.select();
	}
</script>

<svelte:window {onkeydown} />

<TagsDialog />
<CardTagging {browsing} />

{#snippet tagSidebar()}
	<TagSidebar />
{/snippet}

{#snippet filter()}
	<CardFilters {withSidebar} />
{/snippet}

{#snippet tools()}
	{#if appLayout.current}
		<ViewSwitch {table} />
	{:else}
		<SearchField bind:input={searchInput} wide />
	{/if}
{/snippet}

{#snippet toolbar()}
	{#if browsing && !appLayout.current}
		<div class="toolbar">
			{@render tools()}
			{@render filter()}
		</div>
	{/if}
{/snippet}

{#snippet list()}
	{@render toolbar()}
	<TagSuggestions />
	<ExamSummary />
	{#if table}<CardTable split />{:else}<CardList split />{/if}
{/snippet}

{#snippet detail()}
	{#if multiSelection.size}
		<div class="empty-state">
			<p>{m.cards_selected_count({ count: multiSelection.size })}</p>
		</div>
	{:else}
		{@render children()}
	{/if}
{/snippet}

{#if split}
	<SplitPane {table} {list} {detail} />
{:else}
	<div class="cards">
		{@render toolbar()}
		{#if browsing}<TagSuggestions /><ExamSummary />{/if}
		{@render children()}
	</div>
{/if}

<style>
	.toolbar {
		display: grid;
		grid-template-columns: 1fr auto;
		align-items: center;
		margin-bottom: var(--space-4);
	}

	.toolbar > :global(.search) {
		grid-row: 1;
		grid-column: 1 / -1;
	}

	.toolbar > :global(.views) {
		grid-row: 2;
		grid-column: 2;
	}

	.toolbar > :global(.filters) {
		justify-self: start;
	}
</style>
