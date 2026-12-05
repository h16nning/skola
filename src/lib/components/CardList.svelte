<script lang="ts">
	import { tick } from 'svelte';
	import { liveQuery } from 'dexie';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { retireCard, retireCards, skipCard, unretireCard, unretireCards } from '#lib/actions.ts';
	import { cardMenuItems, selectionTagItems } from '#lib/card-menu.svelte.ts';
	import { cardOrder, cardsView, multiSelection } from '#lib/cards-view.svelte.ts';
	import KeyStar from '#lib/components/KeyStar.svelte';
	import Thumbnail from '#lib/components/Thumbnail.svelte';
	import { showMenu } from '#lib/menu.ts';
	import { getChosenAnswer } from '#lib/core/project.ts';
	import type { Card } from '#lib/core/types.ts';
	import { getCards, searchCards } from '#lib/db/queries.ts';
	import { arrangeCards, dueLabel, sortDetail } from '#lib/format.ts';
	import { startDragSelect } from '#lib/drag-select.ts';
	import { pullCards } from '#lib/card-drag.svelte.ts';
	import { isRetireKey, isTyping } from '#lib/keys.ts';
	import { imageIds, toPlainText } from '#lib/markdown.ts';
	import { VirtualRows } from '#lib/virtual.svelte.ts';
	import { swipeAction } from '#lib/swipe.ts';
	import { m } from '#lib/paraglide/messages.js';

	// Beside an open card, picking a card shows it in the pane next to the list.
	let { split = false }: { split?: boolean } = $props();

	// Read the state here, not inside the query, so $derived sees it and recreates the query.
	const cards = $derived.by(() => {
		const { query, includeRetired } = cardsView;
		const tags = [...cardsView.tags];
		return liveQuery(() => searchCards(query, { tags, includeRetired }));
	});

	const groups = $derived(arrangeCards($cards ?? [], cardsView.sort, cardsView.reverse));
	const ordered = $derived(groups.flatMap(([, list]) => list));

	$effect(() => {
		cardOrder.ids = ordered.map((card) => card.id);
	});

	// The groups as one run of rows, headings among them, of which only those near the
	// view are drawn. A card with a thumbnail is a row of its own kind: it is taller.
	type Row =
		| { key: string; kind: 'heading' | 'first-heading'; group: string }
		| { key: string; kind: 'card' | 'card-image'; card: Card; group: string | null };
	const rows = new VirtualRows<Row>(() =>
		groups.flatMap(([group, list], index): Row[] => [
			...(group
				? [{ key: `group:${group}`, kind: index ? 'heading' : 'first-heading', group } as const]
				: []),
			...list.map((card): Row => ({
				key: card.id,
				kind: thumbnailOf(card) ? 'card-image' : 'card',
				card,
				group
			}))
		])
	);

	function thumbnailOf(card: Card) {
		return imageIds(card.prompt)[0] ?? imageIds(getChosenAnswer(card)?.text ?? '')[0];
	}

	const shown = $derived(new Set(ordered.map((card) => card.id)));
	const isSelected = (id: string) =>
		multiSelection.size ? multiSelection.has(id) : id === cardsView.selectedId;

	// Read the selected cards from the database too, since a search may hide some of them.
	const selectedCards = $derived.by(() => {
		const ids = [...multiSelection];
		return liveQuery(() => getCards(ids));
	});
	// A mix retires the cards still in use; only an all-retired selection unretires.
	const allRetired = $derived(
		!!$selectedCards?.length && $selectedCards.every((card) => card.retired)
	);

	const open = (id: string) => goto(resolve('/cards/[id]', { id }));

	async function reveal() {
		await tick();
		const id = cardsView.selectedId;
		if (id) await rows.reveal(id, () => document.querySelector('[aria-current="true"]'));
	}

	async function select(id: string | undefined, { keepAnchor = false } = {}) {
		if (!id) return;
		multiSelection.clear();
		if (!keepAnchor) cardsView.anchorId = id;
		cardsView.selectedId = id;
		if (split) {
			// Keep focus where it is, so the arrow keys and the search field keep working.
			void goto(resolve('/cards/[id]', { id }), { replace: true, reset: false });
		}
		await reveal();
	}

	// What stays picked while ⌘ or ⇧ picks more: the selection, or the card picked on its own.
	function current() {
		if (multiSelection.size) return [...multiSelection];
		const id = cardsView.selectedId ?? cardsView.anchorId;
		return id ? [id] : [];
	}

	// The part of the selection a search or filter hides, which ⇧ and ⌘A leave as it is.
	const hidden = () => current().filter((id) => !shown.has(id));

	// Picks several cards, with `focus` the one the arrow keys move on from. One or none
	// falls back to a plain selection, which shows that card beside the list again.
	async function selectMany(ids: string[], focus: string | null) {
		ids = [...new Set(ids)];
		if (ids.length <= 1) {
			if (ids[0]) return select(ids[0], { keepAnchor: true });
			multiSelection.clear();
			return;
		}
		multiSelection.clear();
		for (const id of ids) multiSelection.add(id);
		cardsView.selectedId = focus && ids.includes(focus) ? focus : ids[ids.length - 1];
		await reveal();
	}

	// From the anchor to `toId`; from just `toId` when the anchor isn't in the list.
	function range(toId: string) {
		const to = ordered.findIndex((card) => card.id === toId);
		const found = ordered.findIndex((card) => card.id === cardsView.anchorId);
		const from = found === -1 ? to : found;
		const [start, end] = from < to ? [from, to] : [to, from];
		return ordered.slice(start, end + 1).map((card) => card.id);
	}

	function toggle(id: string) {
		const ids = current();
		const next = ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id];
		cardsView.anchorId = id;
		void selectMany(next, next.includes(id) ? id : next[next.length - 1]);
	}

	// ⌘-click adds or removes one card, ⇧-click picks everything from the anchor to it.
	function onclickCard(event: MouseEvent, card: Card) {
		if (!event.metaKey && !event.ctrlKey && !event.shiftKey) {
			multiSelection.clear();
			cardsView.anchorId = card.id;
			cardsView.selectedId = card.id;
			return;
		}
		event.preventDefault();
		const anchorShown = cardsView.anchorId !== null && shown.has(cardsView.anchorId);
		if (event.shiftKey && anchorShown) void selectMany([...hidden(), ...range(card.id)], card.id);
		else toggle(card.id);
	}

	async function retireSelection() {
		const cards = await getCards([...multiSelection]);
		const ids = cards.map((card) => card.id);
		if (cards.every((card) => card.retired)) {
			void unretireCards(ids);
			return;
		}
		void retireCards(cards.filter((card) => !card.retired).map((card) => card.id));
		if (cardsView.includeRetired) return;
		// Moves on to the first card after the selection, as retiring one card does.
		const last = ordered.findLastIndex((card) => ids.includes(card.id));
		const rest = ordered.filter((card) => !ids.includes(card.id));
		const next =
			ordered.slice(last + 1).find((card) => !ids.includes(card.id)) ??
			rest.findLast((card) => ordered.indexOf(card) < last) ??
			rest[0];
		multiSelection.clear();
		if (next) void select(next.id);
		else {
			cardsView.selectedId = null;
			cardsView.anchorId = null;
			if (split) void goto(resolve('/cards'), { replace: true, reset: false });
		}
	}

	function retire(card: Card) {
		const index = ordered.indexOf(card);
		const next = (ordered[index + 1] ?? ordered[index - 1])?.id ?? null;
		cardsView.selectedId = next;
		cardsView.anchorId = next;
		void retireCard(card.id);
		// Beside the list, the open card follows the selection.
		if (split && !cardsView.includeRetired) {
			void goto(next ? resolve('/cards/[id]', { id: next }) : resolve('/cards'), {
				replace: true,
				reset: false
			});
		}
	}

	// Swiping a row retires its card, or brings a retired one back. Only the open card
	// moves the selection on; another one leaves it where it is.
	function swipe(card: Card) {
		if (card.retired) void unretireCard(card.id);
		else if (card.id === cardsView.selectedId && !multiSelection.size) retire(card);
		else void retireCard(card.id);
	}

	// Arrow keys also work from the search field, so you can search and pick without the mouse.
	function onkeydown(event: KeyboardEvent) {
		const inSearch = (event.target as HTMLElement).matches('input[type="search"]');
		if (event.defaultPrevented || (isTyping(event) && !inSearch) || event.altKey || !ordered.length)
			return;
		const index = ordered.findIndex((card) => card.id === cardsView.selectedId);
		const selected = ordered[index];

		if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
			event.preventDefault();
			const step = event.key === 'ArrowDown' ? 1 : -1;
			const next = index === -1 ? 0 : Math.min(ordered.length - 1, Math.max(0, index + step));
			const id = ordered[next].id;
			// ⇧ keeps what is picked, so after a search ⇧↓ adds the top hit.
			const anchorShown = cardsView.anchorId !== null && shown.has(cardsView.anchorId);
			if (!event.shiftKey) void select(id);
			else if (anchorShown && index !== -1) void selectMany([...hidden(), ...range(id)], id);
			else {
				cardsView.anchorId = id;
				void selectMany([...current(), id], id);
			}
		} else if (event.key === 'a' && (event.metaKey || event.ctrlKey) && !inSearch) {
			event.preventDefault();
			void selectMany([...hidden(), ...ordered.map((card) => card.id)], selected?.id ?? null);
		} else if (event.key === 'Escape' && multiSelection.size && !inSearch) {
			event.preventDefault();
			void select(selected?.id ?? ordered[0].id);
		} else if (multiSelection.size && isRetireKey(event) && !inSearch) {
			event.preventDefault();
			void retireSelection();
		} else if (event.key === 'Enter' && !(event.target as HTMLElement).closest('a')) {
			// With nothing picked, Enter opens the first card, so search then Enter opens the top hit.
			event.preventDefault();
			void open((selected ?? ordered[0]).id);
		} else if (
			// Beside the list, the open card handles its own keys, Retire among them.
			!split &&
			isRetireKey(event) &&
			selected &&
			!inSearch
		) {
			event.preventDefault();
			if (selected.retired) void unretireCard(selected.id);
			else retire(selected);
		}
	}

	// Clicking away from the cards drops the selection, as in Finder. The search field,
	// filter menu and tabs keep it, so you can search for the next card to add.
	function onclick(event: MouseEvent) {
		if (!multiSelection.size || event.defaultPrevented) return;
		const target = event.target as HTMLElement;
		if (target.closest('a, button, input, header, footer, [role="menu"]')) return;
		void deselectAll();
	}

	// Beside the list, leave the open card first: shown again for a moment, it would pick itself.
	async function deselectAll() {
		if (split) await goto(resolve('/cards'), { replace: true, reset: false });
		multiSelection.clear();
		cardsView.selectedId = null;
		cardsView.anchorId = null;
	}

	// Pressing on a card and dragging picks every card between; with ⌘ it adds them.
	// With ⌘ held a drag only picks; otherwise it may carry the cards onto a tag.
	function onpointerdown(event: PointerEvent, card: Card) {
		const adding = event.metaKey || event.ctrlKey;
		const base = adding ? current() : [];
		startDragSelect(
			event,
			card.id,
			(id) => {
				cardsView.anchorId = card.id;
				void selectMany([...base, ...range(id)], id);
			},
			adding ? undefined : (move, dx, dy) => pullCards(card, move, dx, dy, (id) => select(id))
		);
	}

	function oncontextmenu(event: MouseEvent, card: Card) {
		event.preventDefault();
		if (multiSelection.has(card.id)) {
			const count = multiSelection.size;
			void showMenu(
				[
					...selectionTagItems(
						[...multiSelection],
						!!$selectedCards?.some((card) => card.tags.length)
					),
					{
						label: allRetired ? m.list_unretire_cards({ count }) : m.list_retire_cards({ count }),
						shortcut: 'CmdOrCtrl+Backspace',
						separatorBefore: true,
						onSelect: () => void retireSelection()
					}
				],
				event.clientX,
				event.clientY
			);
			return;
		}
		multiSelection.clear();
		cardsView.anchorId = card.id;
		cardsView.selectedId = card.id;
		const withForm = (form: 'extend' | 'split') => () => {
			cardsView.openForm = { id: card.id, form };
			if (split) void select(card.id);
			else void open(card.id);
		};
		void showMenu(
			cardMenuItems(card, {
				extend: withForm('extend'),
				split: withForm('split'),
				skip: () => void skipCard(card.id),
				retire: () => retire(card),
				unretire: () => void unretireCard(card.id)
			}),
			event.clientX,
			event.clientY
		);
	}
</script>

<svelte:window {onkeydown} {onclick} />

{#if $cards?.length === 0}
	<div class="empty-state">
		<p>{m.list_no_cards()}</p>
	</div>
{/if}

<ul {@attach rows.list}>
	{#if rows.before}<li class="spacer" aria-hidden="true" style:height="{rows.before}px"></li>{/if}
	{#each rows.visible as row (row.key)}
		{#if !('card' in row)}
			<li class="heading" class:first={row.kind === 'first-heading'} {@attach rows.row(row)}>
				<h2 class="muted">{row.group}</h2>
			</li>
		{:else}
			{@const card = row.card}
			{@const group = row.group}
			{@const answer = getChosenAnswer(card)?.text}
			{@const image = row.kind === 'card-image' ? thumbnailOf(card) : undefined}
			{@const prompt = toPlainText(card.prompt, { images: false })}
			{@const detail = [
				cardsView.sort !== 'due'
					? sortDetail(card, cardsView.sort)
					: group === 'Later'
						? dueLabel(card)
						: ''
			]
				.filter(Boolean)
				.join(' · ')}
			<li class="card-row" {@attach rows.row(row)} {@attach swipeAction(() => swipe(card))}>
				<a
					href={resolve('/cards/[id]', { id: card.id })}
					aria-current={card.id === cardsView.selectedId ? 'true' : undefined}
					class:selected={isSelected(card.id)}
					data-card-id={card.id}
					draggable="false"
					onclick={(event) => onclickCard(event, card)}
					onpointerdown={(event) => onpointerdown(event, card)}
					oncontextmenu={(event) => oncontextmenu(event, card)}
				>
					{#if image}<Thumbnail id={image} />{/if}
					<span class="text">
						{#if prompt || imageIds(card.prompt).length}
							<span class="line title">
								<span class="clip">{prompt || m.list_image_prompt()}</span>
								{#if !card.retired}<KeyStar id={card.id} key={card.key} />{/if}
							</span>
						{/if}
						{#if detail}<span class="muted detail">{detail}</span>{/if}
						<span class="muted line answer">
							{answer ? toPlainText(answer, { images: false }) : m.list_no_answer()}
						</span>
					</span>
				</a>
				<!-- Behind the row, at its right: Mail's capsule, its label under it. -->
				<span class="swipe-actions">
					<button type="button" class="swipe-button" data-swipe-action tabindex="-1">
						<span class="capsule" aria-hidden="true">
							<!-- SF Symbols' archivebox, drawn to match. -->
							<svg viewBox="0 0 20 18">
								<rect x="1.5" y="1.5" width="17" height="4.5" rx="1.2" />
								<path d="M3 6v8.5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V6M7.75 9.5h4.5" />
							</svg>
						</span>
						<span class="label">{card.retired ? m.list_unretire() : m.list_retire()}</span>
					</button>
				</span>
			</li>
		{/if}
	{/each}
	{#if rows.after}<li class="spacer" aria-hidden="true" style:height="{rows.after}px"></li>{/if}
</ul>

<style>
	/* Padding rather than margins, so each row's measured height is all the room it takes. */
	.heading {
		padding-top: var(--space-6);
		padding-bottom: var(--space-1);
	}

	.heading.first {
		padding-top: 0;
	}

	h2 {
		font-size: var(--text-sm);
	}

	ul {
		list-style: none;
		padding: 0;
		/* The spacers change height as rows are measured; the browser shouldn't scroll to
		   make up for it. */
		overflow-anchor: none;
	}

	/* The row's fill reaches a little past the text, so the text lines up with the page. */
	a {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		margin: 0 calc(-1 * var(--space-2));
		padding: var(--space-2);
		border-radius: var(--radius-sm);
		text-decoration: none;
		user-select: none;
		-webkit-user-select: none;
	}

	.text {
		flex: 1;
		min-width: 0;
		display: grid;
		grid-template-columns: 1fr auto;
		column-gap: var(--space-4);
		align-items: baseline;
	}

	a.selected {
		background: var(--color-surface);
	}

	/* Selected neighbours read as one block: only its outer corners are rounded. */
	li:has(> a.selected) + li > a.selected {
		border-top-left-radius: 0;
		border-top-right-radius: 0;
	}

	li:has(+ li > a.selected) > a.selected {
		border-bottom-left-radius: 0;
		border-bottom-right-radius: 0;
	}

	a:focus-visible {
		outline-offset: 0;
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

	/* Swiped left, the row slides off its action: a capsule that stretches across the
	   row once letting go would run it. */
	.card-row {
		position: relative;
	}

	.card-row:global(.swiping) {
		clip-path: inset(0 calc(-1 * var(--space-2)));
	}

	.card-row:global(.swiping) > a {
		position: relative;
		z-index: 1;
		background: var(--color-background);
	}

	.card-row:global(.swiping) > a.selected {
		background: var(--color-surface);
	}

	.swipe-actions {
		position: absolute;
		inset: 0 calc(-1 * var(--space-2)) 0 auto;
		display: none;
		justify-content: center;
		align-items: center;
		width: var(--swipe, 0px);
		overflow: hidden;
	}

	.card-row:global(.swiping) > .swipe-actions {
		display: flex;
	}

	.swipe-button {
		display: grid;
		grid-template-columns: 100%;
		justify-items: center;
		gap: 2px;
		width: 100%;
		min-width: 0;
		min-height: 0;
		padding: 0 var(--space-2);
		border: 0;
		background: none;
		box-shadow: none;
		color: var(--color-muted);
		font-size: var(--text-xs, 11px);
		cursor: default;
	}

	.swipe-button:hover,
	.swipe-button:active {
		background: none;
	}

	/* The capsule fills what the row reveals, its icon in the middle. Past the point of
	   no return the icon slides to its left edge, where the row is, and the label goes. */
	.capsule {
		position: relative;
		width: 100%;
		height: 28px;
		border-radius: 14px;
		background: color-mix(in srgb, var(--color-text) 55%, var(--color-background));
		color: var(--color-background);
		transition: background-color 0.15s ease;
	}

	.card-row:global(.armed) .capsule {
		background: var(--color-text);
	}

	.capsule svg {
		position: absolute;
		top: 50%;
		left: 50%;
		translate: -50% -50%;
		transition:
			left 0.25s cubic-bezier(0.2, 0.8, 0.2, 1),
			translate 0.25s cubic-bezier(0.2, 0.8, 0.2, 1);
	}

	.card-row:global(.armed) .capsule svg {
		left: 14px;
		translate: 0 -50%;
	}

	.label {
		white-space: nowrap;
		transition: opacity 0.15s ease;
	}

	.card-row:global(.armed) .label {
		opacity: 0;
	}

	.swipe-button:active .capsule {
		background: var(--color-text);
	}

	.capsule svg {
		width: 17px;
		height: 15px;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.5;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	/* An empty star shows only on the row you point at; a key card's stays. */
	@media (hover: hover) {
		a:not(:hover) :global(.key-star:not(.on)) {
			visibility: hidden;
		}
	}

	@media (hover: none) {
		a :global(.key-star:not(.on)) {
			display: none;
		}
	}

	.detail {
		grid-column: 2;
		justify-self: end;
		font-size: var(--text-sm);
		white-space: nowrap;
	}
</style>
