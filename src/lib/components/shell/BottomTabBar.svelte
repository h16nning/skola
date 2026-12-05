<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import type { Tab } from './tabs.ts';

	// On a phone the tabs leave the top and sit at the bottom, as a native tab bar does:
	// an icon over a small label, the current one in full colour and the rest muted. They are
	// plain links here — unlike the desktop's segmented control, a tap navigates on release,
	// so there is no press handler.
	type Props = { tabs: readonly Tab[]; due?: number };
	let { tabs, due }: Props = $props();

	// Statistics has no tab of its own, but on a phone there is no Settings route that opens
	// it, so Review is current only on the root and each other tab on its own subtree.
	function isCurrent(href: string) {
		const path = page.url.pathname;
		return href === '/' ? path === '/' : path.startsWith(href);
	}
</script>

<!-- SF-style line icons, drawn to a 24 grid and tinted by the link's colour. -->
{#snippet icon(href: Tab['href'])}
	<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true">
		{#if href === '/'}
			<!-- A deck of cards: the one on top, and the one behind it. -->
			<rect x="3.25" y="8" width="13" height="12.75" rx="2.5" />
			<path
				d="M7 8V7a2.5 2.5 0 0 1 2.5-2.5h8A2.5 2.5 0 0 1 20 7v8a2.5 2.5 0 0 1-2.5 2.5h-1"
				stroke-linecap="round"
			/>
		{:else if href === '/capture'}
			<!-- Compose: a sheet with a pencil over its corner. -->
			<path
				d="M20 12.5V17a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3h4.5"
				stroke-linecap="round"
			/>
			<path
				d="M18.4 3.1a1.9 1.9 0 0 1 2.7 2.7L12.6 14.3l-3.6.9.9-3.6Z"
				stroke-linecap="round"
				stroke-linejoin="round"
			/>
		{:else if href === '/cards'}
			<!-- The card list. -->
			<path d="M8.5 6.5h11M8.5 12h11M8.5 17.5h11" stroke-linecap="round" />
			<circle cx="4.5" cy="6.5" r="1.1" fill="currentColor" stroke="none" />
			<circle cx="4.5" cy="12" r="1.1" fill="currentColor" stroke="none" />
			<circle cx="4.5" cy="17.5" r="1.1" fill="currentColor" stroke="none" />
		{:else}
			<!-- Settings: a gear. -->
			<circle cx="12" cy="12" r="3" />
			<path
				d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"
				stroke-linecap="round"
				stroke-linejoin="round"
			/>
		{/if}
	</svg>
{/snippet}

<nav class="tab-bar">
	{#each tabs as link (link.href)}
		<a href={resolve(link.href)} aria-current={isCurrent(link.href) ? 'page' : undefined}>
			<span class="icon">
				{@render icon(link.href)}
				{#if link.href === '/' && due}<span class="badge">{due}</span>{/if}
			</span>
			<span class="label">{link.label}</span>
		</a>
	{/each}
</nav>

<style>
	.tab-bar {
		position: fixed;
		inset: auto 0 0 0;
		z-index: 3;
		display: flex;
		align-items: stretch;
		justify-content: space-evenly;
		height: calc(var(--tabbar-content) + env(safe-area-inset-bottom));
		padding-left: env(safe-area-inset-left);
		padding-right: env(safe-area-inset-right);
		padding-top: 0.375rem;
		padding-bottom: env(safe-area-inset-bottom);
		border-top: 1px solid var(--color-surface);

		/* The native tab-bar material: a translucent, blurred surface over the page. */
		background: color-mix(in srgb, var(--color-background) 80%, transparent);
		-webkit-backdrop-filter: blur(20px) saturate(1.8);
		backdrop-filter: blur(20px) saturate(1.8);
	}

	a {
		flex: 1;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 3px;
		text-decoration: none;
		color: var(--color-muted);
		-webkit-tap-highlight-color: transparent;
		transition: color var(--duration-enter) var(--ease-out);
	}

	a[aria-current='page'] {
		color: var(--color-text);
	}

	.icon {
		position: relative;
		display: flex;
		transition: transform 0.28s cubic-bezier(0.34, 1.56, 0.64, 1);
	}

	a:active .icon {
		transform: scale(0.84);
		transition-duration: 0.06s;
	}

	.icon svg {
		width: 25px;
		height: 25px;
		display: block;
	}

	.label {
		font-size: 0.6875rem;
		line-height: 1;
	}

	a[aria-current='page'] .label {
		font-weight: var(--weight-medium);
	}

	/* The due count rides the Review icon, as a badge does on an app's. */
	.badge {
		position: absolute;
		bottom: 55%;
		left: 60%;
		min-width: 1rem;
		height: 1rem;
		padding: 0 0.25rem;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		border-radius: 999px;
		background: var(--color-text);
		color: var(--color-background);
		font-size: 0.625rem;
		font-weight: var(--weight-medium);
		font-variant-numeric: tabular-nums;
	}
</style>
