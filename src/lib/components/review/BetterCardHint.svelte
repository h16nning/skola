<script lang="ts">
	import { getChosenAnswer } from '#lib/core/project.ts';
	import type { Card } from '#lib/core/types.ts';
	import { searchCards } from '#lib/db/queries.ts';
	import { embedCards } from '#lib/embedding.ts';
	import { hasVoice, toPlainText } from '#lib/markdown.ts';
	import { diagnose, type Cause } from '#lib/model.ts';
	import { closestTo } from '#lib/similarity.ts';

	// After a miss: a card that keeps slipping, or one asking for too much, is offered for
	// rewording, splitting or (when it keeps slipping) retiring.
	type Props = {
		card: Card;
		reference: string;
		struggling: boolean;
		// While the mistake note is still to write, the buttons show no keys.
		needsNote: boolean;
		onreword: () => void;
		onsplit: () => void;
		onretire: () => void;
	};
	let { card, reference, struggling, needsNote, onreword, onsplit, onretire }: Props = $props();

	// Why a struggling card keeps slipping, judged from the answers it was missed with and the
	// card it is closest to, which is often the one it gets mixed up with.
	let cause = $state<Cause | null>(null);
	let confusedWith = $state<Card | null>(null);
	$effect(() => {
		cause = null;
		confusedWith = null;
		if (!struggling || !reference) return;
		const target = card;
		let stale = false;
		void (async () => {
			// Cards folded before answers kept their grade count every answer but the right one.
			const misses = target.answers
				.filter(
					(a) =>
						a.text &&
						!hasVoice(a.text) &&
						(a.recalled === false || (a.recalled === undefined && a.id !== target.answerId))
				)
				.map((a) => toPlainText(a.text) + (a.mistake ? ` (noted: ${toPlainText(a.mistake)})` : ''));
			if (!misses.length) return;
			const others = (await searchCards()).filter((c) => c.id !== target.id);
			const vectors = await embedCards([target, ...others]);
			const other = closestTo(target, others, { minScore: 0.2 }, vectors)?.card;
			const otherText = other
				? `${toPlainText(other.prompt)} — ${toPlainText(getChosenAnswer(other)?.text ?? '')}`
				: '';
			const result = await diagnose(
				toPlainText(target.prompt),
				toPlainText(reference),
				misses,
				otherText
			);
			if (stale) return;
			cause = result;
			confusedWith = result === 'confused' ? (other ?? null) : null;
		})();
		return () => {
			stale = true;
		};
	});
</script>

<section class="struggling">
	<p class="muted">
		{#if !struggling}
			That is a lot for one card. Smaller cards are easier to keep.
		{:else}
			Missed on {card.missDays} days now.
			{#if cause === 'confused' && confusedWith}
				Your answers belong to another card; sharper prompts keep the two apart:
			{:else if cause === 'ambiguous'}
				Your answers fit the prompt too. A prompt that asks for exactly this should help.
			{:else if cause === 'tooBig'}
				Each time you had part of it. Split into smaller cards, it should stick.
			{:else if cause === 'notUnderstood'}
				It may not be understood yet. An example in the answer can help, or retire it for now.
			{:else}
				A card that keeps slipping usually needs rewording, not more practice.
			{/if}
		{/if}
	</p>
	{#if struggling && cause === 'confused' && confusedWith}
		{@const otherAnswer = getChosenAnswer(confusedWith)?.text}
		<p class="snippet muted">
			{toPlainText(confusedWith.prompt)}{otherAnswer ? ` — ${toPlainText(otherAnswer)}` : ''}
		</p>
	{/if}
	<div class="buttons">
		<button class="quiet" onclick={onreword}>
			Reword {#if !needsNote}<kbd>r</kbd>{/if}
		</button>
		<button class="quiet" onclick={onsplit}>
			Split {#if !needsNote}<kbd>s</kbd>{/if}
		</button>
		{#if struggling}
			<button class="quiet" onclick={onretire}>
				Retire {#if !needsNote}<kbd>x</kbd>{/if}
			</button>
		{/if}
	</div>
</section>

<style>
	.struggling {
		display: grid;
		gap: var(--space-2);
	}

	.snippet {
		font-size: var(--text-sm);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
</style>
