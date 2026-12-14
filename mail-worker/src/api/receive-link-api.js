import app from '../hono/hono';
import result from '../model/result';
import userContext from '../security/user-context';
import { manageLink, readLink } from '../service/receive-link-service';

app.on(['GET', 'POST', 'DELETE'], '/account/receiveLink', async c => {
	c.header('Cache-Control', 'no-store');
	const params = c.req.method === 'POST' ? await c.req.json() : c.req.query();
	const data = await manageLink(c.env.db, userContext.getUserId(c), c.req.method, params);
	return c.json(result.ok(data));
});

// The URL is a bearer credential. Do not inherit the app's wildcard CORS policy.
export async function receiveJson(db, token) {
	const headers = {
		'Content-Type': 'application/json; charset=utf-8',
		'Cache-Control': 'private, no-store',
		'Referrer-Policy': 'no-referrer',
		'X-Content-Type-Options': 'nosniff',
		'X-Robots-Tag': 'noindex, nofollow',
		'Cross-Origin-Resource-Policy': 'same-origin'
	};
	try {
		const data = await readLink(db, token);
		return new Response(JSON.stringify(data || { error: 'link_unavailable' }, null, 2), {
			headers, status: data ? 200 : 404
		});
	} catch {
		return new Response(JSON.stringify({ error: 'inbox_unavailable' }), { headers, status: 503 });
	}
}
