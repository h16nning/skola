<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { importData } from '#lib/actions.ts';
	import { exportData } from '#lib/db/queries.ts';
	import { settingsWindow } from '#lib/desktop.ts';
	import SettingsRow from '#lib/components/SettingsRow.svelte';

	let notice = $state('');
	let importInput = $state<HTMLInputElement>();

	async function exportFile() {
		const blob = new Blob([JSON.stringify(await exportData())], { type: 'application/json' });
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
			notice = `Imported ${added} ${added === 1 ? 'change' : 'changes'}.`;
		} catch (error) {
			notice = error instanceof Error ? error.message : 'Could not import the file.';
		}
	}
</script>

<section class="group">
	<SettingsRow
		plain
		label="Backup"
		hint="Cards and images in one file. Importing only adds what is missing."
	>
		<span class="buttons">
			<button onclick={exportFile}>Export</button>
			<button onclick={() => importInput?.click()}>Import</button>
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

<!-- The desktop app opens statistics from the View menu instead. -->
{#if !settingsWindow}
	<section class="group">
		<SettingsRow plain label="Statistics" hint="Reviews, recall and what is coming up.">
			<button onclick={() => goto(resolve('/stats'))}>Show Statistics</button>
		</SettingsRow>
	</section>
{/if}
