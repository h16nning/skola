<script lang="ts">
	import { DropdownMenu } from 'bits-ui';
	import type { MenuItem } from '#lib/menu.ts';

	// A web menu's rows, for Menu.svelte's dropdowns and ContextMenu.svelte's right-click
	// menu. A single key the page itself answers is shown; a combination such as
	// CmdOrCtrl+E is a desktop menu-bar shortcut, which the web doesn't have.
	let { items, ignore }: { items: MenuItem[]; ignore?: () => boolean } = $props();

	const checks = $derived(items.some((item) => item.checked !== undefined));
</script>

{#each items as item, i (`${i}:${item.label}`)}
	{#if item.separatorBefore}<DropdownMenu.Separator class="menu-separator" />{/if}
	<DropdownMenu.Item
		class="menu-item"
		disabled={item.disabled}
		onSelect={(event) => {
			if (ignore?.()) return event.preventDefault();
			item.onSelect?.();
		}}
	>
		{#if checks}
			<span class="check" aria-hidden="true">{item.checked ? '✓' : ''}</span>
		{/if}
		<span class="label">{item.label}</span>
		{#if item.shortcut && !item.shortcut.includes('+')}<kbd>{item.shortcut.toUpperCase()}</kbd>{/if}
	</DropdownMenu.Item>
{/each}
