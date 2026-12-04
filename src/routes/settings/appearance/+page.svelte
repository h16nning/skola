<script lang="ts">
	import { appearance, setOled } from '#lib/appearance.svelte.ts';
	import SettingsRow from '#lib/components/SettingsRow.svelte';
</script>

<section class="group">
	<SettingsRow label="Dark Mode" hint="For OLED screens. Applies to this device only.">
		<span class="check">
			<input
				type="checkbox"
				checked={appearance.oled}
				onchange={(event) => setOled(event.currentTarget.checked)}
			/>
			Pure black
		</span>
	</SettingsRow>
</section>

<style>
	/* The box centered on its text, whose line is taller than the box. */
	.check {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
	}
</style>
