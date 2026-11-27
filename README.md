# AI Course-to-Telegram Delivery System

Converts a prepared PDF or Markdown (`.md`) course outline into structured daily study lessons using **Gemini 3.5 Flash** (`gemini-3.5-flash`) and delivers each lesson automatically as `{topic_slug}{day_number}.md` to its mapped Telegram forum topic (`message_thread_id`).

## Production Architecture

| Component | Platform | Responsibility |
|---|---|---|
| Frontend | **Vercel** | React + Vite web UI (`client/`) |
| Backend | **Render** | Express API, `extract.py` PDF extraction, Gemini, Telegram delivery, scheduler |
| Database | **Neon PostgreSQL** | Courses, topic mappings, encrypted Gemini keys, lesson metadata, delivery history |
| File storage | **Cloudinary** | Uploaded PDFs, `.md` outlines, extracted `book.md`, images, daily `.md` lessons |
| Wake-up automation | **GitHub Actions** | Periodic `/health` wake-up and protected `/api/internal/cron/tick` trigger |

See [deploy.md](deploy.md) for the complete step-by-step cloud deployment manual.

## Local Development

1. Install backend and frontend dependencies:

   ```bash
   npm install
   npm --prefix client install
   ```

2. Configure environment variables:
   - Copy [.env.example](.env.example) to `.env` and fill in Neon `DATABASE_URL` / `DATABASE_DIRECT_URL`, `CLOUDINARY_*`, `GEMINI_API_KEY`, `GEMINI_KEY_ENCRYPTION_SECRET`, `TELEGRAM_BOT_TOKEN`, and `CRON_SECRET`.
   - Ensure Python with `pymupdf` (`requirements.txt`) is installed for PDF extraction via [extract.py](extract.py).

3. Run migrations and start dev servers:

   ```bash
   npm run build:server
   npm run db:migrate
   npm run dev
   ```

4. Verification commands:

   ```bash
   npm run typecheck
   npm run build
   npm test
   ```
