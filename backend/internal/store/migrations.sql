-- Roles (must be created before admin_users FK)
CREATE TABLE IF NOT EXISTS roles (
    id           BIGSERIAL PRIMARY KEY,
    name         TEXT NOT NULL UNIQUE,
    display_name TEXT NOT NULL,
    description  TEXT NOT NULL DEFAULT '',
    is_system    BOOLEAN NOT NULL DEFAULT FALSE,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO roles (name, display_name, description, is_system) VALUES
    ('chief_admin', 'Chief Admin', 'Full system access, root level',          TRUE),
    ('admin',       'Admin',       'Manage users and conversations',           TRUE),
    ('agent',       'Agent',       'Handle assigned conversations only',       TRUE)
ON CONFLICT (name) DO NOTHING;

-- Existing install: add is_system column if missing
ALTER TABLE roles ADD COLUMN IF NOT EXISTS is_system BOOLEAN NOT NULL DEFAULT FALSE;
UPDATE roles SET is_system = TRUE WHERE id IN (1, 2, 3);

-- Permissions
CREATE TABLE IF NOT EXISTS permissions (
    id     BIGSERIAL PRIMARY KEY,
    module TEXT NOT NULL,
    action TEXT NOT NULL CHECK (action IN ('view', 'manage')),
    UNIQUE (module, action)
);

INSERT INTO permissions (module, action) VALUES
    ('analytics',       'view'),
    ('conversations',   'view'),
    ('conversations',   'manage'),
    ('users',           'view'),
    ('users',           'manage'),
    ('roles',           'view'),
    ('roles',           'manage'),
    ('ai_config',       'view'),
    ('ai_config',       'manage'),
    ('platform_config', 'view'),
    ('platform_config', 'manage')
ON CONFLICT (module, action) DO NOTHING;

-- Role-permission junction
CREATE TABLE IF NOT EXISTS role_permissions (
    role_id       BIGINT REFERENCES roles(id) ON DELETE CASCADE,
    permission_id BIGINT REFERENCES permissions(id) ON DELETE CASCADE,
    PRIMARY KEY (role_id, permission_id)
);

-- chief_admin: all permissions
INSERT INTO role_permissions (role_id, permission_id)
    SELECT 1, id FROM permissions ON CONFLICT DO NOTHING;

-- admin: analytics:view, conversations:*, users:*, roles:view
INSERT INTO role_permissions (role_id, permission_id)
    SELECT 2, id FROM permissions
    WHERE (module = 'analytics'     AND action = 'view')
       OR module = 'conversations'
       OR module = 'users'
       OR (module = 'roles'         AND action = 'view')
    ON CONFLICT DO NOTHING;

-- agent: analytics:view, conversations:*
INSERT INTO role_permissions (role_id, permission_id)
    SELECT 3, id FROM permissions
    WHERE (module = 'analytics' AND action = 'view')
       OR module = 'conversations'
    ON CONFLICT DO NOTHING;

-- Admin users (fresh install — includes all columns)
CREATE TABLE IF NOT EXISTS admin_users (
    id            BIGSERIAL PRIMARY KEY,
    email         TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    full_name     TEXT NOT NULL DEFAULT '',
    role_id       BIGINT NOT NULL REFERENCES roles(id) DEFAULT 1,
    is_active     BOOLEAN NOT NULL DEFAULT TRUE,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Existing install: add new columns if missing
ALTER TABLE admin_users ADD COLUMN IF NOT EXISTS full_name TEXT NOT NULL DEFAULT '';
ALTER TABLE admin_users ADD COLUMN IF NOT EXISTS role_id   BIGINT REFERENCES roles(id) DEFAULT 1;
ALTER TABLE admin_users ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;

-- Messages
CREATE TABLE IF NOT EXISTS messages (
    id         TEXT PRIMARY KEY,
    platform   TEXT NOT NULL,
    user_id    TEXT NOT NULL,
    text       TEXT NOT NULL DEFAULT '',
    media_url  TEXT NOT NULL DEFAULT '',
    direction  TEXT NOT NULL DEFAULT 'inbound',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_messages_lookup
    ON messages (platform, user_id, created_at DESC);

-- Channels
CREATE TABLE IF NOT EXISTS channels (
    id           BIGSERIAL PRIMARY KEY,
    name         TEXT NOT NULL,
    platform     TEXT NOT NULL CHECK (platform IN ('line', 'facebook', 'instagram', 'tiktok')),
    is_active    BOOLEAN NOT NULL DEFAULT TRUE,
    status       TEXT NOT NULL DEFAULT 'pending'
                 CHECK (status IN ('pending', 'connected', 'error')),
    config       JSONB NOT NULL DEFAULT '{}',
    connected_at TIMESTAMPTZ,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (platform)
);
