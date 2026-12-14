import test from 'node:test'
import assert from 'node:assert/strict'
import {formatLinkExport, generateAddresses, randomPassword, runUserBatches} from './mailbox-batch.js'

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
    for (const invalid of [{count: 0}, {count: 10001}, {count: 1.5}, {prefix: 'a@b'}, {prefix: 'x'.repeat(63)}, {suffix: ''}]) {
        assert.deepEqual(generateAddresses({...options, ...invalid}), [])
    }
})

test('exports only address and URL, separated by four hyphens with one record per line', () => {
    const rows = [{email: 'test@example.com', password: 'private', token: 'one'}, {email: 'a@example.com', token: 'two'}]
    assert.equal(formatLinkExport(rows, '/api', 'https://mail.example.com'),
        'test@example.com----https://mail.example.com/api/receive/one\r\na@example.com----https://mail.example.com/api/receive/two')
    assert.equal(formatLinkExport([], '/api', 'https://mail.example.com'), '')
})

test('supports 10,000 unique addresses even for the full four-digit space', () => {
    for (const rule of ['sequence', 'digits', 'letters', 'mixed']) {
        const rows = generateAddresses({...options, rule, count: 10000, length: 4})
        assert.equal(new Set(rows).size, 10000)
        if (rule === 'digits') {
            assert.ok(rows.includes('team0000@example.org'))
            assert.ok(rows.includes('team9999@example.org'))
        }
    }
})

test('combines multiple placeholders with literals and retains the selected starting number', () => {
    const rows = generateAddresses({...options, rule: 'custom', count: 10000,
        template: 'shop-{seq:4}.{letters:3}-{mixed:4}_{digits:2}'})
    assert.equal(new Set(rows).size, 10000)
    assert.match(rows[0], /^shop-0008\.[a-z]{3}-[a-z0-9]{4}_\d{2}@example\.org$/)
    assert.match(rows.at(-1), /^shop-10007\./)
    const full = generateAddresses({...options, rule: 'custom', template: 'a{digits:2}-{digits:2}', count: 10000})
    assert.equal(new Set(full).size, 10000)
})

test('rejects malformed, oversized or insufficient templates', () => {
    for (const template of ['', 'fixed', 'a@b', 'a{seq:0}', '{bad:4}', '{digits:33}', '{seq:3', 'a..{seq:2}', 'a{letters:1}', 'x'.repeat(62) + '{seq:3}']) {
        assert.deepEqual(generateAddresses({...options, rule: 'custom', template, count: 100}), [])
    }
})

test('bounds concurrency, waits for in-flight successes and retries only failed or unstarted batches', async () => {
    const queue = [1, 2, 3, 4, 5]
    const sent = []
    const received = []
    await assert.rejects(runUserBatches(queue, async chunk => {
        sent.push(chunk)
        if (chunk === 2) throw new Error('interrupted')
        await new Promise(resolve => setTimeout(resolve, 5))
        received.push(chunk)
    }, () => false), /interrupted/)
    assert.deepEqual(sent, [1, 2, 3])
    assert.deepEqual(queue, [2, 4, 5])
    assert.equal(received.length, 2)
    await runUserBatches(queue, async chunk => received.push(chunk), () => false)
    assert.deepEqual(received.sort(), [1, 2, 3, 4, 5])
})

test('queues no additional requests after stop', async () => {
    const queue = [1, 2, 3, 4, 5]
    let stop = false
    await runUserBatches(queue, async () => {
        await Promise.resolve()
        stop = true
    }, () => stop)
    assert.deepEqual(queue, [4, 5])
})
