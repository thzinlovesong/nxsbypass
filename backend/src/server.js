const path = require('path');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');

const config = require('./config');
const db = require('./db');
const keys = require('./models/keys');
const keepalive = require('./keepalive');
const ipAllowlist = require('./middleware/ipAllowlist');

const app = express();
app.set('trust proxy', 1);                       // Render sits behind a proxy (real client IP)
app.disable('x-powered-by');
app.use(helmet());
app.use(express.json({ limit: '20kb' }));
app.use(cors({
    origin: config.allowedOrigin,                // the dashboard is opened from a local file (origin "null")
    allowedHeaders: ['Content-Type', 'x-master-key', 'x-identifier'],
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS']
}));

app.get('/', (req, res) => res.json({ service: 'nxs-bypass-api', ok: true }));
app.use('/health', require('./routes/health'));                                  // public: keep-alive pingers
app.use('/api/validate', require('./routes/validate'));                          // public: the .hpp clients

// Admin-only: optionally walled off further by ADMIN_IP_ALLOWLIST
app.use('/api/auth', ipAllowlist, require('./routes/auth'));
app.use('/api/keys', ipAllowlist, require('./routes/keys'));
app.use('/api/app-config', ipAllowlist, require('./routes/appConfig'));
app.use('/api/settings', ipAllowlist, require('./routes/settings'));   // bot panel / prices / Pix config

// Hosted admin panel (optional): serves frontend/ at /<ADMIN_PATH>/ so you
// don't have to open index.html from a local file. Off by discoverability
// (random-ish path + noindex), not by secrecy alone — the real protection is
// adminAuth (session cookie / headers), the lockout, and ADMIN_IP_ALLOWLIST.
const FRONTEND_DIR = path.join(__dirname, '..', '..', 'frontend');
app.use(`/${config.adminPath}`, ipAllowlist, express.static(FRONTEND_DIR, {
    setHeaders: (res) => res.setHeader('X-Robots-Tag', 'noindex, nofollow')
}));
app.get('/robots.txt', (req, res) => res.type('text/plain').send(`User-agent: *\nDisallow: /${config.adminPath}\n`));

app.use((req, res) => res.status(404).json({ error: 'not_found' }));
app.use((err, req, res, next) => {
    console.error('[error]', err);
    res.status(500).json({ error: 'server_error' });
});

(async () => {
    await db.migrate();

    const server = app.listen(config.port, () => console.log(`Nxs Bypass API running on :${config.port}`));
    keepalive.start();

    setInterval(() => keys.flushUsage(), config.usageFlushMinutes * 60 * 1000);
    setInterval(() => keys.pruneLogs(), 24 * 60 * 60 * 1000);
    keys.pruneLogs();

    // Render sends SIGTERM when it spins the service down: save pending counters first
    const shutdown = async () => {
        try { await keys.flushUsage(); } catch { /* ignore */ }
        server.close(() => process.exit(0));
        setTimeout(() => process.exit(0), 5000).unref();
    };
    process.on('SIGTERM', shutdown);
    process.on('SIGINT', shutdown);
})().catch((e) => { console.error('[fatal]', e); process.exit(1); });
