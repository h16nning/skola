<script lang="ts">
	import Menu from '#lib/components/Menu.svelte';
	import VoiceButton from '#lib/components/review/VoiceButton.svelte';
	import { COOLDOWN_MINUTES as cooldown } from '#lib/core/scheduler.ts';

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
		{ label: 'Reword', shortcut: 'r', onSelect: onreword },
		{ label: 'Extend', shortcut: 'e', onSelect: onextend },
		{ label: 'Split', shortcut: 's', onSelect: onsplit },
		{ label: 'Retire', shortcut: 'x', onSelect: onretire }
	]);
</script>

<div class="buttons action-bar">
	{#if step === 'recall'}
		<VoiceButton onrecorded={onvoice} />
		<button type="submit" form="recall" class="primary">Reveal <kbd>⌘ Enter</kbd></button>
	{:else if step === 'compare'}
		<Menu
			label="More"
			items={[
				...(canUseMine ? [{ label: 'Use my answer', shortcut: 'u', onSelect: onusemine }] : []),
				...cardItems
			]}
		/>
		<button onclick={() => ongrade(false)}>
			Missed <span class="interval">{cooldown} min</span> <kbd>n</kbd>
		</button>
		<button class="primary" disabled={!hasAnswer} onclick={() => ongrade(true)}>
			Got it <span class="interval">{gotItIn}</span> <kbd>y</kbd>
		</button>
	{:else if needsNote}
		<button onclick={onundo}>Undo <kbd>⌘ Z</kbd></button>
		<button type="submit" form="note" class="primary" disabled={!noteReady}>
			Save <kbd>⌘ Enter</kbd>
		</button>
	{:else}
		<Menu label="More" items={[{ label: 'Undo', onSelect: onundo }, ...cardItems]} />
		<button class="primary" onclick={onnext}>Next <kbd>Space</kbd></button>
	{/if}
</div>

<style>
	.interval {
		font-size: var(--text-sm);
		font-variant-numeric: tabular-nums;
		opacity: 0.6;
	}
</style>
