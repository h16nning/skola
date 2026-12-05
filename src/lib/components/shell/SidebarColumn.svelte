<script lang="ts">
	import {
		setSidebarWidth,
		sidebar,
		SIDEBAR_WIDTH,
		toggleSidebar
	} from '#lib/cards-view.svelte.ts';
	import { desktop } from '#lib/desktop.ts';
	import { session } from '#lib/session.svelte.ts';
	import { m } from '#lib/paraglide/messages.js';

	// A page's sidebar, such as the cards' tags, from the window's top to its bottom, with the
	// title bar button that shows and hides it. The shell animates --sidebar-progress.
	let { resizing = $bindable(false) }: { resizing?: boolean } = $props();

	// The right edge drags to resize it; a double-click goes back to the default.
	function onEdgeDown(event: PointerEvent) {
		if (event.button !== 0) return;
		event.preventDefault();
		(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
		resizing = true;
	}

	function onEdgeMove(event: PointerEvent) {
		if (resizing) setSidebarWidth(event.clientX);
	}

	function onEdgeKey(event: KeyboardEvent) {
		const step = event.shiftKey ? 64 : 16;
		const width = sidebar.width ?? SIDEBAR_WIDTH.default;
		if (event.key === 'ArrowLeft') setSidebarWidth(width - step);
		else if (event.key === 'ArrowRight') setSidebarWidth(width + step);
		else return;
		event.preventDefault();
	}
</script>

<!-- As macOS places it: at the sidebar's right edge in the title bar while it is open,
     right of the window buttons while it is closed. The icon is SF Symbols'
     sidebar.left, drawn to match. -->
<button
	type="button"
	class="sidebar-toggle"
	aria-label={sidebar.open ? m.sidebar_hide_sidebar() : m.sidebar_show_sidebar()}
	aria-pressed={sidebar.open}
	title={desktop
		? sidebar.open
			? m.sidebar_hide_sidebar_shortcut()
			: m.sidebar_show_sidebar_shortcut()
		: undefined}
	onclick={() => toggleSidebar()}
>
	<svg viewBox="0 0 20 16" aria-hidden="true">
		<rect x="1" y="1" width="18" height="14" rx="3.25" />
		<path d="M7.25 1v14M3.5 4.25h1.75M3.5 6.5h1.75M3.5 8.75h1.75" />
	</svg>
</button>

<aside class="sidebar-column" inert={!sidebar.open} aria-hidden={!sidebar.open}>
	<div class="sidebar-inner">
		<div class="sidebar-titlebar" data-tauri-drag-region></div>
		{@render session.sidebar?.()}
	</div>
	<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
	<div
		class="sidebar-edge"
		role="separator"
		aria-orientation="vertical"
		aria-label={m.sidebar_resize()}
		aria-valuenow={sidebar.width ?? SIDEBAR_WIDTH.default}
		aria-valuemin={SIDEBAR_WIDTH.min}
		aria-valuemax={SIDEBAR_WIDTH.max}
		tabindex="0"
		onpointerdown={onEdgeDown}
		onpointermove={onEdgeMove}
		onpointerup={() => (resizing = false)}
		onpointercancel={() => (resizing = false)}
		ondblclick={() => setSidebarWidth(null)}
		onkeydown={onEdgeKey}
	></div>
</aside>

<style>
	/* Closed, the column narrows to nothing and its contents slide out to the left at
	   their full width, rather than squeezing. */
	.sidebar-column {
		position: relative;
		flex: none;
		width: calc(var(--sidebar-progress) * var(--sidebar-width));
		overflow: hidden;
		background: color-mix(in srgb, var(--color-surface) 55%, var(--color-background));
	}

	/* In the Mac app the window's own sidebar material shows through: a tint of the page's
	   own colour over the glass keeps it from going washed out, darker in dark mode, whiter
	   in light. */
	:global(.native) .sidebar-column {
		background: color-mix(in srgb, var(--color-background) 55%, transparent);
	}

	.sidebar-inner {
		display: flex;
		flex-direction: column;
		width: var(--sidebar-width);
		height: 100%;
		transform: translateX(calc((1 - var(--sidebar-progress)) * var(--sidebar-width) / -3));
	}

	.sidebar-titlebar {
		flex: none;
		height: var(--titlebar-height);
	}

	.sidebar-inner > :global(.sidebar) {
		flex: 1;
		min-height: 0;
	}

	/* A strip over the sidebar's border, wider than it looks so it is easy to grab. */
	.sidebar-edge {
		position: absolute;
		z-index: 1;
		top: 0;
		right: 0;
		bottom: 0;
		width: 8px;
		cursor: col-resize;
		touch-action: none;
	}

	/* The sidebar's border, drawn inside it so it takes no room: closing never jumps a
	   pixel, and it is clipped away with the rest. */
	.sidebar-edge::after {
		content: '';
		position: absolute;
		top: 0;
		right: 0;
		bottom: 0;
		width: 1px;
		background: var(--color-surface);
	}

	:global(.native) .sidebar-edge::after {
		background: color-mix(in srgb, var(--color-text) 10%, transparent);
	}

	.sidebar-edge:focus-visible {
		outline: none;
	}

	.sidebar-edge:focus-visible::after {
		width: 3px;
		background: var(--color-muted);
	}

	/* A plain title bar button: just the icon, with a quiet backing under the pointer. */
	.sidebar-toggle {
		position: fixed;
		/* Above the title bar, which sits at 2 and comes later in the page. */
		z-index: 3;
		top: calc(var(--titlebar-height) / 2);
		left: calc(
			var(--toggle-closed-left) * (1 - var(--sidebar-progress)) +
				(var(--sidebar-width) - var(--toggle-size) - 10px) * var(--sidebar-progress)
		);
		transform: translateY(-50%);
		display: grid;
		place-items: center;
		width: var(--toggle-size);
		height: var(--toggle-size);
		padding: 0;
		border: 0;
		border-radius: 6px;
		background: none;
		color: var(--color-muted);
		cursor: default;
		box-shadow: none;
		min-width: 0;
		min-height: 0;
	}

	:global(.native) .sidebar-toggle {
		--titlebar-height: var(--titlebar-native);

		zoom: var(--window-unzoom, 1);
		/* The sidebar is page, and zooms: its width in the toggle's unzoomed points. */
		left: calc(
			var(--toggle-closed-left) * (1 - var(--sidebar-progress)) +
				(var(--sidebar-width) * var(--window-zoom, 1) - var(--toggle-size) - 10px) *
				var(--sidebar-progress)
		);
	}

	.sidebar-toggle:hover {
		background: color-mix(in srgb, var(--color-text) 8%, transparent);
		color: var(--color-text);
	}

	.sidebar-toggle:active {
		background: color-mix(in srgb, var(--color-text) 14%, transparent);
	}

	.sidebar-toggle:focus-visible {
		outline: 2px solid var(--color-muted);
		outline-offset: 1px;
	}

	.sidebar-toggle svg {
		width: 17px;
		height: 14px;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.4;
		stroke-linecap: round;
	}
</style>
