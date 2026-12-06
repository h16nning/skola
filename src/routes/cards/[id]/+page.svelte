<script lang="ts">
	import { liveQuery } from 'dexie';
	import { resolve } from '$app/paths';
	import {
		chooseAnswer,
		editAnswer,
		editCard,
		retireCard,
		setKey,
		skipCard,
		unretireCard
	} from '#lib/actions.ts';
	import { goto } from '$app/navigation';
	import { cardMenu, cardMenuItems } from '#lib/card-menu.svelte.ts';
	import { cardOrder, cardsView, wideScreen } from '#lib/cards-view.svelte.ts';
	import EditableAnswer from '#lib/components/EditableAnswer.svelte';
	import ExtendForm from '#lib/components/ExtendForm.svelte';
	import Markdown from '#lib/components/Markdown.svelte';
	import MarkdownInput from '#lib/components/MarkdownInput.svelte';
	import SplitForm from '#lib/components/SplitForm.svelte';
	import TagInput from '#lib/components/TagInput.svelte';
	import { cardHistory, childrenOf, getCard } from '#lib/db/queries.ts';
	import KeyStar from '#lib/components/KeyStar.svelte';
	import CardInfo from '#lib/components/CardInfo.svelte';
	import { desktop, openCardInfo } from '#lib/desktop.ts';
	import { dueLabel, formatDate } from '#lib/format.ts';
	import { isDueToday } from '#lib/core/project.ts';
	import { isModEnter, isRetireKey, isTyping } from '#lib/keys.ts';
	import { imageIds, imageSnippet, toPlainText, withoutImages } from '#lib/markdown.ts';
	import { showMenu } from '#lib/menu.ts';
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { params }: PageProps = $props();

	const id = $derived(params.id);

	// The list beside it (on a wide screen) or the one you go back to highlights this card.
	$effect(() => {
		cardsView.selectedId = id;
		cardsView.anchorId = id;
	});
	// Each query takes its id as an argument, so $derived sees the dependency.
	const card = $derived(byId(id, async (id) => (await getCard(id)) ?? null));
	const history = $derived(byId(id, cardHistory));
	const children = $derived(byId(id, childrenOf));
	const parent = $derived(byId($card?.parentId, getCard));

	function byId<T>(id: string | null | undefined, query: (id: string) => Promise<T>) {
		return liveQuery(async () => (id ? query(id) : undefined));
	}

	// The field holds the prompt's words; its images show below it, each one removable.
	let promptDraft = $derived(withoutImages($card?.prompt ?? ''));
	const promptImages = $derived(imageIds($card?.prompt ?? ''));
	const starAfterWords = $derived(!!promptDraft.trim() || !promptImages.length);
	let promptInput = $state<HTMLElement>();

	// Room kept free at the end of the field's lines for the key star.
	const STAR_ROOM = '1.2em';
	let promptRow = $state<HTMLElement>();
	let starAt = $state<{ left: number; top: number } | null>(null);

	$effect(() => {
		void promptDraft;
		const field = promptInput;
		const row = promptRow;
		if (!field || !row) return;
		const place = () => {
			const walker = document.createTreeWalker(field, NodeFilter.SHOW_TEXT);
			let last: Text | null = null;
			while (walker.nextNode())
				if ((walker.currentNode as Text).length) last = walker.currentNode as Text;
			if (!last) {
				starAt = null;
				return;
			}
			const range = document.createRange();
			range.setStart(last, last.length - 1);
			range.setEnd(last, last.length);
			const rects = range.getClientRects();
			const end = rects[rects.length - 1];
			const box = row.getBoundingClientRect();
			// Client rects count in zoomed pixels, the star's offsets in the page's own.
			const scale = row.offsetWidth / box.width;
			const line = parseFloat(getComputedStyle(field).lineHeight);
			starAt = {
				left: (end.right - box.left) * scale,
				top: ((end.top + end.bottom) / 2 - box.top) * scale - line / 2
			};
		};
		place();
		const observer = new ResizeObserver(place);
		observer.observe(field);
		return () => observer.disconnect();
	});

	let form = $state<'extend' | 'split' | null>(null);
	let notice = $state('');

	const recalledById = $derived(
		new Map(
			($history ?? []).flatMap((event) =>
				event.type === 'card_reviewed' ? [[event.id, event.recalled]] : []
			)
		)
	);

	const chosenAnswer = $derived($card?.answers.find((answer) => answer.id === $card.answerId));
	// Every other answer, newest first: what you typed in review, and what you got wrong.
	const pastAnswers = $derived(
		($card?.answers ?? []).filter((answer) => answer.id !== $card?.answerId).reverse()
	);

	function blurOnModEnter(event: KeyboardEvent & { currentTarget: HTMLElement }) {
		if (isModEnter(event)) event.currentTarget.blur();
	}

	// Images added in the field join the ones already below it, after the words.
	function savePrompt(value: string, images = [...promptImages, ...imageIds(value)]) {
		if (!$card) return;
		const text = withoutImages(value);
		promptDraft = text;
		const prompt = [text, ...[...new Set(images)].map(imageSnippet)].join(' ').trim();
		if (!prompt) promptDraft = withoutImages($card.prompt);
		else if (prompt !== $card.prompt) void editCard(id, { prompt });
	}

	function removeImage(imageId: string) {
		savePrompt(
			promptDraft,
			promptImages.filter((other) => other !== imageId)
		);
	}

	// Beside the list, retiring moves on to the next card, as it does in the list.
	function retire() {
		const index = cardOrder.ids.indexOf(id);
		const next = cardOrder.ids[index + 1] ?? cardOrder.ids[index - 1];
		void retireCard(id);
		if (!wideScreen.current || cardsView.includeRetired) return;
		cardsView.selectedId = next ?? null;
		void goto(next ? resolve('/cards/[id]', { id: next }) : resolve('/cards'), {
			replace: true,
			reset: false
		});
	}

	const unretire = () => void unretireCard(id);
	const skip = () => {
		void skipCard(id);
		notice = m.card_skipped_until_tomorrow();
	};
	const canSkip = $derived(!!$card && isDueToday($card));

	// The numbers behind the schedule stay off the card: the desktop app shows them in a
	// Get Info window of their own (⌘I), elsewhere they open over the page.
	let infoDialog = $state<HTMLDialogElement>();
	function showInfo() {
		if (desktop) void openCardInfo(id);
		else infoDialog?.showModal();
	}

	// The same keys as in review: e to extend, s to split, - to skip, x to retire (or unretire);
	// i for the card's info, and k to mark it as a key card or unmark it.
	function onkeydown(event: KeyboardEvent) {
		if (!$card || form || isTyping(event)) return;
		if (isRetireKey(event)) {
			event.preventDefault();
			if ($card.retired) unretire();
			else retire();
			return;
		}
		if (event.metaKey || event.ctrlKey || event.altKey) return;
		if (event.key === 'e') form = 'extend';
		else if (event.key === 's' && !$card.retired) form = 'split';
		else if (event.key === '-' && canSkip) skip();
		else if (event.key === 'i') showInfo();
		else if (event.key === 'k' && !$card.retired) void setKey(id, !$card.key);
		else return;
		event.preventDefault();
	}

	// In the desktop app the Card menu holds these actions while a card is open.
	cardMenu(() => {
		if (!$card || form) return {};
		const live = !$card.retired;
		return {
			extend: () => (form = 'extend'),
			split: live ? () => (form = 'split') : undefined,
			skip: canSkip ? skip : undefined,
			retire: live ? retire : undefined,
			unretire: live ? undefined : unretire,
			info: showInfo
		};
	});

	// A form asked for from the list's right-click menu opens once the card is here.
	$effect(() => {
		const request = cardsView.openForm;
		if (!$card || request?.id !== $card.id) return;
		if (request.form === 'extend' || !$card.retired) form = request.form;
		cardsView.openForm = null;
	});

	function oncontextmenu(event: MouseEvent) {
		if (!$card || form || event.defaultPrevented) return;
		// Only on the card itself, not the list beside it, the window's bars or text you edit.
		const target = event.target as HTMLElement;
		if (
			target.isContentEditable ||
			target.closest('a, input, textarea, header, footer, .list, .toolbar')
		)
			return;
		event.preventDefault();
		void showMenu(
			cardMenuItems($card, {
				extend: () => (form = 'extend'),
				split: () => (form = 'split'),
				skip,
				retire,
				unretire
			}),
			event.clientX,
			event.clientY
		);
	}

	function closeForm(message = '') {
		form = null;
		notice = message;
	}
</script>

<svelte:window {onkeydown} />
<svelte:document {oncontextmenu} />

<!-- null means not found; undefined means still loading. -->
{#if $card === null}
	<p class="muted">{m.card_not_found()}</p>
{:else if $card}
	<p class="muted small">{dueLabel($card)}</p>

	<div class="prompt-row" class:image-only={!starAfterWords} bind:this={promptRow}>
		<MarkdownInput
			bind:element={promptInput}
			bind:value={promptDraft}
			singleLine
			onenter={() => promptInput?.blur()}
			oncommit={savePrompt}
			onkeydown={blurOnModEnter}
			class="prompt-text"
			style="padding-right: {STAR_ROOM}"
			placeholder={m.card_prompt()}
			aria-label={m.card_prompt()}
		/>
		{#if !$card.retired && starAfterWords}
			<span
				class="prompt-text star-slot"
				style:left="{starAt?.left ?? 0}px"
				style:top="{starAt?.top ?? 0}px"
				style:visibility={starAt ? undefined : 'hidden'}
			>
				<span class="star-size"><KeyStar {id} key={$card.key} /></span>
			</span>
		{/if}
	</div>
	{#if promptImages.length}
		<div class="prompt-images">
			{#each promptImages as imageId, index (imageId)}
				<div class="image-row">
					<figure>
						<Markdown text={imageSnippet(imageId)} />
						<button type="button" class="quiet remove-image" onclick={() => removeImage(imageId)}>
							{m.common_remove()}
						</button>
					</figure>
					{#if index === 0 && !starAfterWords && !$card.retired}
						<span class="prompt-text image-star">
							<span class="star-size"><KeyStar {id} key={$card.key} /></span>
						</span>
					{/if}
				</div>
			{/each}
		</div>
	{/if}

	<!-- The card's back: the answer you count as right, straight under its prompt. -->
	<div class="answer">
		{#if chosenAnswer?.text}
			<EditableAnswer
				text={chosenAnswer.text}
				onsave={(text: string) => editAnswer(id, chosenAnswer.id, text)}
			/>
		{:else}
			<p class="muted">{m.card_no_answer_yet()}</p>
		{/if}
	</div>

	<div class="field tags">
		<span>{m.card_tags()}</span>
		<TagInput
			label={m.card_tags()}
			bare
			value={$card.tags}
			onchange={(tags: string[]) => editCard(id, { tags })}
		/>
	</div>

	{#if form || notice || !desktop}
		<section class="actions">
			{#if form === 'extend'}
				<ExtendForm
					cardId={id}
					ondone={() => closeForm(m.card_follow_up_added())}
					oncancel={() => closeForm()}
				/>
			{:else if form === 'split'}
				<SplitForm
					card={$card}
					ondone={() => closeForm(m.card_split_done())}
					oncancel={() => closeForm()}
				/>
			{:else}
				{#if notice}
					<p class="muted">{notice}</p>
				{/if}
				<!-- The desktop app has these in the Card menu and on right-click instead. -->
				{#if !desktop}
					<div class="buttons">
						<button onclick={() => (form = 'extend')}>{m.card_extend()} <kbd>e</kbd></button>
						{#if !$card.retired}
							<button onclick={() => (form = 'split')}>{m.card_split()} <kbd>s</kbd></button>
							{#if canSkip}<button onclick={skip}>{m.card_skip_today()} <kbd>-</kbd></button>{/if}
							<button onclick={retire}>{m.card_retire()} <kbd>x</kbd></button>
						{:else}
							<button onclick={unretire}>{m.card_unretire()} <kbd>x</kbd></button>
						{/if}
						<button onclick={showInfo}>{m.card_info_button()} <kbd>i</kbd></button>
					</div>
				{/if}
			{/if}
		</section>
	{/if}

	{#if $parent || $children?.length}
		<section>
			<h2>{m.card_related()}</h2>
			<ul class="related">
				{#if $parent}
					<li>
						<span class="muted small">{m.card_parent()}</span>
						<a href={resolve('/cards/[id]', { id: $parent.id })}>{toPlainText($parent.prompt)}</a>
					</li>
				{/if}
				{#each $children ?? [] as child (child.id)}
					<li>
						<span class="muted small">{m.card_child()}</span>
						<a href={resolve('/cards/[id]', { id: child.id })}>{toPlainText(child.prompt)}</a>
					</li>
				{/each}
			</ul>
		</section>
	{/if}

	{#if pastAnswers.length}
		<section>
			<h2>{m.card_past_answers()}</h2>
			<!-- Newest first; each starts with its date and outcome, so you see where one ends. -->
			<ol class="history">
				{#each pastAnswers as answer (answer.id)}
					{@const recalled = recalledById.get(answer.id)}
					<li>
						<p class="muted small meta">
							<span>{formatDate(answer.at)}</span>
							{#if recalled !== undefined}
								<span>{recalled ? m.card_got_it() : m.card_missed()}</span>
							{/if}
							{#if answer.text}
								<button class="quiet mark" onclick={() => chooseAnswer(id, answer.id)}>
									{m.card_mark_as_right()}
								</button>
							{/if}
						</p>
						{#if answer.text}
							<Markdown text={answer.text} />
						{:else}
							<p class="muted">{m.card_no_answer()}</p>
						{/if}
						{#if answer.mistake}
							<div class="mistake">
								<p class="muted small">{m.card_got_wrong()}</p>
								<Markdown text={answer.mistake} />
							</div>
						{/if}
					</li>
				{/each}
			</ol>
		</section>
	{/if}

	{#if !desktop}
		<!-- Closes with Esc, Done or a tap outside it. -->
		<dialog
			class="info-dialog"
			bind:this={infoDialog}
			aria-label={m.card_info_dialog()}
			onclick={(event) => event.target === infoDialog && infoDialog.close()}
		>
			<CardInfo card={$card} />
			<form method="dialog">
				<button>{m.common_done()}</button>
			</form>
		</dialog>
	{/if}
{/if}

<style>
	.prompt-images {
		display: grid;
		gap: var(--space-3);
		margin-top: var(--space-3);
	}

	.image-row {
		display: flex;
		align-items: flex-start;
	}

	figure {
		position: relative;
		min-width: 0;
		margin: 0;
	}

	.image-star {
		flex: none;
		margin-left: 0.3em;
		line-height: 1;
	}

	.remove-image {
		position: absolute;
		top: var(--space-2);
		right: var(--space-2);
		padding: var(--space-1) var(--space-2);
		border-radius: var(--radius-sm);
		background: var(--color-background);
	}

	@media (hover: hover) {
		figure:not(:hover, :focus-within) .remove-image {
			visibility: hidden;
		}
	}

	.answer {
		margin-top: var(--space-6);
		/* The back of the card reads one step larger than the rest of the page. */
		font-size: var(--text-md);
	}

	.tags {
		margin-top: var(--space-6);
	}

	/* The star follows the prompt's last word, as in the list, wherever the field wraps it. */
	.prompt-row {
		position: relative;
	}

	.star-slot {
		position: absolute;
		display: inline-block;
		margin-left: 0.3em;
	}

	/* An image-only prompt: the empty field opens when pointed at. */
	.prompt-row.image-only:not(:hover, :focus-within) {
		height: var(--space-3);
		overflow: hidden;
		opacity: 0;
	}

	/* Smaller than the words, raised to sit level with them. */
	.star-size {
		position: relative;
		top: -0.15em;
		font-size: 0.75em;
	}

	.prompt-row > :global(:first-child) {
		flex: 1;
		min-width: 0;
	}

	.actions {
		margin-top: var(--space-6);
	}

	section {
		display: grid;
		gap: var(--space-4);
		margin-top: var(--space-12);
	}

	ol,
	ul {
		display: grid;
		list-style: none;
		padding: 0;
		margin: 0;
	}

	.related {
		gap: var(--space-2);
	}

	.related li {
		display: flex;
		align-items: baseline;
		gap: var(--space-2);
	}

	.history {
		gap: var(--space-6);
	}

	.history li {
		display: grid;
		gap: var(--space-1);
	}

	.mistake {
		margin-top: var(--space-1);
		padding-left: var(--space-3);
		border-left: 2px solid var(--color-surface);
	}

	.meta {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: var(--space-3);
	}

	.meta .mark {
		padding: 0;
		font-size: inherit;
	}

	/* With a pointer, the choice shows on the answer you point at. */
	@media (hover: hover) {
		li:not(:hover, :focus-within) .mark {
			visibility: hidden;
		}
	}

	.small {
		font-size: var(--text-sm);
	}

	/* A sheet at the bottom of a phone; a small panel in the middle of a wider screen. */
	.info-dialog {
		display: none;
		gap: var(--space-6);
		width: 100%;
		max-width: 100%;
		margin: auto auto 0;
		padding: var(--space-6) var(--space-6) max(var(--space-6), env(safe-area-inset-bottom));
		border: none;
		border-radius: var(--radius-md) var(--radius-md) 0 0;
		background: var(--color-surface);
		color: var(--color-text);
		box-shadow: 0 4px 24px rgb(0 0 0 / 0.2);
	}

	.info-dialog[open] {
		display: grid;
	}

	.info-dialog::backdrop {
		background: rgb(0 0 0 / 0.3);
	}

	.info-dialog form {
		display: flex;
		justify-content: flex-end;
		margin: 0;
	}

	@media (min-width: 40rem) {
		.info-dialog {
			width: 22rem;
			margin: auto;
			border-radius: var(--radius-md);
		}
	}
</style>
