<script lang="ts">
	import { Combobox } from 'bits-ui';
	import { liveQuery } from 'dexie';
	import { allTags } from '#lib/db/queries.ts';
	import { desktop } from '#lib/desktop.ts';
	import { showMenu } from '#lib/menu.ts';
	import { parseTags } from '#lib/tags.ts';

	type Props = {
		label: string;
		value?: string[];
		pinned?: string[];
		onpin?: (tag: string) => void;
		onchange?: (tags: string[]) => void;
		// Enter with nothing typed and no suggestion picked, as in a dialog's default button.
		onenter?: () => void;
		placeholder?: string;
		// No bezel: the tags sit on the page like the text fields around them.
		bare?: boolean;
	};

	let {
		label,
		value = $bindable([]),
		pinned = [],
		onpin,
		onchange,
		onenter,
		placeholder = 'Add a tag',
		bare = false
	}: Props = $props();

	const known = liveQuery(() => allTags());
	let search = $state('');
	let open = $state(false);
	let box = $state<HTMLElement>();
	let menu = $state<HTMLElement | null>(null);
	let input = $state<HTMLInputElement>();
	// On the desktop, a token picked with a click or the arrow keys, which Delete removes,
	// as in a Mac token field.
	let selected = $state<string | null>(null);

	const typed = $derived(parseTags(search)[0] ?? '');
	const suggestions = $derived(
		($known ?? [])
			.filter((tag) => !value.includes(tag) && tag.toLowerCase().includes(typed.toLowerCase()))
			.slice(0, 8)
	);
	const canCreate = $derived(
		typed !== '' && !value.includes(typed) && !($known ?? []).includes(typed)
	);

	function setSearch(text: string) {
		search = text;
		if (input && input.value !== text) input.value = text;
	}

	function set(tags: string[]) {
		setSearch('');
		selected = null;
		if (tags.join(' ') === value.join(' ')) return;
		value = tags;
		onchange?.(tags);
	}

	// Reads separators from the text, not from key events, which mobile keyboards often leave out.
	function oninput(event: Event & { currentTarget: HTMLInputElement }) {
		const parts = event.currentTarget.value.split(/[\s,]+/);
		const rest = parts.pop() ?? '';
		const done = parts.filter((tag) => tag && !value.includes(tag));
		if (done.length) set([...new Set([...value, ...done])]);
		setSearch(rest);
		selected = null;
	}

	const remove = (tag: string) => set(value.filter((t) => t !== tag));

	// A click picks the token and leaves the cursor in the field. On the desktop a double-click
	// pins, as does Pin in the right-click menu.
	function onpointerdownTag(event: PointerEvent, tag: string) {
		if (!desktop || event.button !== 0) return;
		event.preventDefault();
		input?.focus();
		selected = tag;
	}

	function oncontextmenuTag(event: MouseEvent, tag: string) {
		event.preventDefault();
		selected = tag;
		const isPinned = pinned.includes(tag);
		void showMenu(
			[
				...(onpin
					? [{ label: isPinned ? 'Unpin' : 'Pin', onSelect: () => onpin(tag) }]
					: []),
				{ label: 'Remove Tag', separatorBefore: !!onpin, onSelect: () => remove(tag) }
			],
			event.clientX,
			event.clientY
		);
	}

	// ← and → step through the tokens from the start of the field, Delete removes the one
	// picked, and the first Delete at the start picks the last token before removing it.
	function tokenKeys(event: KeyboardEvent) {
		const atStart = input?.selectionStart === 0 && input.selectionEnd === 0;
		const index = selected ? value.indexOf(selected) : value.length;
		if ((event.key === 'Backspace' || event.key === 'Delete') && selected) {
			remove(selected);
		} else if (event.key === 'Backspace' && search === '' && value.length) {
			selected = value[value.length - 1];
		} else if (event.key === 'ArrowLeft' && atStart && value.length && !event.shiftKey) {
			selected = value[Math.max(0, index - 1)];
		} else if (event.key === 'ArrowRight' && selected) {
			selected = value[index + 1] ?? null;
		} else if (event.key === 'Escape' && selected) {
			selected = null;
		} else return false;
		event.preventDefault();
		event.stopPropagation();
		return true;
	}

	function onkeydown(event: KeyboardEvent) {
		if (desktop && tokenKeys(event)) return;
		if (selected && event.key.length === 1) selected = null;
		const commit = event.key === 'Enter' && !menu?.querySelector('[data-highlighted]');
		if (commit && typed) {
			event.preventDefault();
			set(value.includes(typed) ? value : [...value, typed]);
		} else if (commit && search === '' && onenter) {
			event.preventDefault();
			onenter();
		} else if (event.key === 'Backspace' && search === '' && value.length) {
			set(value.slice(0, -1));
		}
	}
</script>

<Combobox.Root type="multiple" bind:value={() => value, set} bind:open>
	<!-- A click on the field's empty space puts the cursor in it, as in a text field. -->
	<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
	<div
		class="box"
		class:text-field={!bare}
		class:bare
		bind:this={box}
		onclick={(event) => event.target === box && input?.focus()}
	>
		{#each value as tag (tag)}
			{@const isPinned = pinned.includes(tag)}
			<!-- svelte-ignore a11y_no_static_element_interactions -->
			<span
				class="tag"
				class:pinned={isPinned}
				title={onpin
					? isPinned
						? 'Pinned: stays for the next card and for Review'
						: desktop
							? 'Double-click to pin for the next card and for Review'
							: 'Tap to pin for the next card and for Review'
					: undefined}
				class:selected={selected === tag}
				onpointerdown={(event) => onpointerdownTag(event, tag)}
				oncontextmenu={(event) => oncontextmenuTag(event, tag)}
				ondblclick={() => desktop && onpin?.(tag)}
			>
				{#if onpin && !desktop}
					<button
						type="button"
						aria-pressed={isPinned}
						aria-label="Pin {tag}"
						onclick={() => onpin(tag)}
					>
						{tag}
					</button>
				{:else}
					{tag}
				{/if}
				<!-- A Mac token has no close button: there Delete and the right-click menu remove it. -->
				{#if !desktop}
					<button
						type="button"
						class="remove"
						aria-label="Remove {tag}"
						onclick={() => remove(tag)}
					>
						<!-- Drawn rather than typed: the × glyph sits on the font's math axis, below centre. -->
						<svg viewBox="0 0 10 10" aria-hidden="true">
							<path d="M2.5 2.5l5 5M7.5 2.5l-5 5" />
						</svg>
					</button>
				{/if}
			</span>
		{/each}
		<Combobox.Input
			aria-label={label}
			placeholder={value.length ? '' : placeholder}
			autocapitalize="off"
			{oninput}
			onfocus={() => (open = true)}
			onblur={(event: FocusEvent) => {
				selected = null;
				if (!menu?.contains(event.relatedTarget as Node | null)) open = false;
			}}
			{onkeydown}
		>
			<!-- bits-ui puts the picked item's label in the input; we keep showing what is typed. -->
			{#snippet child({ props })}
				<input {...props} bind:this={input} value={search} />
			{/snippet}
		</Combobox.Input>
	</div>
	{#if suggestions.length || canCreate}
		<!-- Not portalled, so it stays inside a surrounding popover. -->
		<Combobox.Content
			class="menu tag-menu"
			customAnchor={box}
			align="start"
			sideOffset={4}
			bind:ref={menu}
		>
			{#each suggestions as tag (tag)}
				{@const cut = tag.lastIndexOf('/') + 1}
				<!-- The parent path is quieter, so the tag's own name is what you read. -->
				<Combobox.Item class="menu-item" value={tag} label={tag}>
					<span class="path">
						{#if cut}<span class="parent">{tag.slice(0, cut)}</span>{/if}{tag.slice(cut)}
					</span>
				</Combobox.Item>
			{/each}
			{#if canCreate}
				<Combobox.Item class="menu-item" value={typed} label={typed}>
					<span class="path">New Tag “{typed}”</span>
				</Combobox.Item>
			{/if}
		</Combobox.Content>
	{/if}
</Combobox.Root>

<style>
	.box {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-1);
		padding: var(--space-1) 0;
	}

	/* One token per tag, as a Mac token field draws them: a small rounded chip whose
	   name and × sit inside it, rather than loose text next to a separate button. */
	.tag {
		display: inline-flex;
		align-items: center;
		padding-inline: var(--space-2) var(--space-1);
		font-size: var(--text-sm);
		line-height: 1.6;
		background: var(--color-surface);
		border-radius: var(--radius-sm);
	}

	.tag button {
		--button-color-background: transparent;
		padding: 0;
		font-weight: inherit;
		line-height: inherit;
		color: inherit;
		background: transparent;
		box-shadow: none;
		min-width: 0;
		min-height: 0;
	}

	.tag .remove {
		display: grid;
		place-items: center;
		width: 1.25em;
		height: 1.25em;
		margin-inline-start: var(--space-1);
		color: var(--color-muted);
		border-radius: var(--radius-sm);
	}

	.tag .remove svg {
		width: 0.7em;
		height: 0.7em;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.4;
		stroke-linecap: round;
	}

	.tag .remove:is(:hover, :active) {
		color: var(--color-text);
		background: transparent;
	}

	/* Pinned tags carry over to the next card: drawn filled, as a toggle that is on. */
	.tag:not(.pinned) {
		background: transparent;
		box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-text) 35%, transparent);
	}

	.tag.pinned {
		background: var(--color-text);
		color: var(--color-background);
	}

	.tag.pinned .remove {
		color: inherit;
		opacity: 0.7;
	}

	.box :global(input) {
		flex: 1 1 6rem;
		min-width: 0;
		padding: var(--space-1) 0;
		background: transparent;
		border: none;
	}

	/* The field as a whole shows focus, not the bare input inside it. */
	.box :global(input:focus-visible) {
		outline: none;
	}

	:global(.tag-menu) {
		width: var(--bits-combobox-anchor-width);
		max-height: min(18rem, var(--bits-combobox-content-available-height));
		overflow-y: auto;
	}

	:global(.tag-menu .path) {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	:global(.tag-menu .parent) {
		color: var(--color-muted);
	}

	/* In the desktop app, a Mac token field: the shared text-field look (app.css), holding
	   the tags as capsules in the field's own type size. */
	:global(:root[data-platform='desktop']) .box {
		gap: 3px;
		padding: 3px 4px;
		cursor: text;
	}

	:global(:root[data-platform='desktop']) .box :global(input) {
		flex-basis: 4rem;
		height: 20px;
		padding: 0 3px;
	}

	:global(:root[data-platform='desktop']) .tag {
		height: 20px;
		padding: 0 8px;
		font-size: inherit;
		line-height: 20px;
		white-space: nowrap;
		background: color-mix(in srgb, var(--color-text) 9%, transparent);
		border-radius: 10px;
		cursor: default;
		-webkit-user-select: none;
		user-select: none;
	}

	@media (prefers-color-scheme: dark) {
		:global(:root[data-platform='desktop']) .tag {
			background: color-mix(in srgb, var(--color-text) 15%, transparent);
		}
	}

	/* Picked for Delete: filled solid, as a selected token is. */
	:global(:root[data-platform='desktop']) .tag.selected {
		background: var(--color-muted);
		color: var(--color-background);
	}

	/* Tags are outlined; pinned ones are filled. */
	:global(:root[data-platform='desktop']) .tag:not(.pinned, .selected) {
		background: transparent;
		box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-text) 35%, transparent);
	}

	:global(:root[data-platform='desktop']) .box.bare {
		padding-inline: 0;
	}

	:global(:root[data-platform='desktop']) .tag.pinned {
		background: var(--color-text);
		color: var(--color-background);
	}

	:global(:root[data-platform='desktop']) .tag.pinned.selected {
		box-shadow: 0 0 0 2px color-mix(in srgb, var(--color-text) 30%, transparent);
	}

	/* A completion list sized to its tags, as AppKit's is, not stretched across the field. */
	:global(:root[data-platform='desktop'] .tag-menu) {
		width: auto;
		min-width: 12rem;
		max-width: var(--bits-combobox-anchor-width);
	}
</style>
