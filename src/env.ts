import { defineEnvVars } from '@sveltejs/kit/env';

export const variables = defineEnvVars({
	SKOLA_SYNC_TOKEN: {
		description: 'Bearer token the sync API expects. Sync is refused while it is unset.',
		schema: (value) => value || undefined
	},
	GEMINI_API_KEY: {
		description: 'Key for Gemini, which checks answers and cards for apps that sync here.',
		schema: (value) => value || undefined
	},
	GEMINI_MODEL: {
		description: 'The Gemini model to ask.',
		schema: (value) => value || 'gemini-flash-lite-latest'
	},
	SKOLA_DATA_DIR: {
		description: 'Folder for the sync database and images.',
		schema: (value) => value || 'data'
	}
});
