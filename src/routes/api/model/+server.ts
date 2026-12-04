import { postModel } from '#lib/server/api.ts';
import { gemini, syncToken } from '#lib/server/env.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = ({ request }) => postModel(request, syncToken(), gemini());
