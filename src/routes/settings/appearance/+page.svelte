<script lang="ts">
	import { appearance, setAltFont, setOled } from '#lib/appearance.svelte.ts';
	import { profile, setName } from '#lib/profile.svelte.ts';
	import SettingsRow from '#lib/components/SettingsRow.svelte';
</script>

<section class="group">
	<SettingsRow
		label="Name"
		hint="Greeted on the start view; without one, it only says good morning. This device only."
	>
		<input
			type="text"
			value={profile.name}
			oninput={(event) => setName(event.currentTarget.value)}
		/>
	</SettingsRow>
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
	<SettingsRow
		label="Typeface"
		hint="A serif for card prompts and large headers. This device only."
	>
		<span class="check">
			<input
				type="checkbox"
				checked={appearance.altFont}
				onchange={(event) => setAltFont(event.currentTarget.checked)}
			/>
			Serif accents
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
