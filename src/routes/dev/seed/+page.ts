import { error } from '@sveltejs/kit';

// Only under `pnpm dev`: production builds answer 404 here.
export const load = () => {
	if (!import.meta.env.DEV) error(404, 'Not found');
};
