// seed สร้าง admin user แรกสำหรับ setup ครั้งแรก
// ใช้งาน: go run ./cmd/seed -email=admin@example.com -password=yourpassword
package main

import (
	"context"
	"flag"
	"fmt"
	"log"
	"os"

	"github.com/joho/godotenv"
	"golang.org/x/crypto/bcrypt"

	"chatbot/config"
	"chatbot/internal/store"
)

func main() {
	email := flag.String("email", "", "admin email (required)")
	password := flag.String("password", "", "admin password, min 8 chars (required)")
	flag.Parse()
	_ = godotenv.Load("../.env")

	if *email == "" || *password == "" {
		fmt.Fprintln(os.Stderr, "usage: seed -email=<email> -password=<password>")
		os.Exit(1)
	}
	if len(*password) < 8 {
		fmt.Fprintln(os.Stderr, "password must be at least 8 characters")
		os.Exit(1)
	}

	cfg, err := config.Load()
	if err != nil {
		log.Fatalf("config: %v", err)
	}

	ctx := context.Background()
	st, err := store.New(ctx, cfg.DatabaseURL)
	if err != nil {
		log.Fatalf("store: %v", err)
	}
	defer st.Close()

	hash, err := bcrypt.GenerateFromPassword([]byte(*password), bcrypt.DefaultCost)
	if err != nil {
		log.Fatalf("hash: %v", err)
	}

	id, err := st.CreateAdminUser(ctx, *email, string(hash))
	if err != nil {
		log.Fatalf("create user: %v", err)
	}

	fmt.Printf("created admin user: id=%d email=%s\n", id, *email)
}
