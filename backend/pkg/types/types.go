package types

import "time"

type Platform string

const (
	PlatformFacebook  Platform = "facebook"
	PlatformInstagram Platform = "instagram"
	PlatformLINE      Platform = "line"
	PlatformTikTok    Platform = "tiktok"
)

type Direction string

const (
	DirectionInbound  Direction = "inbound"
	DirectionOutbound Direction = "outbound"
)

type Message struct {
	ID        string
	Platform  Platform
	UserID    string
	Text      string
	MediaURL  string
	Timestamp time.Time
	Direction Direction
}

type AIConfig struct {
	Platform     Platform
	SystemPrompt string
	MaxHistory   int
	MaxTokens    int
}

type Permission struct {
	ID     int64  `json:"id"`
	Module string `json:"module"`
	Action string `json:"action"`
}

type Role struct {
	ID          int64        `json:"id"`
	Name        string       `json:"name"`
	DisplayName string       `json:"display_name"`
	Description string       `json:"description"`
	IsSystem    bool         `json:"is_system"`
	Permissions []Permission `json:"permissions"`
	CreatedAt   time.Time    `json:"created_at"`
}

type Channel struct {
	ID          int64          `json:"id"`
	Name        string         `json:"name"`
	Platform    string         `json:"platform"`
	IsActive    bool           `json:"is_active"`
	Status      string         `json:"status"`
	Config      map[string]any `json:"config"`
	ConnectedAt *time.Time     `json:"connected_at,omitempty"`
	CreatedAt   time.Time      `json:"created_at"`
}

type AdminUser struct {
	ID           int64     `json:"id"`
	Email        string    `json:"email"`
	PasswordHash string    `json:"-"`
	FullName     string    `json:"full_name"`
	RoleID       int64     `json:"role_id"`
	RoleName     string    `json:"role_name"`
	RoleDisplay  string    `json:"role_display"`
	IsActive     bool      `json:"is_active"`
	CreatedAt    time.Time `json:"created_at"`
}
