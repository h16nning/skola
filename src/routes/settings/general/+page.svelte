<script lang="ts">
	import { developer, setDeveloper } from '#lib/developer.svelte.ts';
	import { prompts, setPrompts } from '#lib/prompts.svelte.ts';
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
	<SettingsRow label={m.appearance_name()} hint={m.appearance_name_hint()}>
		<input
			class="text-field"
			type="text"
			value={profile.name}
			autocomplete="given-name"
			oninput={(event) => setName(event.currentTarget.value)}
		/>
	</SettingsRow>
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
</section>

<section class="group">
	<SettingsRow label={m.general_prompts()} hint={m.general_prompts_hint()}>
		<span class="check">
			<input
				type="checkbox"
				checked={prompts.on}
				onchange={(event) => setPrompts(event.currentTarget.checked)}
			/>
			{m.general_prompts_show()}
		</span>
	</SettingsRow>
</section>

<section class="group">
	<SettingsRow label={m.settings_developer()} hint={m.general_developer_mode_hint()}>
		<span class="check">
			<input
				type="checkbox"
				checked={developer.on}
				onchange={(event) => setDeveloper(event.currentTarget.checked)}
			/>
			{m.general_developer_mode()}
		</span>
	</SettingsRow>
</section>

<style>
	.check {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
	}
</style>
