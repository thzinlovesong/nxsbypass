const router = require('express').Router();
const rateLimit = require('express-rate-limit');
const keys = require('../models/keys');

const limiter = rateLimit({ windowMs: 60_000, limit: 40, standardHeaders: true, legacyHeaders: false,
    message: { valid: false, reason: 'rate_limited' } });

const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);

// Used by the generated C++ clients
router.post('/', limiter, wrap(async (req, res) => {
    const { key, hwid, discord_id, plan } = req.body || {};
    if (typeof key !== 'string' || !/^\d{17,20}$/.test(key)) return res.status(403).json({ valid: false, reason: 'invalid' });

    const deny = (reason, log) => {
        if (log) keys.logFailure(key, reason, req.ip);
        return res.status(403).json({ valid: false, reason });
    };

    const k = await keys.getActiveByDiscordId(key);          // key = Discord ID
    if (!k) return deny('invalid', false);                    // unknown IDs are not logged

    if (String(discord_id) !== k.discord_id || plan !== k.plan) return deny('mismatch', true);
    if (k.expires_at && Date.now() >= new Date(k.expires_at).getTime()) return deny('expired', true);

    // Discord IDs are public, so every key is locked to the first machine that uses it
    if (typeof hwid !== 'string' || !hwid) return deny('hwid_required', false);
    const h = hwid.slice(0, 100);
    if (!k.hwid) {
        if (!(await keys.bindHwid(k, h))) return deny('hwid_mismatch', true);
    } else if (k.hwid !== h) {
        return deny('hwid_mismatch', true);
    }

    keys.touch(k);
    res.json({ valid: true, plan: k.plan, expires_at: k.expires_at });
}));

module.exports = router;
