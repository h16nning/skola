<script lang="ts">
	import { cardsView, wideScreen } from '#lib/cards-view.svelte.ts';
	import CardList from '#lib/components/CardList.svelte';
	import CardTable from '#lib/components/CardTable.svelte';
	import { appLayout } from '#lib/layout.svelte.ts';
</script>

<h1 class="visually-hidden">Cards</h1>

<!-- On a wide screen the layout shows the list, and this page fills the pane beside it. -->
{#if wideScreen.current}
	<div class="empty-state">
		<p>No card selected</p>
	</div>
{:else if cardsView.layout === 'table' && appLayout.current}
	<CardTable />
{:else}
	<CardList />
{/if}
