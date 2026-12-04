import { DUVA_DATA_DIR, DUVA_SYNC_TOKEN, GEMINI_API_KEY, GEMINI_MODEL } from '$app/env/private';
import { createStore, type Store } from './store';

let store: Store | undefined;

// Opened on first use so building the app doesn't create a database.
export const getStore = () => (store ??= createStore(DUVA_DATA_DIR));

export const syncToken = () => DUVA_SYNC_TOKEN;

export const gemini = () => ({ key: GEMINI_API_KEY, model: GEMINI_MODEL });
