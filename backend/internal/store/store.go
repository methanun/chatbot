package store

import (
	"context"
	"encoding/json"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"chatbot/pkg/types"
)

type Store struct {
	db *pgxpool.Pool
}

func New(ctx context.Context, dsn string) (*Store, error) {
	pool, err := pgxpool.New(ctx, dsn)
	if err != nil {
		return nil, fmt.Errorf("store: connect: %w", err)
	}
	if err := pool.Ping(ctx); err != nil {
		return nil, fmt.Errorf("store: ping: %w", err)
	}
	return &Store{db: pool}, nil
}

func (s *Store) Close() {
	s.db.Close()
}

// --- Roles ---

func (s *Store) GetAllRoles(ctx context.Context) ([]types.Role, error) {
	rows, err := s.db.Query(ctx,
		`SELECT id, name, display_name, description, is_system, created_at FROM roles ORDER BY id`,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	roleMap := make(map[int64]*types.Role)
	var order []int64
	for rows.Next() {
		var r types.Role
		if err := rows.Scan(&r.ID, &r.Name, &r.DisplayName, &r.Description, &r.IsSystem, &r.CreatedAt); err != nil {
			return nil, err
		}
		r.Permissions = []types.Permission{}
		roleMap[r.ID] = &r
		order = append(order, r.ID)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	// load permissions for all roles in one query
	permRows, err := s.db.Query(ctx,
		`SELECT rp.role_id, p.id, p.module, p.action
		 FROM role_permissions rp
		 JOIN permissions p ON p.id = rp.permission_id
		 ORDER BY rp.role_id, p.module, p.action`,
	)
	if err != nil {
		return nil, err
	}
	defer permRows.Close()
	for permRows.Next() {
		var roleID int64
		var p types.Permission
		if err := permRows.Scan(&roleID, &p.ID, &p.Module, &p.Action); err != nil {
			return nil, err
		}
		if r, ok := roleMap[roleID]; ok {
			r.Permissions = append(r.Permissions, p)
		}
	}
	if err := permRows.Err(); err != nil {
		return nil, err
	}

	result := make([]types.Role, 0, len(order))
	for _, id := range order {
		result = append(result, *roleMap[id])
	}
	return result, nil
}

func (s *Store) GetAllPermissions(ctx context.Context) ([]types.Permission, error) {
	rows, err := s.db.Query(ctx,
		`SELECT id, module, action FROM permissions ORDER BY module, action`,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var perms []types.Permission
	for rows.Next() {
		var p types.Permission
		if err := rows.Scan(&p.ID, &p.Module, &p.Action); err != nil {
			return nil, err
		}
		perms = append(perms, p)
	}
	return perms, rows.Err()
}

func (s *Store) CreateRole(ctx context.Context, name, displayName, description string, permIDs []int64) (types.Role, error) {
	tx, err := s.db.Begin(ctx)
	if err != nil {
		return types.Role{}, err
	}
	defer tx.Rollback(ctx)

	var r types.Role
	err = tx.QueryRow(ctx,
		`INSERT INTO roles (name, display_name, description, is_system)
		 VALUES ($1, $2, $3, FALSE)
		 RETURNING id, name, display_name, description, is_system, created_at`,
		name, displayName, description,
	).Scan(&r.ID, &r.Name, &r.DisplayName, &r.Description, &r.IsSystem, &r.CreatedAt)
	if err != nil {
		return types.Role{}, err
	}

	r.Permissions = []types.Permission{}
	for _, pid := range permIDs {
		_, err = tx.Exec(ctx,
			`INSERT INTO role_permissions (role_id, permission_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
			r.ID, pid,
		)
		if err != nil {
			return types.Role{}, err
		}
	}

	if err = tx.Commit(ctx); err != nil {
		return types.Role{}, err
	}
	return r, nil
}

func (s *Store) UpdateRole(ctx context.Context, id int64, displayName, description string, permIDs []int64) error {
	tx, err := s.db.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	var isSystem bool
	if err = tx.QueryRow(ctx, `SELECT is_system FROM roles WHERE id = $1`, id).Scan(&isSystem); err != nil {
		return err
	}
	if isSystem {
		return fmt.Errorf("cannot modify system role")
	}

	_, err = tx.Exec(ctx,
		`UPDATE roles SET display_name = $1, description = $2 WHERE id = $3`,
		displayName, description, id,
	)
	if err != nil {
		return err
	}

	if _, err = tx.Exec(ctx, `DELETE FROM role_permissions WHERE role_id = $1`, id); err != nil {
		return err
	}
	for _, pid := range permIDs {
		if _, err = tx.Exec(ctx,
			`INSERT INTO role_permissions (role_id, permission_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
			id, pid,
		); err != nil {
			return err
		}
	}

	return tx.Commit(ctx)
}

func (s *Store) DeleteRole(ctx context.Context, id int64) error {
	var isSystem bool
	if err := s.db.QueryRow(ctx, `SELECT is_system FROM roles WHERE id = $1`, id).Scan(&isSystem); err != nil {
		return err
	}
	if isSystem {
		return fmt.Errorf("cannot delete system role")
	}
	_, err := s.db.Exec(ctx, `DELETE FROM roles WHERE id = $1`, id)
	return err
}

// --- Channels ---

var sensitiveChannelKeys = map[string]bool{
	"channel_secret":       true,
	"channel_access_token": true,
	"app_secret":           true,
	"page_token":           true,
	"access_token":         true,
}

func maskConfig(cfg map[string]any) map[string]any {
	out := make(map[string]any, len(cfg))
	for k, v := range cfg {
		if sensitiveChannelKeys[k] {
			if s, ok := v.(string); ok && len(s) >= 4 {
				out[k] = "•••" + s[len(s)-4:]
			} else {
				out[k] = "•••"
			}
		} else {
			out[k] = v
		}
	}
	return out
}

func scanChannel(row interface {
	Scan(...any) error
}) (types.Channel, error) {
	var ch types.Channel
	var configRaw []byte
	var connectedAt *time.Time
	if err := row.Scan(&ch.ID, &ch.Name, &ch.Platform, &ch.IsActive, &ch.Status, &configRaw, &connectedAt, &ch.CreatedAt); err != nil {
		return ch, err
	}
	if len(configRaw) > 0 {
		_ = json.Unmarshal(configRaw, &ch.Config)
	}
	ch.ConnectedAt = connectedAt
	return ch, nil
}

func (s *Store) GetAllChannels(ctx context.Context) ([]types.Channel, error) {
	rows, err := s.db.Query(ctx,
		`SELECT id, name, platform, is_active, status, config, connected_at, created_at
		 FROM channels ORDER BY created_at ASC`,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var channels []types.Channel
	for rows.Next() {
		ch, err := scanChannel(rows)
		if err != nil {
			return nil, err
		}
		ch.Config = maskConfig(ch.Config)
		channels = append(channels, ch)
	}
	return channels, rows.Err()
}

func (s *Store) GetAllChannelsRaw(ctx context.Context) ([]types.Channel, error) {
	rows, err := s.db.Query(ctx,
		`SELECT id, name, platform, is_active, status, config, connected_at, created_at
		 FROM channels ORDER BY created_at ASC`,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var channels []types.Channel
	for rows.Next() {
		ch, err := scanChannel(rows)
		if err != nil {
			return nil, err
		}
		channels = append(channels, ch)
	}
	return channels, rows.Err()
}

func (s *Store) GetChannelRawConfig(ctx context.Context, id int64) (map[string]any, error) {
	var configRaw []byte
	err := s.db.QueryRow(ctx, `SELECT config FROM channels WHERE id = $1`, id).Scan(&configRaw)
	if err != nil {
		return nil, err
	}
	var cfg map[string]any
	if len(configRaw) > 0 {
		_ = json.Unmarshal(configRaw, &cfg)
	}
	return cfg, nil
}

func (s *Store) CreateChannel(ctx context.Context, name, platform string, cfg map[string]any) (types.Channel, error) {
	data, err := json.Marshal(cfg)
	if err != nil {
		return types.Channel{}, err
	}

	status := "pending"
	if platform == "line" || platform == "tiktok" {
		status = "connected"
	}

	row := s.db.QueryRow(ctx,
		`INSERT INTO channels (name, platform, status, config)
		 VALUES ($1, $2, $3, $4)
		 RETURNING id, name, platform, is_active, status, config, connected_at, created_at`,
		name, platform, status, data,
	)
	ch, err := scanChannel(row)
	if err != nil {
		return types.Channel{}, err
	}
	ch.Config = maskConfig(ch.Config)
	return ch, nil
}

func (s *Store) UpdateChannel(ctx context.Context, id int64, name string, isActive bool, incoming map[string]any) error {
	existing, err := s.GetChannelRawConfig(ctx, id)
	if err != nil {
		return err
	}
	if existing == nil {
		existing = map[string]any{}
	}

	// merge: skip empty or "***" values for sensitive fields
	for k, v := range incoming {
		s, ok := v.(string)
		if ok && sensitiveChannelKeys[k] && (s == "" || s == "***" || (len(s) >= 3 && s[:3] == "•••")) {
			continue // keep existing
		}
		existing[k] = v
	}

	data, err := json.Marshal(existing)
	if err != nil {
		return err
	}
	_, err = s.db.Exec(ctx,
		`UPDATE channels SET name = $1, is_active = $2, config = $3 WHERE id = $4`,
		name, isActive, data, id,
	)
	return err
}

func (s *Store) UpdateChannelOAuth(ctx context.Context, id int64, oauthFields map[string]any) error {
	existing, err := s.GetChannelRawConfig(ctx, id)
	if err != nil {
		return err
	}
	if existing == nil {
		existing = map[string]any{}
	}
	for k, v := range oauthFields {
		existing[k] = v
	}
	data, err := json.Marshal(existing)
	if err != nil {
		return err
	}
	now := time.Now()
	_, err = s.db.Exec(ctx,
		`UPDATE channels SET config = $1, status = 'connected', connected_at = $2 WHERE id = $3`,
		data, now, id,
	)
	return err
}

func (s *Store) DeleteChannel(ctx context.Context, id int64) error {
	_, err := s.db.Exec(ctx, `DELETE FROM channels WHERE id = $1`, id)
	return err
}

// --- Admin Users ---

func (s *Store) GetAdminByEmail(ctx context.Context, email string) (*types.AdminUser, error) {
	row := s.db.QueryRow(ctx,
		`SELECT u.id, u.email, u.password_hash, u.full_name,
		        COALESCE(u.role_id, 1),
		        COALESCE(r.name, 'chief_admin'),
		        COALESCE(r.display_name, 'Chief Admin'),
		        COALESCE(u.is_active, TRUE),
		        u.created_at
		 FROM admin_users u
		 LEFT JOIN roles r ON r.id = u.role_id
		 WHERE u.email = $1`,
		email,
	)
	var u types.AdminUser
	if err := row.Scan(&u.ID, &u.Email, &u.PasswordHash, &u.FullName, &u.RoleID, &u.RoleName, &u.RoleDisplay, &u.IsActive, &u.CreatedAt); err != nil {
		return nil, err
	}
	return &u, nil
}

// CreateAdminUser สร้าง admin user แรก (chief_admin role_id=1)
func (s *Store) CreateAdminUser(ctx context.Context, email, passwordHash string) (int64, error) {
	var id int64
	err := s.db.QueryRow(ctx,
		`INSERT INTO admin_users (email, password_hash, role_id, created_at)
		 VALUES ($1, $2, 1, $3) RETURNING id`,
		email, passwordHash, time.Now(),
	).Scan(&id)
	return id, err
}

func (s *Store) CountAdminUsers(ctx context.Context) (int, error) {
	var n int
	err := s.db.QueryRow(ctx, `SELECT COUNT(*) FROM admin_users`).Scan(&n)
	return n, err
}

func (s *Store) GetAllUsers(ctx context.Context) ([]types.AdminUser, error) {
	rows, err := s.db.Query(ctx,
		`SELECT u.id, u.email, u.full_name,
		        COALESCE(u.role_id, 1),
		        COALESCE(r.name, 'chief_admin'),
		        COALESCE(r.display_name, 'Chief Admin'),
		        COALESCE(u.is_active, TRUE),
		        u.created_at
		 FROM admin_users u
		 LEFT JOIN roles r ON r.id = u.role_id
		 ORDER BY u.created_at ASC`,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var users []types.AdminUser
	for rows.Next() {
		var u types.AdminUser
		if err := rows.Scan(&u.ID, &u.Email, &u.FullName, &u.RoleID, &u.RoleName, &u.RoleDisplay, &u.IsActive, &u.CreatedAt); err != nil {
			return nil, err
		}
		users = append(users, u)
	}
	return users, rows.Err()
}

func (s *Store) CreateUser(ctx context.Context, email, passwordHash, fullName string, roleID int64) (int64, error) {
	var id int64
	err := s.db.QueryRow(ctx,
		`INSERT INTO admin_users (email, password_hash, full_name, role_id, created_at)
		 VALUES ($1, $2, $3, $4, $5) RETURNING id`,
		email, passwordHash, fullName, roleID, time.Now(),
	).Scan(&id)
	return id, err
}

func (s *Store) UpdateUser(ctx context.Context, id int64, fullName string, roleID int64, isActive bool) error {
	_, err := s.db.Exec(ctx,
		`UPDATE admin_users SET full_name = $1, role_id = $2, is_active = $3 WHERE id = $4`,
		fullName, roleID, isActive, id,
	)
	return err
}

func (s *Store) DeleteUser(ctx context.Context, id int64) error {
	_, err := s.db.Exec(ctx, `DELETE FROM admin_users WHERE id = $1`, id)
	return err
}

// --- Messages ---

func (s *Store) SaveMessage(ctx context.Context, msg types.Message, dir types.Direction) error {
	id := msg.ID
	if dir == types.DirectionOutbound {
		id = msg.ID + "_out"
	}
	_, err := s.db.Exec(ctx,
		`INSERT INTO messages (id, platform, user_id, text, media_url, direction, created_at)
		 VALUES ($1, $2, $3, $4, $5, $6, $7)
		 ON CONFLICT (id) DO NOTHING`,
		id, msg.Platform, msg.UserID, msg.Text, msg.MediaURL, dir, msg.Timestamp,
	)
	return err
}

// GetHistory คืน messages ล่าสุด limit รายการ เรียงจากเก่าไปใหม่ (chronological)
func (s *Store) GetHistory(ctx context.Context, platform types.Platform, userID string, limit int) ([]types.Message, error) {
	rows, err := s.db.Query(ctx,
		`SELECT id, platform, user_id, text, media_url, direction, created_at
		 FROM (
		     SELECT id, platform, user_id, text, media_url, direction, created_at
		     FROM messages
		     WHERE platform = $1 AND user_id = $2
		     ORDER BY created_at DESC
		     LIMIT $3
		 ) sub
		 ORDER BY created_at ASC`,
		platform, userID, limit,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var msgs []types.Message
	for rows.Next() {
		var m types.Message
		if err := rows.Scan(&m.ID, &m.Platform, &m.UserID, &m.Text, &m.MediaURL, &m.Direction, &m.Timestamp); err != nil {
			return nil, err
		}
		msgs = append(msgs, m)
	}
	return msgs, rows.Err()
}
