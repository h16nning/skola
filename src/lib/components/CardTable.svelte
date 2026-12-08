<script lang="ts">
	import { tick } from 'svelte';
	import { liveQuery } from 'dexie';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { retireCard, retireCards, skipCard, unretireCard, unretireCards } from '#lib/actions.ts';
	import { cardMenuItems, selectionTagItems } from '#lib/card-menu.svelte.ts';
	import {
		cardOrder,
		cardsView,
		moveColumn,
		multiSelection,
		saveColumns,
		setSort,
		TABLE_COLUMNS,
		tableColumns,
		toggleColumn,
		type TableColumn
	} from '#lib/cards-view.svelte.ts';
	import { getChosenAnswer } from '#lib/core/project.ts';
	import { retrievability } from '#lib/core/scheduler.ts';
	import type { Card } from '#lib/core/types.ts';
	import { getCards, searchCards } from '#lib/db/queries.ts';
	import {
		arrangeCards,
		dueShortLabel,
		formatInterval,
		formatPercent,
		type CardSort
	} from '#lib/format.ts';
	import { startDragSelect } from '#lib/drag-select.ts';
	import { pullCards } from '#lib/card-drag.svelte.ts';
	import { isRetireKey, isTyping } from '#lib/keys.ts';
	import { toPlainText } from '#lib/markdown.ts';
	import KeyStar from '#lib/components/KeyStar.svelte';
	import { showMenu } from '#lib/menu.ts';
	import { VirtualRows } from '#lib/virtual.svelte.ts';
	import { m } from '#lib/paraglide/messages.js';

	// A compact, Anki-style table of the cards: one line each, with their FSRS numbers in
	// columns. It shares the filter, order and selection with the list, so switching keeps them.
	// Beside an open card, picking a row shows that card in the pane next to the table.
	let { split = false }: { split?: boolean } = $props();

	const cards = $derived.by(() => {
		const { query, includeRetired } = cardsView;
		const tags = [...cardsView.tags];
		return liveQuery(() => searchCards(query, { tags, includeRetired }));
	});

	// Recall changes by the minute; it is read when the cards change or the order does.
	const now = $derived.by(() => {
		void $cards;
		void cardsView.sort;
		return Date.now();
	});
	const ordered = $derived(
		arrangeCards($cards ?? [], cardsView.sort, cardsView.reverse, now).flatMap(([, list]) => list)
	);
	const shown = $derived(new Set(ordered.map((card) => card.id)));

	$effect(() => {
		cardOrder.ids = ordered.map((card) => card.id);
	});

	// Only the rows near the view are drawn; every row is one line, so one kind.
	const rows = new VirtualRows(() => ordered.map((card) => ({ key: card.id, kind: 'row', card })));

	// `key` names the column's class, which a narrow pane uses to drop the less needed ones.
	type Column = { label: string; sort?: CardSort; title?: string };
	const columnInfo: Record<TableColumn, Column> = {
		prompt: { label: m.table_col_prompt(), sort: 'prompt' },
		answer: { label: m.table_col_answer() },
		due: { label: m.table_col_due(), sort: 'due' },
		difficulty: {
			label: m.table_col_difficulty(),
			sort: 'difficulty',
			title: m.table_difficulty_hint()
		},
		stability: {
			label: m.table_col_stability(),
			sort: 'stability',
			title: m.table_stability_hint()
		},
		recall: { label: m.table_col_recall(), sort: 'retrievability', title: m.table_recall_hint() },
		reviews: { label: m.table_col_reviews(), sort: 'reps' },
		lapses: { label: m.table_col_lapses(), sort: 'lapses' }
	};
	const columns = $derived(
		tableColumns.order
			.filter((key) => !tableColumns.hidden.includes(key))
			.map((key) => ({ key, ...columnInfo[key] }))
	);

	function onheadermenu(event: MouseEvent) {
		event.preventDefault();
		void showMenu(
			TABLE_COLUMNS.map((key) => ({
				label: columnInfo[key].label,
				checked: !tableColumns.hidden.includes(key),
				disabled: key === 'prompt',
				onSelect: () => toggleColumn(key)
			})),
			event.clientX,
			event.clientY
		);
	}

	// Swapping only past a neighbour's middle keeps a narrow column from flipping back
	// and forth with a wide one. The click after a drag must not sort.
	let draggedColumn = $state<TableColumn | null>(null);

	function onheaderdown(event: PointerEvent, key: TableColumn) {
		if (event.button !== 0) return;
		const row = (event.currentTarget as HTMLElement).parentElement!;
		const startX = event.clientX;

		const onmove = (move: PointerEvent) => {
			if (!draggedColumn && Math.abs(move.clientX - startX) < 4) return;
			draggedColumn = key;
			const cells = [...row.querySelectorAll<HTMLElement>('th[data-column]')];
			const from = cells.findIndex((cell) => cell.dataset.column === key);
			for (const [index, cell] of cells.entries()) {
				const rect = cell.getBoundingClientRect();
				if (!rect.width || move.clientX < rect.left || move.clientX >= rect.right) continue;
				const middle = rect.left + rect.width / 2;
				if ((index > from && move.clientX > middle) || (index < from && move.clientX < middle))
					moveColumn(key, cell.dataset.column as TableColumn);
			}
		};
		const onup = () => {
			window.removeEventListener('pointermove', onmove);
			window.removeEventListener('pointerup', onup);
			window.removeEventListener('pointercancel', onup);
			if (!draggedColumn) return;
			draggedColumn = null;
			saveColumns();
			const swallow = (click: MouseEvent) => click.stopPropagation();
			window.addEventListener('click', swallow, { capture: true, once: true });
			setTimeout(() => window.removeEventListener('click', swallow, { capture: true }));
		};
		window.addEventListener('pointermove', onmove);
		window.addEventListener('pointerup', onup);
		window.addEventListener('pointercancel', onup);
	}

	// A header sorts by its column; clicked again, it turns the order round.
	function sortBy(sort: CardSort) {
		setSort(sort, cardsView.sort === sort && !cardsView.reverse);
	}

	const isSelected = (id: string) =>
		multiSelection.size ? multiSelection.has(id) : id === cardsView.selectedId;

	const selectedCards = $derived.by(() => {
		const ids = [...multiSelection];
		return liveQuery(() => getCards(ids));
	});
	const allRetired = $derived(
		!!$selectedCards?.length && $selectedCards.every((card) => card.retired)
	);

	const open = (id: string) => goto(resolve('/cards/[id]', { id }));

	async function reveal() {
		await tick();
		const id = cardsView.selectedId;
		if (id) await rows.reveal(id, () => document.querySelector('tr[aria-current="true"]'));
	}

	async function select(id: string, { keepAnchor = false, push = false } = {}) {
		multiSelection.clear();
		if (!keepAnchor) cardsView.anchorId = id;
		cardsView.selectedId = id;
		// Keep focus where it is, so the arrow keys and the search field keep working.
		if (split) void goto(resolve('/cards/[id]', { id }), { replace: !push, reset: false });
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

	const anchorShown = () => cardsView.anchorId !== null && shown.has(cardsView.anchorId);

	// A click picks the row, ⌘-click adds or removes it, ⇧-click picks a range.
	// Beside an open card it shows there; on its own a double-click opens it.
	function onclickRow(event: MouseEvent, card: Card) {
		if (event.metaKey || event.ctrlKey) toggle(card.id);
		else if (event.shiftKey && anchorShown())
			void selectMany([...hidden(), ...range(card.id)], card.id);
		else if (event.shiftKey) toggle(card.id);
		else void select(card.id, { push: true });
	}

	function nextAfter(ids: string[]) {
		const last = ordered.findLastIndex((card) => ids.includes(card.id));
		const rest = ordered.filter((card) => !ids.includes(card.id));
		return (
			ordered.slice(last + 1).find((card) => !ids.includes(card.id)) ??
			rest.findLast((card) => ordered.indexOf(card) < last) ??
			rest[0]
		);
	}

	async function leave() {
		if (split) await goto(resolve('/cards'), { replace: true, reset: false });
		multiSelection.clear();
		cardsView.selectedId = null;
		cardsView.anchorId = null;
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
		const next = nextAfter(ids);
		if (next) void select(next.id);
		else void leave();
	}

	function retire(card: Card) {
		const next = nextAfter([card.id]);
		void retireCard(card.id);
		if (cardsView.includeRetired) return;
		if (next) void select(next.id);
		else void leave();
	}

	function onkeydown(event: KeyboardEvent) {
		const inSearch = (event.target as HTMLElement).matches('input[type="search"]');
		if (event.defaultPrevented || (isTyping(event) && !inSearch) || event.altKey || !ordered.length)
			return;
		const index = ordered.findIndex((card) => card.id === cardsView.selectedId);
		const selected = ordered[index];
		const mod = event.metaKey || event.ctrlKey;

		if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
			event.preventDefault();
			const step = event.key === 'ArrowDown' ? 1 : -1;
			const last = ordered.length - 1;
			let next = index === -1 ? 0 : Math.min(last, Math.max(0, index + step));
			// ⌘ goes to either end, as in the Finder.
			if (event.metaKey || event.ctrlKey) next = step > 0 ? last : 0;
			const id = ordered[next].id;
			if (!event.shiftKey) void select(id);
			else if (anchorShown() && index !== -1) void selectMany([...hidden(), ...range(id)], id);
			else {
				cardsView.anchorId = id;
				void selectMany([...current(), id], id);
			}
		} else if (event.key === 'a' && mod && !inSearch) {
			event.preventDefault();
			void selectMany([...hidden(), ...ordered.map((card) => card.id)], selected?.id ?? null);
		} else if (event.key === 'Escape' && multiSelection.size && !inSearch) {
			event.preventDefault();
			void select((selected ?? ordered[0]).id);
		} else if (multiSelection.size && isRetireKey(event) && !inSearch) {
			event.preventDefault();
			void retireSelection();
		} else if (event.key === 'Enter' && !(event.target as HTMLElement).closest('a, button')) {
			// With nothing picked, Enter opens the first card, so search then Enter opens the top hit.
			event.preventDefault();
			void open((selected ?? ordered[0]).id);
		} else if (!split && isRetireKey(event) && selected && !inSearch) {
			// Beside the table, the open card handles its own keys, Retire among them.
			event.preventDefault();
			if (selected.retired) void unretireCard(selected.id);
			else retire(selected);
		}
	}

	// Clicking away from the rows drops the selection. The search field, filter menu and
	// tabs keep it, so you can search for the next card to add.
	function onclick(event: MouseEvent) {
		if (!multiSelection.size || event.defaultPrevented) return;
		const target = event.target as HTMLElement;
		if (target.closest('tr, a, button, input, header, footer, [role="menu"]')) return;
		void leave();
	}

	// Pressing on a card and dragging picks every card between; with ⌘ it adds them.
	// Without ⌘, a drag may instead carry the cards onto a tag (see pullCards).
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
			void showMenu(
				[
					...selectionTagItems(
						[...multiSelection],
						!!$selectedCards?.some((card) => card.tags.length)
					),
					{
						label: allRetired
							? m.table_unretire_count({ count: multiSelection.size })
							: m.table_retire_count({ count: multiSelection.size }),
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

	const due = (card: Card) => dueShortLabel(card, now);
	const fresh = (card: Card) => card.lastReviewedAt === null;
</script>

<svelte:window {onkeydown} {onclick} />

{#if $cards?.length === 0}
	<div class="empty-state">
		<p>{m.table_empty()}</p>
	</div>
{:else}
	<div class="card-table">
		<table>
			<thead>
				<tr oncontextmenu={onheadermenu}>
					<th class="edge"></th>
					{#each columns as column (column.key)}
						{@const active = column.sort === cardsView.sort}
						<th
							class={column.key}
							class:dragged={draggedColumn === column.key}
							data-column={column.key}
							onpointerdown={(event) => onheaderdown(event, column.key)}
							aria-sort={active ? (cardsView.reverse ? 'descending' : 'ascending') : undefined}
							title={column.title}
						>
							{#if column.sort}
								{@const sort = column.sort}
								<button type="button" class:active onclick={() => sortBy(sort)}>
									{column.label}{#if active}<span aria-hidden="true">
											{cardsView.reverse ? '↑' : '↓'}
										</span>{/if}
								</button>
							{:else}
								<span>{column.label}</span>
							{/if}
						</th>
					{/each}
					<th class="edge"></th>
				</tr>
			</thead>
			<tbody {@attach rows.list}>
				{#if rows.before}
					<tr class="spacer" aria-hidden="true">
						<!-- A cell per column, not one spanning them all, so the columns a narrow pane
						     hides hide here too and the rest keep their width. -->
						<td class="edge" style:height="{rows.before}px"></td>
						{#each columns as column (column.key)}
							<td class={column.key}></td>
						{/each}
						<td class="edge"></td>
					</tr>
				{/if}
				{#each rows.visible as row (row.key)}
					{@const card = row.card}
					{@const answer = getChosenAnswer(card)?.text}
					{@const recall = retrievability(card, now)}
					<tr
						{@attach rows.row(row)}
						class:selected={isSelected(card.id)}
						class:muted={card.retired}
						aria-current={card.id === cardsView.selectedId ? 'true' : undefined}
						data-card-id={card.id}
						onclick={(event) => onclickRow(event, card)}
						onpointerdown={(event) => onpointerdown(event, card)}
						ondblclick={() => !split && open(card.id)}
						oncontextmenu={(event) => oncontextmenu(event, card)}
					>
						<td class="edge"></td>
						{#each columns as { key } (key)}
							<td class={key} class:muted={key === 'answer'} class:dragged={draggedColumn === key}>
								{#if key === 'prompt'}
									<!-- A long prompt is cut short, never the star after it. -->
									<div class="prompt-cell">
										<a
											href={resolve('/cards/[id]', { id: card.id })}
											tabindex="-1"
											draggable="false"
											onclick={(event) => event.preventDefault()}
										>
											{toPlainText(card.prompt, { images: false }) || m.lib_image()}
										</a>
										{#if !card.retired}<KeyStar id={card.id} key={card.key} />{/if}
									</div>
								{:else if key === 'answer'}
									{answer ? toPlainText(answer, { images: false }) : ''}
								{:else if key === 'due'}
									{due(card)}
								{:else if key === 'difficulty'}
									{fresh(card) ? '' : card.difficulty.toFixed(1)}
								{:else if key === 'stability'}
									{fresh(card) ? '' : formatInterval(Math.max(1, Math.round(card.stability)))}
								{:else if key === 'recall'}
									{recall === null ? '' : formatPercent(recall)}
								{:else if key === 'reviews'}
									{card.reps || ''}
								{:else}
									{card.lapses || ''}
								{/if}
							</td>
						{/each}
						<td class="edge"></td>
					</tr>
				{/each}
				{#if rows.after}
					<tr class="spacer" aria-hidden="true">
						<!-- A cell per column, not one spanning them all, so the columns a narrow pane
						     hides hide here too and the rest keep their width. -->
						<td class="edge" style:height="{rows.after}px"></td>
						{#each columns as column (column.key)}
							<td class={column.key}></td>
						{/each}
						<td class="edge"></td>
					</tr>
				{/if}
			</tbody>
		</table>
	</div>
{/if}

<style>
	/* A narrower pane drops the answer first, then the less needed numbers. */
	/* Pulled up over the pane's top padding (--pane-top, where a pane sets its own), so the headings sit right under the title
	   bar and no rows show above them once they scroll. */
	.card-table {
		container-type: inline-size;
		margin-top: calc(-1 * var(--pane-top, var(--space-6)));
	}

	table {
		width: 100%;
		table-layout: fixed;
		border-collapse: collapse;
		font-size: var(--text-sm);
		user-select: none;
		-webkit-user-select: none;
	}

	/* The prompt takes what is left, and the columns go before it gets cramped. */
	th.answer {
		width: 25%;
	}

	th:not(.prompt, .answer, .edge) {
		width: 5.75rem;
	}

	@container (max-width: 68rem) {
		.answer {
			display: none;
		}
	}

	@container (max-width: 42rem) {
		.stability,
		.reviews,
		.lapses {
			display: none;
		}
	}

	@container (max-width: 28rem) {
		.difficulty {
			display: none;
		}
	}

	th,
	td {
		padding: var(--space-1) var(--space-2);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		text-align: left;
	}

	:is(th, td):not(.prompt, .answer) {
		text-align: right;
		font-variant-numeric: tabular-nums;
	}

	/* The headings stay at the top while the rows scroll under them. */
	/* Sticky offsets count from inside the pane's padding, hence the same pull upwards.
	   The line under the headings is a shadow: a collapsed border stays with the table
	   instead of travelling with them. */
	thead th {
		position: sticky;
		top: calc(-1 * var(--pane-top, var(--space-6)));
		z-index: 1;
		padding: 0;
		background: var(--color-background);
		box-shadow: inset 0 -1px 0 var(--color-surface);
		font-weight: normal;
		color: var(--color-muted);
	}

	/* The label, or the button that sorts by it, fills the whole cell, so the hover does too. */
	th > :is(button, span) {
		all: unset;
		display: block;
		box-sizing: border-box;
		width: 100%;
		padding: var(--space-2);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	th button {
		cursor: default;
	}

	th button:hover {
		background: var(--color-surface);
	}

	th button.active {
		color: var(--color-text);
	}

	th button span {
		margin-left: 0.2em;
	}

	th button:focus-visible {
		outline: 2px solid var(--color-text);
		outline-offset: 2px;
	}

	tbody tr + tr td {
		border-top: 1px solid color-mix(in srgb, var(--color-surface) 50%, transparent);
	}

	tr.selected td {
		background: var(--color-surface);
	}

	/* Stand-ins for the rows not drawn: exactly their height, with no line of their own. */
	tbody tr.spacer td {
		padding: 0;
		border: 0;
	}

	tbody {
		overflow-anchor: none;
	}

	.prompt-cell {
		display: flex;
		align-items: baseline;
		gap: var(--space-1);
	}

	.prompt-cell a {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	@media (hover: hover) {
		tr:not(:hover) :global(.key-star:not(.on)) {
			visibility: hidden;
		}
	}

	@media (hover: none) {
		tr :global(.key-star:not(.on)) {
			display: none;
		}
	}

	td a {
		color: inherit;
		text-decoration: none;
	}

	tr.muted td {
		color: var(--color-muted);
	}

	/* Inset from the pane's edges, whichever columns come first and last. */
	th.edge {
		width: var(--space-2);
	}

	:is(th, td).edge {
		padding: 0;
	}

	th.dragged,
	td.dragged {
		background: color-mix(in srgb, var(--color-surface) 60%, transparent);
	}

	thead th.dragged {
		background: var(--color-surface);
	}
</style>
