<script lang="ts">
	import { liveQuery } from 'dexie';
	import { fade } from 'svelte/transition';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import {
		chooseAnswer,
		editCard,
		noteMistake,
		retireCard,
		reviewCard,
		savePinnedTags,
		skipCard,
		undoReview,
		unretireCard
	} from '#lib/actions.ts';
	import ExtendForm from '#lib/components/ExtendForm.svelte';
	import Markdown from '#lib/components/Markdown.svelte';
	import Menu from '#lib/components/Menu.svelte';
	import MarkdownInput from '#lib/components/MarkdownInput.svelte';
	import SplitForm from '#lib/components/SplitForm.svelte';
	import { getChosenAnswer, isStruggling, lastMistake } from '#lib/core/project.ts';
	import type { Card } from '#lib/core/types.ts';
	import { availableAt, COOLDOWN_MINUTES as cooldown } from '#lib/core/scheduler.ts';
	import { recalledInterval } from '#lib/core/exams.ts';
	import KeyStar from '#lib/components/KeyStar.svelte';
	import {
		allExams,
		allTags,
		getCard,
		pinnedTags,
		searchCards,
		todaysQueue
	} from '#lib/db/queries.ts';
	import { embedCards } from '#lib/embedding.ts';
	import { haptics } from '#lib/haptics.ts';
	import {
		checkAnswer,
		planCheck,
		planLine,
		diagnose,
		readCard,
		type Cause,
		type Check
	} from '#lib/model.ts';
	import { toPlainText } from '#lib/markdown.ts';
	import { isBig } from '#lib/hints.ts';
	import { closestTo } from '#lib/similarity.ts';
	import { cardMenu } from '#lib/card-menu.svelte.ts';
	import { formatInterval } from '#lib/format.ts';
	import { isModEnter, isTyping, submitOnModEnter } from '#lib/keys.ts';
	import { session } from '#lib/session.svelte.ts';
	import { appLayout } from '#lib/layout.svelte.ts';

	const pinned = liveQuery(() => pinnedTags());
	const exams = liveQuery(() => allExams());
	const tags = liveQuery(() => allTags());

	// The same menu as the card list's filter, except that several tags can be pinned at once.
	const tagItems = $derived.by(() => {
		const current = $pinned ?? [];
		const names = [...new Set([...($tags ?? []), ...current])].sort();
		return [
			{ label: 'All tags', checked: !current.length, onSelect: () => savePinnedTags([]) },
			...names.map((name) => ({
				label: name,
				checked: current.includes(name),
				onSelect: () =>
					savePinnedTags(
						current.includes(name) ? current.filter((t) => t !== name) : [...current, name]
					)
			}))
		];
	});
	let queue = $state<Card[] | null>(null);
	let currentId = $state<string | null>(null);
	let reviewed = $state(0);
	// A round opens on its start view; starting it goes into focus, with only the card in view.
	let focused = $state(false);
	let now = $state(Date.now());
	let step = $state<'recall' | 'compare' | 'graded'>('recall');
	let answer = $state('');
	// Writes run in the background so fast key presses are never dropped.
	let savedAnswerId: Promise<string> | null = null;
	let savedNote: Promise<unknown> | null = null;
	let missed = $state(false);
	let note = $state('');
	let noted = $state('');
	let noteInput = $state<HTMLTextAreaElement>();
	let form = $state<'extend' | 'split' | null>(null);
	let notice = $state('');
	let answerInput = $state<HTMLTextAreaElement>();
	let editingPrompt = $state(false);
	let promptDraft = $state('');
	let promptInput = $state<HTMLTextAreaElement>();
	// Cards finished this round, latest last, so ⌘Z can bring them back one by one.
	type Finished = {
		id: string;
		typed: string;
		saved: Promise<string> | null;
		retired: boolean;
		skipped?: Promise<string>;
		revealed?: boolean;
	};
	let finished = $state.raw<Finished[]>([]);
	let undoing = $state(false);

	const card = $derived(queue?.find((c) => c.id === currentId));
	// How long each grade would put the card away, shown on its button.
	const gotItIn = $derived(
		card && step === 'compare'
			? formatInterval(recalledInterval(card, $exams ?? [], Date.now()))
			: ''
	);
	const chosen = $derived(card && getChosenAnswer(card));
	const previousMistake = $derived(card && lastMistake(card));
	const needsNote = $derived(step === 'graded' && missed && !noted);
	// A card missed on several days is offered for rewording instead of more practice.
	const struggling = $derived(step === 'graded' && missed && !!card && isStruggling(card));
	const typed = $derived(answer.trim());
	// What the model makes of the typed answer, where there is one: said in a line, and never
	// a grade. Only strings are read here, so grading, which changes the step and may refold
	// the card, neither asks again nor brings the line back in afresh.
	const revealed = $derived(step !== 'recall');
	const cardPrompt = $derived(card?.prompt ?? '');
	const reference = $derived(chosen?.text ?? '');
	// A miss is when to offer a better card: one that keeps slipping, or one asking for too much.
	const tooBig = $derived(step === 'graded' && missed && !!reference && isBig(reference));
	const suggest = $derived(struggling || tooBig);
	const plan = $derived(revealed && reference && typed ? planCheck(reference, typed) : null);
	let check = $state<Check | null>(null);
	$effect(() => {
		check = null;
		if (!plan || 'line' in plan) return;
		let stale = false;
		void checkAnswer(cardPrompt, plan.reference, plan.typed).then((result) => {
			if (!stale) check = result;
		});
		return () => {
			stale = true;
		};
	});
	const checkSays = $derived(plan ? planLine(plan, check) : '');

	// Why a struggling card keeps slipping, judged from the answers it was missed with and the
	// card it is closest to, which is often the one it gets mixed up with.
	let cause = $state<Cause | null>(null);
	let confusedWith = $state<Card | null>(null);
	$effect(() => {
		cause = null;
		confusedWith = null;
		if (!struggling || !card || !chosen) return;
		const [target, reference] = [card, chosen.text];
		let stale = false;
		void (async () => {
			// Cards folded before answers kept their grade count every answer but the right one.
			const misses = target.answers
				.filter(
					(a) =>
						a.text &&
						(a.recalled === false || (a.recalled === undefined && a.id !== target.answerId))
				)
				.map((a) => toPlainText(a.text) + (a.mistake ? ` (noted: ${toPlainText(a.mistake)})` : ''));
			if (!misses.length) return;
			const others = (await searchCards()).filter((c) => c.id !== target.id);
			const vectors = await embedCards([target, ...others]);
			const other = closestTo(target, others, { minScore: 0.2 }, vectors)?.card;
			const otherText = other
				? `${toPlainText(other.prompt)} — ${toPlainText(getChosenAnswer(other)?.text ?? '')}`
				: '';
			const result = await diagnose(
				toPlainText(target.prompt),
				toPlainText(reference),
				misses,
				otherText
			);
			if (stale) return;
			cause = result;
			confusedWith = result === 'confused' ? (other ?? null) : null;
		})();
		return () => {
			stale = true;
		};
	});

	// Old cards whose answer is a figure that dates (a guideline, a dose) say when they were
	// written, so an outdated answer is not learned as current.
	const DATES_AFTER_DAYS = 180;
	let writtenIn = $state('');
	const createdAt = $derived(card?.createdAt ?? 0);
	$effect(() => {
		writtenIn = '';
		if (!reference || Date.now() - createdAt < DATES_AFTER_DAYS * 86_400_000) return;
		const written = createdAt;
		let stale = false;
		void readCard(toPlainText(cardPrompt), toPlainText(reference)).then((reading) => {
			if (stale || !reading?.changes) return;
			writtenIn = new Date(written).toLocaleDateString(undefined, {
				month: 'long',
				year: 'numeric'
			});
		});
		return () => {
			stale = true;
		};
	});

	const canUseMine = $derived(
		step === 'compare' && !!chosen && typed !== '' && typed !== chosen.text.trim()
	);
	const nextAt = $derived(
		queue?.length ? Math.min(...queue.map((c) => availableAt(c, cooldown))) : null
	);
	const total = $derived(reviewed + (queue?.length ?? 0));

	// In focus the title bar holds Close and the count; otherwise, on the desktop, the tag menu.
	const inFocus = $derived(focused && !!queue?.length);
	$effect(() => {
		session.focus = inFocus;
		session.start = inFocus ? undefined : appLayout.current ? tagMenu : undefined;
		session.end = inFocus ? doneButton : undefined;
		session.title = inFocus && card ? count : undefined;
		return () => {
			session.focus = false;
			session.start = undefined;
			session.end = undefined;
			session.title = undefined;
		};
	});

	const waitMinutes = $derived(
		nextAt === null ? 0 : Math.max(1, Math.ceil((nextAt - now) / 60_000))
	);

	$effect(() => {
		if ($pinned) void load($pinned);
	});

	// Once the queue is empty, cards that come due (synced in, captured, a new day)
	// start a new round by themselves, so there is nothing to check by hand.
	const due = liveQuery(async () => (await todaysQueue(await pinnedTags())).length);

	$effect(() => {
		if ($due && queue?.length === 0 && !undoing) void load();
	});

	$effect(() => {
		if (step === 'recall') answerInput?.focus();
	});

	$effect(() => {
		if (needsNote) noteInput?.focus();
	});

	$effect(() => {
		const timer = setInterval(() => {
			now = Date.now();
			if (!currentId) pick();
		}, 10_000);
		return () => clearInterval(timer);
	});

	async function load(tags = $pinned ?? []) {
		queue = await todaysQueue(tags);
		reviewed = 0;
		finished = [];
		focused = false;
		pick();
	}

	function pick() {
		now = Date.now();
		currentId = queue?.find((c) => availableAt(c, cooldown) <= now)?.id ?? null;
		reset();
	}

	function reset() {
		step = 'recall';
		answer = '';
		savedAnswerId = null;
		savedNote = null;
		missed = false;
		note = '';
		noted = '';
		form = null;
		notice = '';
	}

	// A missed card goes to the back of the queue and comes up again once it has cooled down.
	async function next({ retired = false, undoable = true } = {}) {
		if (!queue || !card || needsNote) return;
		const [id, saved, savedMistake, requeue] = [card.id, savedAnswerId, savedNote, missed];
		const done = { id, typed, saved, retired };
		queue = queue.filter((c) => c.id !== id);
		reviewed += 1;
		if (requeue && saved) {
			await saved;
			await savedMistake;
			const updated = await getCard(id);
			if (updated && !updated.retired) queue = [...queue, updated];
		}
		finished = undoable ? [...finished, done] : [];
		pick();
	}

	async function refresh(cardId: string) {
		const updated = await getCard(cardId);
		if (updated && queue) queue = queue.map((c) => (c.id === cardId ? updated : c));
	}

	// On a graded card ⌘Z takes back the grade; before typing the next answer, or once the
	// round is over, it brings back the card before, retired or not, to be graded again.
	const canUndo = $derived(
		!!queue &&
			!(card && !focused) &&
			!form &&
			!undoing &&
			(card ? step !== 'recall' || (!answer && finished.length > 0) : finished.length > 0)
	);

	async function undo() {
		if (!canUndo || !queue) return;
		haptics.tick();
		undoing = true;
		focused = true;
		try {
			// Revealed but not graded: back to the answer, to change it.
			if (card && step === 'compare') {
				step = 'recall';
				return;
			}
			if (card && step === 'graded') {
				const [cardId, saved, typedAnswer] = [card.id, savedAnswerId, answer];
				reset();
				answer = typedAnswer;
				step = 'compare';
				if (saved) await undoReview(cardId, await saved);
				await refresh(cardId);
				return;
			}
			const last = finished.at(-1)!;
			finished = finished.slice(0, -1);
			if (last.retired) await unretireCard(last.id);
			if (last.saved) await undoReview(last.id, await last.saved);
			if (last.skipped) await undoReview(last.id, await last.skipped);
			const updated = await getCard(last.id);
			if (!updated) return;
			queue = [updated, ...queue.filter((c) => c.id !== last.id)];
			reviewed = Math.max(0, reviewed - 1);
			currentId = last.id;
			reset();
			answer = last.typed;
			if (last.saved || last.revealed) step = 'compare';
		} finally {
			undoing = false;
		}
	}

	function grade(recalled: boolean) {
		if (!card || step !== 'compare' || (recalled && !typed)) return;
		const cardId = card.id;
		savedAnswerId = reviewCard(cardId, typed, recalled);
		// The miss may be the one that shows the card is struggling.
		if (!recalled) void savedAnswerId.then(() => refresh(cardId));
		missed = !recalled;
		// Got it carries straight on; only a miss stays, for its note and a better card.
		if (recalled) {
			haptics.success();
			void next();
			return;
		}
		haptics.error();
		step = 'graded';
	}

	// The note saved, a missed card goes on by itself unless it has a better card to offer.
	async function saveNote(event: SubmitEvent) {
		event.preventDefault();
		if (!card || !savedAnswerId || !note.trim()) return;
		const [cardId, answerId] = [card.id, savedAnswerId];
		noted = note.trim();
		const saved = answerId.then((id) => noteMistake(cardId, id, noted));
		savedNote = saved;
		await saved;
		await refresh(cardId);
		if (card?.id === cardId && step === 'graded' && !suggest && !form) void next();
	}

	// Right, in other words: the answer counts as the card's answer.
	function useMine() {
		if (!card || !canUseMine) return;
		const cardId = card.id;
		const saved = reviewCard(cardId, typed, true);
		savedAnswerId = saved;
		haptics.success();
		void saved.then((id) => chooseAnswer(cardId, id));
		void next();
	}

	// Clicking the prompt edits it in place; it is saved when the field loses focus.
	function editPrompt() {
		if (!card || form) return;
		promptDraft = card.prompt;
		editingPrompt = true;
	}

	$effect(() => {
		if (editingPrompt) promptInput?.focus();
	});

	async function savePrompt(value: string) {
		const prompt = value.trim();
		if (!card || !prompt || prompt === card.prompt) return;
		const [cardId, wasStruggling] = [card.id, struggling];
		await editCard(cardId, { prompt });
		await refresh(cardId);
		if (wasStruggling) notice = 'Reworded. Its misses start afresh.';
	}

	function onPromptKeydown(event: KeyboardEvent & { currentTarget: HTMLTextAreaElement }) {
		if (event.key !== 'Escape' && !isModEnter(event)) return;
		event.preventDefault();
		event.stopPropagation();
		if (event.key === 'Escape') promptDraft = card?.prompt ?? promptDraft;
		event.currentTarget.blur();
	}

	// Off the card, Space or Enter carries on: starting, or not waiting out the break.
	function carryOn() {
		if (!focused) focused = true;
		// currentId is still set while next() waits to put a missed card back.
		else if (!card && !currentId && queue?.length) {
			now = Date.now();
			currentId = [...queue].sort((a, b) => availableAt(a, cooldown) - availableAt(b, cooldown))[0]
				.id;
			reset();
		}
	}

	// Not today: the card comes back on the next study day, its memory as it was.
	function skip() {
		if (!queue || !card || step === 'graded') return;
		haptics.tick();
		const id = card.id;
		const done = { id, typed, saved: null, retired: false, revealed: step === 'compare' };
		queue = queue.filter((c) => c.id !== id);
		reviewed += 1;
		finished = [...finished, { ...done, skipped: skipCard(id) }];
		pick();
	}

	function retire() {
		if (!card) return;
		haptics.tick();
		void retireCard(card.id);
		missed = false;
		void next({ retired: true });
	}

	// The desktop app's Card menu: retiring works on any card in front of you, skipping
	// before it is graded, extending and splitting once it has been, as their keys do.
	cardMenu(() => {
		if (!card || !focused || form || needsNote) return {};
		if (step === 'recall') return { skip, retire };
		if (step === 'compare')
			return { skip, extend: () => (form = 'extend'), split: () => (form = 'split'), retire };
		return { extend: () => (form = 'extend'), split: () => (form = 'split'), retire };
	});

	// Once revealed, the card can be changed before it is graded; Got it moves on.
	const cardKeys: Record<string, () => void> = {
		r: editPrompt,
		e: () => (form = 'extend'),
		s: () => (form = 'split'),
		x: retire
	};

	const gradedKeys: Record<string, () => void> = {
		r: editPrompt,
		e: () => (form = 'extend'),
		s: () => (form = 'split'),
		x: retire,
		' ': () => void next(),
		Enter: () => void next()
	};

	// ⌘Z in an empty answer or note has no typing to take back, so it undoes the review.
	function isUndo(event: KeyboardEvent) {
		if (event.key.toLowerCase() !== 'z' || event.shiftKey || event.altKey) return false;
		if (!(event.metaKey || event.ctrlKey)) return false;
		return !isTyping(event) || !(event.target as HTMLTextAreaElement).value;
	}

	function onkeydown(event: KeyboardEvent) {
		if (editingPrompt) return;
		const onControl = (event.target as HTMLElement).closest('button, a');
		if (
			(!focused || !card) &&
			[' ', 'Enter'].includes(event.key) &&
			!onControl &&
			!isTyping(event)
		) {
			if (event.metaKey || event.ctrlKey || event.altKey || !queue?.length) return;
			event.preventDefault();
			carryOn();
			return;
		}
		if (isUndo(event)) {
			if (!canUndo) return;
			event.preventDefault();
			void undo();
			return;
		}
		// An open menu or tag suggestion list takes Escape first.
		if (event.key === 'Escape' && inFocus && !document.querySelector('.menu')) {
			event.preventDefault();
			if (form) form = null;
			else focused = false;
			return;
		}
		if (isModEnter(event)) {
			if (step !== 'recall' || form) return;
			event.preventDefault();
			haptics.tick();
			step = 'compare';
			return;
		}
		const plain = !event.metaKey && !event.ctrlKey && !event.altKey;
		// Minus skips, also from the answer field while it is still empty.
		if (event.key === '-' && plain && step !== 'graded' && !form && focused) {
			const target = event.target as HTMLElement;
			if (!isTyping(event) || (target === answerInput && !answerInput.value)) {
				event.preventDefault();
				skip();
				return;
			}
		}
		if (isTyping(event) || event.metaKey || event.ctrlKey || event.altKey || form || needsNote)
			return;
		// Enter and Space on a focused button already click it.
		if ((event.target as HTMLElement).closest('button, a') && [' ', 'Enter'].includes(event.key))
			return;

		const action =
			step === 'compare'
				? { y: () => grade(true), n: () => grade(false), u: useMine, ...cardKeys }[event.key]
				: step === 'graded'
					? gradedKeys[event.key]
					: undefined;
		if (!action) return;
		event.preventDefault();
		action();
	}
</script>

<svelte:window {onkeydown} />

{#snippet tagMenu()}
	<Menu
		label={$pinned?.length ? $pinned.join(', ') : 'All tags'}
		items={tagItems}
		triggerClass="quiet"
	/>
{/snippet}

<!-- As a Mac toolbar ends a mode: a plain Done at the trailing edge. -->
{#snippet doneButton()}
	<button type="button" class="quiet" title="Done (Esc)" onclick={() => (focused = false)}>
		Done
	</button>
{/snippet}

<!-- A window title and subtitle: what is being reviewed, and how far along. -->
{#snippet count()}
	<span class="window-title">{$pinned?.length ? $pinned.join(', ') : 'Review'}</span>
	<span class="window-subtitle">{Math.min(reviewed + 1, total)} of {total}</span>
{/snippet}

<!-- On the phone, off the card, the tag menu sits atop the page. -->
{#snippet tagBar()}
	{#if !appLayout.current}
		<div class="session-bar">{@render tagMenu()}</div>
	{/if}
{/snippet}

{#snippet controls()}
	<div
		class="progress full"
		role="progressbar"
		aria-label="Cards reviewed"
		aria-valuemin={0}
		aria-valuemax={total}
		aria-valuenow={reviewed}
		title="{reviewed + 1} / {total}"
	>
		<div style:width="{(reviewed / total) * 100}%"></div>
	</div>
{/snippet}

{#if !queue}
	<p class="muted">Loading</p>
{:else if queue.length && !focused}
	{@render tagBar()}
	{@const cards = queue.length === 1 ? 'card' : 'cards'}
	{@const inTags = $pinned?.length ? ` in ${$pinned.join(', ')}` : ''}
	<section class="empty-state">
		{#if reviewed}
			<h1>Paused</h1>
			<p>{queue.length} {cards} left{inTags}.</p>
		{:else}
			<h1>{queue.length} {cards} due</h1>
			<p>{inTags ? `Today's review${inTags}.` : "Today's review."}</p>
		{/if}
		<div class="buttons">
			<button class="primary" onclick={carryOn}>
				{reviewed ? 'Resume' : 'Start'} <kbd>Space</kbd>
			</button>
		</div>
	</section>
{:else if !card && queue.length}
	{@render tagBar()}
	<section class="empty-state">
		<h1>Take a break</h1>
		<p>
			{queue.length}
			{queue.length === 1 ? 'card comes' : 'cards come'} back in {waitMinutes}
			{waitMinutes === 1 ? 'minute' : 'minutes'}.
		</p>
		<div class="buttons">
			{#if canUndo}<button onclick={undo}>Undo <kbd>⌘ Z</kbd></button>{/if}
			<button class="primary" onclick={carryOn}>Review now <kbd>Space</kbd></button>
		</div>
	</section>
{:else if !card}
	{@render tagBar()}
	<section class="empty-state">
		<h1>
			{$pinned?.length ? `Done with ${$pinned.join(', ')} for today` : 'Done for today'}
		</h1>
		<p>Cards that come due will appear here.</p>
		<div class="buttons">
			<button onclick={() => goto(resolve('/capture'))}>New card</button>
			{#if canUndo}<button onclick={undo}>Undo <kbd>⌘ Z</kbd></button>{/if}
		</div>
	</section>
{:else}
	{@render controls()}
	<div class="prompt">
		{#if editingPrompt}
			<MarkdownInput
				bind:element={promptInput}
				bind:value={promptDraft}
				singleLine
				onenter={() => promptInput?.blur()}
				oncommit={savePrompt}
				onkeydown={onPromptKeydown}
				onblur={() => (editingPrompt = false)}
				class="prompt-text"
				aria-label="Prompt"
			/>
		{:else}
			<!-- svelte-ignore a11y_click_events_have_key_events -->
			<div
				class="prompt-view"
				role="button"
				tabindex="-1"
				title="Click to edit"
				onclick={(event) => {
					if (!(event.target as HTMLElement).closest('a, img')) editPrompt();
				}}
			>
				<Markdown class="prompt-text" text={card.prompt} />
			</div>
		{/if}
		<!-- Right after the prompt, as in the card list: filled for a key card. -->
		{#if !editingPrompt}
			<span class="star-size">
				<KeyStar
					id={card.id}
					key={card.key}
					onchange={(key: boolean) =>
						(queue = queue?.map((c) => (c.id === card.id ? { ...c, key } : c)) ?? null)}
				/>
			</span>
		{/if}
	</div>
	{#if writtenIn}
		<p class="written muted" in:fade={{ duration: 160 }}>
			Written in {writtenIn}. It may have changed since.
		</p>
	{/if}

	{#if step === 'recall'}
		<form
			id="recall"
			onsubmit={(event) => {
				event.preventDefault();
				haptics.tick();
				step = 'compare';
			}}
		>
			<MarkdownInput
				bind:element={answerInput}
				bind:value={answer}
				placeholder="Your answer"
				aria-label="Your answer"
			/>
		</form>
	{:else}
		<div class="compare" in:fade={{ duration: 160 }}>
			<section>
				<h2 class="muted">Your answer</h2>
				{#if typed}
					<Markdown text={typed} />
				{:else}
					<p class="muted">No answer</p>
				{/if}
			</section>
			<section>
				<h2 class="muted">Answer</h2>
				{#if chosen}
					<Markdown text={chosen.text} />
				{:else}
					<p class="muted">No answer yet. Yours becomes the reference.</p>
				{/if}
			</section>
			{#if checkSays}
				<p class="check muted" in:fade={{ duration: 160 }}>{checkSays}</p>
			{/if}
			{#if previousMistake}
				<section>
					<h2 class="muted">Last time you got wrong</h2>
					<Markdown text={previousMistake} />
				</section>
			{/if}
		</div>

		{#if form === 'extend'}
			<ExtendForm
				cardId={card.id}
				prompt={noted}
				ondone={() => {
					form = null;
					notice = 'Follow-up card added.';
				}}
				oncancel={() => (form = null)}
			/>
		{:else if form === 'split'}
			<SplitForm
				{card}
				ondone={() => {
					missed = false;
					void next({ undoable: false });
				}}
				oncancel={() => (form = null)}
			/>
		{:else}
			{#if needsNote}
				<form id="note" onsubmit={saveNote}>
					<MarkdownInput
						bind:element={noteInput}
						bind:value={note}
						onkeydown={submitOnModEnter}
						placeholder="What did you get wrong?"
						aria-label="What did you get wrong?"
					/>
				</form>
			{/if}
			{#if suggest}
				<section class="struggling">
					<p class="muted">
						{#if !struggling}
							That is a lot for one card. Smaller cards are easier to keep.
						{:else}
							Missed on {card.missDays} days now.
							{#if cause === 'confused' && confusedWith}
								Your answers belong to another card; sharper prompts keep the two apart:
							{:else if cause === 'ambiguous'}
								Your answers fit the prompt too. A prompt that asks for exactly this should help.
							{:else if cause === 'tooBig'}
								Each time you had part of it. Split into smaller cards, it should stick.
							{:else if cause === 'notUnderstood'}
								It may not be understood yet. An example in the answer can help, or retire it for
								now.
							{:else}
								A card that keeps slipping usually needs rewording, not more practice.
							{/if}
						{/if}
					</p>
					{#if struggling && cause === 'confused' && confusedWith}
						{@const otherAnswer = getChosenAnswer(confusedWith)?.text}
						<p class="snippet muted">
							{toPlainText(confusedWith.prompt)}{otherAnswer
								? ` — ${toPlainText(otherAnswer)}`
								: ''}
						</p>
					{/if}
					<div class="buttons">
						<button class="quiet" onclick={editPrompt}>
							Reword {#if !needsNote}<kbd>r</kbd>{/if}
						</button>
						<button class="quiet" onclick={() => (form = 'split')}>
							Split {#if !needsNote}<kbd>s</kbd>{/if}
						</button>
						{#if struggling}
							<button class="quiet" onclick={retire}>
								Retire {#if !needsNote}<kbd>x</kbd>{/if}
							</button>
						{/if}
					</div>
				</section>
			{:else if notice && !needsNote}
				<p class="muted">{notice}</p>
			{/if}
		{/if}
	{/if}

	{#if !form}
		<div class="buttons action-bar">
			{#if step === 'recall'}
				<button type="submit" form="recall" class="primary">Reveal <kbd>⌘ Enter</kbd></button>
			{:else if step === 'compare'}
				<Menu
					label="More"
					items={[
						...(canUseMine ? [{ label: 'Use my answer', shortcut: 'u', onSelect: useMine }] : []),
						{ label: 'Reword', shortcut: 'r', onSelect: editPrompt },
						{ label: 'Extend', shortcut: 'e', onSelect: () => (form = 'extend') },
						{ label: 'Split', shortcut: 's', onSelect: () => (form = 'split') },
						{ label: 'Retire', shortcut: 'x', onSelect: retire }
					]}
				/>
				<button onclick={() => grade(false)}>
					Missed <span class="interval">{cooldown} min</span> <kbd>n</kbd>
				</button>
				<button class="primary" disabled={!typed} onclick={() => grade(true)}>
					Got it <span class="interval">{gotItIn}</span> <kbd>y</kbd>
				</button>
			{:else if needsNote}
				<button onclick={undo}>Undo <kbd>⌘ Z</kbd></button>
				<button type="submit" form="note" class="primary" disabled={!note.trim()}>
					Save <kbd>⌘ Enter</kbd>
				</button>
			{:else}
				<Menu
					label="More"
					items={[
						{ label: 'Undo', onSelect: undo },
						{ label: 'Reword', shortcut: 'r', onSelect: editPrompt },
						{ label: 'Extend', shortcut: 'e', onSelect: () => (form = 'extend') },
						{ label: 'Split', shortcut: 's', onSelect: () => (form = 'split') },
						{ label: 'Retire', shortcut: 'x', onSelect: retire }
					]}
				/>
				<button class="primary" onclick={() => void next()}>Next <kbd>Space</kbd></button>
			{/if}
		</div>
	{/if}
{/if}

<style>
	.progress {
		height: 2px;
		background: var(--color-surface);
	}

	.progress > div {
		height: 100%;
		background: var(--color-text);
		transition: width 0.3s ease-out;
	}

	.session-bar {
		display: flex;
		justify-content: space-between;
		margin-bottom: var(--space-6);
		font-size: var(--text-sm);
	}

	/* In the window layout the bar spans the window, the progress right under the title
	   bar and the count and Close at its edges. The content is centered in a window-wide
	   main, so half its width less half the window reaches the edge. */
	.full {
		margin-inline: calc(50% - 50vw);
	}

	/* Up past main's top padding, onto the title bar's bottom edge. */
	.progress.full {
		margin-top: calc(-1 * var(--space-6) - 1px);
	}

	.progress {
		margin-bottom: var(--space-6);
	}

	.window-title,
	.window-subtitle {
		display: block;
		text-align: center;
		line-height: 1.25;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.window-title {
		font-weight: 600;
		color: var(--color-text);
	}

	.window-subtitle {
		font-size: 0.85em;
		font-variant-numeric: tabular-nums;
		color: var(--color-muted);
	}

	.prompt {
		margin-bottom: var(--space-8);
	}

	/* Same box as the textarea it turns into, so clicking to edit doesn't shift the text. */
	.prompt-view {
		min-width: 0;
		padding-block: var(--space-2);
		cursor: text;
	}

	/* The prompt and its star on one line; the field takes the line while it is edited. */
	.prompt {
		display: flex;
		align-items: baseline;
		gap: var(--space-2);
	}

	.prompt > :global(:not(.prompt-view, .star-size)) {
		flex: 1;
		min-width: 0;
	}

	/* Smaller than the prompt, raised to sit level with it. */
	.star-size {
		flex: none;
		position: relative;
		top: -0.15em;
		font-size: calc(var(--text-xl) * 0.75);
	}

	/* An empty star shows only while you point at the prompt. */
	@media (hover: hover) {
		.prompt:not(:hover) :global(.key-star:not(.on)) {
			visibility: hidden;
		}
	}

	@media (hover: none) {
		.prompt :global(.key-star:not(.on)) {
			display: none;
		}
	}

	form,
	.compare {
		display: grid;
		gap: var(--space-6);
	}

	.compare {
		margin-bottom: var(--space-8);
	}

	/* Answers read one step larger than the rest of the page. */
	#recall,
	.compare section {
		font-size: var(--text-md);
	}

	h2 {
		font-size: var(--text-sm);
		margin-bottom: var(--space-1);
	}

	/* The model's reading of the answer: one quiet line, not a grade. */
	.check {
		font-size: var(--text-sm);
	}

	.written {
		font-size: var(--text-sm);
		margin-top: calc(-1 * var(--space-4));
		margin-bottom: var(--space-6);
	}

	.snippet {
		font-size: var(--text-sm);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.struggling {
		display: grid;
		gap: var(--space-2);
	}

	.interval {
		font-size: var(--text-sm);
		font-variant-numeric: tabular-nums;
		opacity: 0.6;
	}
</style>
