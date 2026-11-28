const UNITS = ['days', 'weeks', 'months', 'years', 'lifetime'];

function computeExpiry(amount, unit) {
    if (unit === 'lifetime') return null;
    const d = new Date();
    if (unit === 'days') d.setDate(d.getDate() + amount);
    if (unit === 'weeks') d.setDate(d.getDate() + amount * 7);
    if (unit === 'months') d.setMonth(d.getMonth() + amount);
    if (unit === 'years') d.setFullYear(d.getFullYear() + amount);
    return d;
}

module.exports = { UNITS, computeExpiry };
