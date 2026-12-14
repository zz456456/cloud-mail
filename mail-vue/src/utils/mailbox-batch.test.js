import test from 'node:test'
import assert from 'node:assert/strict'
import {formatLinkExport, generateAddresses, randomPassword} from './mailbox-batch.js'

const options = {prefix: 'team', suffix: '@example.org', rule: 'sequence', count: 3, start: 8, width: 2}

test('pads numbers without truncating them at the next digit', () => {
    assert.deepEqual(generateAddresses({...options, start: 99}), [
        'team99@example.org', 'team100@example.org', 'team101@example.org'
    ])
    assert.equal(generateAddresses(options)[0], 'team08@example.org')
})

test('generates 100 distinct addresses for each random rule', () => {
    for (const [rule, pattern] of Object.entries({digits: /^\d{4}$/, letters: /^[a-z]{4}$/, mixed: /^[a-z0-9]{4}$/})) {
        const emails = generateAddresses({...options, rule, count: 100, prefix: '', length: 4})
        assert.equal(new Set(emails).size, 100)
        for (const email of emails) assert.match(email.split('@')[0], pattern)
    }
    assert.match(randomPassword(), /^[a-zA-Z0-9]{18}$/)
})

test('rejects invalid counts, malformed addresses and names longer than 64 characters', () => {
    for (const invalid of [{count: 0}, {count: 101}, {count: 1.5}, {prefix: 'a@b'}, {prefix: 'x'.repeat(63)}, {suffix: ''}]) {
        assert.deepEqual(generateAddresses({...options, ...invalid}), [])
    }
})

test('exports only address and URL, separated by four hyphens with one record per line', () => {
    const rows = [{email: 'test@example.com', password: 'private', token: 'one'}, {email: 'a@example.com', token: 'two'}]
    assert.equal(formatLinkExport(rows, '/api', 'https://mail.example.com'),
        'test@example.com----https://mail.example.com/api/receive/one\r\na@example.com----https://mail.example.com/api/receive/two')
    assert.equal(formatLinkExport([], '/api', 'https://mail.example.com'), '')
})
