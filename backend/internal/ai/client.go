package ai

import (
	"context"
	"fmt"

	"github.com/anthropics/anthropic-sdk-go"
	"github.com/anthropics/anthropic-sdk-go/option"

	"chatbot/pkg/types"
)

type Client struct {
	client  *anthropic.Client
	configs map[types.Platform]types.AIConfig
}

func New(apiKey string) *Client {
	c := anthropic.NewClient(option.WithAPIKey(apiKey))
	return &Client{
		client:  &c,
		configs: defaultConfigs(),
	}
}

func defaultConfigs() map[types.Platform]types.AIConfig {
	return map[types.Platform]types.AIConfig{
		types.PlatformLINE: {
			Platform:     types.PlatformLINE,
			SystemPrompt: "คุณเป็นผู้ช่วย AI ที่เป็นมิตรและช่วยเหลือได้ดี ตอบเป็นภาษาไทยเสมอ",
			MaxHistory:   10,
			MaxTokens:    1024,
		},
		types.PlatformFacebook: {
			Platform:     types.PlatformFacebook,
			SystemPrompt: "You are a friendly and helpful AI assistant.",
			MaxHistory:   10,
			MaxTokens:    1024,
		},
		types.PlatformInstagram: {
			Platform:     types.PlatformInstagram,
			SystemPrompt: "You are a friendly and helpful AI assistant.",
			MaxHistory:   10,
			MaxTokens:    1024,
		},
		types.PlatformTikTok: {
			Platform:     types.PlatformTikTok,
			SystemPrompt: "You are a friendly and helpful AI assistant.",
			MaxHistory:   10,
			MaxTokens:    1024,
		},
	}
}

// Reply สร้างคำตอบจาก Claude โดยใช้ประวัติการสนทนาเป็น context
// history มาจาก store.GetHistory ซึ่ง return เรียงจากเก่าไปใหม่แล้ว
func (c *Client) Reply(ctx context.Context, platform types.Platform, history []types.Message, newMsg types.Message) (string, error) {
	cfg, ok := c.configs[platform]
	if !ok {
		cfg = types.AIConfig{SystemPrompt: "You are a helpful assistant.", MaxTokens: 1024}
	}

	var params []anthropic.MessageParam
	for _, h := range history {
		if h.Text == "" {
			continue
		}
		if h.Direction == types.DirectionOutbound {
			params = append(params, anthropic.NewAssistantMessage(anthropic.NewTextBlock(h.Text)))
		} else {
			params = append(params, anthropic.NewUserMessage(anthropic.NewTextBlock(h.Text)))
		}
	}
	params = append(params, anthropic.NewUserMessage(anthropic.NewTextBlock(newMsg.Text)))

	resp, err := c.client.Messages.New(ctx, anthropic.MessageNewParams{
		Model:     anthropic.ModelClaudeSonnet4_5_20250929,
		MaxTokens: int64(cfg.MaxTokens),
		System:    []anthropic.TextBlockParam{{Text: cfg.SystemPrompt}},
		Messages:  params,
	})
	if err != nil {
		return "", fmt.Errorf("claude: %w", err)
	}

	if len(resp.Content) == 0 {
		return "", fmt.Errorf("claude: empty response")
	}
	return resp.Content[0].AsText().Text, nil
}
