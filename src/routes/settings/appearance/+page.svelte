<script lang="ts">
	import { appearance, setAltFont, setOled } from '#lib/appearance.svelte.ts';
	import { profile, setName } from '#lib/profile.svelte.ts';
	import SettingsRow from '#lib/components/SettingsRow.svelte';
	import {
		chooseLocale,
		chosenLocale,
		languageName,
		localeChoices,
		type LocaleChoice
	} from '#lib/locale.ts';
	import { m } from '#lib/paraglide/messages.js';
</script>

<section class="group">
	<SettingsRow label={m.appearance_language()} hint={m.appearance_language_hint()}>
		<select
			value={chosenLocale()}
			onchange={(event) => chooseLocale(event.currentTarget.value as LocaleChoice)}
		>
			{#each localeChoices as choice (choice)}
				<option value={choice}>
					{choice === 'system' ? m.appearance_language_system() : languageName(choice)}
				</option>
			{/each}
		</select>
	</SettingsRow>
	<SettingsRow label={m.appearance_name()} hint={m.appearance_name_hint()}>
		<input
			class="text-field"
			type="text"
			value={profile.name}
			autocomplete="given-name"
			oninput={(event) => setName(event.currentTarget.value)}
		/>
	</SettingsRow>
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
