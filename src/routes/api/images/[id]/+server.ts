import { getImage, putImage } from '#lib/server/api.ts';
import { getStore, syncToken } from '#lib/server/env.ts';
import type { RequestHandler } from './$types';

export const PUT: RequestHandler = ({ request, params }) =>
	putImage(request, params.id, getStore(), syncToken());

export const GET: RequestHandler = ({ request, params }) =>
	getImage(request, params.id, getStore(), syncToken());
