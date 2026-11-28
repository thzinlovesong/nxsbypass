const router = require('express').Router();
const db = require('../db');

// Light endpoint for keep-alive pingers: never touches the database
router.get('/', (req, res) => res.json({ ok: true, uptime: Math.round(process.uptime()) }));

// Manual check only (waking the DB on a schedule would burn its free compute hours)
router.get('/db', async (req, res) => {
    try { await db.query('SELECT 1'); res.json({ ok: true, db: 'up' }); }
    catch (e) { res.status(503).json({ ok: false, db: 'down' }); }
});

module.exports = router;
