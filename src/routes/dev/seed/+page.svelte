<script lang="ts">
	import { onMount } from 'svelte';
	import { db } from '#lib/db/schema.ts';
	import { searchCards, tagTreeOf, todaysQueue } from '#lib/db/queries.ts';
	import { closestCard } from '#lib/hints.ts';
	import { closeness } from '#lib/similarity.ts';
	import { clearSeededCards, localCounts, seedCards, seedModelCards } from '#lib/dev/seed.ts';
	import { m } from '#lib/paraglide/messages.js';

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
			progress = m.capture_seed_seeded({
				count,
				ms: Math.round(performance.now() - started)
			});
		});

	const seedModel = () =>
		run(async () => {
			await seedModelCards();
			progress = m.capture_seed_model_seeded();
		});

	const clear = () =>
		run(async () => {
			await clearSeededCards();
			progress = m.capture_seed_removed();
		});

	async function time(name: string, task: () => unknown) {
		const started = performance.now();
		const result = await task();
		const ms = Math.round(performance.now() - started);
		const note = Array.isArray(result) ? m.capture_seed_results({ count: result.length }) : '';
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
			await time(m.capture_seed_bench_todays_queue(), () => todaysQueue());
			await time(m.capture_seed_bench_todays_queue_tag(), () => todaysQueue(['biochemie']));
			await time(m.capture_seed_bench_all_cards(), () => searchCards(''));
			await time(m.capture_seed_bench_search(), () => searchCards('zelle'));
			await time(m.capture_seed_bench_tag_tree(), async () => (await tagTreeOf()).total);
			const cards = await db.cards.toArray();
			await time(m.capture_seed_bench_load_all(), async () => db.cards.toArray());
			const draft = { prompt: 'Wie wirkt insulin auf die leber zelle', answer: '' };
			await time(m.capture_seed_bench_hint_first(), () => {
				closestCard(draft, cards);
				return [];
			});
			await time(m.capture_seed_bench_hint_next(), () => {
				closestCard({ ...draft, prompt: `${draft.prompt} niere` }, cards);
				return [];
			});
			const allVectors = fakeVectors(cards.map((card) => card.id));
			await time(m.capture_seed_bench_hint_vectors(), () => {
				closestCard(draft, cards, allVectors);
				return [];
			});
			await time(m.capture_seed_bench_related_words(), () => closeness(cards));
			const subset = cards.slice(0, vectorCards);
			const vectors = fakeVectors(subset.map((card) => card.id));
			await time(m.capture_seed_bench_related_vectors({ count: subset.length }), () =>
				closeness(subset, {}, vectors)
			);
		});
</script>

<main>
	<h1>{m.capture_seed_title()}</h1>
	<p>
		{m.capture_seed_intro()}
	</p>

	{#if counts}
		<p>
			{m.capture_seed_stats({
				cards: counts.cards,
				events: counts.events,
				megabytes: (counts.bytes / 1e6).toFixed(1)
			})}
		</p>
	{/if}

	<p>
		<label>
			{m.capture_seed_cards()} <input type="number" bind:value={count} min="1" step="1000" />
		</label>
		<button onclick={seed} disabled={busy}>{m.capture_seed_button()}</button>
		<button onclick={seedModel} disabled={busy}>{m.capture_seed_model_button()}</button>
		<button onclick={clear} disabled={busy}>{m.capture_seed_remove_button()}</button>
	</p>

	<p>
		<label>
			{m.capture_seed_fake_vectors_label()}
			<input type="number" bind:value={vectorCards} min="0" step="500" />
		</label>
		<button onclick={bench} disabled={busy}>{m.capture_seed_run_benchmarks()}</button>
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
