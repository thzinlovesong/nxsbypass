// One shared lockout tracker per process (see bruteforce.js).
const { createBruteforceGuard } = require('./bruteforce');
module.exports = createBruteforceGuard();
