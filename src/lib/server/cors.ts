// The web app (skola.cards) talks to whichever sync server the user entered, so every server
// must accept cross-origin requests. This is safe without restricting the origin: the API is
// authorised by a bearer token in a header, never by cookies, so a foreign page gets nothing
// without the token.
const headers = {
	'access-control-allow-origin': '*',
	'access-control-allow-methods': 'GET, POST, PUT, DELETE, OPTIONS',
	'access-control-allow-headers': 'authorization, content-type',
	'access-control-max-age': '86400'
};

export async function withCors(request: Request, resolve: () => Promise<Response>) {
	if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
	const response = await resolve();
	for (const [name, value] of Object.entries(headers)) response.headers.set(name, value);
	return response;
}
