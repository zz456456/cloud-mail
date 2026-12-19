import { env } from 'cloudflare:test';
import { beforeEach, expect, it } from 'vitest';
import { dbInit } from '../src/init/init';
import accountService from '../src/service/account-service';

const c = { env: { db: env.db } };
const list = (keyword, cursor = {}) => accountService.list(c, { keyword, size: '30', ...cursor }, 1);

beforeEach(async () => {
	await dbInit.intDB(c);
	await dbInit.v2_6DB(c);
	await dbInit.v2_8DB(c);
	await env.db.prepare(`INSERT INTO account (user_id, email, is_del, sort) VALUES
		(1, 'main@example.org', 0, 5),
		(1, 'Team_01@example.org', 0, 2),
		(1, 'teamX01@example.org', 0, 0),
		(1, 'team_02@example.org', 1, 0),
		(2, 'team_03@example.org', 0, 0)`).run();
});

it('uses literal case-insensitive address fragments and keeps user and deletion filters', async () => {
	expect((await list('  TEAM_  ')).map(row => row.email)).toEqual(['Team_01@example.org']);
	expect(await list('%')).toEqual([]);
	expect(await list('team_03@example.org')).toEqual([]);
	expect(await list('@EXAMPLE.ORG')).toHaveLength(3);
	expect(await list('  ')).toEqual(await list(undefined));
});

it('searches beyond the first page and keeps pinned order and the cursor when filtered', async () => {
	await env.db.prepare(`INSERT INTO account (user_id, email)
		SELECT 1, 'team' || value || '@other.org' FROM json_each(?)`)
		.bind(JSON.stringify(Array.from({length: 40}, (_, i) => i))).run();
	expect((await list('TEAM39@other.org'))[0].email).toBe('team39@other.org');
	const first = await list('team');
	expect(first).toHaveLength(30);
	expect(first[0].email).toBe('Team_01@example.org');
	const last = first.at(-1);
	const second = await list('team', {accountId: String(last.accountId), lastSort: String(last.sort)});
	expect(second).toHaveLength(12);
	expect(new Set([...first, ...second].map(row => row.email)).size).toBe(42);
});
