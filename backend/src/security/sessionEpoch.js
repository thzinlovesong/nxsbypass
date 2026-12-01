// A logout invalidates every previously-issued session token (not just the browser's cookie),
// by bumping a counter that each token must match. Resets to 0 on restart, which is harmless:
// tokens issued before a restart already carried epoch 0.
let epoch = 0;
module.exports = {
    get: () => epoch,
    bump: () => { epoch += 1; }
};
