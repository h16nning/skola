<script lang="ts">
	import { fade } from 'svelte/transition';
	import { toPlainText } from '#lib/markdown.ts';
	import { m } from '#lib/paraglide/messages.js';
	import { readCard } from '#lib/model.ts';

	type Props = { prompt: string; reference: string; createdAt: number };
	let { prompt, reference, createdAt }: Props = $props();

	// Old cards whose answer is a figure that dates (a guideline, a dose) say when they were
	// written, so an outdated answer is not learned as current.
	const DATES_AFTER_DAYS = 180;
	let writtenIn = $state('');

	$effect(() => {
		writtenIn = '';
		if (!reference || Date.now() - createdAt < DATES_AFTER_DAYS * 86_400_000) return;
		const written = createdAt;
		let stale = false;
		void readCard(toPlainText(prompt), toPlainText(reference)).then((reading) => {
			if (stale || !reading?.changes) return;
			writtenIn = new Date(written).toLocaleDateString(undefined, {
				month: 'long',
				year: 'numeric'
			});
		});
		return () => {
			stale = true;
		};
	});
</script>

{#if writtenIn}
	<p class="written muted" in:fade={{ duration: 160 }}>
		{m.review_written_in({ date: writtenIn })}
	</p>
{/if}

<style>
	.written {
		font-size: var(--text-sm);
		margin-top: calc(-1 * var(--space-4));
		margin-bottom: var(--space-6);
	}
</style>
