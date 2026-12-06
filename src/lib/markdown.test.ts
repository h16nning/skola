import { describe, expect, it } from 'vitest';
import {
	hasVoice,
	imageIds,
	renderMarkdown,
	toPlainText,
	voiceSnippet,
	withoutVoice
} from './markdown';

describe('renderMarkdown', () => {
	it('escapes HTML', () => {
		expect(renderMarkdown('<img src=x onerror=alert(1)>')).toBe(
			'<p>&lt;img src=x onerror=alert(1)&gt;</p>'
		);
	});

	it('reads the escapes the editor writes as the characters they stand for', () => {
		expect(renderMarkdown('5 \\* 3 &lt; a &amp; b \\_x\\_')).toBe(
			'<p>5 * 3 &lt; a &amp; b _x_</p>'
		);
		expect(toPlainText('5 \\* 3 &lt; 4 **bold**')).toBe('5 * 3 < 4 bold');
	});

	it('formats inline text', () => {
		expect(renderMarkdown('**bold** *it* _it_ `a*b*`')).toBe(
			'<p><strong>bold</strong> <em>it</em> <em>it</em> <code>a*b*</code></p>'
		);
	});

	it('keeps underscores inside words', () => {
		expect(renderMarkdown('snake_case_name')).toBe('<p>snake_case_name</p>');
	});

	it('builds paragraphs, line breaks, headings and lists', () => {
		expect(renderMarkdown('# Title\nline one\nline two\n\n- a\n- b\n\n1. x\n2. y')).toBe(
			'<h3>Title</h3><p>line one<br>line two</p><ul><li>a</li><li>b</li></ul><ol><li>x</li><li>y</li></ol>'
		);
	});

	it('keeps code blocks as they are', () => {
		expect(renderMarkdown('```\n<b> **x**\n```')).toBe('<pre><code>&lt;b&gt; **x**</code></pre>');
	});

	it('allows only safe links', () => {
		expect(
			renderMarkdown('[ok](https://a.de/x_y_z) [bad](javascript:alert) [mail](mailto:a@b.de)')
		).toBe(
			'<p><a href="https://a.de/x_y_z" target="_blank" rel="noopener noreferrer">ok</a> bad mail</p>'
		);
	});

	it('resolves stored images and hides them until loaded', () => {
		const url = (id: string) => (id === 'abc' ? 'blob:x' : undefined);
		expect(renderMarkdown('![cat](image:abc) ![](image:zzz)', url)).toBe(
			'<p><img src="blob:x" alt="cat"> </p>'
		);
	});
});

describe('helpers', () => {
	it('finds image ids', () => {
		expect(imageIds('a ![](image:one) b ![x](image:two)')).toEqual(['one', 'two']);
	});

	it('turns markdown into plain text', () => {
		expect(toPlainText('# **Bold** and [link](https://x.de)\n- ![](image:1)')).toBe(
			'Bold and link Image'
		);
		expect(toPlainText('oxygen![](image:1)')).toBe('oxygen Image');
		expect(toPlainText('oxygen![](image:1)', { images: false })).toBe('oxygen');
	});
});

describe('voice answers', () => {
	const text = `typed first\n\n${voiceSnippet('abc123')}`;

	it('are found, and taken out of the text', () => {
		expect(hasVoice(text)).toBe(true);
		expect(hasVoice('![](image:abc123)')).toBe(false);
		expect(withoutVoice(text)).toBe('typed first');
	});

	it('count as stored files, so they sync and are kept', () => {
		expect(imageIds(text)).toEqual(['abc123']);
	});

	it('render as a player, or their name until the file is here', () => {
		expect(renderMarkdown(voiceSnippet('a1'), () => 'blob:x')).toContain(
			'<audio controls preload="metadata" src="blob:x"></audio>'
		);
		expect(renderMarkdown(voiceSnippet('a1'))).toContain('Voice answer');
		expect(toPlainText(voiceSnippet('a1'))).toBe('Voice answer');
	});
});
