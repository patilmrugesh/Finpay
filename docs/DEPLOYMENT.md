# FinPay Deployment Guide

## 1. Frontend (Cloudflare Pages — Static Hosting)
- **Cost:** $0/month (Cloudflare Pages free tier)
- **Build Command:** `npm ci && npm run build` (Root directory: `frontend`)
- **Output Directory:** `frontend/dist`
- **SPA Routing:** `frontend/public/_redirects` (`/* /index.html 200`)
- **Environment Variable:** `VITE_API_BASE_URL=https://api.yourdomain.com`

## 2. Backend (Single-VM Docker Compose + TLS Reverse Proxy)
Running 6 Spring Boot JVMs + PostgreSQL 16 + Apache Kafka 3.9.0 + Redis 7 requires ~4 GB RAM (~3.5 GiB measured steady-state). Free PaaS tiers (512 MB RAM) cannot host this 9-container topology without stripping services.

- **Recommended Hosting:** Single 2 vCPU / 4–8 GB RAM Linux VM (e.g., Hetzner CX22 / DigitalOcean / AWS Lightsail: **~$6–$24/month**).
- **Network Isolation:** Use the production override so **only** `api-gateway:8083` is published:
  ```bash
  cp .env.example .env
  # Populate strong random secrets and set CORS_ALLOWED_ORIGINS=https://your-pages-domain.pages.dev
  docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build --wait
  ```
- **HTTPS / TLS:** Terminate TLS in Caddy or Nginx on `:443` and proxy to `127.0.0.1:8083`. Keep PostgreSQL, Redis, Kafka, and internal services bound strictly to the `finpay-internal` Docker bridge network.
