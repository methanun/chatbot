package router

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"time"

	"github.com/redis/go-redis/v9"

	"chatbot/internal/ai"
	"chatbot/internal/store"
	"chatbot/internal/webhook"
	"chatbot/pkg/types"
)

const queueKey = "chatbot:jobs"

type job struct {
	Message types.Message `json:"message"`
}

type Worker struct {
	rdb      *redis.Client
	ai       *ai.Client
	store    *store.Store
	adapters map[types.Platform]webhook.Adapter
}

func NewWorker(rdb *redis.Client, aiClient *ai.Client, s *store.Store, adapters map[types.Platform]webhook.Adapter) *Worker {
	return &Worker{rdb: rdb, ai: aiClient, store: s, adapters: adapters}
}

// Enqueue เพิ่ม message เข้า Redis queue
func Enqueue(ctx context.Context, rdb *redis.Client, msg types.Message) error {
	data, err := json.Marshal(job{Message: msg})
	if err != nil {
		return err
	}
	return rdb.LPush(ctx, queueKey, data).Err()
}

// Run รัน worker loop (blocking) — เรียกใน goroutine
func (w *Worker) Run(ctx context.Context) {
	log.Println("worker: started")
	for {
		// BRPop บล็อกจนกว่าจะมีงาน หรือ context ถูกยกเลิก
		result, err := w.rdb.BRPop(ctx, 0, queueKey).Result()
		if err != nil {
			if ctx.Err() != nil {
				log.Println("worker: stopped")
				return
			}
			log.Printf("worker: queue error: %v", err)
			time.Sleep(time.Second)
			continue
		}

		if len(result) < 2 {
			continue
		}

		var j job
		if err := json.Unmarshal([]byte(result[1]), &j); err != nil {
			log.Printf("worker: unmarshal error: %v", err)
			continue
		}

		if err := w.process(ctx, j.Message); err != nil {
			log.Printf("worker: process error [%s/%s]: %v", j.Message.Platform, j.Message.UserID, err)
		}
	}
}

func (w *Worker) process(ctx context.Context, msg types.Message) error {
	// 1. บันทึก inbound message
	if err := w.store.SaveMessage(ctx, msg, types.DirectionInbound); err != nil {
		return fmt.Errorf("save inbound: %w", err)
	}

	// 2. ดึงประวัติการสนทนา
	history, err := w.store.GetHistory(ctx, msg.Platform, msg.UserID, 20)
	if err != nil {
		return fmt.Errorf("get history: %w", err)
	}

	// 3. เรียก Claude API
	reply, err := w.ai.Reply(ctx, msg.Platform, history, msg)
	if err != nil {
		return fmt.Errorf("ai reply: %w", err)
	}

	// 4. ส่งตอบกลับ platform
	adapter, ok := w.adapters[msg.Platform]
	if !ok {
		return fmt.Errorf("no adapter for platform: %s", msg.Platform)
	}
	if err := adapter.SendReply(ctx, msg.UserID, reply); err != nil {
		return fmt.Errorf("send reply: %w", err)
	}

	// 5. บันทึก outbound message
	outMsg := types.Message{
		ID:        msg.ID,
		Platform:  msg.Platform,
		UserID:    msg.UserID,
		Text:      reply,
		Timestamp: time.Now(),
	}
	if err := w.store.SaveMessage(ctx, outMsg, types.DirectionOutbound); err != nil {
		log.Printf("worker: save outbound error: %v", err)
	}

	return nil
}
