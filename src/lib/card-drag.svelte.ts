import { m } from '#lib/paraglide/messages.js';
import { addTagsToCards } from './actions.ts';
import { cardsView, multiSelection } from './cards-view.svelte.ts';
import type { Card } from './core/types.ts';
import { toPlainText } from './markdown.ts';

// Dragging something onto a row of the tag sidebar: cards, which then get that tag (a
// drag starts from the card list or table, see drag-select.ts, which hands a press over
// when it turns into one), or a tag, which then nests under it. The sidebar's rows carry
// `data-tag-drop` with their path; "All Cards" carries an empty one.

export const cardDrag = $state({
	// Whether something is being dragged.
	active: false,
	// What the drag shows beside the pointer.
	label: '',
	x: 0,
	y: 0,
	// The row under the pointer that would take the drop, if any; '' is "All Cards".
	over: null as string | null
});

// Whether there is a tag to drop on, so a drag is worth starting.
export const canDragCards = () => !!document.querySelector('[data-tag-drop]');

type DragOptions = {
	// Whether a row, by its path, would take the drop.
	accepts: (path: string) => boolean;
	drop: (path: string) => unknown;
};

export function startDrag(label: string, from: PointerEvent, { accepts, drop }: DragOptions) {
	cardDrag.active = true;
	cardDrag.label = label;
	document.documentElement.classList.add('dragging-cards');

	function onmove(move: PointerEvent) {
		cardDrag.x = move.clientX;
		cardDrag.y = move.clientY;
		const at = document.elementFromPoint(move.clientX, move.clientY);
		const path = at?.closest<HTMLElement>('[data-tag-drop]')?.dataset.tagDrop;
		cardDrag.over = path !== undefined && accepts(path) ? path : null;
	}

	function end(dropped: boolean) {
		window.removeEventListener('pointermove', onmove);
		window.removeEventListener('pointerup', onup);
		window.removeEventListener('pointercancel', oncancel);
		window.removeEventListener('keydown', onkeydown, { capture: true });
		document.documentElement.classList.remove('dragging-cards');
		if (dropped && cardDrag.over !== null) void drop(cardDrag.over);
		cardDrag.active = false;
		cardDrag.over = null;
		// The click that ends a drag would pick (or open) the card or tag it ends on.
		const swallow = (click: MouseEvent) => {
			click.preventDefault();
			click.stopPropagation();
		};
		window.addEventListener('click', swallow, { capture: true, once: true });
		setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 0);
	}

	const onup = () => end(true);
	const oncancel = () => end(false);

	// Escape calls the drag off, as it does on the Mac.
	function onkeydown(event: KeyboardEvent) {
		if (event.key !== 'Escape') return;
		event.preventDefault();
		event.stopPropagation();
		end(false);
	}

	window.addEventListener('pointermove', onmove);
	window.addEventListener('pointerup', onup);
	window.addEventListener('pointercancel', oncancel);
	window.addEventListener('keydown', onkeydown, { capture: true });
	onmove(from);
}

export function startCardDrag(ids: string[], label: string, from: PointerEvent) {
	startDrag(label, from, {
		accepts: (path) => path !== '',
		drop: (path) => addTagsToCards(ids, [path])
	});
}

// For drag-select.ts's `takeOver`: a press on a picked card pulls the picked cards along;
// one on any other card does when it heads sideways, picking that card as it goes, while
// up and down still picks the cards between. `select` picks a card on its own.
export function pullCards(
	card: Card,
	move: PointerEvent,
	dx: number,
	dy: number,
	select: (id: string) => unknown
) {
	if (!canDragCards()) return false;
	const picked = multiSelection.has(card.id);
	if (!picked && Math.abs(dx) <= Math.abs(dy)) return false;
	if (!picked && card.id !== cardsView.selectedId) select(card.id);
	const ids = picked ? [...multiSelection] : [card.id];
	const label =
		ids.length === 1
			? toPlainText(card.prompt, { images: false }) || m.lib_image()
			: m.lib_cards_selected({ count: ids.length });
	startCardDrag(ids, label, move);
	return true;
}
