<script lang="ts">
	let {
		value,
		max = 1,
		label
	}: { value?: number; max?: number; label: string } = $props();

	const fraction = $derived(
		value === undefined || max <= 0 ? undefined : Math.min(1, Math.max(0, value / max))
	);
</script>

<span
	class="bar"
	class:indeterminate={fraction === undefined}
	role="progressbar"
	aria-label={label}
	aria-valuemin={0}
	aria-valuemax={max}
	aria-valuenow={value}
>
	<span class="fill" style:width={fraction === undefined ? undefined : `${fraction * 100}%`}></span>
</span>

<style>
	.bar {
		display: block;
		position: relative;
		width: 12rem;
		max-width: 100%;
		height: 6px;
		overflow: hidden;
		border-radius: 3px;
		background: color-mix(in srgb, var(--color-text) 12%, transparent);
		box-shadow: inset 0 0 0 0.5px color-mix(in srgb, var(--color-text) 8%, transparent);
	}

	.fill {
		position: absolute;
		inset-block: 0;
		left: 0;
		border-radius: inherit;
		background: color-mix(in srgb, var(--color-text) 62%, transparent);
		box-shadow: inset 0 0.5px 0 color-mix(in srgb, white 30%, transparent);
		transition: width 0.3s var(--ease-out, ease-out);
	}

	.indeterminate .fill {
		width: 40%;
		animation: sweep 1.4s ease-in-out infinite;
	}

	@keyframes sweep {
		from {
			transform: translateX(-100%);
		}
		to {
			transform: translateX(250%);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.fill {
			transition: none;
		}

		.indeterminate .fill {
			animation-duration: 3s;
		}
	}
</style>
