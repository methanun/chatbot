package webhook

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"sync"
	"time"

	"chatbot/pkg/types"
)

type LINEAdapter struct {
	channelSecret      string
	channelAccessToken string
	mu                 sync.Mutex
	replyTokens        map[string]string // userID → replyToken (ใช้ครั้งเดียวแล้วลบ)
}

func NewLINE(channelSecret, channelAccessToken string) *LINEAdapter {
	return &LINEAdapter{
		channelSecret:      channelSecret,
		channelAccessToken: channelAccessToken,
		replyTokens:        make(map[string]string),
	}
}

type lineBody struct {
	Events []lineEvent `json:"events"`
}

type lineEvent struct {
	Type       string      `json:"type"`
	ReplyToken string      `json:"replyToken"`
	Source     lineSource  `json:"source"`
	Message    lineMessage `json:"message"`
	Timestamp  int64       `json:"timestamp"`
}

type lineSource struct {
	UserID string `json:"userId"`
}

type lineMessage struct {
	ID   string `json:"id"`
	Type string `json:"type"`
	Text string `json:"text"`
}

func (a *LINEAdapter) VerifySignature(r *http.Request) bool {
	sig := r.Header.Get("X-Line-Signature")
	if sig == "" {
		return false
	}
	body, _ := io.ReadAll(r.Body)
	r.Body = io.NopCloser(bytes.NewReader(body))

	mac := hmac.New(sha256.New, []byte(a.channelSecret))
	mac.Write(body)
	expected := base64.StdEncoding.EncodeToString(mac.Sum(nil))
	return hmac.Equal([]byte(sig), []byte(expected))
}

func (a *LINEAdapter) ParseWebhook(r *http.Request) ([]types.Message, error) {
	var body lineBody
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		return nil, fmt.Errorf("line: decode: %w", err)
	}

	var msgs []types.Message
	for _, ev := range body.Events {
		if ev.Type != "message" || ev.Message.Type != "text" || ev.Message.Text == "" {
			continue
		}

		a.mu.Lock()
		a.replyTokens[ev.Source.UserID] = ev.ReplyToken
		a.mu.Unlock()

		msgs = append(msgs, types.Message{
			ID:        ev.Message.ID,
			Platform:  types.PlatformLINE,
			UserID:    ev.Source.UserID,
			Text:      ev.Message.Text,
			Timestamp: time.UnixMilli(ev.Timestamp),
		})
	}
	return msgs, nil
}

func (a *LINEAdapter) SendReply(ctx context.Context, userID, text string) error {
	a.mu.Lock()
	replyToken := a.replyTokens[userID]
	delete(a.replyTokens, userID)
	a.mu.Unlock()

	if replyToken == "" {
		return fmt.Errorf("line: no reply token for user %s", userID)
	}

	payload, _ := json.Marshal(map[string]any{
		"replyToken": replyToken,
		"messages":   []map[string]string{{"type": "text", "text": text}},
	})

	req, err := http.NewRequestWithContext(ctx, http.MethodPost,
		"https://api.line.me/v2/bot/message/reply", bytes.NewReader(payload))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+a.channelAccessToken)

	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return fmt.Errorf("line: send: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		b, _ := io.ReadAll(resp.Body)
		return fmt.Errorf("line: send status %d: %s", resp.StatusCode, b)
	}
	return nil
}
