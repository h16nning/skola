<script lang="ts">
	import { DropdownMenu } from 'bits-ui';
	import MenuItems from '#lib/components/MenuItems.svelte';
	import { contextMenu } from '#lib/context-menu.svelte.ts';

	// The web's right-click menu: the same menu as the dropdowns, opening at the pointer.
	// A point to anchor to, read when it opens and as it is placed.
	const anchor = {
		getBoundingClientRect: () => new DOMRect(contextMenu.x, contextMenu.y, 0, 0)
	};
</script>

<DropdownMenu.Root bind:open={contextMenu.open}>
	<DropdownMenu.Portal>
		<DropdownMenu.Content
			class="menu"
			customAnchor={anchor}
			side="bottom"
			align="start"
			sideOffset={2}
			collisionPadding={8}
		>
			<MenuItems items={contextMenu.items} />
		</DropdownMenu.Content>
	</DropdownMenu.Portal>
</DropdownMenu.Root>
