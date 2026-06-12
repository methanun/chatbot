package webhook

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"

	"chatbot/pkg/types"
)

type FacebookAdapter struct {
	appSecret   string
	pageToken   string
	verifyToken string
}

func NewFacebook(appSecret, pageToken, verifyToken string) *FacebookAdapter {
	return &FacebookAdapter{
		appSecret:   appSecret,
		pageToken:   pageToken,
		verifyToken: verifyToken,
	}
}

type fbBody struct {
	Object string    `json:"object"`
	Entry  []fbEntry `json:"entry"`
}

type fbEntry struct {
	Messaging []fbMessaging `json:"messaging"`
}

type fbMessaging struct {
	Sender    fbUser    `json:"sender"`
	Timestamp int64     `json:"timestamp"`
	Message   fbMessage `json:"message"`
}

type fbUser struct {
	ID string `json:"id"`
}

type fbMessage struct {
	MID  string `json:"mid"`
	Text string `json:"text"`
}

func (a *FacebookAdapter) VerifySignature(r *http.Request) bool {
	sig := r.Header.Get("X-Hub-Signature-256")
	if !strings.HasPrefix(sig, "sha256=") {
		return false
	}
	body, _ := io.ReadAll(r.Body)
	r.Body = io.NopCloser(bytes.NewReader(body))

	mac := hmac.New(sha256.New, []byte(a.appSecret))
	mac.Write(body)
	expected := "sha256=" + hex.EncodeToString(mac.Sum(nil))
	return hmac.Equal([]byte(sig), []byte(expected))
}

func (a *FacebookAdapter) ParseWebhook(r *http.Request) ([]types.Message, error) {
	var body fbBody
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		return nil, fmt.Errorf("facebook: decode: %w", err)
	}

	var msgs []types.Message
	for _, entry := range body.Entry {
		for _, m := range entry.Messaging {
			if m.Message.Text == "" {
				continue
			}
			msgs = append(msgs, types.Message{
				ID:        m.Message.MID,
				Platform:  types.PlatformFacebook,
				UserID:    m.Sender.ID,
				Text:      m.Message.Text,
				Timestamp: time.UnixMilli(m.Timestamp),
			})
		}
	}
	return msgs, nil
}

func (a *FacebookAdapter) SendReply(ctx context.Context, userID, text string) error {
	payload, _ := json.Marshal(map[string]any{
		"recipient": map[string]string{"id": userID},
		"message":   map[string]string{"text": text},
	})

	url := "https://graph.facebook.com/v19.0/me/messages?access_token=" + a.pageToken
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, url, bytes.NewReader(payload))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")

	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return fmt.Errorf("facebook: send: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		b, _ := io.ReadAll(resp.Body)
		return fmt.Errorf("facebook: send status %d: %s", resp.StatusCode, b)
	}
	return nil
}
