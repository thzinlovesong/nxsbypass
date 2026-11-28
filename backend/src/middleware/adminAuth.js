const crypto = require('crypto');
const config = require('../config');

const hash = (s) => crypto.createHash('sha256').update(String(s)).digest();
const safeEqual = (a, b) => crypto.timingSafeEqual(hash(a), hash(b));

// 5 wrong attempts per IP => blocked for 1 minute
const fails = new Map();

module.exports = function adminAuth(req, res, next) {
    const ip = req.ip;
    const rec = fails.get(ip) || { n: 0, until: 0 };
    if (Date.now() < rec.until) return res.status(429).json({ error: 'too_many_attempts' });

    const idOk = safeEqual(String(req.get('x-identifier') || '').trim().toLowerCase(), config.masterEmail);
    const keyOk = safeEqual(req.get('x-master-key') || '', config.masterKey);

    if (!(idOk && keyOk)) {
        rec.n += 1;
        if (rec.n >= 5) { rec.until = Date.now() + 60_000; rec.n = 0; }
        fails.set(ip, rec);
        return res.status(401).json({ error: 'unauthorized' });
    }
    fails.delete(ip);
    next();
};
