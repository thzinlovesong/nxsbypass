// Minimal cookie parse/serialize (no external dependency, easy to audit).

function parseCookies(header) {
    const out = {};
    if (!header) return out;
    String(header).split(';').forEach((pair) => {
        const idx = pair.indexOf('=');
        if (idx === -1) return;
        const k = pair.slice(0, idx).trim();
        const v = pair.slice(idx + 1).trim();
        if (!k) return;
        try { out[k] = decodeURIComponent(v); } catch { out[k] = v; }
    });
    return out;
}

function serializeCookie(name, value, opts = {}) {
    let str = `${name}=${encodeURIComponent(value)}`;
    if (opts.maxAge != null) str += `; Max-Age=${Math.max(0, Math.floor(opts.maxAge))}`;
    str += `; Path=${opts.path || '/'}`;
    if (opts.httpOnly) str += '; HttpOnly';
    if (opts.secure) str += '; Secure';
    if (opts.sameSite) str += `; SameSite=${opts.sameSite}`;
    return str;
}

module.exports = { parseCookies, serializeCookie };
