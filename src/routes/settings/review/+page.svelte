<script lang="ts">
	import { liveQuery } from 'dexie';
	import { saveSettings } from '#lib/actions.ts';
	import {
		DEFAULT_SCHEDULER_SETTINGS,
		MAXIMUM_INTERVAL_RANGE,
		RETENTION_RANGE,
		sameSchedulerSettings,
		type SchedulerSettings
	} from '#lib/core/scheduler.ts';
	import { storedSettings } from '#lib/db/write.ts';
	import SettingsRow from '#lib/components/SettingsRow.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import { setVoiceTarget, voice, VOICE_TARGET_RANGE } from '#lib/voice.svelte.ts';

	// The fields hold percent and days; the scheduler takes a fraction and days.
	const toPercent = (fraction: number) => Math.round(fraction * 1000) / 10;
	// Synced settings can change on another device while this page is open: the fields follow
	// unless they hold an edit not yet saved.
	const stored = liveQuery(() => storedSettings());
	let saved = $state<SchedulerSettings>(DEFAULT_SCHEDULER_SETTINGS);
	let retention = $state(toPercent(DEFAULT_SCHEDULER_SETTINGS.retention));
	let maximumInterval = $state(DEFAULT_SCHEDULER_SETTINGS.maximumInterval);
	$effect(() => {
		const next = $stored;
		if (!next || sameSchedulerSettings(next, saved)) return;
		if (retention === toPercent(saved.retention) && maximumInterval === saved.maximumInterval) {
			retention = toPercent(next.retention);
			maximumInterval = next.maximumInterval;
		}
		saved = next;
	});
	let saving = $state(false);
	const valid = $derived(
		Number.isFinite(retention) &&
			retention >= toPercent(RETENTION_RANGE.min) &&
			retention <= toPercent(RETENTION_RANGE.max) &&
			Number.isInteger(maximumInterval) &&
			maximumInterval >= MAXIMUM_INTERVAL_RANGE.min &&
			maximumInterval <= MAXIMUM_INTERVAL_RANGE.max
	);
	const changed = $derived(
		retention !== toPercent(saved.retention) || maximumInterval !== saved.maximumInterval
	);
	const isDefault = $derived(
		retention === toPercent(DEFAULT_SCHEDULER_SETTINGS.retention) &&
			maximumInterval === DEFAULT_SCHEDULER_SETTINGS.maximumInterval
	);

	async function save() {
		saving = true;
		try {
			saved = await saveSettings({ retention: retention / 100, maximumInterval });
			retention = toPercent(saved.retention);
			maximumInterval = saved.maximumInterval;
		} finally {
			saving = false;
		}
	}

	function reset() {
		retention = toPercent(DEFAULT_SCHEDULER_SETTINGS.retention);
		maximumInterval = DEFAULT_SCHEDULER_SETTINGS.maximumInterval;
	}
</script>

<section class="group">
	<SettingsRow label={m.prefs_target_recall()} hint={m.prefs_target_recall_hint()}>
		<input
			class="text-field"
			type="number"
			bind:value={retention}
			min={toPercent(RETENTION_RANGE.min)}
			max={toPercent(RETENTION_RANGE.max)}
			step="1"
		/>
		%
	</SettingsRow>
	<SettingsRow label={m.prefs_longest_interval()} hint={m.prefs_longest_interval_hint()}>
		<input
			class="text-field"
			type="number"
			bind:value={maximumInterval}
			min={MAXIMUM_INTERVAL_RANGE.min}
			max={MAXIMUM_INTERVAL_RANGE.max}
			step="1"
		/>
		{m.prefs_days()}
	</SettingsRow>
	<SettingsRow hint={m.prefs_save_reschedules()}>
		<span class="buttons">
			<button class="primary" disabled={saving || !changed || !valid} onclick={save}>
				{saving ? m.prefs_saving() : m.common_save()}
			</button>
			<button disabled={saving || isDefault} onclick={reset}>{m.prefs_use_defaults()}</button>
		</span>
	</SettingsRow>
	{#if !valid}
		<SettingsRow>
			<small class="error">
				{m.prefs_range_error({
					recall_min: toPercent(RETENTION_RANGE.min),
					recall_max: toPercent(RETENTION_RANGE.max),
					interval_min: MAXIMUM_INTERVAL_RANGE.min,
					interval_max: MAXIMUM_INTERVAL_RANGE.max
				})}
			</small>
		</SettingsRow>
	{/if}
</section>

<!-- Kept on this device and saved as you change it: it reschedules nothing. -->
<section class="group">
	<SettingsRow label={m.prefs_speaking_time()} hint={m.prefs_speaking_time_hint()}>
		<input
			class="text-field"
			type="number"
			value={voice.target}
			min={VOICE_TARGET_RANGE.min}
			max={VOICE_TARGET_RANGE.max}
			step="5"
			onchange={(event) => {
				setVoiceTarget(event.currentTarget.valueAsNumber);
				event.currentTarget.value = String(voice.target);
			}}
		/>
		{m.prefs_seconds()}
	</SettingsRow>
</section>

<style>
	input[type='number'] {
		width: 5rem;
	}
</style>
