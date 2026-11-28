const db = require('../db');
const config = require('../config');

const TTL = config.cacheTtlSeconds * 1000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/* Cache + buffered usage counters: keeps the (serverless) database asleep
   as much as possible. Admin actions invalidate the cache, so revoking a key
   takes effect immediately. */
const cache = new Map();   // discord_id -> { rec, exp }
const usage = new Map();   // key id -> { n, at }

const invalidate = (discordId) => cache.delete(discordId);

function toPublic(r) {
    const pending = usage.get(r.id);
    return {
        id: r.id,
        name: r.name,
        plan: r.plan,
        discord_id: r.discord_id,
        expires_at: r.expires_at,
        usage_count: r.usage_count + (pending ? pending.n : 0),
        active: r.active,
        hwid_bound: !!r.hwid,
        created_at: r.created_at,
        last_used_at: pending ? new Date(pending.at) : r.last_used_at
    };
}

async function list() {
    const { rows } = await db.query('SELECT * FROM license_keys ORDER BY created_at DESC LIMIT 500');
    return rows.map(toPublic);
}

async function create({ discordId, name, plan, expiresAt }) {
    try {
        const { rows } = await db.query(
            `INSERT INTO license_keys (discord_id, name, plan, expires_at)
             VALUES ($1, $2, $3, $4) RETURNING *`,
            [discordId, name, plan, expiresAt]
        );
        invalidate(discordId);
        return toPublic(rows[0]);
    } catch (e) {
        if (e.code === '23505') { const err = new Error('already_exists'); err.code = 'already_exists'; throw err; }
        throw e;
    }
}

async function revoke(id) {
    if (!UUID_RE.test(id)) return false;
    const { rows } = await db.query(
        'UPDATE license_keys SET active = FALSE, revoked_at = NOW() WHERE id = $1 AND active RETURNING discord_id', [id]);
    if (!rows[0]) return false;
    invalidate(rows[0].discord_id);
    return true;
}

async function resetHwid(id) {
    if (!UUID_RE.test(id)) return false;
    const { rows } = await db.query(
        'UPDATE license_keys SET hwid = NULL WHERE id = $1 AND active RETURNING discord_id', [id]);
    if (!rows[0]) return false;
    invalidate(rows[0].discord_id);
    return true;
}

async function getActiveByDiscordId(discordId) {
    const hit = cache.get(discordId);
    if (hit && hit.exp > Date.now()) return hit.rec;

    const { rows } = await db.query('SELECT * FROM license_keys WHERE discord_id = $1 AND active LIMIT 1', [discordId]);
    const rec = rows[0] || null;
    if (cache.size > 5000) cache.clear();
    cache.set(discordId, { rec, exp: Date.now() + (rec ? TTL : 60_000) });   // misses cached briefly
    return rec;
}

// Binds the key to the first machine that uses it (race-safe)
async function bindHwid(rec, hwid) {
    const { rows } = await db.query(
        'UPDATE license_keys SET hwid = $2 WHERE id = $1 AND hwid IS NULL RETURNING hwid', [rec.id, hwid]);
    if (rows[0]) { rec.hwid = hwid; return true; }
    invalidate(rec.discord_id);
    const fresh = await getActiveByDiscordId(rec.discord_id);
    return !!fresh && fresh.hwid === hwid;
}

function touch(rec) {
    const prev = usage.get(rec.id);
    usage.set(rec.id, { n: (prev ? prev.n : 0) + 1, at: Date.now() });
}

async function flushUsage() {
    if (usage.size === 0) return;
    const batch = Array.from(usage.entries());
    usage.clear();
    for (const [id, { n, at }] of batch) {
        try {
            await db.query('UPDATE license_keys SET usage_count = usage_count + $2, last_used_at = $3 WHERE id = $1',
                [id, n, new Date(at)]);
        } catch (e) {
            const prev = usage.get(id);                       // put it back, retry next flush
            usage.set(id, { n: n + (prev ? prev.n : 0), at });
            console.warn('[usage] flush failed:', e.message);
        }
    }
}

async function logFailure(discordId, reason, ip) {
    try {
        await db.query('INSERT INTO validation_logs (discord_id, reason, ip) VALUES ($1, $2, $3)', [discordId, reason, ip]);
    } catch (e) { /* logging must never break validation */ }
}

async function pruneLogs() {
    try {
        await db.query(`DELETE FROM validation_logs WHERE created_at < NOW() - ($1 || ' days')::interval`,
            [String(config.logRetentionDays)]);
    } catch (e) { console.warn('[logs] prune failed:', e.message); }
}

module.exports = { list, create, revoke, resetHwid, getActiveByDiscordId, bindHwid, touch, flushUsage, logFailure, pruneLogs };
