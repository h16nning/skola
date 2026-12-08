<script lang="ts">
	import { tick } from 'svelte';
	import { liveQuery } from 'dexie';
	import { addTagsToCards, removeTagsFromCards } from '#lib/actions.ts';
	import { cardsView } from '#lib/cards-view.svelte.ts';
	import Sheet from '#lib/components/Sheet.svelte';
	import TagInput from '#lib/components/TagInput.svelte';
	import { getCards } from '#lib/db/queries.ts';
	import { m } from '#lib/paraglide/messages.js';

	// Adds tags to the cards in `cardsView.tagging`, keeping the tags they already have,
	// or takes the tags picked here off them.
	let tags = $state<string[]>([]);
	let body = $state<HTMLElement>();

	const ids = $derived(cardsView.tagging?.ids ?? []);
	const mode = $derived(cardsView.tagging?.mode ?? 'add');
	const cards = $derived.by(() => {
		const list = ids;
		return liveQuery(() => getCards(list));
	});

	// Every tag on the cards, with how many of them carry it.
	const present = $derived.by(() => {
		// Built afresh each time, so it needs no reactivity of its own.
		// eslint-disable-next-line svelte/prefer-svelte-reactivity
		const counts = new Map<string, number>();
		for (const card of $cards ?? [])
			for (const tag of card.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
		return [...counts].sort(([a], [b]) =>
			a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })
		);
	});

	$effect(() => {
		if (!cardsView.tagging) return;
		tags = [];
		void tick().then(() => body?.querySelector('input')?.focus());
	});

	function close() {
		cardsView.tagging = null;
	}

	function toggle(tag: string) {
		tags = tags.includes(tag) ? tags.filter((t) => t !== tag) : [...tags, tag];
	}

	function onsubmit() {
		if (mode === 'remove') {
			if (tags.length) void removeTagsFromCards(ids, tags);
		} else {
			// A tag still being typed counts too.
			const typed = body?.querySelector('input')?.value.trim();
			const all = typed ? [...tags, typed] : tags;
			if (all.length) void addTagsToCards(ids, all);
		}
		close();
	}
</script>

<Sheet
	open={!!cardsView.tagging}
	title={mode === 'remove'
		? m.tags_remove_heading({ count: ids.length })
		: m.tags_add_heading({ count: ids.length })}
	hint={mode === 'remove' && !present.length ? m.tags_no_tags({ count: ids.length }) : undefined}
	scroll={mode === 'remove'}
	onclose={close}
	{onsubmit}
>
	<div class="fields" bind:this={body}>
		{#if mode === 'remove'}
			{#if present.length}
				<ul class="inset-group choices">
					{#each present as [tag, count] (tag)}
						<li>
							<label>
								<input type="checkbox" checked={tags.includes(tag)} onchange={() => toggle(tag)} />
								<span class="name">{tag}</span>
								{#if ids.length > 1}
									<span class="count">
										{count === ids.length
											? m.tags_count_all()
											: m.tags_count_of({ count, total: ids.length })}
									</span>
								{/if}
							</label>
						</li>
					{/each}
				</ul>
			{/if}
		{:else}
			<TagInput
				label={m.tags_add_field_label()}
				bind:value={tags}
				onenter={onsubmit}
				placeholder={m.tags_add_placeholder()}
			/>
		{/if}
	</div>
	{#snippet actions()}
		<button type="button" onclick={close}>{m.common_cancel()}</button>
		<button type="submit" class="default" disabled={mode === 'remove' && !tags.length}>
			{mode === 'remove' ? m.common_remove() : m.common_add()}
		</button>
	{/snippet}
</Sheet>

<style>
	.fields {
		display: contents;
	}

	.choices {
		list-style: none;
	}

	.choices label {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		padding-block: var(--space-2);
	}

	.choices input {
		flex: none;
		margin: 0;
	}

	.choices .name {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.choices .count {
		font-size: var(--text-sm);
		color: var(--color-muted);
		font-variant-numeric: tabular-nums;
	}
</style>
