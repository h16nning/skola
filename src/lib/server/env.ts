import { SKOLA_DATA_DIR, SKOLA_SYNC_TOKEN, GEMINI_API_KEY, GEMINI_MODEL } from '$app/env/private';
import { createStore, type Store } from './store';

let store: Store | undefined;

// Opened on first use so building the app doesn't create a database.
export const getStore = () => (store ??= createStore(SKOLA_DATA_DIR));

export const syncToken = () => SKOLA_SYNC_TOKEN;

export const gemini = () => ({ key: GEMINI_API_KEY, model: GEMINI_MODEL });
