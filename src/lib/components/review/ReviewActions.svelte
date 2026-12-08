<script lang="ts">
	import Menu from '#lib/components/Menu.svelte';
	import VoiceButton from '#lib/components/review/VoiceButton.svelte';
	import { COOLDOWN_MINUTES as cooldown } from '#lib/core/scheduler.ts';
	import { m } from '#lib/paraglide/messages.js';

	// The bar at the bottom of the card: what can be done at each step, with its key.
	type Props = {
		step: 'recall' | 'compare' | 'graded';
		needsNote: boolean;
		hasAnswer: boolean;
		canUseMine: boolean;
		noteReady: boolean;
		// How long Got it would put the card away.
		gotItIn: string;
		ongrade: (recalled: boolean) => void;
		onusemine: () => void;
		onreword: () => void;
		onextend: () => void;
		onsplit: () => void;
		onretire: () => void;
		onundo: () => void;
		onnext: () => void;
		onvoice: (id: string) => void;
	};
	let {
		step,
		needsNote,
		hasAnswer,
		canUseMine,
		noteReady,
		gotItIn,
		ongrade,
		onusemine,
		onreword,
		onextend,
		onsplit,
		onretire,
		onundo,
		onnext,
		onvoice
	}: Props = $props();

	const cardItems = $derived([
		{ label: m.review_reword(), shortcut: 'r', onSelect: onreword },
		{ label: m.review_extend(), shortcut: 'e', onSelect: onextend },
		{ label: m.review_split(), shortcut: 's', onSelect: onsplit },
		{ label: m.review_retire(), shortcut: 'x', onSelect: onretire }
	]);
</script>

<div class="buttons action-bar">
	{#if step === 'recall'}
		<VoiceButton onrecorded={onvoice} />
		<button type="submit" form="recall" class="primary">
			{m.review_reveal()} <kbd>⌘ Enter</kbd>
		</button>
	{:else if step === 'compare'}
		<Menu
			label={m.review_more()}
			items={[
				...(canUseMine
					? [{ label: m.review_use_my_answer(), shortcut: 'u', onSelect: onusemine }]
					: []),
				...cardItems
			]}
		/>
		<button class="grade" onclick={() => ongrade(false)}>
			{m.review_missed()}
			<span class="interval">{m.review_interval_minutes({ count: cooldown })}</span>
			<kbd>n</kbd>
		</button>
		<button class="primary grade" disabled={!hasAnswer} onclick={() => ongrade(true)}>
			{m.review_got_it()} <span class="interval">{gotItIn}</span> <kbd>y</kbd>
		</button>
	{:else if needsNote}
		<button onclick={onundo}>{m.common_undo()} <kbd>⌘ Z</kbd></button>
		<button type="submit" form="note" class="primary" disabled={!noteReady}>
			{m.common_save()} <kbd>⌘ Enter</kbd>
		</button>
	{:else}
		<Menu
			label={m.review_more()}
			items={[{ label: m.common_undo(), onSelect: onundo }, ...cardItems]}
		/>
		<button class="primary" onclick={onnext}>{m.review_next()} <kbd>Space</kbd></button>
	{/if}
</div>

<style>
	.interval {
		font-size: var(--text-sm);
		font-variant-numeric: tabular-nums;
		opacity: 0.6;
	}

	/* A phone has no room for both intervals beside their labels, in every language, so
	   each goes under its label and the two grades share the width. */
	@media (max-width: 40rem) {
		.grade {
			flex: 1 1 0;
			flex-direction: column;
			gap: 0;
			min-width: 0;
			padding-block: var(--space-1);
		}

		.grade kbd {
			display: none;
		}
	}
</style>
