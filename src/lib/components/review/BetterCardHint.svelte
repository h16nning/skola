<script lang="ts">
	import { getChosenAnswer } from '#lib/core/project.ts';
	import type { Card } from '#lib/core/types.ts';
	import { searchCards } from '#lib/db/queries.ts';
	import { embedCards } from '#lib/embedding.ts';
	import { hasVoice, toPlainText } from '#lib/markdown.ts';
	import { diagnose, type Cause } from '#lib/model.ts';
	import { m } from '#lib/paraglide/messages.js';
	import Prompt from './Prompt.svelte';
	import { closestTo } from '#lib/similarity.ts';

	// After a miss: says why a card keeps slipping, or that it asks for too much.
	type Props = { card: Card; reference: string; struggling: boolean };
	let { card, reference, struggling }: Props = $props();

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

<Prompt
	cardId={struggling && cause === 'confused' ? confusedWith?.id : undefined}
	detail={struggling && cause === 'confused' && confusedWith
		? `${toPlainText(confusedWith.prompt)} — ${toPlainText(getChosenAnswer(confusedWith)?.text ?? '')}`
		: undefined}
	tone={struggling ? 'error' : 'warning'}
	text={!struggling
		? m.prompt_too_much()
		: [
				m.prompt_missed_days({ count: card.missDays }),
				cause === 'confused' && confusedWith
					? m.prompt_confused_intro()
					: cause === 'ambiguous'
						? m.prompt_ambiguous()
						: cause === 'tooBig'
							? m.prompt_too_big()
							: cause === 'notUnderstood'
								? m.prompt_not_understood()
								: m.prompt_keeps_slipping()
			].join(' ')}
/>
