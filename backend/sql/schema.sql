-- Runs automatically on every start (idempotent)

CREATE TABLE IF NOT EXISTS license_keys (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    discord_id    VARCHAR(20)  NOT NULL CHECK (discord_id ~ '^[0-9]{17,20}$'),   -- the key itself
    name          VARCHAR(40)  NOT NULL,
    plan          VARCHAR(10)  NOT NULL CHECK (plan IN ('basic', 'advanced', 'private')),
    expires_at    TIMESTAMPTZ,                                                   -- NULL = lifetime
    hwid          VARCHAR(100),                                                  -- bound on first use
    usage_count   INTEGER      NOT NULL DEFAULT 0,
    active        BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    last_used_at  TIMESTAMPTZ,
    revoked_at    TIMESTAMPTZ
);

-- one ACTIVE key per Discord ID (revoked ones are kept as history)
CREATE UNIQUE INDEX IF NOT EXISTS uniq_active_discord ON license_keys (discord_id) WHERE active;
CREATE INDEX IF NOT EXISTS idx_keys_created ON license_keys (created_at DESC);

CREATE TABLE IF NOT EXISTS validation_logs (
    id          BIGSERIAL PRIMARY KEY,
    discord_id  VARCHAR(20),
    reason      VARCHAR(32) NOT NULL,
    ip          TEXT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_logs_created ON validation_logs (created_at);
