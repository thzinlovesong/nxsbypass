const router = require('express').Router();
const adminAuth = require('../middleware/adminAuth');
const config = require('../config');

// The dashboard (opened locally by the admin) reads this to embed the secret in the client header.
router.get('/', adminAuth, (req, res) => res.json({ secret: config.appSecret }));

module.exports = router;
