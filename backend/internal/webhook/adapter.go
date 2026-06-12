package webhook

import (
	"context"
	"net/http"

	"chatbot/pkg/types"
)

// Adapter ทุก platform ต้อง implement interface นี้
type Adapter interface {
	// ParseWebhook แปลง HTTP request เป็น []Message
	ParseWebhook(r *http.Request) ([]types.Message, error)

	// VerifySignature ตรวจ HMAC signature หรือ token ของ platform
	VerifySignature(r *http.Request) bool

	// SendReply ส่งข้อความตอบกลับไปยัง user
	SendReply(ctx context.Context, userID, text string) error
}
