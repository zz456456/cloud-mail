import BizError from '../error/biz-error';
import { t } from '../i18n/i18n';
import emailUtils from '../utils/email-utils';
import cryptoUtils from '../utils/crypto-utils';

// Existing D1 tables require a non-null expiry. Zero denotes a permanent link.
const schema = `CREATE TABLE IF NOT EXISTS receive_link (
	account_id INTEGER PRIMARY KEY REFERENCES account(account_id) ON DELETE CASCADE,
	token_hash TEXT NOT NULL UNIQUE,
	user_id INTEGER NOT NULL,
	mode TEXT NOT NULL,
	after_id INTEGER NOT NULL,
	expires_at INTEGER NOT NULL
)`;

async function digest(token) {
	const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
	return btoa(String.fromCharCode(...new Uint8Array(hash)));
}

function validateLinkOptions(params) {
	const { mode } = params;
	// Reject stale forms that promise a time limit.
	if (!['code', 'mail'].includes(mode) || params.minutes !== undefined) {
		throw new BizError(t('invalidReceiveLink'));
	}
	return { mode };
}

function newToken() {
	return cryptoUtils.generateSalt(32).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

// The caller runs this insert in the same D1 batch as the new users and mailboxes.
// Match a fresh server-generated user salt or a transaction-local account marker.
export async function prepareBatchLinks(db, rows, options, personal = null) {
	const { mode } = validateLinkOptions(options);
	const tokens = new Map();
	const bindings = await Promise.all(rows.map(async ({ email, salt }) => {
		const token = newToken();
		tokens.set(email, token);
		return { email, salt, tokenHash: await digest(token) };
	}));
	const source = personal
		? `CROSS JOIN account a ON a.email COLLATE NOCASE = json_extract(j.value, '$.email')
			WHERE a.user_id = ? AND a.name = ?`
		: `CROSS JOIN user u ON u.email COLLATE NOCASE = json_extract(j.value, '$.email')
			AND u.salt = json_extract(j.value, '$.salt')
			CROSS JOIN account a ON a.user_id = u.user_id AND a.email COLLATE NOCASE = u.email`;
	const insert = db.prepare(`INSERT INTO receive_link
		(account_id, user_id, token_hash, mode, after_id, expires_at)
		SELECT a.account_id, a.user_id, json_extract(j.value, '$.tokenHash'), ?,
			(SELECT coalesce(max(email_id), 0) FROM email), 0
		FROM json_each(?) AS j ${source}`)
		.bind(mode, JSON.stringify(bindings), ...(personal ? [personal.userId, personal.marker] : []));
	return { statements: [db.prepare(schema), insert], tokens };
}

export async function manageLink(db, userId, method, params) {
	const accountId = Number(params?.accountId);
	if (!Number.isSafeInteger(accountId) || accountId < 1) throw new BizError(t('emptyAccountId'));

	const owner = await db.prepare(`SELECT 1 FROM account a JOIN user u ON u.user_id = a.user_id
		WHERE a.account_id = ? AND a.user_id = ? AND a.is_del = 0 AND a.status = 0
		AND u.is_del = 0 AND u.status = 0`).bind(accountId, userId).first();
	if (!owner) throw new BizError(t('noUserAccount'), 403);

	// Lazy initialization also covers existing Workers installations.
	await db.prepare(schema).run();
	if (method === 'GET') {
		return db.prepare(`SELECT mode, nullif(expires_at, 0) AS expiresAt FROM receive_link
			WHERE account_id = ? AND user_id = ? AND (expires_at = 0 OR expires_at > unixepoch())`).bind(accountId, userId).first();
	}
	if (method === 'DELETE') {
		await db.prepare('DELETE FROM receive_link WHERE account_id = ? AND user_id = ?').bind(accountId, userId).run();
		return null;
	}

	const { mode } = validateLinkOptions(params);
	const token = newToken();
	// Capture the inbox boundary in the same statement that replaces the old link.
	await db.prepare(`INSERT OR REPLACE INTO receive_link
		(account_id, user_id, token_hash, mode, after_id, expires_at)
		VALUES (?, ?, ?, ?, (SELECT coalesce(max(email_id), 0) FROM email), 0)`).bind(accountId, userId, await digest(token), mode).run();
	return { token, mode, expiresAt: null };
}

function extractCode(row, body) {
	if (/^[a-z0-9-]{4,8}$/i.test(row.code || '')) return row.code;
	const text = row.subject + '\n' + body.slice(0, 6000);
	const keyword = /(?:验证码|校验码|动态码|一次性密码|verification code|security code|passcode|\botp\b|\bcode\b)/i;
	const match = keyword.exec(text);
	if (!match) return '';
	const after = text.slice(match.index + match[0].length, match.index + match[0].length + 50);
	const before = text.slice(Math.max(0, match.index - 40), match.index);
	return after.match(/^[^\d]{0,28}\b(\d{4,8})\b/)?.[1]
		|| before.match(/\b(\d{4,8})\b[^\d]{0,24}$/)?.[1] || '';
}

export async function readLink(db, token) {
	if (!/^[A-Za-z0-9_-]{43}$/.test(token || '')) return null;
	// Check current ownership, status, expiry and the exact envelope recipient on every read.
	// Never honor the mailbox's "all addresses" display preference here.
	let row;
	try {
		row = await db.prepare(`SELECT l.mode, nullif(l.expires_at, 0) AS expiresAt, a.email,
			e.email_id AS id, e.create_time AS receivedAt, substr(e.send_email, 1, 320) AS sender,
			substr(e.subject, 1, 512) AS subject, e.code, substr(e.text, 1, 12001) AS body,
			CASE WHEN trim(coalesce(e.text, ''), char(9, 10, 13, 32)) = '' THEN substr(e.content, 1, 24000) END AS html
			FROM receive_link l
			JOIN account a ON a.account_id = l.account_id AND a.user_id = l.user_id
			JOIN user u ON u.user_id = a.user_id
			LEFT JOIN email e ON e.user_id = a.user_id AND e.account_id = a.account_id
				AND e.type = 0 AND e.is_del = 0 AND e.status = 0 AND e.email_id > l.after_id
				AND e.to_email COLLATE NOCASE = a.email
				AND e.create_time >= datetime('now', '+8 hours', 'start of day', '-8 hours')
				AND e.create_time < datetime('now', '+8 hours', 'start of day', '+1 day', '-8 hours')
			WHERE l.token_hash = ? AND (l.expires_at = 0 OR l.expires_at > unixepoch())
				AND a.is_del = 0 AND a.status = 0 AND u.is_del = 0 AND u.status = 0
			ORDER BY e.create_time DESC, e.email_id DESC LIMIT 1`).bind(await digest(token)).first();
	} catch (err) {
		if (err.message?.includes('no such table: receive_link')) return null;
		throw err;
	}
	if (!row) return null;
	const { email, mode, expiresAt } = row;
	const messages = [];
	if (row.id) {
		const html = row.html || '';
		const body = row.body?.trim() || emailUtils.htmlToText(
			/<body\b/i.test(html) ? html : '<html><body>' + html + '</body></html>'
		);
		const code = extractCode(row, body);
		const message = { id: row.id, receivedAt: row.receivedAt, code };
		if (mode === 'mail') {
			messages.push({ ...message, sender: row.sender, subject: row.subject,
				body: body.slice(0, 12000), truncated: body.length > 12000 || row.body?.length === 12001 || html.length === 24000 });
		} else if (code) {
			messages.push(message);
		}
	}
	return { email, mode, expiresAt, messages };
}
