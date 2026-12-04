// Tags nest with slashes: "biologie/zellbiologie/mitochondrium" sits under
// "biologie/zellbiologie", which sits under "biologie". A card carries only the tags it
// was given; its parents are implied, so filtering by "biologie" finds it too.

export const TAG_SEPARATOR = '/';

// Trims the slashes off the ends and collapses runs of them, so "/a//b/" is "a/b".
export function normalizeTag(tag: string) {
	return tag.split(TAG_SEPARATOR).filter(Boolean).join(TAG_SEPARATOR);
}

export function parseTags(text: string) {
	return [
		...new Set(
			text
				.split(/[\s,]+/)
				.map(normalizeTag)
				.filter(Boolean)
		)
	];
}

// The tag itself and every tag above it: "a/b/c" gives "a", "a/b" and "a/b/c".
export function tagAncestors(tag: string) {
	const parts = tag.split(TAG_SEPARATOR);
	return parts.map((_, i) => parts.slice(0, i + 1).join(TAG_SEPARATOR));
}

// Whether `tag` is `filter` or nested anywhere under it.
export function isWithin(tag: string, filter: string) {
	return tag === filter || tag.startsWith(filter + TAG_SEPARATOR);
}

// A card matches when one of its tags is within any of the filters. No filters match all.
export function matchesTags(cardTags: readonly string[], filters: readonly string[]) {
	return !filters.length || cardTags.some((tag) => filters.some((f) => isWithin(tag, f)));
}

export function tagName(tag: string) {
	return tag.slice(tag.lastIndexOf(TAG_SEPARATOR) + 1);
}

export type TagNode = {
	path: string;
	name: string;
	// Cards tagged with this tag or one nested under it, each counted once.
	count: number;
	children: TagNode[];
};

// The tags as a tree, each level sorted by name. `cards` are the tag lists of the cards
// to count; a tag that only appears as another's parent is still a node of its own.
export function tagTree(cards: readonly (readonly string[])[]): TagNode[] {
	const nodes = new Map<string, TagNode>();
	const roots: TagNode[] = [];

	function node(path: string): TagNode {
		let found = nodes.get(path);
		if (found) return found;
		found = { path, name: tagName(path), count: 0, children: [] };
		nodes.set(path, found);
		const cut = path.lastIndexOf(TAG_SEPARATOR);
		(cut < 0 ? roots : node(path.slice(0, cut)).children).push(found);
		return found;
	}

	for (const tags of cards) {
		const paths = new Set(tags.flatMap(tagAncestors));
		for (const path of paths) node(path).count++;
	}

	const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
	const sort = (list: TagNode[]) => {
		list.sort((a, b) => collator.compare(a.name, b.name));
		for (const child of list) sort(child.children);
	};
	sort(roots);
	return roots;
}
