<script lang="ts">
	import { liveQuery } from 'dexie';
	import { untrack } from 'svelte';
	import { resolve } from '$app/paths';
	import { createCard, savePinnedTags } from '#lib/actions.ts';
	import MarkdownInput from '#lib/components/MarkdownInput.svelte';
	import TagInput from '#lib/components/TagInput.svelte';
	import { haptics } from '#lib/haptics.ts';
	import { getChosenAnswer } from '#lib/core/project.ts';
	import { pinnedTags, searchCards } from '#lib/db/queries.ts';
	import { hintVectors, writingHint, type Hint } from '#lib/hints.ts';
	import { isModEnter } from '#lib/keys.ts';
	import { readCard } from '#lib/model.ts';
	import { toPlainText } from '#lib/markdown.ts';
	import { m } from '#lib/paraglide/messages.js';

	type Captured = { id: string; prompt: string; answer: string; tags: string[] };

	const pinned = liveQuery(() => pinnedTags());
	let prompt = $state('');
	let answer = $state('');
	let tags = $state<string[]>([]);
	let captured = $state<Captured[]>([]);
	let promptInput = $state<HTMLTextAreaElement>();
	let answerInput = $state<HTMLTextAreaElement>();

	const canSave = $derived(prompt.trim() !== '');

	// Hints wait for a pause in typing.
	const cards = liveQuery(() => searchCards());
	let hint = $state<Hint | null>(null);

	$effect(() => {
		const draft = { prompt, answer };
		const all = $cards ?? [];
		if (!draft.prompt.trim()) {
			hint = null;
			return;
		}
		let stale = false;
		const show = async () => {
			const vectors = await hintVectors(draft, all);
			if (stale) return;
			// The certain hints show at once; the model's reading follows when it is ready.
			hint = writingHint(draft, all, vectors);
			const reading = await readCard(toPlainText(draft.prompt), toPlainText(draft.answer));
			if (!stale) hint = writingHint(draft, all, vectors, reading);
		};
		const timer = setTimeout(() => void show(), 800);
		return () => {
			stale = true;
			clearTimeout(timer);
		};
	});

	$effect(() => promptInput?.focus());

	$effect(() => {
		const current = $pinned ?? [];
		untrack(() => (tags = [...new Set([...current, ...tags])]));
	});

	function togglePin(tag: string) {
		const current = $pinned ?? [];
		void savePinnedTags(
			current.includes(tag) ? current.filter((t) => t !== tag) : [...current, tag]
		);
	}

	function onTagsChange(next: string[]) {
		const current = $pinned ?? [];
		if (current.some((tag) => !next.includes(tag)))
			void savePinnedTags(current.filter((tag) => next.includes(tag)));
	}

	async function save() {
		if (!canSave) return;
		haptics.success();
		const card = {
			prompt: prompt.trim(),
			answer: answer.trim(),
			tags: [...tags]
		};
		prompt = '';
		answer = '';
		tags = tags.filter((tag) => $pinned?.includes(tag));
		promptInput?.focus();
		const id = await createCard(card);
		captured.unshift({ id, ...card });
	}

	function onkeydown(event: KeyboardEvent) {
		if (!isModEnter(event)) return;
		event.preventDefault();
		void save();
	}
</script>

<svelte:window {onkeydown} />

<h1 class="visually-hidden">{m.capture_title()}</h1>

<form
	id="capture"
	onsubmit={(event) => {
		event.preventDefault();
		void save();
	}}
>
	<MarkdownInput
		bind:element={promptInput}
		bind:value={prompt}
		singleLine
		onenter={() => answerInput?.focus()}
		class="prompt-text"
		placeholder={m.capture_prompt()}
		aria-label={m.capture_prompt()}
	/>

	<MarkdownInput
		bind:element={answerInput}
		bind:value={answer}
		placeholder={m.capture_answer_placeholder()}
		aria-label={m.capture_answer()}
	/>

	{#if hint}
		<div class="hint muted" aria-live="polite">
			<p>{hint.text}</p>
			{#if hint.card}
				{@const close = getChosenAnswer(hint.card)?.text}
				<p class="snippet">
					{toPlainText(hint.card.prompt)}{close ? ` — ${toPlainText(close)}` : ''}
				</p>
			{/if}
		</div>
	{/if}

	<div class="field">
		<TagInput
			label={m.capture_tags()}
			bind:value={tags}
			pinned={$pinned ?? []}
			onpin={togglePin}
			onchange={onTagsChange}
			placeholder={m.capture_tags()}
			bare
		/>
	</div>
</form>

{#if captured.length}
	<section>
		<ul>
			{#each captured as card (card.id)}
				<li>
					<a class="prompt" href={resolve('/cards/[id]', { id: card.id })}>
						{toPlainText(card.prompt)}
					</a>
					{#if card.answer}
						<p class="muted snippet">{toPlainText(card.answer)}</p>
					{/if}
					{#if card.tags.length}
						<p class="tags">
							{#each card.tags as tag (tag)}
								<span class="tag">{tag}</span>
							{/each}
						</p>
					{/if}
				</li>
			{/each}
		</ul>
	</section>
{/if}

<div class="buttons action-bar">
	<button type="submit" form="capture" class="primary" disabled={!canSave}>
		{m.common_save()} <kbd>⌘ Enter</kbd>
	</button>
</div>

<style>
	form {
		display: grid;
		gap: var(--space-4);
	}

	.hint {
		display: grid;
		gap: var(--space-1);
		font-size: var(--text-sm);
	}

	.tags {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-1);
		margin-top: var(--space-1);
	}

	.prompt {
		font-weight: normal;
		text-decoration: none;
		cursor: default;
	}

	section {
		margin-top: var(--space-8);
		padding-top: var(--space-4);
		border-top: 1px solid color-mix(in srgb, var(--color-text) 10%, transparent);
	}

	ul {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-4);
		list-style: none;
		padding: 0;
	}

	.snippet {
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
</style>
