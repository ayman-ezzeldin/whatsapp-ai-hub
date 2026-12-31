# WhatsApp & Web AI Support Hub

Production-style multi-channel customer support & sales hub combining **WhatsApp Cloud API**, **Web Chat Widget**, **AI Agent (Gemini + RAG)**, **Voice Note Transcription (Groq Whisper)**, and a real-time **Human Handoff Live Inbox** (`Take Over / Resume AI`) built with **NestJS**, **Next.js**, **PostgreSQL (`pgvector`)**, **Redis**, and **WebSockets**.

## Build Steps

1. **Step 1 (Current):** Monorepo scaffold (`api/` NestJS + `web/` Next.js) + Docker Compose (`PostgreSQL/pgvector` on `:5433` + `Redis` on `:6379`).
2. **Step 2:** Database schema + JWT Admin/Agent authentication.
3. **Step 3:** Real-time Live Inbox (`WebSockets`) + `Take Over / Resume AI` handoff.
4. **Step 4:** Meta WhatsApp Cloud API Sandbox + `cloudflared` + `Idempotency` & `Debouncing` in Redis.
5. **Step 5:** Voice Notes (`Groq Whisper`) + Knowledge Base RAG manager UI.
6. **Step 6:** Token/cost usage dashboard + production docs & deployment prep.

## Quick Start (Step 1)

```bash
docker compose up -d
```
- API: `cd api && npm run dev` (`http://localhost:4000/health`)
- Web: `cd web && npm run dev` (`http://localhost:3000`)
