<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';

	let {
		address = $bindable(''),
		link = $bindable(''),
		sentTo,
		busy,
		linkHint,
		onsend,
		onsignin
	}: {
		address: string;
		link: string;
		sentTo: string;
		busy: boolean;
		linkHint: string;
		onsend: () => void;
		onsignin: () => void;
	} = $props();
</script>

<section class="hero">
	<span class="sky" aria-hidden="true"><i></i><i></i><b></b></span>
	<span class="badge">{m.sync_beta()}</span>
	<h1>{m.sync_hero_title()}</h1>
	<p>{sentTo ? m.sync_link_sent({ address: sentTo }) : m.sync_sign_in_hint()}</p>
	<div class="fields">
		<form
			onsubmit={(event) => {
				event.preventDefault();
				if (address.trim()) onsend();
			}}
		>
			<input
				type="email"
				bind:value={address}
				placeholder="you@example.com"
				aria-label={m.sync_skola_account()}
				autocomplete="email"
				autocapitalize="off"
			/>
			<button class={sentTo ? undefined : 'primary'} disabled={busy || !address.trim()}>
				{sentTo ? m.sync_send_again() : m.sync_send_link()}
			</button>
		</form>
		{#if sentTo}
			<form
				onsubmit={(event) => {
					event.preventDefault();
					if (link.trim()) onsignin();
				}}
			>
				<input
					type="url"
					bind:value={link}
					placeholder="https://app.skola.cards/login?token=…"
					aria-label={m.sync_link()}
					autocomplete="off"
					autocapitalize="off"
				/>
				<button class="primary" disabled={busy || !link.trim()}>{m.sync_sign_in()}</button>
			</form>
			<small>{linkHint}</small>
		{/if}
	</div>
</section>

<style>
	.hero {
		position: relative;
		isolation: isolate;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: var(--space-2);
		min-height: 20rem;
		padding: var(--space-6);
		overflow: hidden;
		border-radius: var(--radius-md);
		color: rgb(255 255 255 / 0.95);
		text-align: center;
		background: linear-gradient(160deg, #3f72a0, #7ea6c6);
	}

	.sky {
		position: absolute;
		z-index: -1;
		inset: 0;
		overflow: hidden;
	}

	.sky i {
		position: absolute;
		inset: -30%;
		filter: blur(36px);
		will-change: transform;
	}

	.sky i:first-child {
		background:
			radial-gradient(circle at 25% 30%, rgb(250 238 220 / 0.55) 0 14%, transparent 38%),
			radial-gradient(circle at 78% 70%, rgb(214 226 232 / 0.6) 0 16%, transparent 40%),
			radial-gradient(circle at 60% 15%, rgb(80 150 200 / 0.65) 0 12%, transparent 34%);
		animation: drift 70s ease-in-out infinite alternate;
	}

	.sky i:last-of-type {
		background:
			radial-gradient(circle at 70% 25%, rgb(246 224 204 / 0.4) 0 12%, transparent 36%),
			radial-gradient(circle at 20% 78%, rgb(76 134 175 / 0.65) 0 15%, transparent 40%),
			radial-gradient(circle at 45% 55%, rgb(228 234 232 / 0.45) 0 10%, transparent 32%);
		animation: drift 95s ease-in-out infinite alternate-reverse;
	}

	.sky b {
		position: absolute;
		inset: 0;
		opacity: 0.32;
		mix-blend-mode: soft-light;
		background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='220' height='220'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 0.5 0 0 0 0 0.5 0 0 0 0 0.5 0 0 0 1.6 -0.3'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E");
	}

	@keyframes drift {
		from {
			transform: translate(-6%, -4%) rotate(0deg) scale(1);
		}
		50% {
			transform: translate(5%, 6%) rotate(60deg) scale(1.15);
		}
		to {
			transform: translate(-3%, 4%) rotate(120deg) scale(1);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.sky i {
			animation: none;
		}
	}

	.badge {
		padding: 0.1rem 0.6rem;
		border-radius: 999px;
		background: rgb(255 255 255 / 0.8);
		color: #3a4654;
		font-size: var(--text-sm);
	}

	h1 {
		margin: 0;
		font-family: var(--font-alt);
		font-size: 2.25rem;
		font-weight: var(--weight-semibold);
		text-shadow: 0 0 8px rgb(0 0 0 / 0.3);
	}

	p {
		margin: 0 0 var(--space-3);
		max-width: 24rem;
		text-shadow: 0 0 10px rgb(20 40 70 / 0.6);
	}

	.fields {
		display: grid;
		grid-template-columns: minmax(0, 18rem) auto;
		gap: var(--space-2);
		max-width: 100%;
	}

	form {
		display: contents;
	}

	small {
		grid-column: 1 / -1;
		margin-top: var(--space-1);
		text-align: center;
		line-height: 1.4;
		text-shadow: 0 0 10px rgb(20 40 70 / 0.6);
	}

	input,
	button {
		min-height: 2.25rem;
		border: none;
		border-radius: var(--radius-md);
		font: inherit;
	}

	input {
		box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.45);
		backdrop-filter: blur(8px);
		color: white;
		min-width: 0;
		padding: 0 var(--space-3);
		background: rgb(255 255 255 / 0.1);
		outline: none;
	}

	input::placeholder {
		color: rgb(255 255 255 / 0.7);
	}

	input:focus {
		background: rgb(255 255 255 / 0.18);
		box-shadow: inset 0 0 0 1.5px rgb(255 255 255 / 0.9);
	}

	button {
		box-shadow: none;
		--button-color-background: rgb(255 255 255 / 0.8);
		--button-color-text: #3a4654;
		--button-ring: rgb(255 255 255 / 0.45);
		--button-highlight: transparent;
	}

	button:disabled {
		opacity: 0.6;
	}

	button:hover:not(:disabled) {
		--button-color-background: rgb(255 255 255 / 0.92);
	}
</style>
