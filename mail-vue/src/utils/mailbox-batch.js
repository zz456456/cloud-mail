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

export function generateAddresses({rule, prefix, suffix, count, start, width, length}) {
    const validInt = (n, min, max) => Number.isInteger(n) && n >= min && n <= max
    if (!validInt(count, 1, 100) || !suffix || !/^(?!\.)(?!.*\.\.)[a-zA-Z0-9._-]*$/.test(prefix)) return []
    const sequential = rule === 'sequence'
    if (sequential) {
        if (!validInt(start, 0, 999999999) || !validInt(width, 1, 10)) return []
    } else if (!Object.hasOwn(alphabets, rule) || !validInt(length, 4, 32)) {
        return []
    }

    const emails = new Set()
    for (let i = 0; emails.size < count && i < count * 3; i++) {
        const part = sequential ? String(start + i).padStart(width, '0') : randomString(length, alphabets[rule])
        const email = prefix + part + suffix
        if (prefix.length + part.length > 64 || email.length > 254 || !isEmail(email)) return []
        emails.add(email)
    }
    return emails.size === count ? [...emails] : []
}

export function receiveUrl(token, base = import.meta.env.VITE_BASE_URL, origin = location.origin) {
    return new URL(base.replace(/\/$/, '') + '/receive/' + token, origin).href
}

export function formatLinkExport(rows, base, origin) {
    return rows.map(({email, token}) => email + '----' + receiveUrl(token, base, origin)).join('\r\n')
}
