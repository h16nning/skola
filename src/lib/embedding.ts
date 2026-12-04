import type { Card } from './core/types';
import { desktop } from './desktop';
import { topicText, type Vectors } from './similarity';

// Vectors from the on-device model in macOS (src-tauri/swift/Embedding.swift), by card id.
// Only the desktop app has them; elsewhere, and until macOS has the model ready, the map is
// empty and similarity falls back to shared words alone.

// By text, not card id, so an edited card is embedded again and a draft reuses its vector.
const cache = new Map<string, Float32Array>();
const BATCH = 200;

export async function embedCards(cards: Card[]): Promise<Vectors> {
	const vectors = new Map<string, Float32Array>();
	if (!desktop) return vectors;

	const texts = new Map(cards.map((card) => [card.id, topicText(card)]));
	const missing = [...new Set(texts.values())].filter((text) => text && !cache.has(text));
	if (missing.length) {
		const { invoke } = await import('@tauri-apps/api/core');
		for (let start = 0; start < missing.length; start += BATCH) {
			const batch = missing.slice(start, start + BATCH);
			const json = await invoke<string>('embed', { texts: batch }).catch(() => null);
			const found = json ? (JSON.parse(json) as (number[] | null)[]) : [];
			// No vector means the model isn't ready yet: nothing is cached, so the next call asks again.
			found.forEach((vector, k) => vector && cache.set(batch[k], Float32Array.from(vector)));
		}
	}

	for (const [id, text] of texts) {
		const vector = cache.get(text);
		if (vector) vectors.set(id, vector);
	}
	return vectors;
}
