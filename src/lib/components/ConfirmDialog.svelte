<script lang="ts">
	import Sheet from '#lib/components/Sheet.svelte';
	import { confirmation } from '#lib/confirm.svelte.ts';
	import { m } from '#lib/paraglide/messages.js';

	// The web's stand-in for the system alert `confirm()` shows in the desktop app. Cancel
	// has the focus, so Return doesn't go ahead with something that can't be undone.
	const question = $derived(confirmation.pending);
</script>

<Sheet
	open={!!question}
	title={question?.title ?? ''}
	hint={question?.message}
	onclose={() => confirmation.pending?.answer(false)}
	onsubmit={() => question?.answer(true)}
>
	{#snippet actions()}
		<!-- svelte-ignore a11y_autofocus -->
		<button type="button" autofocus onclick={() => question?.answer(false)}>
			{m.common_cancel()}
		</button>
		<button type="submit" class="default">{question?.action}</button>
	{/snippet}
</Sheet>
