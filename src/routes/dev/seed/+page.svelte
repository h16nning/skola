<script lang="ts">
	import { onMount } from 'svelte';
	import { db } from '#lib/db/schema.ts';
	import { searchCards, tagTreeOf, todaysQueue } from '#lib/db/queries.ts';
	import { closestCard } from '#lib/hints.ts';
	import { closeness } from '#lib/similarity.ts';
	import { clearSeededCards, localCounts, seedCards, seedModelCards } from '#lib/dev/seed.ts';

	let count = $state(20000);
	let vectorCards = $state(2000);
	let busy = $state(false);
	let progress = $state('');
	let problem = $state('');
	let counts = $state<{ cards: number; events: number; bytes: number }>();
	let timings = $state<{ name: string; ms: number; note: string }[]>([]);

	const refresh = async () => (counts = await localCounts());
	onMount(refresh);

	async function run(task: () => Promise<void>) {
		busy = true;
		problem = '';
		try {
			await task();
		} catch (error) {
			problem = error instanceof Error ? error.message : String(error);
		} finally {
			busy = false;
			await refresh();
		}
	}

	const seed = () =>
		run(async () => {
			const started = performance.now();
			await seedCards({ count }, (done) => (progress = `${done} / ${count}`));
			progress = `Seeded ${count} cards in ${Math.round(performance.now() - started)} ms`;
		});

	const seedModel = () =>
		run(async () => {
			await seedModelCards();
			progress = 'Seeded cards for the language model';
		});

	const clear = () =>
		run(async () => {
			await clearSeededCards();
			progress = 'Removed seeded cards';
		});

	async function time(name: string, task: () => unknown) {
		const started = performance.now();
		const result = await task();
		const ms = Math.round(performance.now() - started);
		const note = Array.isArray(result) ? `${result.length} results` : '';
		timings = [...timings, { name, ms, note }];
		console.log(`[bench] ${name}: ${ms} ms ${note}`);
	}

	// Random unit vectors standing in for the desktop's on-device embeddings (512 dimensions).
	function fakeVectors(ids: string[]) {
		return new Map(
			ids.map((id) => {
				const v = new Float32Array(512).map(() => Math.random() - 0.5);
				const length = Math.hypot(...v);
				return [id, v.map((x) => x / length)];
			})
		);
	}

	const bench = () =>
		run(async () => {
			timings = [];
			await time('Today’s queue', () => todaysQueue());
			await time('Today’s queue, one tag', () => todaysQueue(['biochemie']));
			await time('All cards (list view)', () => searchCards(''));
			await time('Search "zelle"', () => searchCards('zelle'));
			await time('Tag tree', async () => (await tagTreeOf()).total);
			const cards = await db.cards.toArray();
			await time('Load every card into memory', async () => db.cards.toArray());
			const draft = { prompt: 'Wie wirkt insulin auf die leber zelle', answer: '' };
			await time('Writing hint, first pause (builds index)', () => {
				closestCard(draft, cards);
				return [];
			});
			await time('Writing hint, next pause (per keystroke)', () => {
				closestCard({ ...draft, prompt: `${draft.prompt} niere` }, cards);
				return [];
			});
			const allVectors = fakeVectors(cards.map((card) => card.id));
			await time('Writing hint with vectors, all cards (desktop)', () => {
				closestCard(draft, cards, allVectors);
				return [];
			});
			await time('Related cards, words only (all cards)', () => closeness(cards));
			const subset = cards.slice(0, vectorCards);
			const vectors = fakeVectors(subset.map((card) => card.id));
			await time(`Related cards with vectors (${subset.length} cards, desktop)`, () =>
				closeness(subset, {}, vectors)
			);
		});
</script>

<main>
	<h1>Dev: seed and profile</h1>
	<p>
		Only in <code>pnpm dev</code> on localhost with no sync server. Writes to this origin’s database alone;
		production keeps its own.
	</p>

	{#if counts}
		<p>
			{counts.cards} cards · {counts.events} events · {(counts.bytes / 1e6).toFixed(1)} MB stored
		</p>
	{/if}

	<p>
		<label>Cards <input type="number" bind:value={count} min="1" step="1000" /></label>
		<button onclick={seed} disabled={busy}>Seed</button>
		<button onclick={seedModel} disabled={busy}>Seed cards for the model</button>
		<button onclick={clear} disabled={busy}>Remove seeded cards</button>
	</p>

	<p>
		<label>
			Cards with fake vectors
			<input type="number" bind:value={vectorCards} min="0" step="500" />
		</label>
		<button onclick={bench} disabled={busy}>Run benchmarks</button>
	</p>

	{#if progress}<p>{progress}</p>{/if}
	{#if problem}<p class="problem">{problem}</p>{/if}

	{#if timings.length}
		<table>
			<tbody>
				{#each timings as timing (timing.name)}
					<tr>
						<td>{timing.name}</td>
						<td class="ms">{timing.ms} ms</td>
						<td>{timing.note}</td>
					</tr>
				{/each}
			</tbody>
		</table>
	{/if}
</main>

<style>
	main {
		padding: 1.5rem;
		max-width: 48rem;
	}
	input {
		width: 7rem;
	}
	.problem {
		color: red;
	}
	.ms {
		text-align: right;
		font-variant-numeric: tabular-nums;
		padding: 0 1rem;
	}
</style>
