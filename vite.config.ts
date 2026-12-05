import { defineConfig } from 'vitest/config';
import { playwright } from '@vitest/browser-playwright';
import nodeAdapter from '@sveltejs/adapter-node';
import staticAdapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';

const tauri = !!process.env.TAURI_ENV_PLATFORM;
// The web app as plain files, for any static host (app.skola.cards): `pnpm build:static`.
// It runs entirely in the browser, so it needs no server, only index.html for unknown paths.
const staticWeb = process.env.SKOLA_STATIC === '1';

export default defineConfig({
	plugins: [
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},

			// Tauri sets TAURI_ENV_PLATFORM when it runs the dev and build commands. The Node build
			// is the self-hosted sync server, which serves the web app as well.
			adapter: tauri || staticWeb ? staticAdapter({ fallback: 'index.html' }) : nodeAdapter(),
			preprocess: vitePreprocess(),
			paths: { relative: false },
			serviceWorker: { register: !tauri }
		})
	],
	test: {
		expect: { requireAssertions: true },
		projects: [
			{
				extends: './vite.config.ts',
				test: {
					name: 'client',
					browser: {
						enabled: true,
						provider: playwright(),
						instances: [{ browser: 'chromium', headless: true }]
					},
					include: ['src/**/*.svelte.{test,spec}.{js,ts}'],
					exclude: ['src/lib/server/**']
				}
			},

			{
				extends: './vite.config.ts',
				test: {
					name: 'server',
					environment: 'node',
					include: ['src/**/*.{test,spec}.{js,ts}'],
					exclude: ['src/**/*.svelte.{test,spec}.{js,ts}']
				}
			}
		]
	}
});
