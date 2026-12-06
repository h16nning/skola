<script lang="ts">
	import { appearance, setAltFont, setOled } from '#lib/appearance.svelte.ts';
	import SettingsRow from '#lib/components/SettingsRow.svelte';
	import { m } from '#lib/paraglide/messages.js';
</script>

<section class="group">
	<SettingsRow label={m.appearance_dark_mode()} hint={m.appearance_dark_mode_hint()}>
		<span class="check">
			<input
				type="checkbox"
				checked={appearance.oled}
				onchange={(event) => setOled(event.currentTarget.checked)}
			/>
			{m.appearance_pure_black()}
		</span>
	</SettingsRow>
	<SettingsRow label={m.appearance_typeface()} hint={m.appearance_typeface_hint()}>
		<span class="check">
			<input
				type="checkbox"
				checked={appearance.altFont}
				onchange={(event) => setAltFont(event.currentTarget.checked)}
			/>
			{m.appearance_serif_accents()}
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
