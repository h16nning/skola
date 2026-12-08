<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { cardsView } from '#lib/cards-view.svelte.ts';
	import { desktop } from '#lib/desktop.ts';
	import { showMenu } from '#lib/menu.ts';
	import { clearRecentSearches, recentSearches, rememberSearch } from '#lib/recent-searches.ts';
	import { m } from '#lib/paraglide/messages.js';

	let { input = $bindable(), wide = false }: { input?: HTMLInputElement; wide?: boolean } =
		$props();

	// Searching from another tab shows the cards it finds. Focus stays in the field,
	// which lives in the title bar and outlasts the navigation.
	// A new search drops the old selection, so Enter opens the top hit.
	function oninput() {
		cardsView.selectedId = null;
		if (!page.route.id?.startsWith('/cards')) {
			void goto(resolve('/cards'), { reset: false });
		}
	}

	// Enter, or leaving the field after typing, keeps the search for next time.
	function onchange() {
		rememberSearch(cardsView.query);
		recents = recentSearches();
	}

	let recents = $state(recentSearches());
	const listId = $props.id();

	// ↓ in the empty field offers the recent searches. Only then, since a native menu
	// takes the keyboard while it is open; with a query, ↓ steps through the cards.
	function onkeydown(event: KeyboardEvent) {
		if (!desktop || event.key !== 'ArrowDown' || event.altKey || event.shiftKey) return;
		if (cardsView.query || !input) return;
		const items = recentSearches();
		if (items.length === 0) return;
		event.preventDefault();
		const rect = input.getBoundingClientRect();
		void showMenu(
			[
				{ label: m.form_recent_searches(), disabled: true, onSelect: () => {} },
				...items.map((query) => ({
					label: query,
					onSelect: () => {
						cardsView.query = query;
						oninput();
						rememberSearch(query);
						input?.focus();
					}
				})),
				{
					label: m.form_clear_recent_searches(),
					separatorBefore: true,
					onSelect: () => {
						clearRecentSearches();
						recents = [];
					}
				}
			],
			rect.left,
			rect.bottom + 4
		);
	}
</script>

<label class="search" class:wide>
	<input
		type="search"
		bind:this={input}
		bind:value={cardsView.query}
		{oninput}
		{onchange}
		{onkeydown}
		list={desktop ? undefined : listId}
		placeholder={m.common_search()}
		aria-label={m.form_search_cards()}
	/>
	<kbd>⌘ F</kbd>
	{#if cardsView.query}
		<button
			type="button"
			class="clear"
			tabindex="-1"
			aria-label={m.form_clear_search()}
			onpointerdown={(event) => event.preventDefault()}
			onclick={() => {
				cardsView.query = '';
				oninput();
				input?.focus();
			}}
		>
			<svg viewBox="0 0 14 14" aria-hidden="true">
				<circle cx="7" cy="7" r="7" />
				<path d="M4.75 4.75l4.5 4.5M9.25 4.75l-4.5 4.5" />
			</svg>
		</button>
	{/if}
	{#if !desktop}
		<!-- In a browser, the field's own suggestions stand in for the native menu. -->
		<datalist id={listId}>
			{#each recents as query (query)}<option value={query}></option>{/each}
		</datalist>
	{/if}
</label>

<style>
	.search {
		position: relative;
		display: block;
		width: 14rem;
	}

	.search input {
		padding: var(--space-1) var(--space-8) var(--space-1) var(--space-3);
		line-height: 1.6;
		background: var(--color-surface);
		border-radius: var(--radius-md);
	}

	.search kbd {
		position: absolute;
		right: var(--space-3);
		top: 50%;
		translate: 0 -50%;
		pointer-events: none;
	}

	/* The hint makes way for what is typed and the field's clear button. */
	.search:has(input:not(:placeholder-shown)) kbd {
		display: none;
	}

	.search input:not(:placeholder-shown) {
		padding-right: calc(var(--space-2) + 14px + var(--space-2));
	}

	/* As AppKit draws it: a filled grey circle with the × cut out of it. */
	.clear {
		all: unset;
		position: absolute;
		right: var(--space-2);
		top: 50%;
		display: grid;
		translate: 0 -50%;
		cursor: default;
	}

	.clear svg {
		width: 14px;
		height: 14px;
	}

	.clear circle {
		fill: color-mix(in srgb, var(--color-muted) 70%, transparent);
	}

	.clear path {
		stroke: var(--color-surface);
		stroke-width: 1.5;
		stroke-linecap: round;
	}

	.clear:active circle {
		fill: var(--color-text);
	}

	.wide {
		width: 100%;
	}

	.wide input {
		padding: var(--space-2) var(--space-3);
	}
</style>
