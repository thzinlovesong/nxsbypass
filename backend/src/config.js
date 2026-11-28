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
    allowedOrigin: process.env.ALLOWED_ORIGIN || '*',
    cacheTtlSeconds: Number(process.env.CACHE_TTL_SECONDS) || 1800,
    usageFlushMinutes: Number(process.env.USAGE_FLUSH_MINUTES) || 15,
    logRetentionDays: Number(process.env.LOG_RETENTION_DAYS) || 30,
    selfPingUrl: (process.env.SELF_PING_URL || process.env.RENDER_EXTERNAL_URL || '').replace(/\/$/, ''),
    dbSslInsecure: process.env.DB_SSL_INSECURE === 'true'
};

if (cfg.masterKey.length < 8) console.warn('[config] MASTER_KEY is short. Use a long random value.');
module.exports = cfg;
