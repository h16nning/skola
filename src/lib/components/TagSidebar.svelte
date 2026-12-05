<script lang="ts">
	import { liveQuery } from 'dexie';
	import { SvelteSet } from 'svelte/reactivity';
	import { deleteTag, renameTag } from '#lib/actions.ts';
	import { cardDrag, startDrag } from '#lib/card-drag.svelte.ts';
	import { cardsView } from '#lib/cards-view.svelte.ts';
	import { upcomingExams } from '#lib/core/exams.ts';
	import type { Exam } from '#lib/core/types.ts';
	import { allExams, tagTreeOf } from '#lib/db/queries.ts';
	import { confirm } from '#lib/confirm.svelte.ts';
	import { examCountdown } from '#lib/format.ts';
	import { showMenu } from '#lib/menu.ts';
	import { isWithin, TAG_SEPARATOR, tagAncestors, tagName, type TagNode } from '#lib/tags.ts';

	// The cards' tags as a source list, as a Mac sidebar draws one: exams still ahead on top,
	// each standing in for its tag and named after the exam, then "All Cards", then the tag tree. A click picks one tag, ⌘- or ⇧-click adds or removes one, and the
	// list shows the cards within any picked tag. Arrow keys move and open and close levels.

	const data = $derived.by(() => {
		const includeRetired = cardsView.includeRetired;
		return liveQuery(() => tagTreeOf({ includeRetired }));
	});

	const exams = liveQuery(async () => upcomingExams(await allExams()));

	// Which levels are open, kept on this device. Closed is the default.
	const EXPANDED_KEY = 'skola.cards.expandedTags';
	const expanded = new SvelteSet<string>(
		(() => {
			try {
				return JSON.parse(localStorage.getItem(EXPANDED_KEY) ?? '[]') as string[];
			} catch {
				return [];
			}
		})()
	);

	$effect(() => {
		const paths = [...expanded];
		try {
			localStorage.setItem(EXPANDED_KEY, JSON.stringify(paths));
		} catch {
			// Kept for this visit only.
		}
	});

	// A picked tag inside a closed level opens it, so the selection is always in view.
	$effect(() => {
		for (const tag of cardsView.tags) {
			for (const parent of tagAncestors(tag).slice(0, -1)) expanded.add(parent);
		}
	});

	// Cards held over a closed level open it after a moment, so they can go deeper.
	$effect(() => {
		const path = cardDrag.over;
		if (!path || expanded.has(path)) return;
		if (!rows.find((row) => row.node?.path === path)?.node?.children.length) return;
		const timer = setTimeout(() => expanded.add(path), 700);
		return () => clearTimeout(timer);
	});

	// Disclosure triangles take room only once some tag has tags under it, so a flat list of
	// tags lines up with its heading, as Finder's does.
	const nested = $derived(($data?.tree ?? []).some((node) => node.children.length));

	// `heading` starts a section above the row; `exam` names the row after its exam.
	type Row = { node: TagNode | null; depth: number; heading?: string; exam?: Exam };

	function findNode(nodes: TagNode[], path: string): TagNode | undefined {
		for (const node of nodes) {
			if (node.path === path) return node;
			const found = findNode(node.children, path);
			if (found) return found;
		}
	}

	// The tree without the exams' tags, which are listed under Exams instead.
	function withoutPaths(nodes: TagNode[], paths: Set<string>): TagNode[] {
		return nodes
			.filter((node) => !paths.has(node.path))
			.map((node) => ({ ...node, children: withoutPaths(node.children, paths) }));
	}

	// The rows as shown, top to bottom; null is "All Cards".
	const rows = $derived.by(() => {
		const tree = $data?.tree ?? [];
		const list: Row[] = [];
		const walk = (nodes: TagNode[], depth: number) => {
			for (const node of nodes) {
				list.push({ node, depth });
				if (expanded.has(node.path)) walk(node.children, depth + 1);
			}
		};
		const examTags = new Set(($exams ?? []).map((exam) => exam.tag));
		for (const [i, exam] of ($exams ?? []).entries()) {
			// An exam whose tag no card has yet still gets its row, to drop cards on.
			const node = findNode(tree, exam.tag) ?? {
				path: exam.tag,
				name: exam.tag,
				count: 0,
				children: []
			};
			list.push({ node, depth: 0, exam, heading: i === 0 ? 'Exams' : undefined });
			if (expanded.has(node.path)) walk(withoutPaths(node.children, examTags), 1);
		}
		list.push({ node: null, depth: 0 });
		const rest = withoutPaths(tree, examTags);
		const start = list.length;
		walk(rest, 0);
		if (list[start]) list[start].heading = 'Tags';
		return list;
	});

	// The row that has keyboard focus; arrows move it and select as they go.
	let focused = $state<string | null>(null);
	let tree = $state<HTMLElement>();

	const isSelected = (path: string | null) =>
		path === null ? cardsView.tags.length === 0 : cardsView.tags.includes(path);

	function select(path: string | null, { toggle = false } = {}) {
		focused = path;
		if (path === null) {
			cardsView.tags = [];
		} else if (toggle) {
			cardsView.tags = cardsView.tags.includes(path)
				? cardsView.tags.filter((tag) => tag !== path)
				: [...cardsView.tags, path];
		} else {
			cardsView.tags = [path];
		}
	}

	function onclick(event: MouseEvent, path: string | null) {
		select(path, { toggle: path !== null && (event.metaKey || event.ctrlKey || event.shiftKey) });
	}

	function toggleOpen(path: string) {
		if (expanded.has(path)) expanded.delete(path);
		else expanded.add(path);
	}

	function focusRow(path: string | null) {
		focused = path;
		const id = rowId(path);
		queueMicrotask(() => tree?.querySelector<HTMLElement>(`#${CSS.escape(id)}`)?.focus());
	}

	// A tag's own right-click menu. It takes the click before the open card's menu can,
	// and "All Cards" gets none.
	function oncontextmenu(event: MouseEvent, node: TagNode | null) {
		event.preventDefault();
		if (node === null) return;
		const path = node.path;
		if (!isSelected(path)) select(path);
		void showMenu(
			[
				{ label: 'Rename Tag', onSelect: () => (renaming = path) },
				{ label: 'Delete Tag', separatorBefore: true, onSelect: () => void remove(node) }
			],
			event.clientX,
			event.clientY
		);
	}

	// The tag being renamed in place, as Finder renames a sidebar item: only the last part
	// of a nested tag is edited, so it stays where it is.
	let renaming = $state<string | null>(null);

	function focusField(field: HTMLInputElement) {
		field.focus();
		field.select();
	}

	async function commitRename(path: string, name: string) {
		if (renaming !== path) return;
		renaming = null;
		const parent = tagAncestors(path).at(-2);
		const to = await renameTag(path, parent ? parent + TAG_SEPARATOR + name : name);
		if (to) followRename(path, to);
	}

	// Keeps the picked and open tags on a tag that was renamed or moved.
	function followRename(path: string, to: string) {
		const move = (tag: string) => (isWithin(tag, path) ? to + tag.slice(path.length) : tag);
		cardsView.tags = [...new Set(cardsView.tags.map(move))];
		for (const open of [...expanded].filter((tag) => isWithin(tag, path))) {
			expanded.delete(open);
			expanded.add(move(open));
		}
		focusRow(to);
	}

	function onrenamekeydown(event: KeyboardEvent, path: string) {
		event.stopPropagation();
		if (event.key === 'Enter') void commitRename(path, (event.target as HTMLInputElement).value);
		else if (event.key === 'Escape') {
			renaming = null;
			focusRow(path);
		}
	}

	// A tag dragged onto another nests under it; onto "All Cards" it goes back to the top
	// level. Not onto itself, a tag under it, or the tag it already sits under.
	function onpointerdown(event: PointerEvent, row: string | null, label: string) {
		if (row === null || renaming === row) return;
		const path = row;
		if (event.button !== 0 || event.pointerType === 'touch') return;
		if ((event.target as HTMLElement).closest('button, input')) return;
		const parent = tagAncestors(path).at(-2) ?? '';
		const startX = event.clientX;
		const startY = event.clientY;

		function onmove(move: PointerEvent) {
			if (Math.hypot(move.clientX - startX, move.clientY - startY) < 4) return;
			stop();
			startDrag(label, move, {
				accepts: (target) => target !== parent && (target === '' || !isWithin(target, path)),
				drop: async (target) => {
					const name = tagName(path);
					const to = await renameTag(path, target ? target + TAG_SEPARATOR + name : name);
					if (!to) return;
					if (target) expanded.add(target);
					followRename(path, to);
				}
			});
		}

		function stop() {
			window.removeEventListener('pointermove', onmove);
			window.removeEventListener('pointerup', stop);
		}

		window.addEventListener('pointermove', onmove);
		window.addEventListener('pointerup', stop);
	}

	async function remove(node: TagNode) {
		const path = node.path;
		const cards = node.count === 1 ? '1 card' : `${node.count} cards`;
		const stay = node.count === 1 ? 'The card itself stays.' : 'The cards themselves stay.';
		const sure = await confirm({
			title: `Delete the tag “${path}”?`,
			message: node.children.length
				? `It and the tags under it come off ${cards}. ${stay}`
				: `It comes off ${cards}. ${stay}`,
			action: 'Delete'
		});
		if (!sure) return;
		await deleteTag(path);
		cardsView.tags = cardsView.tags.filter((tag) => !isWithin(tag, path));
		for (const open of [...expanded]) if (isWithin(open, path)) expanded.delete(open);
	}

	const rowId = (path: string | null) => (path === null ? 'tag-all' : `tag-${path}`);

	function onkeydown(event: KeyboardEvent) {
		const index = rows.findIndex((row) => (row.node?.path ?? null) === focused);
		const row = rows[index];
		if (!row) return;
		const node = row.node;
		const toggle = event.metaKey || event.shiftKey;

		const move = (to: number) => {
			const next = rows[Math.max(0, Math.min(rows.length - 1, to))];
			const path = next.node?.path ?? null;
			if (toggle) focusRow(path);
			else {
				select(path);
				focusRow(path);
			}
		};

		switch (event.key) {
			case 'ArrowDown':
				move(index + 1);
				break;
			case 'ArrowUp':
				move(index - 1);
				break;
			case 'Home':
				move(0);
				break;
			case 'End':
				move(rows.length - 1);
				break;
			case 'ArrowRight':
				if (!node?.children.length) return;
				if (!expanded.has(node.path)) expanded.add(node.path);
				else move(index + 1);
				break;
			case 'ArrowLeft':
				if (!node) return;
				if (expanded.has(node.path) && node.children.length) expanded.delete(node.path);
				else {
					const parent = tagAncestors(node.path).at(-2);
					if (parent) move(rows.findIndex((r) => r.node?.path === parent));
				}
				break;
			case ' ':
				select(node?.path ?? null, { toggle: node !== null });
				break;
			default:
				return;
		}
		event.preventDefault();
	}
</script>

<nav class="sidebar" aria-label="Tags" data-tauri-drag-region>
	<ul
		class="tree"
		role="tree"
		aria-multiselectable="true"
		aria-label="Tags"
		bind:this={tree}
		{onkeydown}
	>
		{#each rows as { node, depth, heading, exam } (node?.path ?? '')}
			{@const path = node?.path ?? null}
			{#if heading}
				<li class="heading" role="presentation">{heading}</li>
			{/if}
			<!-- svelte-ignore a11y_click_events_have_key_events -->
			<li
				id={rowId(path)}
				role="treeitem"
				aria-selected={isSelected(path)}
				aria-expanded={node?.children.length ? expanded.has(node.path) : undefined}
				aria-level={depth + 1}
				tabindex={(focused ?? null) === path ? 0 : -1}
				class="row"
				class:selected={isSelected(path)}
				class:drop-target={cardDrag.over === (path ?? '')}
				data-tag-drop={path ?? ''}
				style:--depth={depth}
				onclick={(event) => onclick(event, path)}
				onpointerdown={(event) => onpointerdown(event, path, exam?.name ?? node?.name ?? '')}
				oncontextmenu={(event) => oncontextmenu(event, node)}
				onfocus={() => (focused = path)}
			>
				{#if node?.children.length}
					<button
						type="button"
						class="disclosure"
						class:open={expanded.has(node.path)}
						tabindex="-1"
						aria-label={expanded.has(node.path) ? `Collapse ${node.name}` : `Expand ${node.name}`}
						onclick={(event) => {
							event.stopPropagation();
							toggleOpen(node.path);
						}}
					></button>
				{:else if nested}
					<span class="disclosure-space"></span>
				{/if}
				{#if node && renaming === node.path}
					<input
						class="rename"
						value={node.name}
						aria-label="Tag name"
						spellcheck="false"
						autocomplete="off"
						{@attach focusField}
						onclick={(event) => event.stopPropagation()}
						onkeydown={(event) => onrenamekeydown(event, node.path)}
						onblur={(event) => void commitRename(node.path, event.currentTarget.value)}
					/>
				{:else}
					<span
						class="name"
						title={exam ? `${exam.tag}, ${examCountdown(exam)}` : (path ?? undefined)}
					>
						{exam ? exam.name : node ? node.name : 'All Cards'}
					</span>
				{/if}
				<span class="count">{node ? node.count : ($data?.total ?? '')}</span>
			</li>
		{/each}
	</ul>
	{#if $data && !$data.tree.length}
		<p class="hint">Tags with a slash nest, like biologie/zellbiologie.</p>
	{/if}
</nav>

<style>
	/* Measured against Finder's sidebar on macOS: 13pt text in 28pt rows, inset 10pt from
	   the edges, with 11pt semibold section headings. In ems so a browser's larger text
	   scales it; the Mac app's 13px root makes the numbers exact. */
	.sidebar {
		height: 100%;
		overflow-y: auto;
		overscroll-behavior: none;
		padding: 0 10px var(--space-6);
		font-size: var(--text-sm);
		line-height: 1.25;
		user-select: none;
		-webkit-user-select: none;
		cursor: default;
	}

	:global(:root[data-platform='desktop']) .sidebar {
		font-size: 13px;
	}

	.tree {
		list-style: none;
		padding: 0;
	}

	.tree:focus-visible {
		outline: none;
	}

	.heading {
		display: flex;
		align-items: end;
		height: 2.3em;
		padding: 0 0.71em 0.35em;
		font-size: 0.846em;
		font-weight: var(--weight-semibold);
		color: color-mix(in srgb, var(--color-text) 50%, transparent);
	}

	/* A source list's row: rounded, inset from the edges, indented by its level. */
	.row {
		display: flex;
		align-items: center;
		gap: 0.3em;
		height: 2.154em;
		padding: 0 0.6em 0 calc(0.6em + var(--depth) * 1.1em);
		border-radius: 8px;
		color: var(--color-text);
	}

	.row:focus-visible {
		outline: none;
	}

	/* Skola's own neutral for the selection, not the system accent. */
	.row.selected {
		background: color-mix(in srgb, var(--color-text) 10%, transparent);
	}

	.tree:focus-within .row.selected {
		background: color-mix(in srgb, var(--color-text) 15%, transparent);
	}

	/* Like macOS source lists: the selected item is set a step heavier. */
	.row.selected .name {
		font-weight: var(--weight-medium);
	}

	/* Cards dragged over a tag: the row that would take them. */
	.row.drop-target {
		background: color-mix(in srgb, var(--color-text) 20%, transparent);
		box-shadow: inset 0 0 0 1.5px color-mix(in srgb, var(--color-text) 35%, transparent);
	}

	.name {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	/* Renaming in place: a field the size of the name it replaces. */
	.rename {
		flex: 1;
		min-width: 0;
		height: 1.6em;
		margin: 0 -0.25em;
		padding: 0 0.25em;
		font: inherit;
		color: var(--color-text);
		/* One ring, drawn here: no WebKit bezel under it and no system focus ring over it. */
		appearance: none;
		border: none;
		outline: none;
		background: var(--color-background);
		box-shadow: 0 0 0 1.5px color-mix(in srgb, var(--color-text) 35%, transparent);
		border-radius: 4px;
		user-select: text;
		-webkit-user-select: text;
	}

	.count {
		color: color-mix(in srgb, var(--color-text) 50%, transparent);
		font-variant-numeric: tabular-nums;
	}

	/* The disclosure triangle, drawn as a small chevron that turns down when open. */
	.disclosure,
	.disclosure-space {
		flex: none;
		width: 1em;
		height: 1em;
		margin-left: -0.15em;
	}

	.disclosure {
		position: relative;
		padding: 0;
		border: 0;
		background: none;
		color: color-mix(in srgb, var(--color-text) 50%, transparent);
		cursor: default;
		box-shadow: none;
		min-width: 0;
		min-height: 0;
	}

	.disclosure::before {
		content: '';
		position: absolute;
		top: 50%;
		left: 50%;
		width: 0.38em;
		height: 0.38em;
		border-right: 1.5px solid currentColor;
		border-bottom: 1.5px solid currentColor;
		transform: translate(-65%, -50%) rotate(-45deg);
		transition: transform 0.12s ease-out;
	}

	.disclosure.open::before {
		transform: translate(-50%, -70%) rotate(45deg);
	}

	.disclosure:hover {
		color: var(--color-text);
	}

	.hint {
		margin: 0.6em 0.6em 0;
		color: color-mix(in srgb, var(--color-text) 50%, transparent);
		font-size: 0.846em;
	}
</style>
