<script lang="ts">
	import { untrack } from 'svelte';
	import { splitCard, type CardPart } from '#lib/actions.ts';
	import { getChosenAnswer } from '#lib/core/project.ts';
	import type { Card } from '#lib/core/types.ts';
	import CardDraft from './CardDraft.svelte';
	import Modal from './Modal.svelte';
	import { m } from '#lib/paraglide/messages.js';

	type Props = { card: Card; ondone: () => void; oncancel: () => void };
	let { card, ondone, oncancel }: Props = $props();

	const LIST_ITEM = /^\s*([-*]|\d+\.)\s+/;

	// An answer that is already a list or several paragraphs splits along them.
	function pieces(answer: string) {
		const lines = answer.split('\n').filter((line) => line.trim());
		if (lines.length > 1 && lines.every((line) => LIST_ITEM.test(line))) {
			return lines.map((line) => line.replace(LIST_ITEM, ''));
		}
		return answer
			.split(/\n\s*\n/)
			.map((piece) => piece.trim())
			.filter(Boolean);
	}

	let parts = $state<CardPart[]>(
		untrack(() => {
			const answer = getChosenAnswer(card)?.text ?? '';
			const split = pieces(answer);
			if (split.length > 1) return split.map((piece) => ({ prompt: card.prompt, answer: piece }));
			return [
				{ prompt: card.prompt, answer },
				{ prompt: '', answer: '' }
			];
		})
	);
	let prompts = $state<HTMLElement[]>([]);
	let focusOn = $state(untrack(() => (parts[1].prompt ? 0 : 1)));

	const filled = $derived(parts.filter((part) => part.prompt.trim()));

	$effect(() => prompts[focusOn]?.focus());

	function add() {
		parts.push({ prompt: '', answer: '' });
		focusOn = parts.length - 1;
	}

	async function save(event: SubmitEvent) {
		event.preventDefault();
		if (filled.length < 2) return;
		const trimmed = filled.map((part) => ({
			prompt: part.prompt.trim(),
			answer: part.answer.trim()
		}));
		await splitCard(card.id, trimmed, card.tags);
		ondone();
	}
</script>

<Modal open label={m.form_split_into_cards()} wide onclose={oncancel}>
	<form onsubmit={save}>
		<header>
			<h2>{m.form_split_into_cards()}</h2>
			<p class="muted">{m.form_split_hint()}</p>
		</header>
		<div class="drafts">
			{#each parts, i (i)}
				<CardDraft
					bind:part={parts[i]}
					bind:promptInput={prompts[i]}
					number={i + 1}
					onremove={parts.length > 2 ? () => parts.splice(i, 1) : undefined}
				/>
			{/each}
			<div>
				<button type="button" class="quiet add" onclick={add}>{m.form_add_card()}</button>
			</div>
		</div>
		<div class="buttons">
			<button type="button" onclick={oncancel}>{m.common_cancel()}</button>
			<button class="default" disabled={filled.length < 2}>
				{m.form_split_count({ count: Math.max(filled.length, 2) })}
			</button>
		</div>
	</form>
</Modal>

<style>
	header {
		display: grid;
		gap: var(--space-1);
	}

	header p {
		font-size: var(--text-sm);
	}

	.drafts {
		display: grid;
		gap: var(--space-4);
		max-height: 60vh;
		margin-inline: calc(-1 * var(--space-1));
		padding: var(--space-1);
		overflow-y: auto;
	}

	.add {
		padding-inline: var(--space-3);
	}
</style>
