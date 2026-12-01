// Signs/verifies a small JSON payload for the admin session cookie.
// base64url(JSON) + "." + HMAC-SHA256(secret, base64url(JSON))  (hex)
const crypto = require('crypto');

function createSessionSigner(secret) {
    if (!secret || secret.length < 16) throw new Error('session secret too short');
    const hmac = (data) => crypto.createHmac('sha256', secret).update(data).digest('hex');

    function sign(payload) {
        const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
        return `${body}.${hmac(body)}`;
    }

    function verify(token) {
        if (typeof token !== 'string' || !token) return null;
        const idx = token.lastIndexOf('.');
        if (idx < 0) return null;
        const body = token.slice(0, idx);
        const sig = token.slice(idx + 1);
        const expected = hmac(body);
        if (sig.length !== expected.length) return null;
        if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
        try {
            const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
            if (!payload || typeof payload.exp !== 'number' || Date.now() >= payload.exp) return null;
            return payload;
        } catch {
            return null;
        }
    }

    return { sign, verify };
}

module.exports = { createSessionSigner };
