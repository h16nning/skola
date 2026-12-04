<script lang="ts">
	import type { Snippet } from 'svelte';
	import { DropdownMenu, Popover } from 'bits-ui';
	import { desktop } from '#lib/desktop.ts';
	import MenuItems from '#lib/components/MenuItems.svelte';
	import { showMenu, type MenuItem } from '#lib/menu.ts';

	let {
		label,
		items = [],
		children,
		class: className = '',
		triggerClass
	}: {
		label: string;
		items?: MenuItem[];
		children?: Snippet;
		class?: string;
		triggerClass?: string;
	} = $props();

	let content = $state<HTMLElement | null>(null);

	function popup(event: MouseEvent) {
		const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
		void showMenu(items, rect.left, rect.bottom + 4);
	}
</script>

{#if children}
	<Popover.Root>
		<Popover.Trigger class={triggerClass}>{label}</Popover.Trigger>
		<Popover.Portal>
			<Popover.Content
				class="menu {className}"
				align="start"
				sideOffset={4}
				bind:ref={content}
				onOpenAutoFocus={(event) => {
					const input = content?.querySelector('input');
					if (!input) return;
					event.preventDefault();
					input.focus();
				}}
			>
				{@render children()}
			</Popover.Content>
		</Popover.Portal>
	</Popover.Root>
{:else if desktop}
	<button type="button" class={triggerClass} aria-haspopup="menu" onmousedown={popup}>
		{label}
	</button>
{:else}
	<DropdownMenu.Root>
		<DropdownMenu.Trigger class={triggerClass}>{label}</DropdownMenu.Trigger>
		<DropdownMenu.Portal>
			<DropdownMenu.Content class="menu {className}" align="start" sideOffset={4}>
				<MenuItems {items} />
			</DropdownMenu.Content>
		</DropdownMenu.Portal>
	</DropdownMenu.Root>
{/if}
