<script lang="ts">
	import { tick } from 'svelte';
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

	let editing = $state(false);
	let draft = $state('');
	let field = $state<HTMLTextAreaElement>();

	function start() {
		if (!onsave || !text) return;
		draft = text;
		editing = true;
		void tick().then(() => field?.focus());
	}

	function finish(save: boolean) {
		if (!editing) return;
		editing = false;
		const next = draft.trim();
		if (save && next && next !== text) onsave?.(next);
	}

	function onkeydown(event: KeyboardEvent) {
		if (event.key !== 'Escape' && !isModEnter(event)) return;
		event.preventDefault();
		event.stopPropagation();
		finish(event.key !== 'Escape');
	}
</script>

{#if editing}
	<div class="box">
		<MarkdownInput
			bind:element={field}
			bind:value={draft}
			rows={1}
			aria-label={m.form_edit_answer()}
			{onkeydown}
			onblur={() => finish(true)}
		/>
	</div>
{:else}
	<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
	<div class="box" class:editable={!!onsave && !!text} onclick={start}>
		<Markdown {text} />
	</div>
{/if}

<style>
	/* The same box in both states, so clicking to edit doesn't shift the text. */
	.box {
		padding-block: var(--space-2);
	}

	.box :global(textarea) {
		padding-block: 0;
	}

	.editable {
		cursor: text;
	}
</style>
