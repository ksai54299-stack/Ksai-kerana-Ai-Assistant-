# KSAI Voice Kirana Shop AI Assistant

**Smart Business. Simple Voice. Powered by AI.**  
Founder: **Sai Krish (KSAI)**

KSAI Voice Kirana Shop AI Assistant is a full-stack, voice-first business management platform designed for Indian kirana storekeepers. It unifies multilingual voice commands (English, Telugu, Hindi, Kannada, Tamil, Malayalam), POS billing & GST invoicing, inventory and supplier purchase tracking, customer *udhaar* credit ledgers, expense tracking, historical document AI import, Shop Analysis BI, and a Founder Admin oversight console.

---
https://ksai-voice-kirana-assistant.ai.studio/
## Technology Stack

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS 4, Lucide Icons, Recharts, Motion, Three.js, jsPDF (`jspdf-autotable`), Firebase Web SDK (Google Sign-In)
- **Backend:** Node.js 22, Express 4 (`server.ts` bundled to `dist-server/server.mjs` via `esbuild`), `tsx` (dev), `xlsx` (historical Excel parsing)
- **Database & ORM:** External **Cloud SQL PostgreSQL** (`pg` + Drizzle ORM / Drizzle Kit)
- **Authentication:** Custom HMAC-SHA256 signed `ksai.*` session tokens + `scrypt` password hashing + Firebase Authentication (`firebase-admin` token verification + `firebase-applet-config.json` public client config)
- **AI Engine:** Server-side `@google/genai` SDK (`gemini-4-hydrogen` & `gemini-3.1-flash-lite`)

> **Important Stack & External Services Note:**  
> This application uses **Cloud SQL PostgreSQL** (via `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`) and **Firebase Authentication** — not Supabase.  
> **PostgreSQL, Firebase Authentication, and Google Gemini API remain external services.** Running this app in Docker connects securely to your configured external database and services over the network; Docker does **not** create a new empty database or store/back up external database records.

---

## Prerequisites

1. **Docker Desktop** or **Docker Engine + Docker Compose v2**  
   Install Docker: [https://docs.docker.com/get-docker/](https://docs.docker.com/get-docker/)
2. Access credentials for your existing external services:
   - External PostgreSQL / Cloud SQL connection (`SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`, or `DATABASE_URL`)
   - Google Gemini API key (`GEMINI_API_KEY`)
   - A 32+ character `SESSION_SECRET`

---

## Environment Configuration

1. Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
2. Fill in your real runtime credentials in `.env` (never commit `.env` to Git or copy it into the Docker image):
   - `PORT` (default `3000`)
   - `APP_URL` (e.g., `http://localhost:3000` or your HTTPS domain)
   - `GEMINI_API_KEY` (server-side only; never sent to browser)
   - `SESSION_SECRET` (minimum 16 chars; e.g., `openssl rand -hex 32`)
   - `SQL_HOST`, `SQL_PORT`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`, `SQL_SSL` (or `DATABASE_URL`)
   - Optional: `FOUNDER_ADMIN_EMAIL`, `FOUNDER_ADMIN_PASSCODE`

---

## Running with Docker Compose

Build the production Docker image (multi-stage `node:22-alpine` using `bun.lock`):
```bash
docker compose build
```

Start the container in the background:
```bash
docker compose up -d
```

Check running status and health check:
```bash
docker compose ps
```

Follow live server logs:
```bash
docker compose logs -f
```

Stop and remove containers cleanly:
```bash
docker compose down
```

### Local Application URLs
- **Web App:** `http://localhost:3000` (or `http://localhost:<PORT>` if customized)
- **Health Check Endpoint:** `http://localhost:3000/api/health` (returns HTTP `200` with `{"status":"healthy","database":"connected",...}` when PostgreSQL is reachable, or `503` if disconnected)

---

## Standalone Docker Commands (Without Compose)

```bash
docker build -t ksai-voice-kirana-assistant:latest .
docker run -d \
  --name ksai-kirana-assistant \
  --restart unless-stopped \
  -p 3000:3000 \
  --env-file .env \
  ksai-voice-kirana-assistant:latest
```

---

## Publishing to GitHub & Docker Hub

1. **Verify `.gitignore` & `.dockerignore`**: Confirm `.env` is ignored (`git status` should never show `.env` or secret files).
2. **Push source code to GitHub** (safe because `.env` is excluded and `.env.example` holds placeholders only).
3. **Tag and push to Docker Hub** (replace `<your-dockerhub-username>` with your actual Docker Hub username):
   ```bash
   docker login
   docker build -t <your-dockerhub-username>/ksai-voice-kirana-assistant:latest .
   docker push <your-dockerhub-username>/ksai-voice-kirana-assistant:latest
   ```

---

## Troubleshooting

- **`/api/health` returns HTTP `503` (`database: "disconnected"`):**
  - Check `SQL_HOST`, `SQL_PORT`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`, and `SQL_SSL` in `.env`.
  - If PostgreSQL runs on your host machine (`localhost`), set `SQL_HOST=host.docker.internal` on macOS/Windows Docker Desktop (or run with host network access on Linux).
  - If connecting to Cloud SQL / remote PostgreSQL, verify firewall/authorized networks allow the Docker host's outbound IP and set `SQL_SSL=true` if TLS is enforced.
- **Voice or AI Features Return Missing Key Errors:**
  - Verify `GEMINI_API_KEY` is present in `.env` and passed at container runtime (`docker compose config` or `docker exec`).
- **Camera Scanner or Microphone Does Not Open in Browser:**
  - Browsers restrict `getUserMedia` (camera/mic) and Web Speech API (`SpeechRecognition`) to secure contexts (`https://...` or `http://localhost`). Access the app via `http://localhost:3000` locally or behind an HTTPS reverse proxy (e.g., Nginx/Caddy/Cloud Run) in production.
- **Users Logged Out After Container Restart:**
  - Ensure `SESSION_SECRET` is explicitly set to a fixed 32+ char value in `.env`; without it, an ephemeral per-process secret is generated on startup.

---

## Deployment Limitations

- **External Database State:** Docker runs only the stateless Node/Express + React application container. Data backup, schema migrations, and high availability remain managed by your external PostgreSQL / Cloud SQL instance.
- **Browser Voice Recognition:** Voice transcription relies on browser Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`) and requires Chromium/Edge/supported browsers over `HTTPS` or `localhost` with microphone permission granted (manual typed command fallback is built in).
- **In-Memory Rate Limiter:** API rate-limiting buckets reside in single-instance process memory.
