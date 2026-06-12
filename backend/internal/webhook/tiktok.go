package webhook

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"time"

	"chatbot/pkg/types"
)

type TikTokAdapter struct {
	appKey    string
	appSecret string
}

func NewTikTok(appKey, appSecret string) *TikTokAdapter {
	return &TikTokAdapter{appKey: appKey, appSecret: appSecret}
}

type tiktokBody struct {
	Event string      `json:"event"`
	Data  tiktokEvent `json:"data"`
}

type tiktokEvent struct {
	FromUserID string `json:"from_user_id"`
	MsgID      string `json:"msg_id"`
	Content    string `json:"content"`
	CreateTime int64  `json:"create_time"`
}

func (a *TikTokAdapter) VerifySignature(r *http.Request) bool {
	// TikTok ใช้ app key ใน header สำหรับ verification เบื้องต้น
	// ระบบ production ควรเพิ่ม HMAC verification ตาม TikTok Business API docs
	return r.Header.Get("X-TikTok-App-Key") == a.appKey
}

func (a *TikTokAdapter) ParseWebhook(r *http.Request) ([]types.Message, error) {
	var body tiktokBody
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		return nil, fmt.Errorf("tiktok: decode: %w", err)
	}

	if body.Event != "message" || body.Data.Content == "" {
		return nil, nil
	}

	return []types.Message{{
		ID:        body.Data.MsgID,
		Platform:  types.PlatformTikTok,
		UserID:    body.Data.FromUserID,
		Text:      body.Data.Content,
		Timestamp: time.UnixMilli(body.Data.CreateTime),
	}}, nil
}

func (a *TikTokAdapter) SendReply(_ context.Context, _, _ string) error {
	// TikTok Business Messaging API ต้องการ OAuth access token แยกต่างหาก
	// implement เพิ่มเติมเมื่อได้รับ API access จาก TikTok
	return fmt.Errorf("tiktok: send reply not yet implemented")
}
