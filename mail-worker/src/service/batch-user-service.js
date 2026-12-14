import BizError from '../error/biz-error';
import { t } from '../i18n/i18n';
import cryptoUtils from '../utils/crypto-utils';
import reqUtils from '../utils/req-utils';
import verifyUtils from '../utils/verify-utils';
import emailUtils from '../utils/email-utils';
import roleService from './role-service';
import { prepareBatchLinks } from './receive-link-service';

export async function batchAddUsers(c, params) {
	const { list, type } = params ?? {};
	if (!Array.isArray(list) || !list.length || list.length > 100) {
		throw new BizError(t('invalidUserBatch'));
	}

	let domains = c.env.domain;
	if (typeof domains === 'string') {
		try {
			domains = JSON.parse(domains);
		} catch {
			throw new BizError(t('notJsonDomain'));
		}
	}

	const seen = new Set();
	for (const row of list) {
		const { email, password } = row ?? {};
		if (typeof email !== 'string' || email.length > 254 || !verifyUtils.isEmail(email)
			|| emailUtils.getName(email).length > 64 || email.includes('+')) {
			throw new BizError(t('notEmail'));
		}
		if (!Array.isArray(domains) || !domains.includes(emailUtils.getDomain(email))) {
			throw new BizError(t('notEmailDomain'));
		}
		if (seen.has(email.toLowerCase()) || typeof password !== 'string' || password.length < 6 || password.length > 30) {
			throw new BizError(t('invalidUserBatch'));
		}
		seen.add(email.toLowerCase());
	}

	if (!Number.isSafeInteger(type) || type < 1 || !await roleService.selectById(c, type)) {
		throw new BizError(t('roleNotExist'));
	}

	const rows = await Promise.all(list.map(async ({ email, password }) => ({
		email, name: emailUtils.getName(email), ...await cryptoUtils.hashPassword(password)
	})));
	const payload = JSON.stringify(rows);
	const { os, browser, device } = reqUtils.getUserAgent(c);
	const ip = reqUtils.getIp(c);
	const db = c.env.db;

	// Bind a single JSON array to stay below D1's parameter limit. Both writes
	// commit together. Match the fresh salt to exclude pre-existing users.
	const links = params.receiveLink ? await prepareBatchLinks(db, rows, params.receiveLink) : null;
	const [, accounts] = await db.batch([
		db.prepare(`INSERT INTO user (email, password, salt, type, os, browser, device, active_ip, create_ip, active_time)
			SELECT json_extract(j.value, '$.email'), json_extract(j.value, '$.hash'), json_extract(j.value, '$.salt'),
				?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP
			FROM json_each(?) AS j
			WHERE NOT EXISTS (SELECT 1 FROM account WHERE email COLLATE NOCASE = json_extract(j.value, '$.email'))
			  AND NOT EXISTS (SELECT 1 FROM user WHERE email COLLATE NOCASE = json_extract(j.value, '$.email'))`)
			.bind(type, os, browser, device, ip, ip, payload),
		db.prepare(`INSERT INTO account (user_id, email, name)
			SELECT u.user_id, u.email, json_extract(j.value, '$.name')
			FROM json_each(?) AS j CROSS JOIN user AS u ON u.email COLLATE NOCASE = json_extract(j.value, '$.email')
				AND u.salt = json_extract(j.value, '$.salt')
			RETURNING email`).bind(payload),
		...(links?.statements ?? [])
	]);
	const created = accounts.results.map(row => row.email);
	if (!links) return { created };
	return {
		created,
		links: created.map(email => ({ email, token: links.tokens.get(email), expiresAt: null }))
	};
}
