// Press on a card and drag over others to pick them all, as in a Mac table view. The
// rows carry `data-card-id`; `onDrag` hears each new card the pointer reaches, from the
// first one that isn't the card it started on. Near the top or bottom of the scrolling
// pane the pane scrolls on its own, so a drag can reach cards out of view.
//
// `takeOver` hears the first move of a press and may make it some other drag, such as
// pulling the cards onto a tag; when it returns true, picking stays out of it.

const EDGE = 40; // px from the pane's edge where it starts scrolling
const MAX_SPEED = 18; // px per frame, right at the edge
const THRESHOLD = 4; // px the pointer moves before a press counts as a drag

export function startDragSelect(
	event: PointerEvent,
	startId: string,
	onDrag: (id: string) => void,
	takeOver?: (move: PointerEvent, dx: number, dy: number) => boolean
) {
	// Touch drags scroll; ⇧ is for ranges by clicking.
	if (event.button !== 0 || event.pointerType === 'touch' || event.shiftKey) return;

	const pane = scrollingParent(event.target as HTMLElement);
	const startX = event.clientX;
	const startY = event.clientY;
	let x = event.clientX;
	let y = event.clientY;
	let current = startId;
	let dragging = false;
	let frame = 0;

	function rowAt() {
		// Above or below the pane, look just inside it: that's the row about to scroll in.
		const rect = pane.getBoundingClientRect();
		const top = Math.max(rect.top, 0) + EDGE;
		const bottom = Math.min(rect.bottom, window.innerHeight) - EDGE / 2;
		const at = document.elementFromPoint(x, Math.min(Math.max(y, top), bottom));
		return at?.closest<HTMLElement>('[data-card-id]')?.dataset.cardId;
	}

	function update() {
		const id = rowAt();
		if (!id || id === current) return;
		current = id;
		dragging = true;
		onDrag(id);
	}

	function speed() {
		const rect = pane.getBoundingClientRect();
		const top = Math.max(rect.top, 0);
		const bottom = Math.min(rect.bottom, window.innerHeight);
		if (y < top + EDGE) return -MAX_SPEED * Math.min(1, (top + EDGE - y) / EDGE);
		if (y > bottom - EDGE) return MAX_SPEED * Math.min(1, (y - (bottom - EDGE)) / EDGE);
		return 0;
	}

	function scroll() {
		const step = speed();
		frame = 0;
		if (!step) return;
		pane.scrollTop += step;
		update();
		frame = requestAnimationFrame(scroll);
	}

	function onmove(move: PointerEvent) {
		x = move.clientX;
		y = move.clientY;
		if (!dragging) {
			const dx = x - startX;
			const dy = y - startY;
			if (Math.hypot(dx, dy) < THRESHOLD) return;
			if (takeOver?.(move, dx, dy)) return stop();
		}
		update();
		if (dragging && !frame) frame = requestAnimationFrame(scroll);
	}

	function stop() {
		window.removeEventListener('pointermove', onmove);
		window.removeEventListener('pointerup', onup);
		window.removeEventListener('pointercancel', onup);
		cancelAnimationFrame(frame);
	}

	function onup() {
		stop();
		if (!dragging) return;
		// The click that ends a drag would pick (or open) just the card it ends on.
		const swallow = (click: MouseEvent) => {
			click.preventDefault();
			click.stopPropagation();
		};
		window.addEventListener('click', swallow, { capture: true, once: true });
		setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 0);
	}

	window.addEventListener('pointermove', onmove);
	window.addEventListener('pointerup', onup);
	window.addEventListener('pointercancel', onup);
}

function scrollingParent(element: HTMLElement): HTMLElement {
	for (let node = element.parentElement; node; node = node.parentElement) {
		const { overflowY } = getComputedStyle(node);
		if ((overflowY === 'auto' || overflowY === 'scroll') && node.scrollHeight > node.clientHeight)
			return node;
	}
	return document.scrollingElement as HTMLElement;
}
