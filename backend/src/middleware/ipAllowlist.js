const config = require('../config');

// Optional extra wall in front of the admin routes (ADMIN_IP_ALLOWLIST).
// Empty list = disabled (default). Does not apply to /health or /api/validate.
module.exports = function ipAllowlist(req, res, next) {
    if (config.ipAllowlist.length === 0) return next();
    if (config.ipAllowlist.includes(req.ip)) return next();
    res.status(403).json({ error: 'ip_not_allowed' });
};
