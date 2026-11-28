const express = require('express');
const cors = require('cors');
const helmet = require('helmet');

const config = require('./config');
const db = require('./db');
const keys = require('./models/keys');
const keepalive = require('./keepalive');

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
app.use('/health', require('./routes/health'));
app.use('/api/keys', require('./routes/keys'));
app.use('/api/validate', require('./routes/validate'));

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
