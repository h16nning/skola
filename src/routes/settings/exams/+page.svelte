<script lang="ts">
	import { liveQuery } from 'dexie';
	import { removeExam, saveExam } from '#lib/actions.ts';
	import { EXAM_RAMP_DAYS, examDay } from '#lib/core/exams.ts';
	import { atStartOfStudyDay } from '#lib/core/time.ts';
	import type { Exam } from '#lib/core/types.ts';
	import { allExams } from '#lib/db/queries.ts';
	import { examCountdown, formatDate } from '#lib/format.ts';
	import Sheet from '#lib/components/Sheet.svelte';
	import { m } from '#lib/paraglide/messages.js';

	const exams = liveQuery(() => allExams());
	const blank = (): Exam => ({ name: '', tag: '', date: '' });

	let selected = $state<string>();
	let draft = $state<Exam>(blank());
	let editing = $state(false);
	let sheetOpen = $state(false);

	const valid = $derived(!!draft.name.trim() && /^\d{4}-\d{2}-\d{2}$/.test(draft.date));
	const isOver = (exam: Exam) => examDay(exam) < atStartOfStudyDay(Date.now());

	function openSheet(exam?: Exam) {
		editing = !!exam;
		draft = exam ? { ...exam } : blank();
		sheetOpen = true;
	}

	// An exam is a tag with a date, so the tag is the name as a tag: "Klausur WS26/27"
	// becomes "klausur-ws26-27". A name another exam already took gets a number.
	function tagFor(name: string) {
		const base =
			name
				.toLowerCase()
				.replace(/[^\p{L}\p{N}]+/gu, '-')
				.replace(/^-|-$/g, '') || 'exam';
		const taken = new Set($exams?.map((exam) => exam.tag));
		let tag = base;
		for (let n = 2; taken.has(tag); n++) tag = `${base}-${n}`;
		return tag;
	}

	async function save() {
		const exam = $state.snapshot(draft);
		exam.name = exam.name.trim();
		if (!editing) exam.tag = tagFor(exam.name);
		await saveExam(exam);
		selected = exam.tag;
		closeSheet();
	}

	function closeSheet() {
		sheetOpen = false;
		draft = blank();
	}

	async function remove() {
		if (!selected) return;
		await removeExam(selected);
		selected = undefined;
	}
</script>

<section class="group">
	<div class="list" role="listbox" aria-label={m.prefs_exams()}>
		{#each $exams ?? [] as exam (exam.tag)}
			<div
				class="item"
				class:over={isOver(exam)}
				role="option"
				tabindex="0"
				aria-selected={selected === exam.tag}
				onclick={() => (selected = exam.tag)}
				ondblclick={() => openSheet(exam)}
				onkeydown={(event) => {
					if (event.key === 'Enter') openSheet(exam);
					else if (event.key === ' ') {
						event.preventDefault();
						selected = exam.tag;
					} else if (
						(event.key === 'Backspace' || event.key === 'Delete') &&
						selected === exam.tag
					) {
						void remove();
					}
				}}
			>
				<span>{exam.name || exam.tag}</span>
				<small class="muted">
					{formatDate(examDay(exam))},
					{isOver(exam) ? m.prefs_over() : examCountdown(exam)}
				</small>
			</div>
		{:else}
			<div class="empty">
				<span>{m.exams_empty()}</span>
				<small class="muted">{m.exams_empty_hint({ weeks: EXAM_RAMP_DAYS / 7 })}</small>
			</div>
		{/each}
	</div>
	<span class="buttons">
		<button aria-label={m.prefs_add_exam()} onclick={() => openSheet()}>+</button>
		<button aria-label={m.common_remove()} disabled={!selected} onclick={remove}>−</button>
		<button disabled={!selected} onclick={() => openSheet($exams?.find((e) => e.tag === selected))}>
			{m.exams_edit()}
		</button>
	</span>
	<small class="muted hint">{m.exams_hint({ weeks: EXAM_RAMP_DAYS / 7 })}</small>
</section>

<Sheet
	open={sheetOpen}
	title={editing ? m.exams_edit_title() : m.exams_new_title()}
	onclose={closeSheet}
	onsubmit={() => valid && void save()}
>
	<div class="inset-group">
		<label>
			<span>{m.common_name()}</span>
			<input bind:value={draft.name} placeholder={m.prefs_exam_name_placeholder()} />
		</label>
		<label>
			<span>{m.prefs_date()}</span>
			<input type="date" bind:value={draft.date} />
		</label>
	</div>
	{#snippet actions()}
		<button type="button" onclick={closeSheet}>{m.common_cancel()}</button>
		<button class="default" disabled={!valid}>{m.common_save()}</button>
	{/snippet}
</Sheet>

<style>
	.list {
		display: grid;
		align-content: start;
		max-width: 28rem;
		min-height: 6rem;
		border-radius: var(--radius, 8px);
		background: var(--color-surface);
		overflow: hidden;
	}

	.item {
		display: grid;
		gap: 0;
		padding: var(--space-2) var(--space-3);
		cursor: default;
		outline: none;
	}

	.item + .item {
		border-top: 1px solid var(--color-background);
	}

	.item[aria-selected='true'] {
		background: color-mix(in srgb, var(--color-text) 10%, transparent);
	}

	.item:focus-visible {
		box-shadow: inset 0 0 0 2px var(--color-muted);
	}

	.over > span {
		color: var(--color-muted);
	}

	small {
		font-size: var(--text-sm);
	}

	.empty {
		display: grid;
		place-content: center;
		justify-items: center;
		gap: var(--space-1);
		min-height: 6rem;
		padding: var(--space-4);
		text-align: center;
	}

	.hint {
		max-width: 28rem;
	}
</style>
