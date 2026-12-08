<script lang="ts">
	import { liveQuery } from 'dexie';
	import { cardInfo } from '#lib/card-info.svelte.ts';
	import { getCard } from '#lib/db/queries.ts';
	import { toPlainText } from '#lib/markdown.ts';
	import { m } from '#lib/paraglide/messages.js';
	import CardInfo from './CardInfo.svelte';
	import Sheet from './Sheet.svelte';

	const card = $derived.by(() => {
		const id = cardInfo.id;
		return id ? liveQuery(() => getCard(id)) : undefined;
	});
	const close = () => (cardInfo.id = null);
</script>

{#if cardInfo.id && $card}
	<Sheet title={m.card_info_dialog()} hint={toPlainText($card.prompt)} onclose={close}>
		<CardInfo card={$card} />
		{#snippet actions()}
			<!-- svelte-ignore a11y_autofocus -->
			<button class="default" autofocus>{m.common_done()}</button>
		{/snippet}
	</Sheet>
{/if}
