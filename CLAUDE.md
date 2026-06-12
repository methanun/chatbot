# CLAUDE.md — Social Media Chatbot

## ภาพรวมโปรเจค

ระบบ Chatbot ที่รวม Facebook/Messenger, Instagram, LINE และ TikTok เข้าด้วยกัน
ผู้ใช้สามารถบริหารจัดการบทสนทนาจากทุก platform ผ่าน Dashboard เดียว

**Stack หลัก:**
- Frontend: Next.js (App Router) + Tailwind CSS v3 — Dashboard สำหรับ admin
- Backend: Go — รับ webhook, routing, เรียก Claude API, ส่งตอบกลับ
- Queue: Redis — async job queue + session cache
- Database: PostgreSQL — เก็บ conversation history และ config
- AI: Anthropic SDK Go v1.45.0 (`github.com/anthropics/anthropic-sdk-go`)

---

## โครงสร้างโฟลเดอร์

```
/
├── backend/
│   ├── cmd/
│   │   ├── server/main.go        # entrypoint — HTTP server + handlers ทุก route
│   │   └── seed/main.go          # CLI สร้าง admin user แรก
│   ├── internal/
│   │   ├── webhook/
│   │   │   ├── adapter.go        # interface Adapter (ParseWebhook, VerifySignature, SendReply)
│   │   │   ├── facebook.go       # HMAC-SHA256 via X-Hub-Signature-256
│   │   │   ├── instagram.go      # format เดียวกับ Facebook Messenger
│   │   │   ├── line.go           # HMAC-SHA256 via X-Line-Signature + replyToken cache (in-memory)
│   │   │   └── tiktok.go         # placeholder (ต้องการ TikTok Business API access)
│   │   ├── router/
│   │   │   └── worker.go         # Redis BRPop queue worker + Enqueue()
│   │   ├── ai/
│   │   │   └── client.go         # Claude API client (anthropic-sdk-go v1.45.0)
│   │   ├── auth/
│   │   │   ├── auth.go           # JWT generate/validate (HS256, expire 8 ชั่วโมง)
│   │   │   └── middleware.go     # ตรวจ Bearer header หรือ cookie auth_token
│   │   └── store/
│   │       ├── store.go          # PostgreSQL layer (pgx/v5)
│   │       └── migrations.sql    # DDL — auto-run ผ่าน docker-compose volume
│   ├── pkg/
│   │   └── types/
│   │       └── types.go          # Message, Platform, Direction, AIConfig, AdminUser, Role, Permission, Channel
│   └── config/
│       └── config.go             # โหลด env vars ทั้งหมด
├── frontend/
│   ├── app/
│   │   ├── layout.tsx            # Root layout (suppressHydrationWarning)
│   │   ├── globals.css           # Tailwind directives + CSS variables
│   │   ├── page.tsx              # Redirect: มี token → /dashboard, ไม่มี → /login
│   │   ├── login/
│   │   │   └── page.tsx          # หน้า Login (Client Component)
│   │   ├── (dashboard)/          # Route group — ทุกหน้าใน group นี้ต้อง auth
│   │   │   ├── layout.tsx        # ตรวจ cookie auth_token, render Sidebar + main
│   │   │   ├── dashboard/page.tsx # Dashboard + period filter (Today/3d/7d/30d/custom)
│   │   │   ├── conversations/    # TODO
│   │   │   ├── channels/page.tsx # จัดการ social media channels (LINE/FB/IG/TikTok)
│   │   │   ├── users/page.tsx    # จัดการ admin users
│   │   │   └── roles/page.tsx    # จัดการ roles + permissions
│   │   └── api/                  # BFF routes — proxy ไป Go backend
│   │       ├── auth/login/route.ts    # POST — set httpOnly cookie (session, no maxAge)
│   │       ├── auth/logout/route.ts   # POST — delete cookie
│   │       ├── channels/route.ts      # GET, POST
│   │       ├── channels/[id]/route.ts # PUT, DELETE
│   │       ├── channels/[id]/oauth/route.ts         # POST — proxy OAuth exchange
│   │       ├── channels/callback/facebook/route.ts  # GET — FB OAuth callback
│   │       ├── channels/callback/instagram/route.ts # GET — IG OAuth callback
│   │       ├── roles/route.ts         # GET, POST
│   │       ├── roles/[id]/route.ts    # PUT, DELETE
│   │       └── permissions/route.ts   # GET
│   ├── components/
│   │   └── sidebar.tsx           # Client Component — nav, logout, active state
│   ├── tailwind.config.ts        # brand colors + shadow tokens
│   ├── postcss.config.mjs
│   └── package.json
├── data/
│   ├── postgres/                 # PostgreSQL data (bind mount, Windows-compatible)
│   └── redis/                    # Redis data (bind mount)
├── docker-compose.yml            # postgres:16 + redis:7, bind mount ./data/
└── .env.example
```

---

## Database Schema

```sql
roles           — id, name, display_name, description, is_system, created_at
permissions     — id, module, action ('view'|'manage')
role_permissions — role_id FK, permission_id FK  (junction)
admin_users     — id, email, password_hash, full_name, role_id FK, is_active, created_at
channels        — id, name, platform, is_active, status, config JSONB, connected_at, created_at
messages        — id, platform, user_id, text, media_url, direction, created_at
```

**System roles (is_system=true, immutable):** chief_admin (1), admin (2), agent (3)

**Permission modules:** analytics, conversations, users, roles, ai_config, platform_config  
**Actions per module:** view / manage (manage requires view)

**Channel status:** `pending` → กรอก config แล้วแต่ยังไม่ connect | `connected` | `error`  
**Channel config** เก็บใน JSONB — sensitive fields (secret, token) masked เป็น `•••xxxx` ใน API response

---

## Pattern หลักที่ต้องยึดถือเสมอ

### Platform Adapter Interface

**ทุก platform ต้อง implement interface นี้ — ห้ามแก้ไข router หรือ AI layer โดยตรง**

```go
type Adapter interface {
    ParseWebhook(r *http.Request) ([]Message, error)
    VerifySignature(r *http.Request) bool
    SendReply(ctx context.Context, userID, text string) error
}
```

**Adapter loading (main.go):** `loadAdaptersFromDB(ctx, st, cfg)` — โหลด connected channels จาก DB ก่อน, fallback env vars สำหรับ platform ที่ไม่มีใน DB  
**หมายเหตุ LINE:** adapter เก็บ replyToken ใน memory — ใช้ได้กับ single-server, ต้อง restart เมื่อเพิ่ม/แก้ channel

### Flow การทำงาน

```
Webhook เข้า → VerifySignature → ParseWebhook → Message
→ Redis Queue (LPush) → Worker (BRPop)
→ AI Worker: ดึง history จาก PostgreSQL → เรียก Claude API
→ Sender: ส่งตอบกลับ platform (adapter.SendReply)
→ Store: บันทึก inbound + outbound ลง PostgreSQL
```

---

## API Endpoints (Backend :8080)

### Public

| Method | Path | คำอธิบาย |
|--------|------|-----------|
| POST | `/auth/login` | รับ `{email, password}` → return `{token}` |
| POST | `/auth/setup` | สร้าง admin แรก (ใช้ได้ครั้งเดียว) |
| GET/POST | `/webhook/line` | LINE webhook |
| GET/POST | `/webhook/facebook` | Facebook webhook |
| GET/POST | `/webhook/instagram` | Instagram webhook |
| POST | `/webhook/tiktok` | TikTok webhook |

### Protected (ต้อง JWT)

| Method | Path | คำอธิบาย |
|--------|------|-----------|
| GET | `/api/me` | ข้อมูล admin ที่ login |
| GET | `/api/conversations` | รายการ conversation |
| GET/POST | `/api/users` | list / สร้าง user |
| PUT/DELETE | `/api/users/{id}` | แก้ไข / ลบ user |
| GET/POST | `/api/roles` | list / สร้าง role |
| PUT/DELETE | `/api/roles/{id}` | แก้ไข / ลบ role (ห้ามแก้ system role) |
| GET | `/api/permissions` | list permission modules |
| GET/POST | `/api/channels` | list / สร้าง channel |
| PUT/DELETE | `/api/channels/{id}` | แก้ไข / ลบ channel |
| POST | `/api/channels/{id}/oauth/exchange` | แลก FB/IG OAuth code → save token |

---

## Auth Flow

```
Login → POST /api/auth/login (BFF) → POST :8080/auth/login
  ← set httpOnly session cookie auth_token (ไม่มี maxAge → หายเมื่อปิด browser)
  → redirect /dashboard

JWT expiry: 8 ชั่วโมง
Protected page: ตรวจ cookie ใน (dashboard)/layout.tsx → redirect /login ถ้าไม่มี
```

---

## Channel Config (per platform)

| Platform | Fields (manual) | Fields (OAuth result) |
|----------|-----------------|-----------------------|
| LINE | channel_secret, channel_access_token | — |
| Facebook | app_id, app_secret, verify_token | page_token, page_id |
| Instagram | app_id, app_secret | access_token, page_id |
| TikTok | app_key, app_secret | — |

**OAuth flow (FB/IG):**  
1. สร้าง channel → กรอก app_id + app_secret → status=pending  
2. กด "Connect" → redirect to Facebook OAuth  
3. Callback: `/api/channels/callback/{facebook|instagram}` → proxy exchange → backend saves token → status=connected

---

## Environment Variables

```env
# Claude AI
CLAUDE_API_KEY=

# Facebook / Messenger (fallback ถ้าไม่มี channel ใน DB)
FB_PAGE_TOKEN=
FB_VERIFY_TOKEN=
FB_APP_SECRET=

# Instagram (fallback)
IG_TOKEN=
IG_APP_SECRET=

# LINE (fallback)
LINE_CHANNEL_SECRET=
LINE_CHANNEL_ACCESS_TOKEN=

# TikTok (fallback)
TIKTOK_APP_KEY=
TIKTOK_APP_SECRET=

# Infrastructure
DATABASE_URL=postgres://chatbot:chatbot@localhost:5432/chatbot?sslmode=disable
REDIS_URL=redis://localhost:6379
PORT=8080

# Auth — generate: openssl rand -hex 32
JWT_SECRET=
```

```env
# Frontend (.env.local)
BACKEND_URL=http://localhost:8080
NEXT_PUBLIC_APP_URL=http://localhost:3000   # ใช้สำหรับ OAuth callback URL
```

**กฎเหล็ก:** ห้าม hardcode token หรือ secret ในโค้ดเด็ดขาด

---

## กฎ Role & Permission

- 3 system roles (is_system=true): chief_admin, admin, agent — **ลบ/แก้ permissions ไม่ได้**
- Custom roles สร้างได้ผ่านหน้า Roles — เลือก permissions เป็น module:view / module:manage
- หน้า Add User: dropdown แสดงเฉพาะ admin และ agent (ห้ามกำหนด chief_admin ผ่าน UI)
- chief_admin role ของ user ที่มีอยู่แล้ว: read-only ใน Edit modal

---

## กฎการเขียนโค้ด (Go)

- ใช้ `context.Context` ทุก function ที่เรียก network หรือ DB
- error handling: ห้าม ignore error — ต้อง log หรือ return เสมอ
- ตั้งชื่อ package ตาม domain: `webhook`, `store`, `ai`, `auth`
- เขียน unit test สำหรับ `ParseWebhook` และ `VerifySignature` ทุก adapter

## กฎการเขียนโค้ด (Next.js)

- ใช้ App Router — ห้ามใช้ Pages Router
- Server Components เป็น default, ใช้ `'use client'` เฉพาะเมื่อต้องการ state/event
- เรียก Go backend ผ่าน BFF routes ใน `/app/api/` เท่านั้น — ห้าม expose backend โดยตรง
- BFF pattern: อ่าน cookie `auth_token` → ส่งเป็น `Authorization: Bearer` header ไป backend
- **Styling: ใช้ Tailwind CSS v3 เสมอ** — ห้ามใช้ CSS Modules, inline style, styled-components

---

## สิ่งที่ห้ามทำ

| ห้าม | เพราะ |
|------|--------|
| เรียก Claude API โดยตรงใน webhook handler | webhook timeout (platform รอ ≤5 วิ) |
| เก็บ conversation history ใน Redis อย่างเดียว | Redis ไม่ persistent |
| รวม logic หลาย platform ในไฟล์เดียว | 1 platform = 1 ไฟล์ |
| Hardcode token/secret ในโค้ด | security risk |
| ข้าม signature verification | เสี่ยง webhook spoofing |
| อ่าน `r.Body` ใน VerifySignature โดยไม่ restore | ParseWebhook ได้ body ว่าง |
| แก้ไข system roles (is_system=true) | roles เหล่านี้ถูก lock โดย business logic |

---

## UI Design Pattern (Frontend)

### Brand Colors (Tailwind tokens)
- `bg-primary` (#4FA2FF) / `bg-primary-hover` (#2E6FD8) / `bg-primary-soft` (#EAF4FF)
- `text-brand-text` (#0F172A) / `text-brand-muted` (#64748B) / `border-brand-border` (#E5E7EB)
- `shadow-card` / `shadow-btn` / `shadow-focus`

### Component Style
- Card: `rounded-[16px] border border-black/5 shadow-card bg-white`
- Input: `rounded-xl border border-brand-border px-4 py-3 focus:border-primary focus:shadow-focus`
- Primary button: `bg-primary text-white rounded-xl font-semibold shadow-btn hover:bg-primary-hover hover:-translate-y-px`
- Modal overlay: `fixed inset-0 z-50 bg-black/20 backdrop-blur-sm`
- Modal container: `bg-white rounded-[20px] border border-black/5 shadow-card max-w-[480px]`

### โทน: "Minimal + Elegant" — white space เยอะ, สีอ่อน, ห้าม gradient หนัก

---

## คำสั่งพื้นฐาน

```bash
# รัน local dev (Windows)
docker-compose up -d                   # PostgreSQL + Redis (data อยู่ที่ ./data/)
cd backend && go run ./cmd/server      # Go backend (:8080)
cd frontend && npm run dev             # Next.js (:3000)

# Reset DB (เมื่อแก้ migrations)
docker-compose down -v && docker-compose up -d

# สร้าง admin user แรก
cd backend && go run ./cmd/seed -email=admin@example.com -password=yourpassword
# หรือ POST /auth/setup { "email": "...", "password": "..." }

# Build check
cd backend && go build ./...

# generate JWT_SECRET
openssl rand -hex 32
```

> **Windows path:** ถ้า `go` ไม่อยู่ใน PATH ใช้ `& "C:\Program Files\Go\bin\go.exe"` แทน

---

## การทดสอบ Webhook ใน Local

```bash
ngrok http 8080
# หรือ
cloudflared tunnel --url http://localhost:8080
```

URL ที่ได้ → ตั้งใน Developer Portal ของแต่ละ platform  
**Facebook/Instagram OAuth callback:** ต้องลงทะเบียน `{NEXT_PUBLIC_APP_URL}/api/channels/callback/{facebook|instagram}` ใน Meta App Settings
