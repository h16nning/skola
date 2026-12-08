// The card CardInfoSheet.svelte, in the root layout, shows, if any.
export const cardInfo = $state({ id: null as string | null });

export function showCardInfo(id: string) {
	cardInfo.id = id;
}
