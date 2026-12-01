// Shared lockout tracker: 5 wrong attempts from an IP => locked for 15 minutes.
// The same instance is used by both login entry points (cookie login route and
// legacy header auth), so trying one and then the other does not reset the count.
function createBruteforceGuard({ maxFails = 5, lockMs = 15 * 60 * 1000 } = {}) {
    const fails = new Map();

    function isLocked(ip) {
        const r = fails.get(ip);
        return !!(r && Date.now() < r.until);
    }
    function recordFailure(ip) {
        const r = fails.get(ip) || { n: 0, until: 0 };
        r.n += 1;
        if (r.n >= maxFails) { r.until = Date.now() + lockMs; r.n = 0; }
        fails.set(ip, r);
    }
    function clear(ip) { fails.delete(ip); }

    return { isLocked, recordFailure, clear };
}

module.exports = { createBruteforceGuard };
