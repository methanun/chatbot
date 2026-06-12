package config

import (
	"fmt"
	"os"
)

type Config struct {
	Port string

	DatabaseURL string
	RedisURL    string

	ClaudeAPIKey string

	FBPageToken   string
	FBVerifyToken string
	FBAppSecret   string

	IGToken     string
	IGAppSecret string

	LINEChannelSecret      string
	LINEChannelAccessToken string

	TikTokAppKey    string
	TikTokAppSecret string

	JWTSecret string
}

func Load() (*Config, error) {
	cfg := &Config{
		Port:        getEnv("PORT", "8080"),
		DatabaseURL: os.Getenv("DATABASE_URL"),
		RedisURL:    getEnv("REDIS_URL", "redis://localhost:6379"),

		ClaudeAPIKey: os.Getenv("CLAUDE_API_KEY"),

		FBPageToken:   os.Getenv("FB_PAGE_TOKEN"),
		FBVerifyToken: os.Getenv("FB_VERIFY_TOKEN"),
		FBAppSecret:   os.Getenv("FB_APP_SECRET"),

		IGToken:     os.Getenv("IG_TOKEN"),
		IGAppSecret: os.Getenv("IG_APP_SECRET"),

		LINEChannelSecret:      os.Getenv("LINE_CHANNEL_SECRET"),
		LINEChannelAccessToken: os.Getenv("LINE_CHANNEL_ACCESS_TOKEN"),

		TikTokAppKey:    os.Getenv("TIKTOK_APP_KEY"),
		TikTokAppSecret: os.Getenv("TIKTOK_APP_SECRET"),

		JWTSecret: os.Getenv("JWT_SECRET"),
	}

	if cfg.DatabaseURL == "" {
		return nil, fmt.Errorf("DATABASE_URL is required")
	}
	if cfg.JWTSecret == "" {
		return nil, fmt.Errorf("JWT_SECRET is required")
	}

	return cfg, nil
}

func getEnv(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}
