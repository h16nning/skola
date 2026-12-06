<script lang="ts">
	import Markdown from '#lib/components/Markdown.svelte';
	import MarkdownInput from '#lib/components/MarkdownInput.svelte';
	import { isModEnter } from '#lib/keys.ts';
	import { m } from '#lib/paraglide/messages.js';

	type Props = {
		text: string;
		// Saves the corrected text; without it the answer only reads.
		onsave?: (text: string) => void;
	};
	let { text, onsave }: Props = $props();

	let draft = $derived(text);

	function save() {
		const next = draft.trim();
		if (!next) draft = text;
		else if (next !== text) onsave?.(next);
	}

	function onkeydown(event: KeyboardEvent & { currentTarget: HTMLElement }) {
		if (event.key !== 'Escape' && !isModEnter(event)) return;
		event.preventDefault();
		event.stopPropagation();
		if (event.key === 'Escape') draft = text;
		event.currentTarget.blur();
	}
</script>

{#if onsave && text}
	<MarkdownInput
		bind:value={draft}
		rows={1}
		aria-label={m.form_edit_answer()}
		{onkeydown}
		onblur={save}
	/>
{:else}
	<div class="box"><Markdown {text} /></div>
{/if}

<style>
	.box {
		padding-block: var(--space-2);
	}
</style>
