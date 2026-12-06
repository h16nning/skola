<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import SettingsRow from '#lib/components/SettingsRow.svelte';
	import { m } from '#lib/paraglide/messages.js';
</script>

<section class="group">
	<SettingsRow plain label={m.developer_test_data()} hint={m.developer_test_data_hint()}>
		<button disabled={!import.meta.env.DEV} onclick={() => goto(resolve('/dev/seed'))}>
			{m.developer_open_seed()}
		</button>
	</SettingsRow>
</section>
