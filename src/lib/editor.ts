import { Editor, Node, type EditorOptions, type Extensions } from '@tiptap/core';
import Image from '@tiptap/extension-image';
import { ListItem } from '@tiptap/extension-list';
import { Placeholder } from '@tiptap/extensions';
import { Markdown } from '@tiptap/markdown';
import StarterKit from '@tiptap/starter-kit';
import { liveQuery } from 'dexie';
import { getImages } from '#lib/db/queries.ts';
import { m } from '#lib/paraglide/messages.js';

// Only what renderMarkdown knows can be written, so editing and reading never part.

const StoredFile = Image.extend({
	addNodeView() {
		return ({ node }) => {
			const src = String(node.attrs.src ?? '');
			const [kind, id] = src.split(':');
			const audio = kind === 'audio';
			const dom = document.createElement(audio ? 'span' : 'img');
			if (!audio) (dom as HTMLImageElement).alt = String(node.attrs.alt ?? '');
			if (kind !== 'image' && !audio) {
				if (/^https?:/i.test(src)) (dom as HTMLImageElement).src = src;
				return { dom };
			}
			let url: string | undefined;
			const subscription = liveQuery(() => getImages([id])).subscribe(([file]) => {
				if (url) URL.revokeObjectURL(url);
				url = file && URL.createObjectURL(file.blob);
				if (!audio) {
					if (url) (dom as HTMLImageElement).src = url;
					return;
				}
				// As renderMarkdown: until the recording has synced, its name stands in for it.
				if (url) {
					const player = document.createElement('audio');
					player.controls = true;
					player.preload = 'metadata';
					player.src = url;
					dom.replaceChildren(player);
				} else {
					dom.className = 'muted';
					dom.textContent = m.lib_voice_answer();
				}
			});
			return {
				dom,
				destroy() {
					subscription.unsubscribe();
					if (url) URL.revokeObjectURL(url);
				}
			};
		};
	}
}).configure({ inline: true });

// renderMarkdown has no nested lists, so an item holds one paragraph and Tab leaves the field.
const FlatListItem = ListItem.extend({
	content: 'paragraph',
	addKeyboardShortcuts() {
		return {
			Enter: () => this.editor.commands.splitListItem(this.name),
			'Shift-Tab': () => this.editor.commands.liftListItem(this.name)
		};
	}
});

const OneLine = Node.create({
	name: 'doc',
	topNode: true,
	content: 'paragraph',
	renderMarkdown: (node, helpers) => (node.content ? helpers.renderChildren(node.content) : '')
});

export function markdownExtensions({
	singleLine = false,
	placeholder = ''
}: { singleLine?: boolean; placeholder?: string | (() => string) } = {}): Extensions {
	const blocks = !singleLine && {};
	return [
		StarterKit.configure({
			document: singleLine ? false : undefined,
			heading: blocks && { levels: [1, 2, 3] },
			bulletList: blocks,
			orderedList: blocks,
			listItem: false,
			listKeymap: blocks,
			codeBlock: blocks,
			hardBreak: blocks,
			blockquote: false,
			horizontalRule: false,
			strike: false,
			underline: false,
			link: { openOnClick: false, autolink: false, linkOnPaste: false }
		}),
		...(singleLine ? [OneLine] : [FlatListItem]),
		StoredFile,
		Placeholder.configure({
			placeholder: typeof placeholder === 'function' ? () => placeholder() : placeholder
		}),
		Markdown.configure({ markedOptions: { gfm: false, breaks: true } })
	];
}

export function createMarkdownEditor(
	element: HTMLElement,
	value: string,
	options: {
		singleLine?: boolean;
		placeholder?: string | (() => string);
		attributes?: Record<string, string>;
		editorProps?: EditorOptions['editorProps'];
	}
) {
	return new Editor({
		element,
		extensions: markdownExtensions(options),
		content: value,
		contentType: 'markdown',
		editorProps: {
			...options.editorProps,
			attributes: { class: 'markdown', ...options.attributes }
		}
	});
}

export function insertImages(editor: Editor, ids: string[]) {
	editor
		.chain()
		.focus()
		.insertContent(ids.map((id) => ({ type: 'image', attrs: { src: `image:${id}`, alt: '' } })))
		.run();
}

export type { Editor };
