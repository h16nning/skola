import { expect, it } from 'vitest';
import { matchesTags, normalizeTag, parseTags, tagAncestors, tagTree } from './tags';

it('splits on spaces and commas and drops duplicates', () => {
	expect(parseTags(' a, b  c,,a ')).toEqual(['a', 'b', 'c']);
	expect(parseTags('')).toEqual([]);
});

it('keeps nested tags and tidies their slashes', () => {
	expect(normalizeTag('/biologie//zellbiologie/')).toBe('biologie/zellbiologie');
	expect(parseTags('biologie/zellbiologie/mitochondrium, /, a/')).toEqual([
		'biologie/zellbiologie/mitochondrium',
		'a'
	]);
});

it('lists a tag and its parents', () => {
	expect(tagAncestors('a/b/c')).toEqual(['a', 'a/b', 'a/b/c']);
});

it('matches a tag nested under a filter, but not a sibling with the same prefix', () => {
	expect(matchesTags(['bio/zell'], ['bio'])).toBe(true);
	expect(matchesTags(['biochemie'], ['bio'])).toBe(false);
	expect(matchesTags(['chemie'], ['bio', 'chemie'])).toBe(true);
	expect(matchesTags(['x'], [])).toBe(true);
});

it('builds a sorted tree that counts each card once per node', () => {
	const tree = tagTree([['bio/zell/mito', 'bio/zell'], ['bio/genetik'], ['chemie']]);
	expect(tree.map((n) => [n.path, n.count])).toEqual([
		['bio', 2],
		['chemie', 1]
	]);
	expect(tree[0].children.map((n) => [n.name, n.count])).toEqual([
		['genetik', 1],
		['zell', 1]
	]);
	expect(tree[0].children[1].children[0].path).toBe('bio/zell/mito');
});
