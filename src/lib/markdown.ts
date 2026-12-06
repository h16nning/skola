import { m } from '#lib/paraglide/messages.js';

// A small markdown subset. All text is HTML-escaped, so the output is safe for {@html}.

type ImageUrl = (id: string) => string | undefined;

// Images and voice answers are both stored files, referred to by id: image:<id>, audio:<id>.
const IMAGE_REF = /!\[[^\]]*\]\((?:image|audio):([\w-]+)\)/g;
const VOICE_REF = /!\[[^\]]*\]\(audio:[\w-]+\)/g;
const BLOCK_START = /^(```|#{1,3}\s|[-*]\s|\d+\.\s)/;
const SAFE_LINK = /^https?:/i;
// What the editor writes for a literal character that markdown would read as syntax.
const ESCAPED = /\\([\\`*_[\]~#+\-.!()<>&])/g;
const ENTITY = /&(amp|lt|gt);/g;
const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>' };

export function imageIds(text: string) {
	return [...text.matchAll(IMAGE_REF)].map((match) => match[1]);
}

export function imageSnippet(id: string) {
	return `![](image:${id})`;
}

// A spoken answer: kept as a recording, never transcribed, since dictation gets the very
// terms that matter wrong. The learner judges it against the card like any other answer.
export function voiceSnippet(id: string) {
	return `![Voice answer](audio:${id})`;
}

export function hasVoice(text: string) {
	return text.search(VOICE_REF) >= 0;
}

export function withoutVoice(text: string) {
	return text.replace(VOICE_REF, '').trim();
}

// The text with its image references taken out, for editing the words apart from the images.
export function withoutImages(text: string) {
	return text
		.replace(IMAGE_REF, ' ')
		.replace(/[ \t]{2,}/g, ' ')
		.trim();
}

// With images: false, images are left out instead of named, for a list that shows them itself.
export function toPlainText(text: string, { images = true } = {}) {
	return text
		.replace(/!\[([^\]]*)\]\([^)]*\)/g, (_, alt) => (images ? ` ${alt || m.lib_image()} ` : ' '))
		.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
		.replace(/^(#{1,3}|[-*]|\d+\.)\s+/gm, '')
		.replace(/(?<!\\)(\*\*|`|\*)/g, '')
		.replace(/\s+/g, ' ')
		.replace(ESCAPED, '$1')
		.replace(ENTITY, (_, name: string) => ENTITIES[name])
		.trim();
}

export function renderMarkdown(text: string, imageUrl: ImageUrl = () => undefined) {
	const lines = text.replace(/\r\n?/g, '\n').split('\n');
	const html: string[] = [];
	let i = 0;

	while (i < lines.length) {
		const line = lines[i];

		if (line.startsWith('```')) {
			const code: string[] = [];
			i++;
			while (i < lines.length && !lines[i].startsWith('```')) code.push(lines[i++]);
			i++;
			html.push(`<pre><code>${escape(code.join('\n'))}</code></pre>`);
		} else if (/^#{1,3}\s/.test(line)) {
			const level = line.indexOf(' ') + 2;
			html.push(`<h${level}>${inline(line.slice(level - 1), imageUrl)}</h${level}>`);
			i++;
		} else if (/^([-*]|\d+\.)\s/.test(line)) {
			const ordered = /^\d+\./.test(line);
			const item = ordered ? /^\d+\.\s+/ : /^[-*]\s+/;
			const items: string[] = [];
			while (i < lines.length && item.test(lines[i])) items.push(lines[i++].replace(item, ''));
			const tag = ordered ? 'ol' : 'ul';
			html.push(
				`<${tag}>${items.map((it) => `<li>${inline(it, imageUrl)}</li>`).join('')}</${tag}>`
			);
		} else if (line.trim() === '') {
			i++;
		} else {
			const paragraph: string[] = [];
			while (
				i < lines.length &&
				lines[i].trim() !== '' &&
				(paragraph.length === 0 || !BLOCK_START.test(lines[i]))
			) {
				paragraph.push(lines[i++]);
			}
			html.push(`<p>${paragraph.map((l) => inline(l, imageUrl)).join('<br>')}</p>`);
		}
	}

	return html.join('');
}

function inline(text: string, imageUrl: ImageUrl) {
	// Code, images and links become placeholders first, so the emphasis rules can't reach inside them.
	const kept: string[] = [];
	const keep = (html: string) => `\u0000${kept.push(html) - 1}\u0000`;

	const formatted = escape(
		text
			.replace(/`([^`]+)`/g, (_, code: string) => keep(`<code>${escape(code)}</code>`))
			.replace(ESCAPED, (_, char: string) => keep(escape(char)))
			.replace(ENTITY, (_, name: string) => keep(escape(ENTITIES[name])))
			.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_, alt: string, src: string) =>
				keep(image(alt, src, imageUrl))
			)
			.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label: string, href: string) =>
				keep(link(label, href))
			)
	)
		.replace(/\*\*(\S(?:.*?\S)?)\*\*/g, '<strong>$1</strong>')
		.replace(/\*(\S(?:.*?\S)?)\*/g, '<em>$1</em>')
		.replace(/(^|\W)_(\S(?:.*?\S)?)_(?!\w)/g, '$1<em>$2</em>');

	// eslint-disable-next-line no-control-regex
	return formatted.replace(/\u0000(\d+)\u0000/g, (_, n) => kept[Number(n)]);
}

function image(alt: string, src: string, imageUrl: ImageUrl) {
	if (src.startsWith('audio:')) {
		const url = imageUrl(src.slice('audio:'.length));
		// Until the recording has synced to this device, its name stands in for it.
		return url
			? `<audio controls preload="metadata" src="${escape(url)}"></audio>`
			: `<span class="muted">${escape(m.lib_voice_answer())}</span>`;
	}
	const url = src.startsWith('image:')
		? imageUrl(src.slice('image:'.length))
		: SAFE_LINK.test(src)
			? src
			: undefined;
	return url ? `<img src="${escape(url)}" alt="${escape(alt)}">` : '';
}

function link(label: string, href: string) {
	if (!SAFE_LINK.test(href)) return escape(label);
	return `<a href="${escape(href)}" target="_blank" rel="noopener noreferrer">${escape(label)}</a>`;
}

function escape(text: string) {
	return text
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&#39;');
}
