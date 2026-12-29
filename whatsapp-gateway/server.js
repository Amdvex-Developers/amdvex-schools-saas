import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import makeWASocket, {
  Browsers,
  DisconnectReason,
  WAMessageStatus,
  fetchLatestBaileysVersion,
  makeCacheableSignalKeyStore,
  useMultiFileAuthState,
} from "@whiskeysockets/baileys";
import cors from "cors";
import "dotenv/config";
import express from "express";
import pino from "pino";
import QRCode from "qrcode";
import { extractPhoneFromBaileysUser, formatPakistanJid } from "./phone.js";

const PORT = Number(process.env.PORT || 4000);
const SECRET = (process.env.WHATSAPP_GATEWAY_SECRET || "").trim();
const SESSIONS_ROOT = path.resolve(
  process.cwd(),
  process.env.SESSIONS_DIR || "./sessions"
);
const LOG_LEVEL = (process.env.LOG_LEVEL || "info").trim();
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

const logger = pino({ level: LOG_LEVEL });
const TENANT_ID_REGEX = /^[a-zA-Z0-9_-]{3,80}$/;

if (!fs.existsSync(SESSIONS_ROOT)) {
  fs.mkdirSync(SESSIONS_ROOT, { recursive: true });
}

/**
 * Multi-tenant session store: Map<tenantId, SessionRecord>
 */
const sessions = new Map();

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getTenantSessionDir(tenantId) {
  if (!TENANT_ID_REGEX.test(tenantId)) {
    throw new Error("Invalid tenantId format.");
  }
  return path.join(SESSIONS_ROOT, tenantId);
}

function safeTimingEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function getOrCreateRecord(tenantId) {
  let rec = sessions.get(tenantId);
  if (!rec) {
    rec = {
      tenantId,
      sock: null,
      status: "disconnected",
      qrCodeDataUrl: null,
      connectedPhone: null,
      connectedName: null,
      lastError: null,
      manualDisconnect: false,
      reconnectAttempts: 0,
      reconnectTimer: null,
      connectPromise: null,
      sendQueue: Promise.resolve(),
      lastSentAt: 0,
      sentMessages: new Map(),
      ackErrors: new Map(),
      ackWaiters: new Map(),
    };
    sessions.set(tenantId, rec);
  }
  return rec;
}

function cacheSentMessage(rec, key, message) {
  if (!key?.id || !message) return;
  const cacheKeys = [key.id];
  if (key.remoteJid) {
    cacheKeys.push(`${key.remoteJid}:${key.id}`);
  }
  for (const ck of cacheKeys) {
    rec.sentMessages.set(ck, message);
  }
  while (rec.sentMessages.size > 1500) {
    const oldestKey = rec.sentMessages.keys().next().value;
    if (!oldestKey) break;
    rec.sentMessages.delete(oldestKey);
  }
}

function getCachedMessage(rec, key) {
  if (!key?.id) return undefined;
  if (key.remoteJid) {
    const exact = rec.sentMessages.get(`${key.remoteJid}:${key.id}`);
    if (exact) return exact;
  }
  return rec.sentMessages.get(key.id);
}

function recordAckError(rec, msgId, errorCode) {
  if (!msgId) return;
  const codeStr = String(errorCode || "unknown");
  rec.ackErrors.set(msgId, codeStr);
  while (rec.ackErrors.size > 500) {
    const oldestKey = rec.ackErrors.keys().next().value;
    if (!oldestKey) break;
    rec.ackErrors.delete(oldestKey);
  }
  const waiter = rec.ackWaiters.get(msgId);
  if (waiter) {
    rec.ackWaiters.delete(msgId);
    waiter(codeStr);
  }
}

function waitForQuickAckError(rec, msgId, timeoutMs = 1500) {
  if (!msgId) return Promise.resolve(null);
  const existing = rec.ackErrors.get(msgId);
  if (existing) return Promise.resolve(existing);

  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      rec.ackWaiters.delete(msgId);
      resolve(null);
    }, timeoutMs);

    rec.ackWaiters.set(msgId, (errCode) => {
      clearTimeout(timer);
      resolve(errCode);
    });
  });
}

function serializeSession(rec) {
  return {
    tenantId: rec.tenantId,
    status: rec.status,
    qrCodeDataUrl: rec.status === "qr_ready" ? rec.qrCodeDataUrl : null,
    connectedPhone: rec.status === "connected" ? rec.connectedPhone : null,
    connectedName: rec.status === "connected" ? rec.connectedName : null,
    error: rec.lastError || undefined,
  };
}

function cleanupSessionFiles(tenantId) {
  try {
    const dir = getTenantSessionDir(tenantId);
    if (fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  } catch (err) {
    logger.warn({ tenantId, err }, "Failed to remove WhatsApp session folder");
  }
}

async function initSocketForTenant(tenantId) {
  const rec = getOrCreateRecord(tenantId);
  if (rec.connectPromise) {
    return rec.connectPromise;
  }

  if (rec.reconnectTimer) {
    clearTimeout(rec.reconnectTimer);
    rec.reconnectTimer = null;
  }

  if (rec.sock && (rec.status === "connected" || rec.status === "qr_ready")) {
    return rec;
  }

  rec.connectPromise = (async () => {
    rec.manualDisconnect = false;
    rec.lastError = null;
    rec.status = "initializing";
    rec.qrCodeDataUrl = null;

    const sessionDir = getTenantSessionDir(tenantId);
    fs.mkdirSync(sessionDir, { recursive: true });

    const { state, saveCreds } = await useMultiFileAuthState(sessionDir);
    let version;
    try {
      const latest = await fetchLatestBaileysVersion();
      version = latest.version;
    } catch {
      version = undefined;
    }

    const sock = makeWASocket({
      version,
      auth: {
        creds: state.creds,
        keys: makeCacheableSignalKeyStore(
          state.keys,
          logger.child({ tenantId, mod: "keys" })
        ),
      },
      logger: logger.child({ tenantId, mod: "baileys" }),
      browser: Browsers.macOS("Chrome"),
      markOnlineOnConnect: false,
      syncFullHistory: false,
      keepAliveIntervalMs: 25000,
      defaultQueryTimeoutMs: 60000,
      retryRequestDelayMs: 500,
      maxMsgRetryCount: 5,
      connectTimeoutMs: 30000,
      getMessage: async (key) => getCachedMessage(rec, key),
    });

    rec.sock = sock;
    sock.ev.on("creds.update", saveCreds);

    sock.ev.on("messages.update", (updates) => {
      if (rec.sock !== sock) return;
      for (const item of updates) {
        const msgId = item?.key?.id;
        const remoteJid = item?.key?.remoteJid || "";
        const st = item?.update?.status;
        if (st === WAMessageStatus.ERROR) {
          const code = item?.update?.messageStubParameters?.[0] || "delivery_error";
          // Sender's own Cloud API hosted device (:99@hosted.lid) rejects peer sync copies with 479;
          // that does not mean the recipient failed to receive the message.
          if (remoteJid.includes("@hosted")) {
            logger.debug(
              { tenantId, msgId, remoteJid, code },
              "Ignoring peer-copy ACK error from own hosted device"
            );
            continue;
          }
          logger.warn(
            { tenantId, msgId, remoteJid, code },
            "WhatsApp server rejected message delivery (ACK error)"
          );
          recordAckError(rec, msgId, code);
        }
      }
    });

    sock.ev.on("message-receipt.update", (receipts) => {
      if (rec.sock !== sock) return;
      for (const r of receipts) {
        logger.info(
          {
            tenantId,
            msgId: r?.key?.id,
            remoteJid: r?.key?.remoteJid,
            receiptTimestamp: r?.receipt?.receiptTimestamp,
          },
          "WhatsApp delivery receipt update"
        );
      }
    });

    sock.ev.on("connection.update", async (update) => {
      // Ignore stale events from replaced sockets
      if (rec.sock !== sock) return;

      const { connection, lastDisconnect, qr } = update;

      if (qr) {
        try {
          rec.qrCodeDataUrl = await QRCode.toDataURL(qr, {
            width: 320,
            margin: 2,
          });
          rec.status = "qr_ready";
          rec.lastError = null;
          rec.reconnectAttempts = 0;
        } catch (err) {
          logger.error({ tenantId, err }, "QR generation error");
        }
      }

      if (connection === "open") {
        rec.status = "connected";
        rec.qrCodeDataUrl = null;
        rec.lastError = null;
        rec.reconnectAttempts = 0;
        rec.connectedPhone = extractPhoneFromBaileysUser(sock.user?.id);
        rec.connectedName = sock.user?.name || null;
        logger.info(
          { tenantId, connectedPhone: rec.connectedPhone },
          "School WhatsApp session connected"
        );
      }

      if (connection === "close") {
        const statusCode =
          lastDisconnect?.error?.output?.statusCode ??
          lastDisconnect?.error?.statusCode;
        const loggedOut = statusCode === DisconnectReason.loggedOut;

        rec.sock = null;
        rec.qrCodeDataUrl = null;

        if (rec.manualDisconnect || loggedOut) {
          rec.status = "disconnected";
          rec.connectedPhone = null;
          rec.connectedName = null;
          if (loggedOut) {
            cleanupSessionFiles(tenantId);
            rec.lastError =
              "WhatsApp device was logged out from phone. Scan a new QR code to reconnect.";
          }
          logger.info(
            { tenantId, loggedOut, manual: rec.manualDisconnect },
            "School WhatsApp session closed permanently"
          );
          return;
        }

        // Transient or network disconnect -> auto-reconnect forever while creds remain valid
        rec.status = "initializing";
        rec.reconnectAttempts += 1;
        const baseDelay =
          statusCode === DisconnectReason.connectionReplaced ? 10000 : 1500;
        const delayMs = Math.min(
          30000,
          baseDelay * Math.pow(1.5, Math.min(rec.reconnectAttempts - 1, 8))
        );
        logger.warn(
          { tenantId, statusCode, attempt: rec.reconnectAttempts, delayMs },
          "Transient disconnect; scheduling WhatsApp reconnect"
        );
        rec.reconnectTimer = setTimeout(() => {
          rec.reconnectTimer = null;
          initSocketForTenant(tenantId).catch((err) =>
            logger.error({ tenantId, err }, "Auto-reconnect failed")
          );
        }, delayMs);
      }
    });

    return rec;
  })().finally(() => {
    rec.connectPromise = null;
  });

  return rec.connectPromise;
}

function enqueueTenantSend(tenantId, task) {
  const rec = getOrCreateRecord(tenantId);
  const runPromise = rec.sendQueue.then(async () => {
    // Enforce randomized 3–6 second anti-ban spacing between outgoing messages for this school
    const now = Date.now();
    const minIntervalMs = 3000 + Math.floor(Math.random() * 3001);
    const elapsed = rec.lastSentAt > 0 ? now - rec.lastSentAt : minIntervalMs;
    if (elapsed < minIntervalMs) {
      await sleep(minIntervalMs - elapsed);
    }
    const result = await task();
    rec.lastSentAt = Date.now();
    return result;
  });

  rec.sendQueue = runPromise.then(
    () => undefined,
    () => undefined
  );
  return runPromise;
}

async function restoreExistingSessions() {
  try {
    const entries = fs.readdirSync(SESSIONS_ROOT, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory() || !TENANT_ID_REGEX.test(entry.name)) continue;
      const credsPath = path.join(SESSIONS_ROOT, entry.name, "creds.json");
      if (fs.existsSync(credsPath)) {
        logger.info({ tenantId: entry.name }, "Restoring saved WhatsApp session");
        initSocketForTenant(entry.name).catch((err) =>
          logger.error({ tenantId: entry.name, err }, "Session restore failed")
        );
      }
    }
  } catch (err) {
    logger.warn({ err }, "Failed scanning saved sessions directory");
  }
}

const app = express();
app.use(
  cors({
    origin: ALLOWED_ORIGINS.length > 0 ? ALLOWED_ORIGINS : false,
  })
);
app.use(express.json({ limit: "256kb" }));

app.get("/", (_req, res) => {
  res.json({
    ok: true,
    service: "amdvex-whatsapp-gateway",
    activeSessions: sessions.size,
  });
});

app.get("/health", (_req, res) => {
  res.json({
    ok: true,
    service: "amdvex-whatsapp-gateway",
    activeSessions: sessions.size,
  });
});

// Authenticate every /api/* endpoint with shared x-api-key secret
app.use("/api", (req, res, next) => {
  if (!SECRET) {
    return res.status(503).json({
      error: "WHATSAPP_GATEWAY_SECRET is not configured on gateway server.",
    });
  }
  const provided = req.header("x-api-key") || "";
  if (!safeTimingEqual(provided, SECRET)) {
    return res.status(401).json({ error: "Unauthorized gateway API key." });
  }
  next();
});

app.param("tenantId", (req, res, next, val) => {
  if (!TENANT_ID_REGEX.test(val)) {
    return res.status(400).json({ error: "Invalid tenantId." });
  }
  next();
});

app.post("/api/sessions/:tenantId/connect", async (req, res) => {
  const { tenantId } = req.params;
  try {
    const rec = await initSocketForTenant(tenantId);
    // Briefly wait up to 3.5s for initial QR or open transition so first load often returns QR directly
    const deadline = Date.now() + 3500;
    while (rec.status === "initializing" && Date.now() < deadline) {
      await sleep(250);
    }
    return res.json(serializeSession(rec));
  } catch (err) {
    logger.error({ tenantId, err }, "Connect failed");
    return res.status(500).json({
      error: err instanceof Error ? err.message : "Failed to initialize WhatsApp socket.",
    });
  }
});

app.get("/api/sessions/:tenantId/status", (req, res) => {
  const { tenantId } = req.params;
  const existing = sessions.get(tenantId);
  if (!existing) {
    const credsPath = path.join(getTenantSessionDir(tenantId), "creds.json");
    if (fs.existsSync(credsPath)) {
      initSocketForTenant(tenantId).catch(() => undefined);
      return res.json({
        tenantId,
        status: "initializing",
        qrCodeDataUrl: null,
        connectedPhone: null,
        connectedName: null,
      });
    }
    return res.json({
      tenantId,
      status: "disconnected",
      qrCodeDataUrl: null,
      connectedPhone: null,
      connectedName: null,
    });
  }
  return res.json(serializeSession(existing));
});

app.post("/api/sessions/:tenantId/disconnect", async (req, res) => {
  const { tenantId } = req.params;
  const rec = getOrCreateRecord(tenantId);
  rec.manualDisconnect = true;
  if (rec.reconnectTimer) {
    clearTimeout(rec.reconnectTimer);
    rec.reconnectTimer = null;
  }

  try {
    if (rec.sock) {
      try {
        await rec.sock.logout();
      } catch {
        // Ignore if already closed
      }
      try {
        rec.sock.end(undefined);
      } catch {
        // Ignore
      }
      rec.sock = null;
    }
  } finally {
    cleanupSessionFiles(tenantId);
    rec.status = "disconnected";
    rec.qrCodeDataUrl = null;
    rec.connectedPhone = null;
    rec.connectedName = null;
    rec.lastError = null;
    sessions.delete(tenantId);
  }

  return res.json({
    success: true,
    tenantId,
    status: "disconnected",
  });
});

app.post("/api/sessions/:tenantId/send", async (req, res) => {
  const { tenantId } = req.params;
  const { phone, message } = req.body ?? {};

  if (typeof message !== "string" || !message.trim()) {
    return res.status(400).json({ error: "Message text is required." });
  }

  const jid = formatPakistanJid(phone);
  if (!jid) {
    return res.status(400).json({
      error: `Invalid Pakistani recipient number (${String(phone ?? "")}).`,
    });
  }

  let rec = sessions.get(tenantId);
  if (!rec) {
    const credsPath = path.join(getTenantSessionDir(tenantId), "creds.json");
    if (fs.existsSync(credsPath)) {
      rec = await initSocketForTenant(tenantId).catch(() => null);
    }
  }

  // If socket is temporarily reconnecting after a transient drop, wait up to 8s
  if (rec && rec.status === "initializing" && !rec.manualDisconnect) {
    const waitDeadline = Date.now() + 8000;
    while (rec.status === "initializing" && Date.now() < waitDeadline) {
      await sleep(250);
    }
  }

  if (!rec || rec.status !== "connected" || !rec.sock) {
    return res.status(409).json({
      error:
        "School WhatsApp session is not connected. Scan QR code in School Settings first.",
    });
  }

  try {
    const result = await enqueueTenantSend(tenantId, async () => {
      const activeSock = rec.sock;
      if (!activeSock || rec.status !== "connected") {
        throw new Error("School WhatsApp session disconnected while queued.");
      }

      // Check registration on WhatsApp if available; fallback to direct JID send
      let targetJid = jid;
      try {
        const lookup = await activeSock.onWhatsApp(jid.split("@")[0]);
        const match = Array.isArray(lookup) ? lookup[0] : null;
        if (match && match.exists === false) {
          throw new Error(`Number ${phone} is not registered on WhatsApp.`);
        }
        if (match?.jid) {
          targetJid = match.jid;
        }
      } catch (lookupErr) {
        if (
          lookupErr instanceof Error &&
          lookupErr.message.includes("not registered on WhatsApp")
        ) {
          throw lookupErr;
        }
      }

      const sent = await activeSock.sendMessage(targetJid, {
        text: message.trim(),
      });
      const messageId = sent?.key?.id ?? null;
      if (sent?.key && sent?.message) {
        cacheSentMessage(rec, sent.key, sent.message);
      }

      const ackErrCode = await waitForQuickAckError(rec, messageId, 1500);
      if (ackErrCode) {
        const hint =
          ackErrCode === "463"
            ? "WhatsApp blocked sending to this new chat (error 463: account restricted or missing privacy token). Try messaging this contact once from your phone first."
            : ackErrCode === "479"
              ? "WhatsApp rejected the device session (error 479). Reconnect or re-scan QR if it persists."
              : `WhatsApp rejected delivery (error ${ackErrCode}).`;
        throw new Error(hint);
      }

      logger.info(
        { tenantId, targetJid, messageId },
        "WhatsApp message dispatched to server"
      );

      return {
        success: true,
        messageId,
      };
    });

    return res.json(result);
  } catch (err) {
    logger.warn({ tenantId, err }, "WhatsApp send failed");
    return res.status(502).json({
      success: false,
      error: err instanceof Error ? err.message : "Failed to send WhatsApp message.",
    });
  }
});

app.listen(PORT, "0.0.0.0", () => {
  logger.info(
    { host: "0.0.0.0", port: PORT, sessionsRoot: SESSIONS_ROOT, authConfigured: Boolean(SECRET) },
    "Amdvex WhatsApp Gateway listening"
  );
  restoreExistingSessions();

  // Self-healing watchdog: keep all saved school sessions connected across transient drops
  setInterval(() => {
    try {
      const entries = fs.readdirSync(SESSIONS_ROOT, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isDirectory() || !TENANT_ID_REGEX.test(entry.name)) continue;
        const credsPath = path.join(SESSIONS_ROOT, entry.name, "creds.json");
        if (!fs.existsSync(credsPath)) continue;
        const rec = sessions.get(entry.name);
        if (
          !rec ||
          (rec.status === "disconnected" &&
            !rec.manualDisconnect &&
            !rec.connectPromise &&
            !rec.reconnectTimer)
        ) {
          logger.info(
            { tenantId: entry.name },
            "Watchdog restoring disconnected school WhatsApp session"
          );
          initSocketForTenant(entry.name).catch((err) =>
            logger.warn({ tenantId: entry.name, err }, "Watchdog restore failed")
          );
        }
      }
    } catch {
      // Ignore transient FS errors
    }
  }, 30000);
});
