const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');
const config = require('./config');

function connectionString() {
    try {
        const u = new URL(config.databaseUrl);
        // ssl is configured explicitly below; pg does not understand channel_binding
        u.searchParams.delete('sslmode');
        u.searchParams.delete('channel_binding');
        return u.toString();
    } catch {
        return config.databaseUrl;
    }
}

const pool = new Pool({
    connectionString: connectionString(),
    ssl: { rejectUnauthorized: !config.dbSslInsecure },
    max: 5,
    idleTimeoutMillis: 10_000,          // close idle sockets before the serverless DB suspends
    connectionTimeoutMillis: 20_000     // allow for a cold start of the DB
});

// A dropped idle connection must never crash the process
pool.on('error', (err) => console.warn('[db] idle client error:', err.message));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const TRANSIENT = ['ECONNRESET', 'ETIMEDOUT', 'ECONNREFUSED', '57P01', '08006', '08001', '08003'];
const isTransient = (e) => TRANSIENT.includes(e.code) || /terminat|timeout|Connection/i.test(e.message || '');

async function query(text, params) {
    try {
        return await pool.query(text, params);
    } catch (e) {
        if (!isTransient(e)) throw e;
        await sleep(1500);                 // one retry covers a DB waking from sleep
        return pool.query(text, params);
    }
}

async function migrate() {
    const sql = fs.readFileSync(path.join(__dirname, '..', 'sql', 'schema.sql'), 'utf8');
    for (let attempt = 1; attempt <= 5; attempt++) {
        try {
            await pool.query(sql);
            console.log('[db] schema ready');
            return;
        } catch (e) {
            console.warn(`[db] migrate attempt ${attempt} failed: ${e.message}`);
            if (attempt === 5) throw e;
            await sleep(3000 * attempt);
        }
    }
}

module.exports = { query, migrate, pool };
