import { env } from 'cloudflare:test';
import { beforeEach, expect, it } from 'vitest';
import worker from '../src/index';
import { dbInit } from '../src/init/init';
import jwtUtils from '../src/utils/jwt-utils';
import constant from '../src/const/constant';

const db = env.db;
const user = { userId: 1, email: 'owner@example.org' };
const bindings = {
	db, jwt_secret: 'test-only',
	kv: { get: async () => ({ user, tokens: ['session'], refreshTime: new Date().toISOString() }) }
};
const fetchWorker = (path, init) => worker.fetch(new Request('https://example.org/api/' + path, init), bindings, {});
const read = token => fetchWorker('receive/' + token);
let jwt;
async function manage(method, mode = 'code', accountId = 1, minutes) {
	const response = await fetchWorker('account/receiveLink?accountId=' + accountId, {
		method, headers: {Authorization: jwt, 'Content-Type': 'application/json'},
		body: method === 'POST' ? JSON.stringify({mode, accountId, minutes}) : undefined
	});
	return response.json();
}
async function deliver(body, recipient = user.email, accountId = 1, type = 0, deleted = 0) {
	await db.prepare(`INSERT INTO email(user_id, account_id, to_email, send_email, subject, text, type, is_del)
		VALUES (1, ?, ?, 'sender@example.org', 'Test', ?, ?, ?)`).bind(accountId, recipient, body, type, deleted).run();
}

beforeEach(async () => {
	const c = {env: bindings};
	await dbInit.intDB(c);
	await dbInit.v3_0DB(c);
	await db.prepare("INSERT INTO user(email, password, salt) VALUES (?, 'hash', 'salt')").bind(user.email).run();
	await db.prepare("INSERT INTO account(email, user_id) VALUES (?, 1), ('other@example.org', 2)").bind(user.email).run();
	jwt = await jwtUtils.generateToken(c, {userId: 1, token: 'session', gen: constant.AUTH_GEN});
});

it('issues only to the signed-in owner and returns scoped JSON without history or aliases', async () => {
	expect((await (await fetchWorker('account/receiveLink?accountId=1')).json()).code).toBe(401);
	expect((await manage('POST', 'mail', 2)).code).toBe(403);
	expect((await manage('POST', 'mail', 1, 999)).code).not.toBe(200);
	await deliver('old');
	const { data } = await manage('POST', 'mail');
	expect(data.token).toHaveLength(43);
	expect(data.expiresAt).toBeNull();
	expect((await manage('GET')).data.expiresAt).toBeNull();
	expect(await db.prepare('SELECT expires_at FROM receive_link').first('expires_at')).toBe(0);
	expect((await (await read(data.token)).json()).expiresAt).toBeNull();
	expect((await manage('GET')).data).not.toHaveProperty('token');
	expect((await (await read(data.token)).json()).messages).toEqual([]);
	await deliver('验证码为 012345，请勿转发');
	await deliver('alias', 'owner+tag@example.org');
	await deliver('other account', user.email, 2);
	await deliver('sent', user.email, 1, 1);
	await deliver('deleted', user.email, 1, 0, 1);
	const response = await read(data.token);
	expect(response.headers.get('content-type')).toContain('application/json');
	expect(response.headers.get('cache-control')).toContain('no-store');
	expect(response.headers.has('access-control-allow-origin')).toBe(false);
	const { messages } = await response.json();
	expect(messages).toHaveLength(1);
	expect(messages[0]).toMatchObject({sender: 'sender@example.org', code: '012345', body: '验证码为 012345，请勿转发'});
});

it('limits codes to new mail and invalidates rotated, revoked, expired or disabled links', async () => {
	const first = (await manage('POST')).data;
	const { token } = (await manage('POST')).data;
	expect((await read(first.token)).status).toBe(404);
	await deliver('not a verification message');
	await deliver('Your verification code is 789456');
	const { messages } = await (await read(token)).json();
	expect(messages).toEqual([{id: 2, code: '789456', receivedAt: expect.any(String)}]);
	await manage('DELETE');
	expect((await read(token)).status).toBe(404);
	const next = (await manage('POST')).data;
	await db.prepare('UPDATE receive_link SET expires_at = unixepoch() + 600').run();
	expect((await manage('GET')).data.expiresAt).toBeGreaterThan(Date.now() / 1000);
	expect((await read(next.token)).status).toBe(200);
	await db.prepare('UPDATE receive_link SET expires_at = 1').run();
	expect((await manage('GET')).data).toBeNull();
	expect((await read(next.token)).status).toBe(404);
	const last = (await manage('POST')).data;
	await db.prepare('UPDATE user SET status = 1').run();
	expect((await read(last.token)).status).toBe(404);
});

it('renders HTML fragments as text and returns only the latest message', async () => {
	const { token } = (await manage('POST', 'mail')).data;
	for (let i = 0; i < 10; i++) await deliver('Message ' + i);
	await db.prepare(`INSERT INTO email(user_id, account_id, to_email, content, code)
		VALUES (1, 1, ?, '<p>Welcome</p>', 'A01B22')`).bind(user.email).run();
	const { messages } = await (await read(token)).json();
	expect(messages).toHaveLength(1);
	expect(messages[0]).toMatchObject({body: 'Welcome', code: 'A01B22'});
	expect(await db.prepare('SELECT count(*) AS n FROM email').first('n')).toBe(11);
});

it('uses the Beijing midnight boundary and breaks equal timestamps by email ID', async () => {
	const { token } = (await manage('POST', 'mail')).data;
	const midnight = Math.floor((Date.now() + 8 * 3600000) / 86400000) * 86400 - 8 * 3600;
	async function insertAt(seconds, body) {
		await db.prepare(`INSERT INTO email(user_id, account_id, to_email, text, create_time)
			VALUES (1, 1, ?, ?, datetime(?, 'unixepoch'))`).bind(user.email, body, seconds).run();
	}
	await insertAt(midnight - 1, 'Yesterday');
	await insertAt(midnight + 86400, 'Tomorrow');
	expect((await (await read(token)).json()).messages).toEqual([]);
	await insertAt(midnight, 'First');
	await insertAt(midnight, 'Second');
	expect((await (await read(token)).json()).messages).toMatchObject([{body: 'Second'}]);
});

it('never falls back to an older code when the newest message has none', async () => {
	const { token } = (await manage('POST')).data;
	await deliver('Your code is 123456');
	await deliver('Welcome');
	expect((await (await read(token)).json()).messages).toEqual([]);
});
