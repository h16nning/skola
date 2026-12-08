<script lang="ts">
	import { DropdownMenu } from 'bits-ui';
	import MenuItems from '#lib/components/MenuItems.svelte';
	import { contextMenu } from '#lib/context-menu.svelte.ts';

	// The web's right-click menu: the same menu as the dropdowns, opening at the pointer.
	// A point to anchor to, read when it opens and as it is placed.
	// The menu opens under the pointer, so letting go of the right click would pick the item
	// there. As on the Mac, only a press held a moment, then dragged to an item, picks one.
	const releasedAtOnce = () => performance.now() - contextMenu.openedAt < 250;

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
			<MenuItems items={contextMenu.items} ignore={releasedAtOnce} />
		</DropdownMenu.Content>
	</DropdownMenu.Portal>
</DropdownMenu.Root>
