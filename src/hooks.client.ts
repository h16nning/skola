import type { ClientInit } from '@sveltejs/kit/hooks';
import { registerLocaleChoice } from '#lib/locale.ts';

export const init: ClientInit = registerLocaleChoice;
