import { getEvents, postEvents } from '#lib/server/api.ts';
import { getStore, syncToken } from '#lib/server/env.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = ({ request }) => postEvents(request, getStore(), syncToken());

export const GET: RequestHandler = ({ request }) => getEvents(request, getStore(), syncToken());
