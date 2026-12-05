<script lang="ts">
	import Modal from '#lib/components/Modal.svelte';
	import { confirmation } from '#lib/confirm.svelte.ts';
	import { m } from '#lib/paraglide/messages.js';

	// The web's stand-in for the system alert `confirm()` shows in the desktop app. Cancel
	// has the focus, so Return doesn't go ahead with something that can't be undone.
	const question = $derived(confirmation.pending);
</script>

<Modal
	open={!!question}
	label={question?.title ?? ''}
	onclose={() => confirmation.pending?.answer(false)}
>
	{#if question}
		<form
			onsubmit={(event) => {
				event.preventDefault();
				question.answer(true);
			}}
		>
			<h2>{question.title}</h2>
			{#if question.message}
				<p>{question.message}</p>
			{/if}
			<div class="buttons">
				<!-- svelte-ignore a11y_autofocus -->
				<button type="button" autofocus onclick={() => question.answer(false)}>
					{m.common_cancel()}
				</button>
				<button type="submit" class="default">{question.action}</button>
			</div>
		</form>
	{/if}
</Modal>
