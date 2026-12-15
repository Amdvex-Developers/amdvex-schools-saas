# Amdvex Multi-Tenant WhatsApp QR Gateway

Self-hosted Node.js + Express + Baileys microservice giving every registered school (`tenantId`) an isolated WhatsApp Web session via QR code scan — zero Meta Cloud API setup required.

## Endpoints

All `/api/*` endpoints require header `x-api-key: <WHATSAPP_GATEWAY_SECRET>`.

- `GET /health` — Public health check (`{ ok, service, activeSessions }`)
- `POST /api/sessions/:tenantId/connect` — Start/resume Baileys socket and generate base64 QR data URL
- `GET /api/sessions/:tenantId/status` — Poll `{ status, qrCodeDataUrl, connectedPhone, connectedName }`
- `POST /api/sessions/:tenantId/disconnect` — Log out linked WhatsApp device and wipe `./sessions/:tenantId`
- `POST /api/sessions/:tenantId/send` — Body `{ phone, message }`; normalizes Pakistani numbers (`03xx...` -> `923xx...@s.whatsapp.net`) and dispatches through a per-tenant FIFO queue with a 3–6 second randomized anti-ban delay.

## Local Setup

```bash
cd whatsapp-gateway
cp .env.example .env
# Set WHATSAPP_GATEWAY_SECRET to match the Next.js .env.local secret
npm install
npm start
```

## Production Deployment (VPS / Railway / Render)

- Deploy `/whatsapp-gateway` as a persistent Node.js service (requires persistent disk mounted at `./sessions` so linked school phones survive redeploys).
- Set environment variables: `PORT`, `WHATSAPP_GATEWAY_SECRET`, `SESSIONS_DIR=/data/sessions`.
- Point `WHATSAPP_GATEWAY_URL` and `WHATSAPP_GATEWAY_SECRET` in Vercel / Next.js environment settings to this service.
