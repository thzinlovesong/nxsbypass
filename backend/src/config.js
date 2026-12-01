require('dotenv').config();

function need(name) {
    const v = process.env[name];
    if (!v) { console.error(`[config] Missing required env var: ${name}`); process.exit(1); }
    return v;
}

const cfg = {
    port: Number(process.env.PORT) || 3000,
    databaseUrl: need('DATABASE_URL'),
    masterEmail: need('MASTER_EMAIL').trim().toLowerCase(),
    masterKey: need('MASTER_KEY'),
    appSecret: need('APP_SECRET'),               // signs /api/validate responses (also embedded in the client header)
    sessionSecret: need('SESSION_SECRET'),       // signs the admin session cookie (hosted panel only)
    sessionCookieName: 'nxs_sess',
    adminPath: (() => {
        const raw = (process.env.ADMIN_PATH || 'admin').trim().toLowerCase();
        const safe = /^[a-z0-9_-]{1,40}$/.test(raw) && !['api', 'health'].includes(raw);
        return safe ? raw : 'admin';
    })(),
    ipAllowlist: (process.env.ADMIN_IP_ALLOWLIST || '').split(',').map((s) => s.trim()).filter(Boolean),
    allowedOrigin: process.env.ALLOWED_ORIGIN || '*',
    cacheTtlSeconds: Number(process.env.CACHE_TTL_SECONDS) || 1800,
    usageFlushMinutes: Number(process.env.USAGE_FLUSH_MINUTES) || 15,
    logRetentionDays: Number(process.env.LOG_RETENTION_DAYS) || 30,
    selfPingUrl: (process.env.SELF_PING_URL || process.env.RENDER_EXTERNAL_URL || '').replace(/\/$/, ''),
    dbSslInsecure: process.env.DB_SSL_INSECURE === 'true',
    logValidations: process.env.LOG_VALIDATIONS === 'true'   // default OFF: failed validations are not stored
};

if (cfg.sessionSecret.length < 16) console.warn('[config] SESSION_SECRET is short. Use 32+ random characters.');
if (cfg.appSecret.length < 16) console.warn('[config] APP_SECRET is short. Use 32+ random characters.');
if (cfg.masterKey.length < 8) console.warn('[config] MASTER_KEY is short. Use a long random value.');
module.exports = cfg;
