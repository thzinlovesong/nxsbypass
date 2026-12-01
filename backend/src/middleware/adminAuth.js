const crypto = require('crypto');
const config = require('../config');
const cookies = require('../security/cookies');
const { createSessionSigner } = require('../security/session');
const bruteforce = require('../security/bruteforceInstance');
const sessionEpoch = require('../security/sessionEpoch');

const signer = createSessionSigner(config.sessionSecret);

const hash = (s) => crypto.createHash('sha256').update(String(s)).digest();
const safeEqual = (a, b) => crypto.timingSafeEqual(hash(a), hash(b));

function checkCredentials(identifier, key) {
    const idOk = safeEqual(String(identifier || '').trim().toLowerCase(), config.masterEmail);
    const keyOk = safeEqual(String(key || ''), config.masterKey);
    return idOk && keyOk;
}

// Admin routes accept EITHER:
//  1) a signed session cookie (set by POST /api/auth/login) — used by the hosted dashboard
//  2) x-identifier / x-master-key headers — used by the local dashboard (opened from a file)
// Both paths share one lockout tracker, so switching between them does not reset attempt counts.
function adminAuth(req, res, next) {
    const ip = req.ip;
    if (bruteforce.isLocked(ip)) return res.status(429).json({ error: 'too_many_attempts' });

    const jar = cookies.parseCookies(req.headers.cookie);
    const sess = signer.verify(jar[config.sessionCookieName]);
    if (sess && sess.admin === true && sess.epoch === sessionEpoch.get()) {
        // CSRF guard: a plain cross-site <form> submission cannot add a custom header,
        // but a same-origin fetch() (the hosted dashboard) does.
        if (!req.get('x-requested-with')) return res.status(403).json({ error: 'csrf' });
        return next();
    }

    if (checkCredentials(req.get('x-identifier'), req.get('x-master-key'))) {
        bruteforce.clear(ip);
        return next();
    }

    bruteforce.recordFailure(ip);
    res.status(401).json({ error: 'unauthorized' });
}

adminAuth.checkCredentials = checkCredentials;
module.exports = adminAuth;
