package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"os/signal"
	"strconv"
	"syscall"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/joho/godotenv"
	"github.com/redis/go-redis/v9"
	"golang.org/x/crypto/bcrypt"

	"chatbot/config"
	"chatbot/internal/ai"
	"chatbot/internal/auth"
	"chatbot/internal/router"
	"chatbot/internal/store"
	"chatbot/internal/webhook"
	"chatbot/pkg/types"
)

func main() {
	_ = godotenv.Load("../.env")

	cfg, err := config.Load()
	if err != nil {
		log.Fatalf("config: %v", err)
	}

	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	st, err := store.New(ctx, cfg.DatabaseURL)
	if err != nil {
		log.Fatalf("store: %v", err)
	}
	defer st.Close()

	redisOpt, err := redis.ParseURL(cfg.RedisURL)
	if err != nil {
		log.Fatalf("redis url: %v", err)
	}
	rdb := redis.NewClient(redisOpt)
	defer rdb.Close()

	aiClient := ai.New(cfg.ClaudeAPIKey)
	adapters := loadAdaptersFromDB(ctx, st, cfg)

	worker := router.NewWorker(rdb, aiClient, st, adapters)
	go worker.Run(ctx)

	gin.SetMode(gin.ReleaseMode)
	r := gin.New()
	r.Use(gin.Logger())
	r.Use(gin.Recovery())
	r.Use(corsMiddleware())

	// --- Public ---
	r.POST("/auth/login", handleLogin(st, cfg.JWTSecret))
	r.POST("/auth/setup", handleSetup(st, cfg.JWTSecret))

	r.GET("/webhook/line", func(c *gin.Context) { c.Status(http.StatusOK) })
	r.POST("/webhook/line", handleWebhook(adapters[types.PlatformLINE], rdb))
	r.GET("/webhook/facebook", handleFBVerify(cfg.FBVerifyToken))
	r.POST("/webhook/facebook", handleWebhook(adapters[types.PlatformFacebook], rdb))
	r.GET("/webhook/instagram", handleFBVerify(cfg.FBVerifyToken))
	r.POST("/webhook/instagram", handleWebhook(adapters[types.PlatformInstagram], rdb))
	r.POST("/webhook/tiktok", handleWebhook(adapters[types.PlatformTikTok], rdb))

	r.POST("/api/channels/:id/oauth/exchange", handleOAuthExchange(st))

	// --- Protected ---
	api := r.Group("/api")
	api.Use(auth.Middleware(cfg.JWTSecret))
	{
		api.GET("/me", handleMe())
		api.GET("/conversations", handleConversations(st))

		api.GET("/users", handleListUsers(st))
		api.POST("/users", handleCreateUser(st))
		api.PUT("/users/:id", handleUpdateUser(st))
		api.DELETE("/users/:id", handleDeleteUser(st))

		api.GET("/roles", handleListRoles(st))
		api.POST("/roles", handleCreateRole(st))
		api.PUT("/roles/:id", handleUpdateRoleHandler(st))
		api.DELETE("/roles/:id", handleDeleteRoleHandler(st))

		api.GET("/permissions", handleListPermissions(st))

		api.GET("/channels", handleListChannels(st))
		api.POST("/channels", handleCreateChannel(st))
		api.PUT("/channels/:id", handleUpdateChannel(st))
		api.DELETE("/channels/:id", handleDeleteChannel(st))
	}

	srv := &http.Server{
		Addr:         ":" + cfg.Port,
		Handler:      r,
		ReadTimeout:  15 * time.Second,
		WriteTimeout: 15 * time.Second,
		IdleTimeout:  60 * time.Second,
	}

	go func() {
		log.Printf("server: listening on :%s", cfg.Port)
		if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			log.Fatalf("server: %v", err)
		}
	}()

	quit := make(chan os.Signal, 1)
	signal.Notify(quit, syscall.SIGINT, syscall.SIGTERM)
	<-quit

	cancel()
	shutCtx, shutCancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer shutCancel()
	if err := srv.Shutdown(shutCtx); err != nil {
		log.Printf("server: shutdown error: %v", err)
	}
	log.Println("server: stopped")
}

// --- Auth Handlers ---

func handleLogin(st *store.Store, jwtSecret string) gin.HandlerFunc {
	return func(c *gin.Context) {
		var req struct {
			Email    string `json:"email"`
			Password string `json:"password"`
		}
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "invalid request"})
			return
		}

		user, err := st.GetAdminByEmail(c.Request.Context(), req.Email)
		if err != nil {
			c.JSON(http.StatusUnauthorized, gin.H{"error": "invalid credentials"})
			return
		}
		if !user.IsActive {
			c.JSON(http.StatusForbidden, gin.H{"error": "account disabled"})
			return
		}
		if err := bcrypt.CompareHashAndPassword([]byte(user.PasswordHash), []byte(req.Password)); err != nil {
			c.JSON(http.StatusUnauthorized, gin.H{"error": "invalid credentials"})
			return
		}

		token, err := auth.GenerateToken(user.ID, user.Email, jwtSecret)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "token error"})
			return
		}
		c.JSON(http.StatusOK, gin.H{"token": token})
	}
}

func handleSetup(st *store.Store, jwtSecret string) gin.HandlerFunc {
	return func(c *gin.Context) {
		count, err := st.CountAdminUsers(c.Request.Context())
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "db error"})
			return
		}
		if count > 0 {
			c.JSON(http.StatusForbidden, gin.H{"error": "setup already completed"})
			return
		}

		var req struct {
			Email    string `json:"email"`
			Password string `json:"password"`
		}
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "invalid request"})
			return
		}
		if req.Email == "" || len(req.Password) < 8 {
			c.JSON(http.StatusBadRequest, gin.H{"error": "email required and password must be at least 8 characters"})
			return
		}

		hash, err := bcrypt.GenerateFromPassword([]byte(req.Password), bcrypt.DefaultCost)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "hash error"})
			return
		}

		id, err := st.CreateAdminUser(c.Request.Context(), req.Email, string(hash))
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "create user error"})
			return
		}

		token, err := auth.GenerateToken(id, req.Email, jwtSecret)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "token error"})
			return
		}
		c.JSON(http.StatusOK, gin.H{"token": token})
	}
}

func handleMe() gin.HandlerFunc {
	return func(c *gin.Context) {
		claims := auth.ClaimsFromGin(c)
		c.JSON(http.StatusOK, gin.H{"id": claims.AdminID, "email": claims.Email})
	}
}

func handleConversations(st *store.Store) gin.HandlerFunc {
	return func(c *gin.Context) {
		_ = st
		c.JSON(http.StatusOK, gin.H{"conversations": []any{}})
	}
}

// --- User Handlers ---

func handleListUsers(st *store.Store) gin.HandlerFunc {
	return func(c *gin.Context) {
		users, err := st.GetAllUsers(c.Request.Context())
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "db error"})
			return
		}
		if users == nil {
			users = []types.AdminUser{}
		}
		c.JSON(http.StatusOK, gin.H{"users": users})
	}
}

func handleCreateUser(st *store.Store) gin.HandlerFunc {
	return func(c *gin.Context) {
		var req struct {
			Email    string `json:"email"`
			Password string `json:"password"`
			FullName string `json:"full_name"`
			RoleID   int64  `json:"role_id"`
		}
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "invalid request"})
			return
		}
		if req.Email == "" || len(req.Password) < 8 {
			c.JSON(http.StatusBadRequest, gin.H{"error": "email required and password must be at least 8 characters"})
			return
		}
		if req.RoleID == 0 {
			req.RoleID = 3
		}

		hash, err := bcrypt.GenerateFromPassword([]byte(req.Password), bcrypt.DefaultCost)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "hash error"})
			return
		}

		id, err := st.CreateUser(c.Request.Context(), req.Email, string(hash), req.FullName, req.RoleID)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "create user error"})
			return
		}
		c.JSON(http.StatusOK, gin.H{"id": id})
	}
}

func handleUpdateUser(st *store.Store) gin.HandlerFunc {
	return func(c *gin.Context) {
		id, err := strconv.ParseInt(c.Param("id"), 10, 64)
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "invalid id"})
			return
		}

		var req struct {
			FullName string `json:"full_name"`
			RoleID   int64  `json:"role_id"`
			IsActive bool   `json:"is_active"`
		}
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "invalid request"})
			return
		}

		if err := st.UpdateUser(c.Request.Context(), id, req.FullName, req.RoleID, req.IsActive); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "update error"})
			return
		}
		c.JSON(http.StatusOK, gin.H{"status": "ok"})
	}
}

func handleDeleteUser(st *store.Store) gin.HandlerFunc {
	return func(c *gin.Context) {
		id, err := strconv.ParseInt(c.Param("id"), 10, 64)
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "invalid id"})
			return
		}

		claims := auth.ClaimsFromGin(c)
		if claims.AdminID == id {
			c.JSON(http.StatusForbidden, gin.H{"error": "cannot delete yourself"})
			return
		}

		if err := st.DeleteUser(c.Request.Context(), id); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "delete error"})
			return
		}
		c.JSON(http.StatusOK, gin.H{"status": "ok"})
	}
}

// --- Role Handlers ---

func handleListRoles(st *store.Store) gin.HandlerFunc {
	return func(c *gin.Context) {
		roles, err := st.GetAllRoles(c.Request.Context())
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "db error"})
			return
		}
		if roles == nil {
			roles = []types.Role{}
		}
		c.JSON(http.StatusOK, gin.H{"roles": roles})
	}
}

func handleCreateRole(st *store.Store) gin.HandlerFunc {
	return func(c *gin.Context) {
		var req struct {
			Name        string  `json:"name"`
			DisplayName string  `json:"display_name"`
			Description string  `json:"description"`
			PermIDs     []int64 `json:"permission_ids"`
		}
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "invalid request"})
			return
		}
		if req.Name == "" || req.DisplayName == "" {
			c.JSON(http.StatusBadRequest, gin.H{"error": "name and display_name are required"})
			return
		}

		role, err := st.CreateRole(c.Request.Context(), req.Name, req.DisplayName, req.Description, req.PermIDs)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "create role error: " + err.Error()})
			return
		}
		c.JSON(http.StatusOK, role)
	}
}

func handleUpdateRoleHandler(st *store.Store) gin.HandlerFunc {
	return func(c *gin.Context) {
		id, err := strconv.ParseInt(c.Param("id"), 10, 64)
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "invalid id"})
			return
		}

		var req struct {
			DisplayName string  `json:"display_name"`
			Description string  `json:"description"`
			PermIDs     []int64 `json:"permission_ids"`
		}
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "invalid request"})
			return
		}

		if err := st.UpdateRole(c.Request.Context(), id, req.DisplayName, req.Description, req.PermIDs); err != nil {
			if err.Error() == "cannot modify system role" {
				c.JSON(http.StatusForbidden, gin.H{"error": err.Error()})
				return
			}
			c.JSON(http.StatusInternalServerError, gin.H{"error": "update error: " + err.Error()})
			return
		}
		c.JSON(http.StatusOK, gin.H{"status": "ok"})
	}
}

func handleDeleteRoleHandler(st *store.Store) gin.HandlerFunc {
	return func(c *gin.Context) {
		id, err := strconv.ParseInt(c.Param("id"), 10, 64)
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "invalid id"})
			return
		}

		if err := st.DeleteRole(c.Request.Context(), id); err != nil {
			if err.Error() == "cannot delete system role" {
				c.JSON(http.StatusForbidden, gin.H{"error": err.Error()})
				return
			}
			c.JSON(http.StatusInternalServerError, gin.H{"error": "delete error: " + err.Error()})
			return
		}
		c.JSON(http.StatusOK, gin.H{"status": "ok"})
	}
}

func handleListPermissions(st *store.Store) gin.HandlerFunc {
	return func(c *gin.Context) {
		perms, err := st.GetAllPermissions(c.Request.Context())
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "db error"})
			return
		}
		if perms == nil {
			perms = []types.Permission{}
		}
		c.JSON(http.StatusOK, gin.H{"permissions": perms})
	}
}

// --- Channel Handlers ---

func handleListChannels(st *store.Store) gin.HandlerFunc {
	return func(c *gin.Context) {
		channels, err := st.GetAllChannels(c.Request.Context())
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "db error"})
			return
		}
		if channels == nil {
			channels = []types.Channel{}
		}
		c.JSON(http.StatusOK, gin.H{"channels": channels})
	}
}

func handleCreateChannel(st *store.Store) gin.HandlerFunc {
	return func(c *gin.Context) {
		var req struct {
			Name     string         `json:"name"`
			Platform string         `json:"platform"`
			Config   map[string]any `json:"config"`
		}
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "invalid request"})
			return
		}
		if req.Name == "" || req.Platform == "" {
			c.JSON(http.StatusBadRequest, gin.H{"error": "name and platform are required"})
			return
		}
		if req.Config == nil {
			req.Config = map[string]any{}
		}

		ch, err := st.CreateChannel(c.Request.Context(), req.Name, req.Platform, req.Config)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "create channel error: " + err.Error()})
			return
		}
		c.JSON(http.StatusOK, ch)
	}
}

func handleUpdateChannel(st *store.Store) gin.HandlerFunc {
	return func(c *gin.Context) {
		id, err := strconv.ParseInt(c.Param("id"), 10, 64)
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "invalid id"})
			return
		}

		var req struct {
			Name     string         `json:"name"`
			IsActive bool           `json:"is_active"`
			Config   map[string]any `json:"config"`
		}
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "invalid request"})
			return
		}
		if req.Config == nil {
			req.Config = map[string]any{}
		}

		if err := st.UpdateChannel(c.Request.Context(), id, req.Name, req.IsActive, req.Config); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "update error: " + err.Error()})
			return
		}
		c.JSON(http.StatusOK, gin.H{"status": "ok"})
	}
}

func handleDeleteChannel(st *store.Store) gin.HandlerFunc {
	return func(c *gin.Context) {
		id, err := strconv.ParseInt(c.Param("id"), 10, 64)
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "invalid id"})
			return
		}

		if err := st.DeleteChannel(c.Request.Context(), id); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "delete error: " + err.Error()})
			return
		}
		c.JSON(http.StatusOK, gin.H{"status": "ok"})
	}
}

func handleOAuthExchange(st *store.Store) gin.HandlerFunc {
	return func(c *gin.Context) {
		id, err := strconv.ParseInt(c.Param("id"), 10, 64)
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "invalid id"})
			return
		}

		var req struct {
			Code        string `json:"code"`
			RedirectURI string `json:"redirect_uri"`
			Platform    string `json:"platform"`
		}
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "invalid request"})
			return
		}

		cfg, err := st.GetChannelRawConfig(c.Request.Context(), id)
		if err != nil {
			c.JSON(http.StatusNotFound, gin.H{"error": "channel not found"})
			return
		}

		appID, _ := cfg["app_id"].(string)
		appSecret, _ := cfg["app_secret"].(string)
		if appID == "" || appSecret == "" {
			c.JSON(http.StatusBadRequest, gin.H{"error": "app_id and app_secret must be set before connecting"})
			return
		}

		tokenURL := fmt.Sprintf(
			"https://graph.facebook.com/v19.0/oauth/access_token?client_id=%s&redirect_uri=%s&client_secret=%s&code=%s",
			appID, req.RedirectURI, appSecret, req.Code,
		)
		tokenRes, err := http.Get(tokenURL)
		if err != nil || tokenRes.StatusCode != http.StatusOK {
			c.JSON(http.StatusBadGateway, gin.H{"error": "failed to exchange token"})
			return
		}
		defer tokenRes.Body.Close()

		var tokenData struct {
			AccessToken string `json:"access_token"`
			Error       *struct {
				Message string `json:"message"`
			} `json:"error"`
		}
		if err := json.NewDecoder(tokenRes.Body).Decode(&tokenData); err != nil || tokenData.AccessToken == "" {
			msg := "token exchange failed"
			if tokenData.Error != nil {
				msg = tokenData.Error.Message
			}
			c.JSON(http.StatusBadGateway, gin.H{"error": msg})
			return
		}

		oauthFields := map[string]any{}

		if req.Platform == "instagram" {
			pagesURL := fmt.Sprintf(
				"https://graph.facebook.com/v19.0/me/accounts?access_token=%s&fields=id,name,instagram_business_account",
				tokenData.AccessToken,
			)
			pagesRes, err := http.Get(pagesURL)
			if err != nil || pagesRes.StatusCode != http.StatusOK {
				c.JSON(http.StatusBadGateway, gin.H{"error": "failed to get pages"})
				return
			}
			defer pagesRes.Body.Close()

			var pagesData struct {
				Data []struct {
					ID                       string `json:"id"`
					InstagramBusinessAccount *struct {
						ID string `json:"id"`
					} `json:"instagram_business_account"`
				} `json:"data"`
			}
			if err := json.NewDecoder(pagesRes.Body).Decode(&pagesData); err != nil {
				c.JSON(http.StatusBadGateway, gin.H{"error": "failed to parse pages"})
				return
			}
			for _, p := range pagesData.Data {
				if p.InstagramBusinessAccount != nil {
					oauthFields["page_id"] = p.InstagramBusinessAccount.ID
					oauthFields["access_token"] = tokenData.AccessToken
					break
				}
			}
		} else {
			pagesURL := fmt.Sprintf(
				"https://graph.facebook.com/v19.0/me/accounts?access_token=%s&fields=id,name,access_token",
				tokenData.AccessToken,
			)
			pagesRes, err := http.Get(pagesURL)
			if err != nil || pagesRes.StatusCode != http.StatusOK {
				c.JSON(http.StatusBadGateway, gin.H{"error": "failed to get pages"})
				return
			}
			defer pagesRes.Body.Close()

			var pagesData struct {
				Data []struct {
					ID          string `json:"id"`
					Name        string `json:"name"`
					AccessToken string `json:"access_token"`
				} `json:"data"`
			}
			if err := json.NewDecoder(pagesRes.Body).Decode(&pagesData); err != nil {
				c.JSON(http.StatusBadGateway, gin.H{"error": "failed to parse pages"})
				return
			}
			if len(pagesData.Data) == 0 {
				c.JSON(http.StatusBadRequest, gin.H{"error": "no Facebook Pages found for this account"})
				return
			}
			oauthFields["page_id"] = pagesData.Data[0].ID
			oauthFields["page_token"] = pagesData.Data[0].AccessToken
		}

		if err := st.UpdateChannelOAuth(c.Request.Context(), id, oauthFields); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "save token error: " + err.Error()})
			return
		}
		c.JSON(http.StatusOK, gin.H{"status": "connected"})
	}
}

// --- loadAdaptersFromDB ---

func loadAdaptersFromDB(ctx context.Context, st *store.Store, cfg *config.Config) map[types.Platform]webhook.Adapter {
	adapters := map[types.Platform]webhook.Adapter{}

	channels, err := st.GetAllChannelsRaw(ctx)
	if err != nil {
		log.Printf("loadAdapters: db error: %v — falling back to env vars", err)
	} else {
		for _, ch := range channels {
			if !ch.IsActive || ch.Status != "connected" {
				continue
			}
			strVal := func(key string) string {
				v, _ := ch.Config[key].(string)
				return v
			}
			switch ch.Platform {
			case "line":
				adapters[types.PlatformLINE] = webhook.NewLINE(
					strVal("channel_secret"), strVal("channel_access_token"))
			case "facebook":
				adapters[types.PlatformFacebook] = webhook.NewFacebook(
					strVal("app_secret"), strVal("page_token"), strVal("verify_token"))
			case "instagram":
				adapters[types.PlatformInstagram] = webhook.NewInstagram(
					strVal("app_secret"), strVal("access_token"))
			case "tiktok":
				adapters[types.PlatformTikTok] = webhook.NewTikTok(
					strVal("app_key"), strVal("app_secret"))
			}
		}
	}

	if _, ok := adapters[types.PlatformLINE]; !ok && cfg.LINEChannelSecret != "" {
		adapters[types.PlatformLINE] = webhook.NewLINE(cfg.LINEChannelSecret, cfg.LINEChannelAccessToken)
	}
	if _, ok := adapters[types.PlatformFacebook]; !ok && cfg.FBAppSecret != "" {
		adapters[types.PlatformFacebook] = webhook.NewFacebook(cfg.FBAppSecret, cfg.FBPageToken, cfg.FBVerifyToken)
	}
	if _, ok := adapters[types.PlatformInstagram]; !ok && cfg.IGAppSecret != "" {
		adapters[types.PlatformInstagram] = webhook.NewInstagram(cfg.IGAppSecret, cfg.IGToken)
	}
	if _, ok := adapters[types.PlatformTikTok]; !ok && cfg.TikTokAppKey != "" {
		adapters[types.PlatformTikTok] = webhook.NewTikTok(cfg.TikTokAppKey, cfg.TikTokAppSecret)
	}

	log.Printf("loadAdapters: loaded %d platform(s) from DB, total %d adapter(s)", len(channels), len(adapters))
	return adapters
}

// --- Webhook Handlers ---

func handleFBVerify(verifyToken string) gin.HandlerFunc {
	return func(c *gin.Context) {
		if c.Query("hub.mode") == "subscribe" && c.Query("hub.verify_token") == verifyToken {
			c.String(http.StatusOK, c.Query("hub.challenge"))
			return
		}
		c.Status(http.StatusForbidden)
	}
}

func handleWebhook(adapter webhook.Adapter, rdb *redis.Client) gin.HandlerFunc {
	return func(c *gin.Context) {
		body, err := io.ReadAll(c.Request.Body)
		c.Request.Body.Close()
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "read body error"})
			return
		}

		c.Request.Body = io.NopCloser(bytes.NewReader(body))
		if !adapter.VerifySignature(c.Request) {
			c.JSON(http.StatusUnauthorized, gin.H{"error": "invalid signature"})
			return
		}

		c.Request.Body = io.NopCloser(bytes.NewReader(body))
		msgs, err := adapter.ParseWebhook(c.Request)
		if err != nil {
			log.Printf("webhook: parse error: %v", err)
			c.JSON(http.StatusBadRequest, gin.H{"error": "parse error"})
			return
		}

		for _, msg := range msgs {
			if err := router.Enqueue(c.Request.Context(), rdb, msg); err != nil {
				log.Printf("webhook: enqueue error: %v", err)
			}
		}
		c.JSON(http.StatusOK, gin.H{"status": "ok"})
	}
}

// --- CORS Middleware ---

func corsMiddleware() gin.HandlerFunc {
	return func(c *gin.Context) {
		c.Header("Access-Control-Allow-Origin", "http://localhost:3000")
		c.Header("Access-Control-Allow-Credentials", "true")
		c.Header("Access-Control-Allow-Headers", "Content-Type, Authorization")
		c.Header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
		if c.Request.Method == http.MethodOptions {
			c.AbortWithStatus(http.StatusNoContent)
			return
		}
		c.Next()
	}
}
