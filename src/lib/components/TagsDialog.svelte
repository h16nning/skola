<script lang="ts">
	import { tick } from 'svelte';
	import { liveQuery } from 'dexie';
	import { addTagsToCards, removeTagsFromCards } from '#lib/actions.ts';
	import { cardsView } from '#lib/cards-view.svelte.ts';
	import Modal from '#lib/components/Modal.svelte';
	import TagInput from '#lib/components/TagInput.svelte';
	import { getCards } from '#lib/db/queries.ts';
	import { m } from '#lib/paraglide/messages.js';

	// Adds tags to the cards in `cardsView.tagging`, keeping the tags they already have,
	// or takes the tags picked here off them.
	let tags = $state<string[]>([]);
	let form = $state<HTMLFormElement>();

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
		void tick().then(() => form?.querySelector('input')?.focus());
	});

	function close() {
		cardsView.tagging = null;
	}

	function toggle(tag: string) {
		tags = tags.includes(tag) ? tags.filter((t) => t !== tag) : [...tags, tag];
	}

	function onsubmit(event: SubmitEvent) {
		event.preventDefault();
		if (mode === 'remove') {
			if (tags.length) void removeTagsFromCards(ids, tags);
		} else {
			// A tag still being typed counts too.
			const typed = form?.querySelector('input')?.value.trim();
			const all = typed ? [...tags, typed] : tags;
			if (all.length) void addTagsToCards(ids, all);
		}
		close();
	}
</script>

<Modal
	open={!!cardsView.tagging}
	label={mode === 'remove' ? m.tags_remove_label() : m.tags_add_label()}
	onclose={close}
>
	<form {onsubmit} bind:this={form}>
		{#if mode === 'remove'}
			<h2>{m.tags_remove_heading({ count: ids.length })}</h2>
			{#if present.length}
				<ul class="choices">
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
			{:else}
				<p class="muted">{m.tags_no_tags({ count: ids.length })}</p>
			{/if}
		{:else}
			<h2>{m.tags_add_heading({ count: ids.length })}</h2>
			<TagInput
				label={m.tags_add_field_label()}
				bind:value={tags}
				onenter={() => form?.requestSubmit()}
				placeholder={m.tags_add_placeholder()}
			/>
		{/if}
		<div class="buttons">
			<button type="button" onclick={close}>{m.common_cancel()}</button>
			<button type="submit" class="default" disabled={mode === 'remove' && !tags.length}>
				{mode === 'remove' ? m.common_remove() : m.common_add()}
			</button>
		</div>
	</form>
</Modal>

<style>
	/* A list of checkboxes in a well, scrolling once there are many tags. */
	.choices {
		max-height: 16rem;
		overflow-y: auto;
		padding: var(--space-1);
		list-style: none;
		background: var(--color-surface);
		border-radius: var(--radius-md);
	}

	.choices label {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		padding: var(--space-1) var(--space-2);
		border-radius: var(--radius-sm);
	}

	.choices label:hover {
		background: color-mix(in srgb, var(--color-surface) 90%, var(--color-text) 10%);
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
