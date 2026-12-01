const crypto = require('crypto');
const router = require('express').Router();
const rateLimit = require('express-rate-limit');
const keys = require('../models/keys');
const config = require('../config');

const limiter = rateLimit({ windowMs: 60_000, limit: 40, standardHeaders: true, legacyHeaders: false,
    message: { valid: false, reason: 'rate_limited' } });

const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);

// HMAC over the client's one-time nonce: a fake server without APP_SECRET cannot produce it
const sign = (nonce, plan, exp) =>
    crypto.createHmac('sha256', config.appSecret).update(`${nonce}|${plan}|${exp}`).digest('hex');

// Used by the nxs_auth_<plan>.hpp client header. The key IS the Discord ID.
router.post('/', limiter, wrap(async (req, res) => {
    const { key, hwid, plan, nonce } = req.body || {};
    const bad = (reason) => res.status(403).json({ valid: false, reason });

    if (typeof key !== 'string' || !/^\d{17,20}$/.test(key)) return bad('invalid');
    if (typeof nonce !== 'string' || !/^[0-9a-f]{16,64}$/.test(nonce)) return bad('invalid');
    if (typeof hwid !== 'string' || !/^[0-9a-f]{16,100}$/.test(hwid)) return bad('invalid');

    const deny = (reason) => {
        if (config.logValidations) keys.logFailure(key, reason, req.ip);   // off unless LOG_VALIDATIONS=true
        return bad(reason);
    };

    const k = await keys.getActiveByDiscordId(key);
    if (!k) return bad('invalid');
    if (plan !== k.plan) return deny('invalid');
    if (k.expires_at && Date.now() >= new Date(k.expires_at).getTime()) return deny('expired');

    // Discord IDs are public, so every key is locked to the first machine that uses it.
    // "hwid_mismatch" is reported distinctly (unlike the other denials) so the client app
    // can tell the user it needs an admin to press "Reset HWID" in the dashboard.
    if (!k.hwid) {
        if (!(await keys.bindHwid(k, hwid))) return deny('hwid_mismatch');
    } else if (k.hwid !== hwid) {
        return deny('hwid_mismatch');
    }

    keys.touch(k);
    const exp = k.expires_at ? Math.floor(new Date(k.expires_at).getTime() / 1000) : 0;   // 0 = lifetime
    res.json({ valid: true, plan: k.plan, exp, sig: sign(nonce, k.plan, exp) });
}));

module.exports = router;
