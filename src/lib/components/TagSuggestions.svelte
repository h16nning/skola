<script lang="ts">
	import { liveQuery } from 'dexie';
	import { SvelteSet } from 'svelte/reactivity';
	import { addTagsToCards, dismissTagSuggestion } from '#lib/actions.ts';
	import CardSummary from '#lib/components/CardSummary.svelte';
	import Sheet from '#lib/components/Sheet.svelte';
	import { openTagSuggestions } from '#lib/db/queries.ts';
	import { m } from '#lib/paraglide/messages.js';

	// Above the list: the tags the model found for cards, one at a time, the one on most cards
	// first. Nothing is tagged until you say so; "Not these" keeps the tag off those cards for good.

	const groups = liveQuery(() => openTagSuggestions());
	const group = $derived($groups?.[0]);

	let reviewing = $state(false);
	// Cards unticked in the review. They are turned down when the rest are added.
	const unticked = new SvelteSet<string>();

	$effect(() => {
		// A different suggestion starts with every card ticked.
		void group?.tag;
		unticked.clear();
	});

	const count = $derived(group?.cards.length ?? 0);
	const picked = $derived(group?.cards.filter((card) => !unticked.has(card.id)) ?? []);

	async function add(ids = group?.cards.map((card) => card.id) ?? []) {
		if (!group) return;
		const { tag, cards } = group;
		const rest = cards.map((card) => card.id).filter((id) => !ids.includes(id));
		await addTagsToCards(ids, [tag]);
		if (rest.length) await dismissTagSuggestion(tag, rest);
		reviewing = false;
	}

	async function turnDown() {
		if (!group) return;
		await dismissTagSuggestion(
			group.tag,
			group.cards.map((card) => card.id)
		);
		reviewing = false;
	}

	function toggle(id: string) {
		if (!unticked.delete(id)) unticked.add(id);
	}
</script>

{#if group}
	<section class="suggestion" aria-label={m.tagfield_suggestion_label()}>
		<p>
			<span class="muted">{m.tagfield_looks_like({ count })}</span>
			<span class="tag">{group.tag}</span>
		</p>
		<div class="actions">
			<button type="button" class="quiet" onclick={() => (reviewing = true)}>
				{m.tagfield_review()}
			</button>
			<button type="button" class="quiet" onclick={turnDown}>{m.tagfield_not_these()}</button>
			<button type="button" class="quiet" onclick={() => add()}>{m.common_add()}</button>
		</div>
	</section>

	<Sheet
		open={reviewing}
		wide
		scroll
		title={m.tagfield_add_heading({ tag: group.tag })}
		onclose={() => (reviewing = false)}
		onsubmit={() => add(picked.map((card) => card.id))}
	>
		<ul class="inset-group choices">
			{#each group.cards as card (card.id)}
				<li>
					<label>
						<input
							type="checkbox"
							checked={!unticked.has(card.id)}
							onchange={() => toggle(card.id)}
						/>
						<CardSummary {card} star={false} />
					</label>
				</li>
			{/each}
		</ul>
		{#snippet actions()}
			<button type="button" onclick={() => (reviewing = false)}>{m.common_cancel()}</button>
			<button class="default" disabled={!picked.length}>
				{m.tagfield_add_to_cards({ count: picked.length })}
			</button>
		{/snippet}
	</Sheet>
{/if}

<style>
	.suggestion {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--space-1) var(--space-3);
		margin-bottom: var(--space-4);
		padding: var(--space-2) var(--space-3);
		border-radius: 8px;
		background: var(--color-surface);
		font-size: var(--text-sm);
	}

	p {
		display: flex;
		flex: 1 1 auto;
		gap: var(--space-2);
		min-width: 0;
		margin: 0;
		white-space: nowrap;
	}

	/* The tag gives way first, with an ellipsis; the words around it keep their room. */
	p > .muted {
		flex: none;
	}

	.tag {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.actions {
		display: flex;
		flex: none;
		gap: var(--space-3);
	}

	/* Their vertical padding would skew the banner's. */
	.actions .quiet {
		padding-block: 0;
	}

	.choices {
		list-style: none;
	}

	.choices label {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		padding-block: var(--space-2);
	}

	.choices input {
		flex: none;
		margin: 0;
	}

	.choices label:has(input:not(:checked)) :global(:is(.text, .thumbnail)) {
		opacity: 0.45;
	}
</style>
