<script lang="ts">
	import { onMount } from 'svelte';
	import { addImage } from '#lib/actions.ts';
	import { createMarkdownEditor, insertImages, type Editor } from '#lib/editor.ts';
	import { m } from '#lib/paraglide/messages.js';

	type Props = {
		value?: string;
		element?: HTMLElement;
		singleLine?: boolean;
		rows?: number;
		placeholder?: string;
		'aria-label'?: string;
		class?: string;
		style?: string;
		onenter?: () => void;
		// The value on leaving the field, if it changed while you were in it.
		oncommit?: (value: string) => void;
		onkeydown?: (event: KeyboardEvent & { currentTarget: HTMLElement }) => void;
		onblur?: (event: FocusEvent) => void;
	};

	let {
		value = $bindable(''),
		element = $bindable(),
		singleLine = false,
		rows = singleLine ? 1 : 3,
		placeholder = '',
		'aria-label': label = '',
		class: className = '',
		style = '',
		onenter,
		oncommit,
		onkeydown,
		onblur
	}: Props = $props();

	let host: HTMLDivElement;
	let fileInput: HTMLInputElement;
	let editor = $state<Editor>();
	// The markdown the editor holds, so a value set from outside can be told from its own.
	let held = '';
	let atFocus = '';
	let pointerActive = $state(false);
	let idleTimer: ReturnType<typeof setTimeout> | undefined;

	function showWhileMoving() {
		pointerActive = true;
		clearTimeout(idleTimer);
		idleTimer = setTimeout(() => (pointerActive = false), 1200);
	}

	function hideNow() {
		clearTimeout(idleTimer);
		pointerActive = false;
	}

	const imageFiles = (transfer: DataTransfer | null) =>
		[...(transfer?.files ?? [])].filter((file) => file.type.startsWith('image/'));

	async function addImages(files: File[]) {
		if (!editor || !files.length) return;
		insertImages(editor, await Promise.all(files.map(addImage)));
	}

	onMount(() => {
		held = value;
		// A click places the caret itself; focus() from code puts it at the end.
		let pointing = false;
		const instance = createMarkdownEditor(host, value, {
			singleLine,
			placeholder: () => placeholder,
			attributes: {
				role: 'textbox',
				'aria-multiline': String(!singleLine),
				'aria-label': label,
				style: `--rows: ${rows}`
			},
			editorProps: {
				handleKeyDown(view, event) {
					const plainEnter =
						event.key === 'Enter' &&
						!event.metaKey &&
						!event.ctrlKey &&
						!event.shiftKey &&
						!event.isComposing;
					if (singleLine && plainEnter) {
						onenter?.();
						return true;
					}
					onkeydown?.(event as KeyboardEvent & { currentTarget: HTMLElement });
					return event.defaultPrevented;
				},
				handlePaste(view, event) {
					const files = imageFiles(event.clipboardData);
					if (!files.length) return false;
					void addImages(files);
					return true;
				},
				handleDrop(view, event) {
					const files = imageFiles(event.dataTransfer);
					if (!files.length) return false;
					void addImages(files);
					return true;
				},
				handleDOMEvents: {
					// ProseMirror swallows Escape; let it reach a sheet or the page.
					keydown: (view, event) => event.key === 'Escape',
					pointerdown() {
						pointing = true;
						return false;
					}
				}
			}
		});
		instance.on('update', () => {
			held = instance.getMarkdown();
			value = held;
		});
		instance.on('focus', () => {
			atFocus = value;
			if (!pointing) instance.commands.focus('end');
			pointing = false;
		});
		instance.on('blur', ({ event }) => {
			pointing = false;
			if (value !== atFocus) oncommit?.(value);
			onblur?.(event);
		});
		editor = instance;
		element = instance.view.dom;
		return () => instance.destroy();
	});

	$effect(() => {
		if (!editor || value === held) return;
		held = value;
		editor.commands.setContent(value, { contentType: 'markdown', emitUpdate: false });
	});
</script>

<div
	class="input {className}"
	{style}
	role="presentation"
	class:pointer-active={pointerActive}
	onpointermove={(event) => {
		if (event.pointerType === 'mouse') showWhileMoving();
	}}
	onpointerleave={hideNow}
>
	<div class="editor" bind:this={host}></div>
	<button type="button" class="quiet add-image" tabindex="-1" onclick={() => fileInput.click()}>
		{m.form_add_image()}
	</button>
	<input
		bind:this={fileInput}
		type="file"
		accept="image/*"
		multiple
		hidden
		onchange={(event) => {
			void addImages([...(event.currentTarget.files ?? [])]);
			event.currentTarget.value = '';
		}}
	/>
</div>

<style>
	.input {
		display: grid;
		position: relative;
		min-width: 0;
	}

	.editor {
		min-width: 0;
	}

	.editor :global(.ProseMirror) {
		box-sizing: content-box;
		min-height: calc(var(--rows, 1) * 1lh);
		padding-block: var(--space-2);
		outline: none;
		cursor: text;
	}

	.editor :global(.ProseMirror .is-editor-empty:first-child::before) {
		content: attr(data-placeholder);
		float: left;
		height: 0;
		color: var(--color-muted);
		pointer-events: none;
	}

	.editor :global(.ProseMirror img.ProseMirror-selectednode) {
		outline: 2px solid var(--color-text);
		outline-offset: 2px;
	}

	.add-image {
		position: absolute;
		top: 0%;
		right: 0%;
		opacity: 0;
		transition: opacity var(--transition-fast);
	}

	.pointer-active .add-image,
	.add-image:hover {
		opacity: 1;
	}

	@media (hover: none) {
		.input:focus-within .add-image {
			opacity: 1;
		}
	}
</style>
