import BizError from '../error/biz-error';
import { t } from '../i18n/i18n';
import { settingConst } from '../const/entity-const';
import settingService from './setting-service';
import roleService from './role-service';
import { validateAddress } from './account-service';
import { prepareBatchLinks } from './receive-link-service';

export async function batchAddAccounts(c, params, userId) {
	const { list, receiveLink } = params ?? {};
	if (!Array.isArray(list) || !list.length || list.length > 100) {
		throw new BizError(t('invalidAddressBatch'));
	}
	const settings = await settingService.query(c);
	if (settings.addEmail !== settingConst.addEmail.OPEN || settings.manyEmail !== settingConst.manyEmail.OPEN) {
		throw new BizError(t('addAccountDisabled'));
	}
	// Verification and per-IP counters stay on the normal single-address path.
	if (settings.addEmailVerify !== settingConst.addEmailVerify.CLOSE) return { single: true };

	const db = c.env.db;
	const owner = await db.prepare(`SELECT u.email, r.account_count AS quota, r.avail_domain AS domains
		FROM user u JOIN role r ON r.role_id = u.type
		WHERE u.user_id = ? AND u.is_del = 0 AND u.status = 0`).bind(userId).first();
	if (!owner) throw new BizError(t('unauthorized'), 403);
	const admin = owner.email === c.env.admin;
	if (receiveLink && !admin && !c.get('permKeys').includes('account:query')) {
		throw new BizError(t('unauthorized'), 403);
	}

	const seen = new Set();
	for (const email of list) {
		if (typeof email !== 'string' || email.length > 254 || email.includes('+')
			|| email.indexOf('@') > 64 || seen.has(email.toLowerCase())) {
			throw new BizError(t('invalidAddressBatch'));
		}
		validateAddress(email, settings);
		if (!admin && !roleService.hasAvailDomainPerm(owner.domains || '', email)) {
			throw new BizError(t('noDomainPermAdd'), 403);
		}
		seen.add(email.toLowerCase());
	}

	const payload = JSON.stringify(list);
	const quota = admin ? 0 : owner.quota || 0;
	const marker = receiveLink ? crypto.randomUUID() : null;
	const links = receiveLink ? await prepareBatchLinks(db, list.map(email => ({email})), receiveLink, {userId, marker}) : null;

	// Reserve only free addresses and enforce the quota in the write transaction.
	// A random marker identifies this insert for the link statement, even when
	// another request has just claimed an address. It never leaves the transaction.
	const insert = db.prepare(`INSERT INTO account (user_id, email, name)
		SELECT ?, j.value, coalesce(?, substr(j.value, 1, instr(j.value, '@') - 1))
		FROM json_each(?) j
		WHERE NOT EXISTS (SELECT 1 FROM account WHERE email COLLATE NOCASE = j.value)
		ORDER BY j.key
		LIMIT CASE WHEN ? > 0 THEN max(0, ? - (SELECT count(*) FROM account WHERE user_id = ? AND is_del = 0))
			ELSE -1 END
		RETURNING account_id AS accountId, email`).bind(userId, marker, payload, quota, quota, userId);

	const statements = [];
	if (quota) {
		statements.push(db.prepare(`SELECT j.value AS email FROM json_each(?) j
			WHERE EXISTS (SELECT 1 FROM account WHERE email COLLATE NOCASE = j.value)`).bind(payload));
	}
	statements.push(insert);
	if (links) {
		statements.push(...links.statements, db.prepare(`UPDATE account SET name = substr(email, 1, instr(email, '@') - 1)
			WHERE email COLLATE NOCASE IN (SELECT value FROM json_each(?)) AND user_id = ? AND name = ?`)
			.bind(payload, userId, marker));
	}
	const batch = await db.batch(statements);
	const existing = quota ? new Set(batch[0].results.map(row => row.email)) : null;
	const { results } = batch[quota ? 1 : 0];
	const saved = new Map(results.map(row => [row.email, row]));
	const created = [];
	const skipped = [];
	for (const email of list) {
		const row = saved.get(email);
		if (row) {
			if (links) row.token = links.tokens.get(email);
			created.push(row);
		} else if (!existing || existing.has(email)) {
			skipped.push(email);
		} else {
			return { created, skipped, limitReached: t('accountLimit') };
		}
	}
	return { created, skipped };
}
