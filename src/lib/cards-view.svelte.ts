import { MediaQuery, SvelteSet } from 'svelte/reactivity';
import { CARD_SORTS, type CardSort } from './format';

// The list's order is kept between visits, on this device only.
const SORT_KEY = 'skola.cards.sort';

function savedSort(): { sort: CardSort; reverse: boolean } {
	try {
		const saved = JSON.parse(localStorage.getItem(SORT_KEY) ?? 'null') as {
			sort?: string;
			reverse?: boolean;
		} | null;
		if (saved?.sort && saved.sort in CARD_SORTS) {
			return { sort: saved.sort as CardSort, reverse: !!saved.reverse };
		}
	} catch {
		// No storage, or something unreadable in it: start from the default order.
	}
	return { sort: 'due', reverse: false };
}

export function setSort(sort: CardSort, reverse = false) {
	cardsView.sort = sort;
	cardsView.reverse = reverse;
	try {
		localStorage.setItem(SORT_KEY, JSON.stringify({ sort, reverse }));
	} catch {
		// Kept for this visit only.
	}
}

export type TagMode = 'add' | 'remove';

// List or table: how /cards shows the cards on a screen wide enough for a table.
export type CardsLayout = 'list' | 'table';
const LAYOUT_KEY = 'skola.cards.layout';

function savedLayout(): CardsLayout {
	try {
		return localStorage.getItem(LAYOUT_KEY) === 'table' ? 'table' : 'list';
	} catch {
		return 'list';
	}
}

export function setLayout(layout: CardsLayout) {
	cardsView.layout = layout;
	try {
		localStorage.setItem(LAYOUT_KEY, layout);
	} catch {
		// Kept for this visit only.
	}
}

// Shared by the card list and table, and kept while a card is open, so going back
// finds the same filter and selection.
export const cardsView = $state({
	query: '',
	// The sidebar's selected tags; a card shows if it is within any of them. Empty shows all.
	tags: [] as string[],
	includeRetired: false,
	...savedSort(),
	layout: savedLayout(),
	selectedId: null as string | null,
	// The card last picked on its own. A search clears selectedId, so Enter opens the top
	// hit, but ⌘- and ⇧-click still add to this card, and ⇧-click ranges from it.
	anchorId: null as string | null,
	// Set by the list's right-click menu; the open card shows that form, then clears it.
	openForm: null as { id: string; form: 'extend' | 'split' } | null,
	// The cards the Add or Remove Tags dialog is open for; null while it is closed.
	tagging: null as { ids: string[]; mode: TagMode } | null
});

// Wide enough for the list and an open card side by side.
export const wideScreen = new MediaQuery('min-width: 900px');

// The ids in the order the list shows them, so an open card can step to the next one.
export const cardOrder = { ids: [] as string[] };

// The cards picked with ⌘-click, ⇧-click, ⇧-arrows or ⌘A. Empty while only one card
// is picked, which is then just `cardsView.selectedId`. It outlasts searches and filters,
// so you can search for one card, pick it, then search for the next.
export const multiSelection = new SvelteSet<string>();

// Whether the cards show the tag sidebar, on a screen wide enough for it. Kept on this device.
const SIDEBAR_KEY = 'skola.cards.sidebar';
const SIDEBAR_WIDTH_KEY = 'skola.cards.sidebarWidth';
export const SIDEBAR_WIDTH = { min: 180, max: 400, default: 220 };

export const sidebar = $state({
	// Dragged with the sidebar's edge; null is the default width.
	width: (() => {
		try {
			return Number(localStorage.getItem(SIDEBAR_WIDTH_KEY)) || null;
		} catch {
			return null;
		}
	})(),
	open: (() => {
		try {
			return localStorage.getItem(SIDEBAR_KEY) !== 'hidden';
		} catch {
			return true;
		}
	})()
});

export function setSidebarWidth(width: number | null) {
	sidebar.width =
		width === null
			? null
			: Math.round(Math.max(SIDEBAR_WIDTH.min, Math.min(SIDEBAR_WIDTH.max, width)));
	try {
		if (sidebar.width === null) localStorage.removeItem(SIDEBAR_WIDTH_KEY);
		else localStorage.setItem(SIDEBAR_WIDTH_KEY, String(sidebar.width));
	} catch {
		// Kept for this visit only.
	}
}

export function toggleSidebar(open = !sidebar.open) {
	sidebar.open = open;
	try {
		localStorage.setItem(SIDEBAR_KEY, open ? 'shown' : 'hidden');
	} catch {
		// Kept for this visit only.
	}
}

export const TABLE_COLUMNS = [
	'prompt',
	'answer',
	'due',
	'difficulty',
	'stability',
	'recall',
	'reviews',
	'lapses'
] as const;
export type TableColumn = (typeof TABLE_COLUMNS)[number];
const COLUMNS_KEY = 'skola.cards.columns';

const isColumn = (key: unknown): key is TableColumn => TABLE_COLUMNS.includes(key as TableColumn);

function savedColumns(): { order: TableColumn[]; hidden: TableColumn[] } {
	try {
		const saved = JSON.parse(localStorage.getItem(COLUMNS_KEY) ?? 'null') as {
			order?: unknown[];
			hidden?: unknown[];
		} | null;
		const order = (saved?.order ?? []).filter(isColumn);
		return {
			// A column added since is put at the end.
			order: [...new Set([...order, ...TABLE_COLUMNS])],
			hidden: (saved?.hidden ?? []).filter(isColumn).filter((key) => key !== 'prompt')
		};
	} catch {
		return { order: [...TABLE_COLUMNS], hidden: [] };
	}
}

export const tableColumns = $state(savedColumns());

export function saveColumns() {
	try {
		localStorage.setItem(COLUMNS_KEY, JSON.stringify(tableColumns));
	} catch {
		// Kept for this visit only.
	}
}

export function toggleColumn(key: TableColumn) {
	if (key === 'prompt') return;
	const hidden = tableColumns.hidden.includes(key);
	tableColumns.hidden = hidden
		? tableColumns.hidden.filter((other) => other !== key)
		: [...tableColumns.hidden, key];
	saveColumns();
}

export function moveColumn(key: TableColumn, target: TableColumn) {
	const order = tableColumns.order.filter((other) => other !== key);
	const at = order.indexOf(target);
	const after = tableColumns.order.indexOf(key) < tableColumns.order.indexOf(target);
	order.splice(after ? at + 1 : at, 0, key);
	tableColumns.order = order;
}
