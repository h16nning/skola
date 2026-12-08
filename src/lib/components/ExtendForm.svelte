<script lang="ts">
	import { untrack } from 'svelte';
	import { extendCard, type CardPart } from '#lib/actions.ts';
	import CardDraft from './CardDraft.svelte';
	import Sheet from './Sheet.svelte';
	import { m } from '#lib/paraglide/messages.js';

	type Props = { cardId: string; prompt?: string; ondone: () => void; oncancel: () => void };
	let { cardId, prompt = '', ondone, oncancel }: Props = $props();

	let part = $state<CardPart>({ prompt: untrack(() => prompt), answer: '' });
	let promptInput = $state<HTMLElement>();

	$effect(() => promptInput?.focus());

	async function save() {
		if (!part.prompt.trim()) return;
		await extendCard(cardId, { prompt: part.prompt.trim(), answer: part.answer.trim() });
		ondone();
	}
</script>

<Sheet
	title={m.form_follow_up_card()}
	hint={m.form_follow_up_hint()}
	wide
	onclose={oncancel}
	onsubmit={save}
>
	<CardDraft bind:part bind:promptInput />
	{#snippet actions()}
		<button type="button" onclick={oncancel}>{m.common_cancel()}</button>
		<button class="default" disabled={!part.prompt.trim()}>{m.form_add_card()}</button>
	{/snippet}
</Sheet>
