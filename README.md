# WhatsApp & Web AI Support Hub

Production-style omnichannel customer support & sales hub uniting **Meta WhatsApp Cloud API**, a **Web Chat Widget**, **Gemini AI with Semantic RAG (`pgvector`)**, **Groq Whisper Voice Note Transcription**, real-time **Human Handoff (`Take Over / Resume AI`)** via **WebSockets**, **JWT Auth**, **Redis Idempotency**, and **AI Usage & Cost Analytics**.

## Architecture

- **`api/` (NestJS 10 · TypeScript)**
  - `DbModule` — Auto-initializes PostgreSQL 16 + `pgvector` schema (`users`, `conversations`, `messages`, `knowledge_chunks`, `ai_usage_logs`) and seeds default dev admin (`admin@hub.local` / `Admin@123`).
  - `AuthModule` — `POST /auth/login`, `GET /auth/me`, `GET /auth/staff`, `POST /auth/agents` with `bcryptjs` + `JwtAuthGuard`.
  - `ChatModule` + `EventsGateway` (Socket.IO) — Real-time bi-directional messaging between customers and agents, automatic AI tool-based handoff (`requestHumanHandoff`), manual `Take Over / Resume AI`, and conversation delete.
  - `KnowledgeModule` — JWT-protected CRUD over `pgvector` `vector(3072)` embeddings (`gemini-embedding-2`) powering the AI's `searchKnowledgeBase` tool.
  - `WhatsAppModule` + `VoiceService` — `GET/POST /webhooks/whatsapp` with HMAC-SHA256 `X-Hub-Signature-256` verification, Redis `SET NX EX` webhook idempotency, Meta Graph API replies, and **Groq Whisper (`whisper-large-v3-turbo`)** Arabic voice note transcription.
  - `AnalyticsModule` — `GET /analytics/summary` reporting conversation/channel breakdown, message counts, token usage, average latency, and estimated paid cost.
- **`web/` (Next.js 15.5 · React 19 · Tailwind CSS)**
  - `/login` — Staff authentication
  - `/inbox` — WhatsApp-Web-style real-time Live Inbox with search, channel/mode filters (`All`, `WA`, `WEB`, `Handoff`), `Take Over / Resume AI`, close, and delete
  - `/chat` — Public customer web chat widget with real-time WebSocket updates
  - `/knowledge` — RAG Knowledge Base manager UI
  - `/analytics` — AI usage, latency, and estimated cost dashboard

## Completed Build Steps

1. **Step 1:** Monorepo scaffold (`api/` NestJS + `web/` Next.js 15) + Docker Compose (`pgvector` on `:5433` + `Redis` on `:6379`).
2. **Step 2:** PostgreSQL + `pgvector` schema, default admin seed, and JWT authentication.
3. **Step 3:** Real-time Live Inbox (`Socket.IO`), customer `/chat` widget, and `Take Over / Resume AI` handoff.
4. **Step 4:** Meta WhatsApp Cloud API webhook, HMAC-SHA256 signature verification, Redis idempotency, and Inbox search/filter/close/delete.
5. **Step 5:** `pgvector` RAG Knowledge Base Manager (`/knowledge`) + Groq Whisper voice note transcription service.
6. **Step 6:** AI Usage, Latency & Cost Analytics dashboard (`/analytics`) + production documentation.

## Quick Start

```bash
docker compose up -d
cp .env.example .env
# Add GEMINI_API_KEY (required for AI & embeddings)
```

```bash
# Terminal 1 — API (:4000)
cd api
npm install
npm run dev

# Terminal 2 — Web (:3000)
cd web
npm install
npm run dev
```

Default dev login: `admin@hub.local` / `Admin@123`.

## Optional External Connections (Launch Checklist)

- **Voice Notes (`Groq Whisper` free tier):** Add `GROQ_API_KEY` from [console.groq.com](https://console.groq.com) to `.env`.
- **Real WhatsApp (`Meta Cloud API Sandbox`, free):**
  1. Create a Business App on [developers.facebook.com](https://developers.facebook.com) and enable WhatsApp.
  2. Set `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, and `WHATSAPP_VERIFY_TOKEN` in `.env`.
  3. Run `cloudflared tunnel --url http://localhost:4000` and configure `https://<tunnel>/webhooks/whatsapp` in Meta Webhooks (subscribe to `messages`).
