<script lang="ts">
	import { MATURE_DAYS, type Stats } from '#lib/stats.ts';
	import { m } from '#lib/paraglide/messages.js';

	let { cards }: { cards: Stats['cards'] } = $props();

	const active = $derived(cards.active || 1);
</script>

{#if cards.active}
	<div
		class="split"
		role="img"
		aria-label={m.stats_split_label({
			cards: m.stats_card_count({ count: cards.active }),
			fresh: cards.new,
			learning: cards.learning,
			mature: cards.mature
		})}
	>
		<span class="new" style:flex-grow={cards.new / active}></span>
		<span class="learning" style:flex-grow={cards.learning / active}></span>
		<span class="mature" style:flex-grow={cards.mature / active}></span>
	</div>
	<ul class="key">
		<li><span class="swatch new"></span>{m.stats_key_new({ count: cards.new })}</li>
		<li><span class="swatch learning"></span>{m.stats_key_learning({ count: cards.learning })}</li>
		<li title={m.stats_key_mature_title({ days: MATURE_DAYS })}>
			<span class="swatch mature"></span>{m.stats_key_mature({ count: cards.mature })}
		</li>
	</ul>
{:else}
	<p class="note">{m.stats_cards_none()}</p>
{/if}

<style>
	.split {
		display: flex;
		gap: 2px;
		height: 0.75rem;
	}

	.split span {
		flex-basis: 0;
		border-radius: 2px;
	}

	.new {
		background: var(--color-surface);
	}
	.learning {
		background: color-mix(in srgb, var(--color-text) 45%, var(--color-surface));
	}
	.mature {
		background: var(--color-text);
	}

	.key {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-1) var(--space-4);
		padding: 0;
		list-style: none;
		font-size: var(--text-sm);
	}

	.key li {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
	}

	.swatch {
		width: 0.625rem;
		aspect-ratio: 1;
		border-radius: 2px;
	}

	.note {
		font-size: var(--text-sm);
		color: var(--color-muted);
	}
</style>
