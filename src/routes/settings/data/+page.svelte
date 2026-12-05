<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { importData } from '#lib/actions.ts';
	import { exportData } from '#lib/db/queries.ts';
	import { settingsWindow } from '#lib/desktop.ts';
	import SettingsRow from '#lib/components/SettingsRow.svelte';
	import { m } from '#lib/paraglide/messages.js';

	let notice = $state('');
	let importInput = $state<HTMLInputElement>();

	async function exportFile() {
		const blob = new Blob([JSON.stringify(await exportData())], {
			type: 'application/json'
		});
		const link = document.createElement('a');
		link.href = URL.createObjectURL(blob);
		link.download = `skola-${new Date().toISOString().slice(0, 10)}.json`;
		link.click();
		setTimeout(() => URL.revokeObjectURL(link.href));
	}

	async function importFile(file: File | undefined) {
		if (importInput) importInput.value = '';
		if (!file) return;
		try {
			const added = await importData(file);
			notice = m.prefs_imported({ count: added });
		} catch (error) {
			notice = error instanceof Error ? error.message : m.prefs_import_failed();
		}
	}
</script>

<section class="group">
	<SettingsRow plain label={m.prefs_backup()} hint={m.prefs_backup_hint()}>
		<span class="buttons">
			<button onclick={exportFile}>{m.prefs_export()}</button>
			<button onclick={() => importInput?.click()}>{m.prefs_import()}</button>
		</span>
		<input
			bind:this={importInput}
			type="file"
			accept="application/json,.json"
			hidden
			onchange={(event) => importFile(event.currentTarget.files?.[0])}
		/>
	</SettingsRow>
	{#if notice}
		<SettingsRow><small class="muted">{notice}</small></SettingsRow>
	{/if}
</section>

{#if !settingsWindow}
	<section class="group">
		<SettingsRow plain label={m.prefs_statistics()} hint={m.prefs_statistics_hint()}>
			<button onclick={() => goto(resolve('/stats'))}>{m.prefs_show_statistics()}</button>
		</SettingsRow>
	</section>
{/if}
