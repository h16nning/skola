<script lang="ts">
	import { untrack } from 'svelte';
	import { extendCard, type CardPart } from '#lib/actions.ts';
	import CardDraft from './CardDraft.svelte';
	import Modal from './Modal.svelte';
	import { m } from '#lib/paraglide/messages.js';

	type Props = { cardId: string; prompt?: string; ondone: () => void; oncancel: () => void };
	let { cardId, prompt = '', ondone, oncancel }: Props = $props();

	let part = $state<CardPart>({ prompt: untrack(() => prompt), answer: '' });
	let promptInput = $state<HTMLElement>();

	$effect(() => promptInput?.focus());

	async function save(event: SubmitEvent) {
		event.preventDefault();
		if (!part.prompt.trim()) return;
		await extendCard(cardId, { prompt: part.prompt.trim(), answer: part.answer.trim() });
		ondone();
	}
</script>

<Modal open label={m.form_follow_up_card()} wide onclose={oncancel}>
	<form onsubmit={save}>
		<header>
			<h2>{m.form_follow_up_card()}</h2>
			<p class="muted">{m.form_follow_up_hint()}</p>
		</header>
		<CardDraft bind:part bind:promptInput />
		<div class="buttons">
			<button type="button" onclick={oncancel}>{m.common_cancel()}</button>
			<button class="default" disabled={!part.prompt.trim()}>{m.form_add_card()}</button>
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
</style>
