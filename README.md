# Job Radar Bot (GitHub Bounties & Freelance Monitor)

Automated task & bounty monitor built with **TypeScript**, **Node.js built-in SQLite (`node:sqlite`)**, **Docker**, and **Telegram Bot API**. Polls open GitHub bounties and freelance leads on a schedule, filters by tech stack keywords, deduplicates via SQLite, and pushes instant cards with direct links to Telegram.

## Features

- **Multi-Source Fetching:** Polls GitHub Search API (open bounties & USDC/Algora/Opire issues) and Hacker News hiring threads in parallel.
- **Word-Boundary Smart Filtering:** Regex word-boundary keyword matching (`\b...\b`) and anti-spam exclusions (filtering out `[BOUNTY CLAIM]`, `Dependency Dashboard`, and unrelated stacks).
- **Persistent SQLite Deduplication:** Uses native `node:sqlite` (`DatabaseSync`) in WAL mode with prepared statements (`data/radar.db`) so restarts never resend old alerts.
- **Telegram Alerts:** HTML-formatted notifications with inline `Open Task` buttons and IPv4-first DNS/socket handling for reliable Linux delivery.
- **Docker-Ready:** Multi-stage `node:22-alpine` image + `docker-compose.yml` with persistent `./data` volume.

## Quick Start (Docker)

```bash
cp .env.example .env
# Fill in TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID (and optional GITHUB_TOKEN)
docker compose up -d --build
docker compose logs -f
```

## Local Development

```bash
npm install
npm run check
npm run dev
```