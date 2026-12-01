const router = require('express').Router();
const adminAuth = require('../middleware/adminAuth');
const model = require('../models/settings');

const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);

router.use(adminAuth);   // same credentials as the dashboard/bot (x-identifier + x-master-key, or the session cookie)

router.get('/', wrap(async (req, res) => {
    res.json(await model.get());
}));

router.put('/', wrap(async (req, res) => {
    try {
        res.json(await model.update(req.body || {}));
    } catch (e) {
        if (e.code === 'validation') return res.status(400).json({ error: e.message });
        throw e;
    }
}));

module.exports = router;
