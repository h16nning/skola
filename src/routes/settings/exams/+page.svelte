<script lang="ts">
	import { liveQuery } from 'dexie';
	import { removeExam, saveExam } from '#lib/actions.ts';
	import { EXAM_RAMP_DAYS, examDay } from '#lib/core/exams.ts';
	import { atStartOfStudyDay } from '#lib/core/time.ts';
	import type { Exam } from '#lib/core/types.ts';
	import { allExams, allTags } from '#lib/db/queries.ts';
	import { formatDate } from '#lib/format.ts';
	import SettingsRow from '#lib/components/SettingsRow.svelte';

	const exams = liveQuery(() => allExams());
	const tagNames = liveQuery(() => allTags());
	const blank = (): Exam => ({ name: '', tag: '', date: '' });
	let draft = $state<Exam>(blank());
	const valid = $derived(!!draft.tag.trim() && /^\d{4}-\d{2}-\d{2}$/.test(draft.date));
	// A tag has one exam: saving one for a tag that has an exam changes that exam.
	const replacing = $derived($exams?.some((exam) => exam.tag === draft.tag.trim()));
	const isOver = (exam: Exam) => examDay(exam) < atStartOfStudyDay(Date.now());

	async function add() {
		await saveExam($state.snapshot(draft));
		draft = blank();
	}
</script>

{#if $exams?.length}
	<section class="group">
		<SettingsRow plain label="Exams">
			<ul>
				{#each $exams as exam (exam.tag)}
					<li class:muted={isOver(exam)}>
						<button class="quiet" onclick={() => (draft = { ...exam })}>{exam.name}</button>
						<span class="muted">
							{exam.tag} · {formatDate(examDay(exam))}{isOver(exam) ? ' · over' : ''}
						</span>
						<button class="quiet" onclick={() => removeExam(exam.tag)}>Remove</button>
					</li>
				{/each}
			</ul>
		</SettingsRow>
	</section>
{/if}

<section class="group">
	<SettingsRow
		label="Name"
		hint="Cards under the tag come back in time, and aim for 95% recall in the last {EXAM_RAMP_DAYS /
			7} weeks."
	>
		<input class="text-field" bind:value={draft.name} placeholder="Semesterabschlussklausur" />
	</SettingsRow>
	<SettingsRow label="Tag">
		<input
			class="text-field"
			bind:value={draft.tag}
			list="exam-tags"
			placeholder="anatomie"
			autocomplete="off"
			autocapitalize="off"
		/>
		<datalist id="exam-tags">
			{#each $tagNames ?? [] as tag (tag)}<option value={tag}></option>{/each}
		</datalist>
	</SettingsRow>
	<SettingsRow label="Date">
		<input class="text-field" type="date" bind:value={draft.date} />
	</SettingsRow>
	<SettingsRow>
		<span class="buttons">
			<button class="primary" disabled={!valid} onclick={add}>
				{replacing ? 'Save exam' : 'Add exam'}
			</button>
			{#if draft.name || draft.tag || draft.date}
				<button onclick={() => (draft = blank())}>Clear</button>
			{/if}
		</span>
	</SettingsRow>
</section>

<style>
	ul {
		display: grid;
		gap: var(--space-1);
		margin: 0;
		padding: 0;
		list-style: none;
	}

	li {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: var(--space-2);
	}

	li > :last-child {
		margin-left: var(--space-2);
	}
</style>
