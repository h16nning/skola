<script lang="ts">
	import { tick } from 'svelte';
	import type { HTMLTextareaAttributes } from 'svelte/elements';
	import { addImage } from '#lib/actions.ts';
	import { imageSnippet } from '#lib/markdown.ts';
	import { m } from '#lib/paraglide/messages.js';

	type Props = Omit<HTMLTextareaAttributes, 'value'> & {
		value?: string;
		element?: HTMLTextAreaElement;
		singleLine?: boolean;
		onenter?: () => void;
		oncommit?: (value: string) => void;
	};

	let {
		value = $bindable(''),
		element = $bindable(),
		singleLine = false,
		onenter,
		oncommit,
		onkeydown,
		...rest
	}: Props = $props();

	let fileInput: HTMLInputElement;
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

	async function insertImages(files: FileList | null | undefined) {
		const images = [...(files ?? [])].filter((file) => file.type.startsWith('image/'));
		if (images.length === 0) return;
		const start = element?.selectionStart ?? value.length;
		const end = element?.selectionEnd ?? value.length;
		const ids = await Promise.all(images.map(addImage));
		const separator = singleLine ? ' ' : '\n';
		const before = start > 0 && value[start - 1] !== separator ? separator : '';
		const snippet = before + ids.map(imageSnippet).join(separator);
		value = value.slice(0, start) + snippet + value.slice(end);
		oncommit?.(value);
		await tick();
		element?.focus();
		element?.setSelectionRange(start + snippet.length, start + snippet.length);
	}

	function hasImage(transfer: DataTransfer | null) {
		return [...(transfer?.items ?? [])].some(
			(item) => item.kind === 'file' && item.type.startsWith('image/')
		);
	}
</script>

<div
	class="input"
	role="presentation"
	class:pointer-active={pointerActive}
	onpointermove={(event) => {
		if (event.pointerType === 'mouse') showWhileMoving();
	}}
	onpointerleave={hideNow}
>
	<textarea
		bind:this={element}
		bind:value
		rows={singleLine ? 1 : 3}
		{...rest}
		onkeydown={(event) => {
			const plainEnter =
				event.key === 'Enter' && !event.metaKey && !event.ctrlKey && !event.isComposing;
			if (singleLine && plainEnter) {
				event.preventDefault();
				onenter?.();
				return;
			}
			onkeydown?.(event);
		}}
		oninput={() => {
			if (singleLine && value.includes('\n')) value = value.replace(/\s*\n+\s*/g, ' ');
		}}
		onchange={() => oncommit?.(value)}
		onpaste={(event) => {
			if (!hasImage(event.clipboardData)) return;
			event.preventDefault();
			void insertImages(event.clipboardData?.files);
		}}
		ondragover={(event) => {
			if (hasImage(event.dataTransfer)) event.preventDefault();
		}}
		ondrop={(event) => {
			if (!hasImage(event.dataTransfer)) return;
			event.preventDefault();
			void insertImages(event.dataTransfer?.files);
		}}></textarea>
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
			void insertImages(event.currentTarget.files);
			event.currentTarget.value = '';
		}}
	/>
</div>

<style>
	.input {
		display: grid;
		position: relative;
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
