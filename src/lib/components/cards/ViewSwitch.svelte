<script lang="ts">
	import { resolve } from '$app/paths';
	import { setLayout, type CardsLayout } from '#lib/cards-view.svelte.ts';
	import { m } from '#lib/paraglide/messages.js';

	let { table }: { table: boolean } = $props();

	let views = $state<HTMLElement>();
	let thumbReady = $state(false);

	$effect(() => {
		void table;
		const current = views?.querySelector<HTMLElement>('[aria-current="page"]');
		if (!views || !current) return;
		views.style.setProperty('--thumb-x', `${current.offsetLeft}px`);
		views.style.setProperty('--thumb-w', `${current.offsetWidth}px`);
		if (!thumbReady) requestAnimationFrame(() => (thumbReady = true));
	});

	function showLayout(event: MouseEvent, layout: CardsLayout) {
		setLayout(layout);
		event.preventDefault();
	}
</script>

<nav class="views" class:ready={thumbReady} bind:this={views} aria-label={m.cards_view_label()}>
	<a
		href={resolve('/cards')}
		aria-current={table ? undefined : 'page'}
		onclick={(event) => showLayout(event, 'list')}
	>
		{m.cards_view_list()}
	</a>
	<a
		href={resolve('/cards')}
		aria-current={table ? 'page' : undefined}
		onclick={(event) => showLayout(event, 'table')}
	>
		{m.cards_view_table()}
	</a>
</nav>

<style>
	.views {
		position: relative;
		display: inline-flex;
		align-self: center;
		box-sizing: border-box;
		height: calc(var(--text-base) * 1.6 + 2 * var(--space-1));
		padding: 2px;
		gap: 2px;
		border-radius: var(--radius-md);
		background: var(--color-surface);
		font-size: var(--text-sm);
		line-height: 1;
	}

	.views::before {
		content: '';
		position: absolute;
		inset: 2px auto 2px 0;
		width: var(--thumb-w, 0);
		transform: translateX(var(--thumb-x, 0));
		border-radius: calc(var(--radius-md) - 2px);
		background: var(--color-background);
		box-shadow:
			0 0 0 0.5px color-mix(in srgb, var(--color-text) 12%, transparent),
			0 1px 2px color-mix(in srgb, var(--color-text) 10%, transparent);
	}

	.views.ready::before {
		transition:
			transform 0.14s var(--ease-out),
			width 0.14s var(--ease-out);
	}

	.views a {
		position: relative;
		display: flex;
		align-items: center;
		padding: 0 0.85em;
		border-radius: calc(var(--radius-md) - 2px);
		color: var(--color-muted);
		text-decoration: none;
		white-space: nowrap;
		cursor: default;
		transition:
			color 0.15s,
			background 0.15s;
	}

	.views a:hover,
	.views a[aria-current='page'] {
		color: var(--color-text);
	}

	.views a:focus-visible {
		outline: 2px solid var(--color-muted);
		outline-offset: 1px;
	}

	@media (prefers-color-scheme: dark) {
		.views {
			background: color-mix(in srgb, var(--color-surface) 70%, var(--color-background));
		}

		.views::before {
			background: color-mix(in srgb, var(--color-surface) 60%, var(--color-muted) 40%);
		}
	}
</style>
