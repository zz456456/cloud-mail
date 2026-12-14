import {isEmail} from './verify-utils.js'

const letters = 'abcdefghijklmnopqrstuvwxyz'
const digits = '0123456789'
const alphabets = {letters, digits, mixed: letters + digits}

function randomString(length, alphabet) {
    let result = ''
    const bytes = new Uint8Array(length + 8)
    const limit = 256 - 256 % alphabet.length
    while (result.length < length) {
        crypto.getRandomValues(bytes)
        for (const n of bytes) {
            if (n < limit) result += alphabet[n % alphabet.length]
            if (result.length === length) break
        }
    }
    return result
}

export function randomPassword() {
    return randomString(18, letters + letters.toUpperCase() + digits)
}

export const MAX_MAILBOX_COUNT = 10000
export const USER_REQUEST_SIZE = 100

// Let at most three requests share the connection. Keep failed chunks in
// the queue, and wait for in-flight requests before allowing resume/export.
export async function runUserBatches(queue, send, shouldStop) {
    let failure
    async function worker() {
        while (queue.length && !failure && !shouldStop()) {
            const chunk = queue.shift()
            try {
                await send(chunk)
            } catch (err) {
                queue.unshift(chunk)
                failure = err || new Error('Batch request failed')
            }
        }
    }
    await Promise.all([worker(), worker(), worker()])
    if (failure) throw failure
}

function validInt(n, min, max) {
    return Number.isInteger(n) && n >= min && n <= max
}

function parseTemplate(template) {
    if (!template || template.length > 256 || template.startsWith('.') ||
        template.endsWith('.') || template.includes('..')) return []
    const parts = []
    for (const text of template.split(/(\{[^{}]*\})/).filter(Boolean)) {
        if (/^[a-zA-Z0-9._-]+$/.test(text)) {
            parts.push({text})
            continue
        }
        const match = text.match(/^\{(seq|digits|letters|mixed):([1-9]\d?)\}$/)
        if (!match) return []
        const [, type, size] = match
        const length = Number(size)
        if (length > (type === 'seq' ? 10 : 32)) return []
        parts.push({type, length})
    }
    return parts
}

// Sample without replacement, even when all 10,000 four-digit values are needed.
function sampleIndices(size, count) {
    const swaps = new Map()
    const random = crypto.getRandomValues(new Uint32Array(count))
    return random.map((value, i) => {
        const last = size - i - 1
        const index = Math.floor(value / 2 ** 32 * (last + 1))
        const selected = swaps.get(index) ?? index
        swaps.set(index, swaps.get(last) ?? last)
        return selected
    })
}

export function generateAddresses({rule, template, prefix, suffix, count, start, width, length}) {
    if (!validInt(count, 1, MAX_MAILBOX_COUNT) || !suffix) return []
    if (rule !== 'custom') {
        if (!/^[a-zA-Z0-9._-]*$/.test(prefix)) return []
        if (rule === 'sequence') {
            if (!validInt(width, 1, 10)) return []
            template = prefix + '{seq:' + width + '}'
        } else {
            if (!Object.hasOwn(alphabets, rule) || !validInt(length, 4, 32)) return []
            template = prefix + '{' + rule + ':' + length + '}'
        }
    }

    const parts = parseTemplate(template)
    if (!parts.length) return []
    const sequential = parts.some(part => part.type === 'seq')
    if (sequential && !validInt(start, 0, 999999999)) return []
    let capacity = 1
    let maxLength = 0
    for (const part of parts) {
        if (part.text) maxLength += part.text.length
        else if (part.type === 'seq') maxLength += Math.max(part.length, String(start + count - 1).length)
        else {
            maxLength += part.length
            capacity *= alphabets[part.type].length ** part.length
        }
    }
    if (maxLength > 64 || maxLength + suffix.length > 254 || (!sequential && capacity < count)) return []

    const indices = !sequential && capacity <= 2 ** 32 ? sampleIndices(capacity, count) : null
    const emails = new Set()
    for (let i = 0; emails.size < count && i < count * 3; i++) {
        let index = indices?.[i]
        const name = parts.map(({text, type, length}) => {
            if (text) return text
            if (type === 'seq') return String(start + i).padStart(length, '0')
            const alphabet = alphabets[type]
            if (!indices) return randomString(length, alphabet)
            let result = ''
            for (let j = 0; j < length; j++) {
                result += alphabet[index % alphabet.length]
                index = Math.floor(index / alphabet.length)
            }
            return result
        }).join('')
        if (!isEmail(name + suffix)) return []
        emails.add(name + suffix)
    }
    return emails.size === count ? [...emails] : []
}

export function receiveUrl(token, base = import.meta.env.VITE_BASE_URL, origin = location.origin) {
    return new URL(base.replace(/\/$/, '') + '/receive/' + token, origin).href
}

export function formatLinkExport(rows, base, origin) {
    return rows.map(({email, token}) => email + '----' + receiveUrl(token, base, origin)).join('\r\n')
}
