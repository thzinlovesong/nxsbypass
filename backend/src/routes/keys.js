const router = require('express').Router();
const adminAuth = require('../middleware/adminAuth');
const keys = require('../models/keys');
const { UNITS, computeExpiry } = require('../utils/expiry');

const PLANS = ['basic', 'advanced', 'private'];
const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);

router.use(adminAuth);

router.get('/', wrap(async (req, res) => {
    res.json(await keys.list());
}));

router.post('/', wrap(async (req, res) => {
    const { name, plan, discord_id, duration } = req.body || {};
    if (!PLANS.includes(plan)) return res.status(400).json({ error: 'invalid_plan' });
    if (!/^\d{17,20}$/.test(String(discord_id || ''))) return res.status(400).json({ error: 'invalid_discord_id' });

    const unit = duration && duration.unit;
    if (!UNITS.includes(unit)) return res.status(400).json({ error: 'invalid_duration' });
    let amount = null;
    if (unit !== 'lifetime') {
        amount = Number(duration.amount);
        if (!Number.isInteger(amount) || amount < 1 || amount > 3650) return res.status(400).json({ error: 'invalid_duration' });
    }

    try {
        const rec = await keys.create({
            discordId: String(discord_id),
            name: String(name || discord_id).slice(0, 40),
            plan,
            expiresAt: computeExpiry(amount, unit)      // always computed server-side
        });
        res.status(201).json({ ...rec, key: rec.discord_id });   // key = Discord ID
    } catch (e) {
        if (e.code === 'already_exists') return res.status(409).json({ error: 'already_exists' });
        throw e;
    }
}));

router.delete('/:id', wrap(async (req, res) => {
    const ok = await keys.revoke(req.params.id);
    if (!ok) return res.status(404).json({ error: 'not_found' });
    res.json({ ok: true });
}));

router.patch('/:id/reset-hwid', wrap(async (req, res) => {
    const ok = await keys.resetHwid(req.params.id);
    if (!ok) return res.status(404).json({ error: 'not_found' });
    res.json({ ok: true });
}));

module.exports = router;
