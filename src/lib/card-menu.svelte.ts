import { m } from '#lib/paraglide/messages.js';
import { desktop, openCardInfo } from '#lib/desktop.ts';
import type { MenuItem } from '#lib/menu.ts';
import { isDueToday } from '#lib/core/project.ts';
import type { Card } from '#lib/core/types.ts';
import { cardsView, type TagMode } from '#lib/cards-view.svelte.ts';
import { setKey } from '#lib/actions.ts';

// The Card menu's Add and Remove Tags items, which work on one card or a whole selection.
export const TAG_SHORTCUT = 'Shift+CmdOrCtrl+T';
export const UNTAG_SHORTCUT = 'Alt+Shift+CmdOrCtrl+T';

export function tagCards(ids: string[], mode: TagMode = 'add') {
	if (ids.length) cardsView.tagging = { ids, mode };
}

// Add Tags while there are cards to tag; Remove Tags while one of them has a tag.
export async function setTagMenu(add: boolean, remove: boolean) {
	if (!desktop) return;
	const { invoke } = await import('@tauri-apps/api/core');
	await invoke('set_tag_menu', { add, remove });
}

// The right-click items for several cards; `tagged` when any of them has a tag.
export function selectionTagItems(ids: string[], tagged: boolean): MenuItem[] {
	return [
		{
			label: m.lib_add_tags_to_cards({ count: ids.length }),
			shortcut: TAG_SHORTCUT,
			onSelect: () => tagCards(ids)
		},
		{
			label: m.lib_remove_tags_from_cards({ count: ids.length }),
			shortcut: UNTAG_SHORTCUT,
			disabled: !tagged,
			onSelect: () => tagCards(ids, 'remove')
		}
	];
}

// What the desktop app's Card menu does on the page showing a card: an action that
// is there enables its item, one that is missing leaves it greyed out.
export type CardMenuActions = {
	extend?: () => void;
	split?: () => void;
	// Until the next study day; only for a card due today.
	skip?: () => void;
	retire?: () => void;
	// Shares Retire's item, which then reads Unretire.
	unretire?: () => void;
	// Opens the card's Get Info window.
	info?: () => void;
};

const ids = {
	'card:extend': 'extend',
	'card:split': 'split',
	'card:skip': 'skip',
	'card:retire': 'retire',
	'card:info': 'info'
} as const;

// Call while a component initialises; `actions` is read again whenever it changes.
export function cardMenu(actions: () => CardMenuActions) {
	if (!desktop) return;

	$effect(() => {
		const { extend, split, skip, retire, unretire, info } = actions();
		void setItems({
			extend: !!extend,
			split: !!split,
			skip: !!skip,
			retire: !!retire,
			unretire: !!unretire,
			info: !!info
		});
	});

	$effect(() => {
		const stop = import('@tauri-apps/api/event').then(({ listen }) =>
			listen<string>('menu', ({ payload }) => {
				const key = ids[payload as keyof typeof ids];
				const current = actions();
				if (key === 'retire') (current.retire ?? current.unretire)?.();
				else if (key) current[key]?.();
			})
		);
		return () => {
			void stop.then((unlisten) => unlisten());
			void setItems({
				extend: false,
				split: false,
				skip: false,
				retire: false,
				unretire: false,
				info: false
			});
		};
	});
}

async function setItems(items: Record<keyof CardMenuActions, boolean>) {
	const { invoke } = await import('@tauri-apps/api/core');
	await invoke('set_card_menu', items);
}

// The same items as a right-click menu, with the Card menu's shortcuts beside them.
// Get Info opens the card's own window, so it needs no action from the page.
export function cardMenuItems(
	card: Pick<Card, 'id' | 'retired' | 'dueAt' | 'tags' | 'key'>,
	actions: Required<Omit<CardMenuActions, 'info'>>
): MenuItem[] {
	const tags: MenuItem[] = [
		{
			label: m.lib_menu_add_tags(),
			shortcut: TAG_SHORTCUT,
			separatorBefore: true,
			onSelect: () => tagCards([card.id])
		},
		{
			label: m.lib_menu_remove_tags(),
			shortcut: UNTAG_SHORTCUT,
			disabled: !card.tags.length,
			onSelect: () => tagCards([card.id], 'remove')
		}
	];
	return [
		{ label: m.lib_menu_extend(), shortcut: 'CmdOrCtrl+E', onSelect: actions.extend },
		...(card.retired
			? [
					...tags,
					{
						label: m.lib_menu_unretire(),
						shortcut: 'CmdOrCtrl+Backspace',
						separatorBefore: true,
						onSelect: actions.unretire
					}
				]
			: [
					{ label: m.lib_menu_split(), shortcut: 'Shift+CmdOrCtrl+S', onSelect: actions.split },
					...(isDueToday(card) ? [{ label: m.lib_menu_skip_today(), onSelect: actions.skip }] : []),
					{
						label: card.key ? m.lib_menu_unmark_key() : m.lib_menu_mark_key(),
						onSelect: () => void setKey(card.id, !card.key)
					},
					...tags,
					{
						label: m.lib_menu_retire(),
						shortcut: 'CmdOrCtrl+Backspace',
						separatorBefore: true,
						onSelect: actions.retire
					}
				]),
		// Its own window, which only the desktop app has.
		...(desktop
			? [
					{
						label: m.lib_menu_get_info(),
						shortcut: 'CmdOrCtrl+I',
						separatorBefore: true,
						onSelect: () => void openCardInfo(card.id)
					}
				]
			: [])
	];
}
