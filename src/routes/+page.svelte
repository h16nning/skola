<script lang="ts">
	import { liveQuery } from 'dexie';
	import { untrack } from 'svelte';
	import {
		catchUpMore,
		chooseAnswer,
		editAnswer,
		editCard,
		keepDayPlan,
		noteMistake,
		retireCard,
		reviewCard,
		savePinnedTags,
		skipCard,
		undoReview,
		unretireCard
	} from '#lib/actions.ts';
	import ExtendForm from '#lib/components/ExtendForm.svelte';
	import MarkdownInput from '#lib/components/MarkdownInput.svelte';
	import SplitForm from '#lib/components/SplitForm.svelte';
	import AnswerComparison from '#lib/components/review/AnswerComparison.svelte';
	import Prompt from '#lib/components/review/Prompt.svelte';
	import BetterCardHint from '#lib/components/review/BetterCardHint.svelte';
	import ReviewActions from '#lib/components/review/ReviewActions.svelte';
	import ReviewPrompt from '#lib/components/review/ReviewPrompt.svelte';
	import StartView from '#lib/components/review/StartView.svelte';
	import RoundStatus from '#lib/components/review/RoundStatus.svelte';
	import WrittenIn from '#lib/components/review/WrittenIn.svelte';
	import { getChosenAnswer, isStruggling, lastMistake } from '#lib/core/project.ts';
	import type { Card, Effort } from '#lib/core/types.ts';
	import { trackEffort, type EffortTracker } from '#lib/effort.ts';
	import { availableAt, missedCooldown } from '#lib/core/scheduler.ts';
	import { interleave, related } from '#lib/core/queue.ts';
	import { recalledInterval } from '#lib/core/exams.ts';
	import { allExams, getCard, pinnedTags, todaysRound } from '#lib/db/queries.ts';
	import { haptics } from '#lib/haptics.ts';
	import { isBig } from '#lib/hints.ts';
	import { prompts } from '#lib/prompts.svelte.ts';
	import { cardMenu } from '#lib/card-menu.svelte.ts';
	import { formatInterval } from '#lib/format.ts';
	import { isModEnter, isTyping, submitOnModEnter } from '#lib/keys.ts';
	import { hasVoice, voiceSnippet, withoutVoice } from '#lib/markdown.ts';
	import { session } from '#lib/session.svelte.ts';
	import { m } from '#lib/paraglide/messages.js';

	const pinned = liveQuery(() => pinnedTags());
	const exams = liveQuery(() => allExams());

	let queue = $state<Card[] | null>(null);
	let currentId = $state<string | null>(null);
	let reviewed = $state(0);
	// Cards left for later days in a comeback; see todaysRound.
	let behind = $state(0);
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
	let noteInput = $state<HTMLElement>();
	let form = $state<'extend' | 'split' | null>(null);
	let notice = $state('');
	let answerInput = $state<HTMLElement>();
	let editingPrompt = $state(false);
	// Cards finished this round, latest last, so ⌘Z can bring them back one by one.
	type Finished = {
		id: string;
		typed: string;
		saved: Promise<string> | null;
		retired: boolean;
		skipped?: Promise<string>;
		revealed?: boolean;
		effort?: Effort;
	};
	let finished = $state.raw<Finished[]>([]);
	// Null once the measure is no longer fair: the answer was seen or the window left.
	let tracker: EffortTracker | null | undefined;
	let effort = $state.raw<Effort>();
	let undoing = $state(false);

	const card = $derived(queue?.find((c) => c.id === currentId));
	// How long each grade would put the card away, shown on its button.
	const gotItIn = $derived(
		card && step === 'compare'
			? formatInterval(recalledInterval(card, $exams ?? [], Date.now(), effort))
			: ''
	);
	const missIn = $derived(card ? missedCooldown(card, now) : 0);
	const chosen = $derived(card && getChosenAnswer(card));
	const needsNote = $derived(step === 'graded' && missed && !noted);
	// A card missed on several days is offered for rewording instead of more practice.
	const struggling = $derived(step === 'graded' && missed && !!card && isStruggling(card));
	const typed = $derived(answer.trim());
	const reference = $derived(chosen?.text ?? '');
	// A miss is when to offer a better card: one that keeps slipping, or one asking for too much.
	const tooBig = $derived(step === 'graded' && missed && !!reference && isBig(reference));
	const suggest = $derived(prompts.on && (struggling || tooBig));

	const canUseMine = $derived(
		step === 'compare' &&
			!!chosen &&
			typed !== '' &&
			!hasVoice(typed) &&
			typed !== chosen.text.trim()
	);
	const nextAt = $derived(queue?.length ? Math.min(...queue.map((c) => availableAt(c))) : null);
	const total = $derived(reviewed + (queue?.length ?? 0));

	// In focus the title bar holds Close and the count.
	const inFocus = $derived(focused && !!queue?.length);
	$effect(() => {
		session.focus = inFocus;
		session.end = inFocus ? doneButton : undefined;
		session.title = inFocus && card ? count : undefined;
		return () => {
			session.focus = false;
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
	const due = liveQuery(async () => (await todaysRound(await pinnedTags())).cards.length);

	$effect(() => {
		if ($due && queue?.length === 0 && !undoing) void load();
	});

	$effect(() => {
		if (step === 'recall') answerInput?.focus();
	});

	$effect(() => {
		if (step === 'recall' && focused && card?.id)
			untrack(() => {
				if (tracker === undefined) tracker = trackEffort();
			});
	});

	$effect(() => {
		const leave = () => {
			if (document.hidden) tracker = null;
		};
		document.addEventListener('visibilitychange', leave);
		return () => document.removeEventListener('visibilitychange', leave);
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

	// Set when a tag was chosen on the start view: its round opens straight into focus.
	let autostart = false;

	async function load(tags = $pinned ?? []) {
		await keepDayPlan();
		const round = await todaysRound(tags);
		queue = interleave(round.cards);
		behind = round.behind;
		reviewed = 0;
		finished = [];
		focused = autostart && queue.length > 0;
		autostart = false;
		pick();
	}

	// The cards it adds come due, so the effect above starts their round.
	async function catchUp() {
		autostart = true;
		await catchUpMore();
	}

	async function startWith(tags: string[]) {
		const same = tags.join('\n') === ($pinned ?? []).join('\n');
		if (same) return carryOn();
		autostart = true;
		await savePinnedTags(tags);
	}

	let previous: Card | undefined;

	function pick() {
		now = Date.now();
		const ready = queue?.filter((c) => availableAt(c) <= now) ?? [];
		const apart = ready.find((c) => !previous || (c.id !== previous.id && !related(c, previous)));
		currentId = (apart ?? ready[0])?.id ?? null;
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
		tracker = undefined;
		effort = undefined;
	}

	// A missed card goes to the back of the queue and comes up again once it has cooled down.
	async function next({ retired = false, undoable = true } = {}) {
		if (!queue || !card || needsNote) return;
		previous = card;
		const [id, saved, savedMistake, requeue] = [card.id, savedAnswerId, savedNote, missed];
		const done = { id, typed, saved, retired, effort };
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
				// A recording is made again rather than shown as its reference.
				answer = withoutVoice(answer);
				tracker = null;
				effort = undefined;
				step = 'recall';
				return;
			}
			if (card && step === 'graded') {
				const [cardId, saved, typedAnswer, measured] = [card.id, savedAnswerId, answer, effort];
				reset();
				tracker = null;
				effort = measured;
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
			tracker = null;
			effort = last.effort;
			answer = last.typed;
			if (last.saved || last.revealed) step = 'compare';
		} finally {
			undoing = false;
		}
	}

	function reveal() {
		haptics.tick();
		effort = tracker?.result();
		tracker = null;
		step = 'compare';
	}

	// The recording joins anything typed so far, and letting go reveals the card.
	function revealVoice(id: string) {
		if (!card || step !== 'recall') return;
		answer = [answer.trim(), voiceSnippet(id)].filter(Boolean).join('\n\n');
		reveal();
	}

	function grade(recalled: boolean) {
		if (!card || step !== 'compare' || (recalled && !typed)) return;
		const cardId = card.id;
		savedAnswerId = reviewCard(cardId, typed, recalled, effort);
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
		const saved = reviewCard(cardId, typed, true, effort);
		savedAnswerId = saved;
		haptics.success();
		void saved.then((id) => chooseAnswer(cardId, id));
		void next();
	}

	// Clicking the prompt edits it in place; it is saved when the field loses focus.
	function editPrompt() {
		if (!card || form) return;
		editingPrompt = true;
	}

	async function savePrompt(value: string) {
		const prompt = value.trim();
		if (!card || !prompt || prompt === card.prompt) return;
		const [cardId, wasStruggling] = [card.id, struggling];
		await editCard(cardId, { prompt });
		await refresh(cardId);
		if (wasStruggling) notice = m.home_reworded_notice();
	}

	async function saveAnswer(text: string) {
		if (!card || !chosen) return;
		const cardId = card.id;
		await editAnswer(cardId, chosen.id, text);
		await refresh(cardId);
	}

	function setKey(cardId: string, key: boolean) {
		queue = queue?.map((c) => (c.id === cardId ? { ...c, key } : c)) ?? null;
	}

	// Off the card, Space or Enter carries on: starting, or not waiting out the break.
	function carryOn() {
		if (!focused) focused = true;
		// currentId is still set while next() waits to put a missed card back.
		else if (!card && !currentId && queue?.length) {
			now = Date.now();
			currentId = [...queue].sort((a, b) => availableAt(a) - availableAt(b))[0].id;
			reset();
		}
	}

	// Not today: the card comes back on the next study day, its memory as it was.
	function skip() {
		if (!queue || !card || step === 'graded') return;
		haptics.tick();
		previous = card;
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

	const extend = () => (form = 'extend');
	const split = () => (form = 'split');

	// The desktop app's Card menu: retiring works on any card in front of you, skipping
	// before it is graded, extending and splitting once it has been, as their keys do.
	cardMenu(() => {
		if (!card || !focused || form || needsNote) return {};
		if (step === 'recall') return { skip, retire };
		if (step === 'compare') return { skip, extend, split, retire };
		return { extend, split, retire };
	});

	// Once revealed, the card can be changed before it is graded; Got it moves on.
	const cardKeys: Record<string, () => void> = { r: editPrompt, e: extend, s: split, x: retire };

	const gradedKeys: Record<string, () => void> = {
		...cardKeys,
		' ': () => void next(),
		Enter: () => void next()
	};

	// ⌘Z in an empty answer or note has no typing to take back, so it undoes the review.
	function isUndo(event: KeyboardEvent) {
		if (event.key.toLowerCase() !== 'z' || event.shiftKey || event.altKey) return false;
		if (!(event.metaKey || event.ctrlKey)) return false;
		const target = event.target as HTMLElement & { value?: string };
		return !isTyping(event) || !(target.isContentEditable ? target.textContent : target.value);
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
			reveal();
			return;
		}
		const plain = !event.metaKey && !event.ctrlKey && !event.altKey;
		// Minus skips, also from the answer field while it is still empty.
		if (event.key === '-' && plain && step !== 'graded' && !form && focused) {
			const target = event.target as HTMLElement;
			if (!isTyping(event) || (target === answerInput && !answer.trim())) {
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

<!-- As a Mac toolbar ends a mode: a plain Done at the trailing edge. -->
{#snippet doneButton()}
	<button
		type="button"
		class="quiet"
		title={m.home_done_esc_title()}
		onclick={() => (focused = false)}
	>
		{m.common_done()}
	</button>
{/snippet}

<!-- A window title and subtitle: what is being reviewed, and how far along. -->
{#snippet count()}
	<span class="window-title">{$pinned?.length ? $pinned.join(', ') : m.home_review_title()}</span>
	<span class="window-subtitle">
		{m.home_position({ current: Math.min(reviewed + 1, total), total })}
	</span>
{/snippet}

{#if !queue}
	<p class="muted">{m.home_loading()}</p>
{:else if !card || !focused}
	{#if queue.length && !focused}
		<StartView left={queue.length} {reviewed} {behind} pinned={$pinned ?? []} onstart={startWith} />
	{:else}
		<RoundStatus
			state={queue.length && !focused ? 'ready' : queue.length ? 'break' : 'done'}
			left={queue.length}
			{reviewed}
			{behind}
			tags={$pinned ?? []}
			{waitMinutes}
			{canUndo}
			oncarryon={carryOn}
			oncatchup={catchUp}
			onundo={undo}
			onclear={() => savePinnedTags([])}
		/>
	{/if}
{:else}
	<div
		class="progress"
		role="progressbar"
		aria-label={m.home_cards_reviewed()}
		aria-valuemin={0}
		aria-valuemax={total}
		aria-valuenow={reviewed}
		title="{reviewed + 1} / {total}"
	>
		<div style:width="{(reviewed / total) * 100}%"></div>
	</div>
	<ReviewPrompt
		{card}
		bind:editing={editingPrompt}
		onedit={editPrompt}
		onsave={savePrompt}
		onkeychange={(key: boolean) => setKey(card.id, key)}
	/>
	<WrittenIn prompt={card.prompt} {reference} createdAt={card.createdAt} />

	{#if step === 'recall'}
		<form
			id="recall"
			onbeforeinput={(event) => tracker?.input(event)}
			onsubmit={(event) => {
				event.preventDefault();
				reveal();
			}}
		>
			<MarkdownInput
				bind:element={answerInput}
				bind:value={answer}
				placeholder={m.home_your_answer()}
				aria-label={m.home_your_answer()}
			/>
		</form>
	{:else}
		<AnswerComparison
			prompt={card.prompt}
			{typed}
			{reference}
			onedit={chosen ? saveAnswer : undefined}
			previousMistake={lastMistake(card)}
		/>

		{#if form === 'extend'}
			<ExtendForm
				cardId={card.id}
				prompt={noted}
				ondone={() => {
					form = null;
					notice = m.home_follow_up_added();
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
		{/if}
		{#if needsNote}
			<form id="note" onsubmit={saveNote}>
				<MarkdownInput
					bind:element={noteInput}
					bind:value={note}
					onkeydown={submitOnModEnter}
					placeholder={m.home_note_prompt()}
					aria-label={m.home_note_prompt()}
				/>
			</form>
		{/if}
		{#if suggest}
			<BetterCardHint {card} {reference} {struggling} />
		{:else if notice && !needsNote}
			<Prompt tone="success" text={notice} />
		{/if}
	{/if}

	<ReviewActions
		{step}
		{needsNote}
		hasAnswer={!!typed}
		{canUseMine}
		noteReady={!!note.trim()}
		{gotItIn}
		{missIn}
		ongrade={grade}
		onusemine={useMine}
		onvoice={revealVoice}
		onreword={editPrompt}
		onextend={extend}
		onsplit={split}
		onretire={retire}
		onundo={undo}
		onnext={() => void next()}
	/>
{/if}

<style>
	/* The bar spans the window, right under the title bar. The content is centered in a
	   window-wide main, so half its width less half the window reaches the edge, and the
	   negative top margin goes up past main's top padding onto the title bar's bottom edge. */
	.progress {
		height: 2px;
		margin-inline: calc(50% - 50vw);
		margin-top: calc(-1 * var(--space-6) - 1px);
		margin-bottom: var(--space-6);
		background: var(--color-surface);
	}

	.progress > div {
		height: 100%;
		background: var(--color-text);
		transition: width 0.3s ease-out;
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

	form {
		display: grid;
		gap: var(--space-6);
	}

	/* Answers read one step larger than the rest of the page. */
	#recall {
		font-size: var(--text-md);
	}
</style>
