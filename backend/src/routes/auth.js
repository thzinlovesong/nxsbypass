const router = require('express').Router();
const rateLimit = require('express-rate-limit');
const config = require('../config');
const cookies = require('../security/cookies');
const { createSessionSigner } = require('../security/session');
const bruteforce = require('../security/bruteforceInstance');
const sessionEpoch = require('../security/sessionEpoch');
const adminAuth = require('../middleware/adminAuth');   // reuses checkCredentials + the shared lockout

const signer = createSessionSigner(config.sessionSecret);
const SESSION_MS = 12 * 60 * 60 * 1000;   // 12h

// A second limiter on top of the lockout: blunts scripted flooding regardless of credentials.
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false,
    message: { error: 'rate_limited' } });

router.post('/login', limiter, (req, res) => {
    const ip = req.ip;
    if (bruteforce.isLocked(ip)) return res.status(429).json({ error: 'too_many_attempts' });

    const { identifier, masterKey } = req.body || {};
    if (!adminAuth.checkCredentials(identifier, masterKey)) {
        bruteforce.recordFailure(ip);
        return res.status(401).json({ error: 'unauthorized' });
    }
    bruteforce.clear(ip);

    const token = signer.sign({ admin: true, epoch: sessionEpoch.get(), exp: Date.now() + SESSION_MS });
    res.setHeader('Set-Cookie', cookies.serializeCookie(config.sessionCookieName, token, {
        httpOnly: true, secure: req.secure, sameSite: 'Strict', path: '/', maxAge: SESSION_MS / 1000
    }));
    res.json({ ok: true });
});

router.post('/logout', (req, res) => {
    sessionEpoch.bump();   // invalidates this token AND every other session that was still open
    res.setHeader('Set-Cookie', cookies.serializeCookie(config.sessionCookieName, '', {
        httpOnly: true, secure: req.secure, sameSite: 'Strict', path: '/', maxAge: 0
    }));
    res.json({ ok: true });
});

module.exports = router;
