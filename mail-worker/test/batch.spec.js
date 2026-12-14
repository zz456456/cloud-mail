import app from '../src/hono/webs';
import { readLink } from '../src/service/receive-link-service';
import jwtUtils from '../src/utils/jwt-utils';
import constant from '../src/const/constant';
import KvConst from '../src/const/kv-const';
import { env } from 'cloudflare:test';
import { beforeEach, expect, it } from 'vitest';
import { batchAddUsers } from '../src/service/batch-user-service';
import cryptoUtils from '../src/utils/crypto-utils';
import { dbInit } from '../src/init/init';

const c = {
	env: { db: env.db, domain: ['example.org'] },
	req: { header: () => undefined }
};
const row = name => ({ email: name + '@example.org', password: 'example-password' });
const add = (list, type = 1) => batchAddUsers(c, { type, list });

beforeEach(async () => {
	await dbInit.intDB(c);
});

it('creates 100 linked logins with distinct salts, then skips duplicates irrespective of case', async () => {
	const list = Array.from({length: 100}, (_, i) => row('user' + i));
	const { created } = await add(list);
	expect(created).toHaveLength(100);
	const { results } = await env.db.prepare(`SELECT u.email, u.password, u.salt, a.name
		FROM user u JOIN account a ON u.user_id = a.user_id AND u.email = a.email WHERE u.type = 1`).all();
	expect(results).toHaveLength(100);
	expect(new Set(results.map(u => u.salt)).size).toBe(100);
	const user = results[0];
	expect(user.email).toBe(user.name + '@example.org');
	expect(await cryptoUtils.verifyPassword(list[0].password, user.salt, user.password)).toBe(true);
	await env.db.prepare("UPDATE account SET is_del = 1 WHERE email = 'user1@example.org'").run();
	expect(await add([row('USER0'), row('USER1'), row('new')])).toEqual({created: ['new@example.org']});
});

it('rejects invalid input before writing anything', async () => {
	for (const list of [[], Array(101).fill(row('a')), [row('a'), row('A')],
		[row('a'), {...row('b'), password: 'short'}], [row('a'), {...row('b'), email: 'b@other.org'}]]) {
		await expect(add(list)).rejects.toMatchObject({ name: 'BizError' });
	}
	await expect(add([row('a')], 999)).rejects.toMatchObject({ name: 'BizError' });
	expect(await env.db.prepare('SELECT COUNT(*) AS n FROM user').first('n')).toBe(0);
});

it('rolls back the user insert if the account write fails', async () => {
	await env.db.prepare("CREATE TRIGGER fail_account BEFORE INSERT ON account BEGIN SELECT RAISE(ABORT, 'failed'); END").run();
	await expect(add([row('a')])).rejects.toThrow('failed');
	expect(await env.db.prepare('SELECT COUNT(*) AS n FROM user').first('n')).toBe(0);
});

it('requires user:add for independent users and enforces the personal address quota', async () => {
	await dbInit.v2_6DB(c);
	await dbInit.v2_8DB(c);
	await add([row('owner')]);
	const user = { userId: 1, email: row('owner').email };
	const session = { user, tokens: ['session'], refreshTime: new Date().toISOString() };
	const bindings = {
		...c.env, jwt_secret: 'test-only',
		kv: { get: async key => key === KvConst.SETTING
			? { manyEmail: 0, addEmail: 0, addEmailVerify: 1, minEmailPrefix: 1, emailPrefixFilter: '' }
			: session }
	};
	const jwt = await jwtUtils.generateToken({env: bindings}, {userId: 1, token: 'session', gen: constant.AUTH_GEN});
	async function post(path, body) {
		const response = await app.request(path, {
			method: 'POST', headers: { Authorization: jwt, 'Content-Type': 'application/json' }, body: JSON.stringify(body)
		}, bindings);
		return response.json();
	}
	const batch = { list: [row('new')], type: 1 };
	expect((await post('/user/batchAdd', batch)).code).toBe(403);
	await env.db.prepare('INSERT INTO role_perm (role_id, perm_id) VALUES (1, 25)').run();
	expect((await post('/user/batchAdd', batch)).data).toEqual({ created: ['new@example.org'] });
	await env.db.prepare('UPDATE role SET account_count = 2 WHERE role_id = 1').run();
	expect((await post('/account/add', row('new'))).code).toBe(409);
	expect((await post('/account/add', row('second'))).code).toBe(200);
	expect((await post('/account/add', row('third'))).code).toBe(403);
});

it('issues unique links only to new users and keeps previous links intact', async () => {
	await dbInit.v3_0DB(c);
	const receiveLink = { mode: 'mail' };
	const list = Array.from({length: 100}, (_, i) => row('team' + i));
	const batch = await batchAddUsers(c, {type: 1, list, receiveLink});
	expect(new Set(batch.links.map(link => link.token)).size).toBe(100);
	const first = batch.links[0];
	expect(batch.links.every(link => link.expiresAt === null)).toBe(true);
	expect(await env.db.prepare('SELECT count(*) AS n FROM receive_link WHERE expires_at = 0').first('n')).toBe(100);
	const mixed = await batchAddUsers(c, {type: 1, list: [row('TEAM0'), row('extra')], receiveLink});
	expect(mixed.links.map(link => link.email)).toEqual(['extra@example.org']);
	expect(await readLink(env.db, first.token)).toMatchObject({email: first.email, mode: 'mail', messages: []});
	expect(await readLink(env.db, mixed.links[0].token)).toMatchObject({email: 'extra@example.org'});
	expect(await batchAddUsers(c, {type: 1, list: [row('team0')], receiveLink})).toEqual({created: [], links: []});
});

it('rejects invalid link options and rolls back if link creation fails', async () => {
	const request = {type: 1, list: [row('test')], receiveLink: {mode: 'code'}};
	await expect(batchAddUsers(c, {...request, receiveLink: {mode: 'mail', minutes: 0}})).rejects.toMatchObject({name: 'BizError'});
	await env.db.prepare('CREATE TABLE receive_link (wrong_column TEXT)').run();
	await expect(batchAddUsers(c, request)).rejects.toThrow();
	expect(await env.db.prepare('SELECT count(*) AS n FROM user').first('n')).toBe(0);
});
