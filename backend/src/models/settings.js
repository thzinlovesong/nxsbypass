const db = require('../db');

const DEFAULTS = {
    panel_title: 'Nxs Bypass — Suporte',
    panel_description: 'Clique no botão abaixo para resetar o HWID de uma key.',
    banner_url: null,
    embed_color: '#FFFFFF',
    button_emoji: '🔁',
    button_label: 'Resetar HWID',
    staff_role_id: null,
    pix_key: null,
    pix_name: 'NXS BYPASS',
    pix_city: 'SAO PAULO',
    prices: {}
};

const PLANS = ['basic', 'advanced', 'private'];
const PRICE_UNITS = ['day', 'week', 'month', 'year', 'lifetime', 'reset'];   // "reset" = price to unlock HWID for that plan
const HEX_RE = /^#[0-9A-Fa-f]{6}$/;

async function get() {
    const { rows } = await db.query('SELECT * FROM bot_settings WHERE id = 1');
    const row = rows[0] || {};
    const out = { ...DEFAULTS, ...row };
    out.prices = row.prices && typeof row.prices === 'object' ? row.prices : {};
    delete out.id;
    delete out.updated_at;
    return out;
}

function validatePatch(patch) {
    const clean = {};
    const err = (msg) => { const e = new Error(msg); e.code = 'validation'; throw e; };

    if ('panel_title' in patch) {
        if (typeof patch.panel_title !== 'string' || !patch.panel_title.trim() || patch.panel_title.length > 100) err('invalid_panel_title');
        clean.panel_title = patch.panel_title.trim();
    }
    if ('panel_description' in patch) {
        if (typeof patch.panel_description !== 'string' || patch.panel_description.length > 2000) err('invalid_panel_description');
        clean.panel_description = patch.panel_description;
    }
    if ('banner_url' in patch) {
        if (patch.banner_url !== null && (typeof patch.banner_url !== 'string' || !/^https?:\/\/\S+$/.test(patch.banner_url) || patch.banner_url.length > 500)) err('invalid_banner_url');
        clean.banner_url = patch.banner_url;
    }
    if ('embed_color' in patch) {
        if (typeof patch.embed_color !== 'string' || !HEX_RE.test(patch.embed_color)) err('invalid_embed_color');
        clean.embed_color = patch.embed_color.toUpperCase();
    }
    if ('button_emoji' in patch) {
        if (typeof patch.button_emoji !== 'string' || !patch.button_emoji.trim() || patch.button_emoji.length > 32) err('invalid_button_emoji');
        clean.button_emoji = patch.button_emoji.trim();
    }
    if ('button_label' in patch) {
        if (typeof patch.button_label !== 'string' || !patch.button_label.trim() || patch.button_label.length > 80) err('invalid_button_label');
        clean.button_label = patch.button_label.trim();
    }
    if ('staff_role_id' in patch) {
        if (patch.staff_role_id !== null && !/^\d{17,20}$/.test(String(patch.staff_role_id))) err('invalid_staff_role_id');
        clean.staff_role_id = patch.staff_role_id === null ? null : String(patch.staff_role_id);
    }
    if ('pix_key' in patch) {
        if (patch.pix_key !== null && (typeof patch.pix_key !== 'string' || !patch.pix_key.trim() || patch.pix_key.length > 140)) err('invalid_pix_key');
        clean.pix_key = patch.pix_key === null ? null : patch.pix_key.trim();
    }
    if ('pix_name' in patch) {
        if (typeof patch.pix_name !== 'string' || !patch.pix_name.trim() || patch.pix_name.length > 25) err('invalid_pix_name');
        clean.pix_name = patch.pix_name.trim();
    }
    if ('pix_city' in patch) {
        if (typeof patch.pix_city !== 'string' || !patch.pix_city.trim() || patch.pix_city.length > 15) err('invalid_pix_city');
        clean.pix_city = patch.pix_city.trim();
    }
    if ('prices' in patch) {
        if (!patch.prices || typeof patch.prices !== 'object' || Array.isArray(patch.prices)) err('invalid_prices');
        for (const plan of Object.keys(patch.prices)) {
            if (!PLANS.includes(plan)) err('invalid_prices');
            const byUnit = patch.prices[plan];
            if (!byUnit || typeof byUnit !== 'object') err('invalid_prices');
            for (const unit of Object.keys(byUnit)) {
                if (!PRICE_UNITS.includes(unit)) err('invalid_prices');
                const v = Number(byUnit[unit]);
                if (!Number.isFinite(v) || v < 0 || v > 1_000_000) err('invalid_prices');
            }
        }
        clean.prices = patch.prices;
    }
    return clean;
}

// Partial update: only the fields present in `patch` are changed; everything else is kept.
async function update(patch) {
    const clean = validatePatch(patch || {});
    const current = await get();
    const merged = { ...current, ...clean };
    if (clean.prices) {
        // Deep-merge per plan: setting {basic:{week:10}} must not erase basic's other, already-set prices.
        merged.prices = { ...current.prices };
        for (const plan of Object.keys(clean.prices)) {
            merged.prices[plan] = { ...(current.prices[plan] || {}), ...clean.prices[plan] };
        }
    }

    await db.query(`
        INSERT INTO bot_settings (id, panel_title, panel_description, banner_url, embed_color, button_emoji,
            button_label, staff_role_id, pix_key, pix_name, pix_city, prices, updated_at)
        VALUES (1, $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11, NOW())
        ON CONFLICT (id) DO UPDATE SET
            panel_title = EXCLUDED.panel_title, panel_description = EXCLUDED.panel_description,
            banner_url = EXCLUDED.banner_url, embed_color = EXCLUDED.embed_color,
            button_emoji = EXCLUDED.button_emoji, button_label = EXCLUDED.button_label,
            staff_role_id = EXCLUDED.staff_role_id, pix_key = EXCLUDED.pix_key,
            pix_name = EXCLUDED.pix_name, pix_city = EXCLUDED.pix_city,
            prices = EXCLUDED.prices, updated_at = NOW()
    `, [merged.panel_title, merged.panel_description, merged.banner_url, merged.embed_color, merged.button_emoji,
        merged.button_label, merged.staff_role_id, merged.pix_key, merged.pix_name, merged.pix_city,
        JSON.stringify(merged.prices)]);

    return get();
}

module.exports = { get, update, PLANS, PRICE_UNITS };
