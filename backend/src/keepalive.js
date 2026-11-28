const config = require('./config');

// Self-ping: keeps an already-awake Render service awake (inbound traffic resets the 15 min idle timer).
// It cannot wake a sleeping service, so also use an external pinger (see README).
function start() {
    if (!config.selfPingUrl) { console.log('[keepalive] no public URL set, self-ping disabled'); return; }
    const url = `${config.selfPingUrl}/health`;
    const ping = async () => {
        try {
            const r = await fetch(url, { signal: AbortSignal.timeout(20_000) });
            console.log(`[keepalive] ${url} -> ${r.status}`);
        } catch (e) { console.warn('[keepalive] ping failed:', e.message); }
    };
    setInterval(ping, 10 * 60 * 1000);
    console.log(`[keepalive] self-ping every 10 min -> ${url}`);
}

module.exports = { start };
