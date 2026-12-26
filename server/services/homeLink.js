// ─────────────────────────────────────────────
// services/homeLink.js — جهة الموقع من الربط بالخادم المنزلي
//
// يوتيوب وغيره يحجبون عناوين شركات الاستضافة، ويعملون من اتصال عادي. جهاز
// المالك يشغّل النسخة نفسها من هذا الخادم ويسأل الموقع «هل من عمل؟» باتصال
// صادر منه: لا منفذ مفتوح عنده ولا عنوان معلن. الموقع يسلّمه طلبات المواقع
// المحجوبة، ويمرّر ردّه إلى الزائر كأنه ردّه.
//
//   GET  /api/helper/next        ← انتظار طلب (حتى 25 ثانية)
//   POST /api/helper/reply/:id   ← الرد، على دفعات متتابعة للملفات الكبيرة
//
// كلاهما يتطلب توقيع Ed25519 (config/helperKey.js). الجهاز مطفأ؟ يعمل الموقع كما
// كان، برسالة واضحة للمواقع المحجوبة وحدها.
// ─────────────────────────────────────────────
import crypto from "node:crypto";
import { once } from "node:events";
import express from "express";
import { helperRequestOk } from "../config/helperKey.js";

/** نحن أنفسنا الخادم المنزلي؟ عندها لا تحويل، ومعرّفات المهام تحمل علامته. */
export const IS_HOME = process.env.VUTLO_HOME === "1";
export const HOME_JOB = /^job_h[a-z0-9]+_[a-z0-9]+/;

const WAIT_FOR_WORK_MS = 25_000;
const ONLINE_MS = 40_000;
const PICKUP_MS = 15_000; // لا أحد التقط الطلب
const REPLY_MS = 110_000; // أقل من مهلة Vercel ليصل ردّنا نحن
const MAX_PENDING = 200;
const REMEMBER_MS = 6 * 3600_000;
const OFFLINE = "هذا الموقع يحتاج الخادم المساعد وهو غير متصل الآن — جرّب لاحقاً أو رابطاً من موقع آخر";

let lastSeen = 0;
const workers = []; // { res, timer } جهاز ينتظر عملاً
const queue = []; //   طلبات تنتظر جهازاً
const pending = new Map(); // id -> { reply, fail, timer }

export const homeOnline = (now = Date.now()) => !IS_HOME && now - lastSeen < ONLINE_MS;

// ── ما يذهب إلى المنزل ──
const HOME_SITES = (process.env.HOME_SITES || "youtube.com,youtu.be,youtube-nocookie.com,dailymotion.com,dai.ly")
  .split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
const refused = new Map(); // رابط رفضه مصدره من الاستضافة ونجح منزلياً

export function prefersHome(url, now = Date.now()) {
  try {
    const { hostname, href } = new URL(String(url).trim());
    if (HOME_SITES.some((s) => hostname === s || hostname.endsWith(`.${s}`))) return true;
    return (refused.get(href) || 0) > now;
  } catch {
    return false;
  }
}

export function rememberHome(url, now = Date.now()) {
  try {
    refused.set(new URL(String(url).trim()).href, now + REMEMBER_MS);
    if (refused.size > 500) refused.delete(refused.keys().next().value);
  } catch { /* رابط غير صالح */ }
}

// ── التسليم ──
function dispatch(task) {
  const worker = workers.shift();
  if (!worker) { queue.push(task); return; }
  clearTimeout(worker.timer);
  worker.res.json(task);
}

function settle(id) {
  const entry = pending.get(id);
  if (!entry) return null;
  clearTimeout(entry.timer);
  pending.delete(id);
  const waiting = queue.findIndex((t) => t.id === id);
  if (waiting !== -1) queue.splice(waiting, 1);
  return entry;
}

/**
 * يرسل طلباً ويسلّم أجزاء الرد إلى sink. الوعد يكتمل بانتهاء الرد أو يفشل
 * بخطأ آمن للعرض (الجهاز لم يلتقطه، أو تأخر، أو انقطع).
 */
function send({ method, path, headers = {}, body = null }, sink) {
  const id = crypto.randomUUID();
  const fail = (message, status = 503) => Object.assign(new Error(message), { status, expose: true });
  const done = new Promise((resolve, reject) => {
    if (!homeOnline() || pending.size >= MAX_PENDING) { reject(fail(OFFLINE)); return; }
    const expire = (ms) => setTimeout(() => { settle(id); reject(fail(OFFLINE, 504)); }, ms);
    pending.set(id, {
      sink, resolve, reject,
      timer: expire(PICKUP_MS),
      extend() { clearTimeout(this.timer); this.timer = expire(REPLY_MS); },
    });
    dispatch({ id, method, path, headers, body });
  });
  return { done, cancel: () => settle(id) };
}

/** طلب JSON من الخادم نفسه (الجدولة) — يعيد { status, body }. */
export async function askHome(request) {
  const chunks = [];
  let status = 0;
  await send(request, { start: (s) => { status = s; }, write: async (chunk) => { chunks.push(chunk); } }).done;
  let body = {};
  try { body = JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { /* رد غير JSON */ }
  return { status, body };
}

const FORWARD_HEADERS = ["content-type", "x-guest-id", "x-lang", "range", "if-range", "accept"];
const REPLY_HEADERS = ["content-type", "content-length", "content-range", "accept-ranges", "content-disposition", "etag", "last-modified"];

/** يمرّر طلب زائر إلى المنزل ويكتب الرد له مباشرة. */
export async function forwardHome(req, res) {
  const headers = Object.fromEntries(FORWARD_HEADERS.filter((h) => req.headers[h]).map((h) => [h, req.headers[h]]));
  const hasBody = req.method === "POST";
  const { done, cancel } = send({
    method: req.method, path: req.originalUrl, headers, body: hasBody ? JSON.stringify(req.body || {}) : null,
  }, {
    start(status, replyHeaders) {
      res.status(status);
      for (const h of REPLY_HEADERS) if (replyHeaders[h]) res.setHeader(h, replyHeaders[h]);
      res.setHeader("Cache-Control", "private, no-store, max-age=0");
      res.setHeader("X-Content-Type-Options", "nosniff");
    },
    async write(chunk) {
      if (res.destroyed) throw new Error("client gone");
      if (!res.write(chunk)) await Promise.race([once(res, "drain"), once(res, "close")]);
    },
  });
  res.on("close", () => { if (!res.writableFinished) cancel(); });
  try {
    await done;
    res.end();
  } catch (e) {
    if (res.headersSent) { res.destroy(); return; } // ملف مبتور لا يُعلن مكتملاً
    res.status(e.status || 503).json({ error: e.expose ? e.message : OFFLINE });
  }
}

/** middleware: مهام المنزل وروابط مواقعه تذهب إليه، وما عداها يكمل هنا. */
export function homeGateway(req, res, next) {
  if (IS_HOME) return next();
  const inPath = /^\/(?:api\/job|files)\/(job_h[a-z0-9]+_[a-z0-9]+)/.exec(req.path);
  if (inPath || HOME_JOB.test(String(req.body?.jobId || ""))) return forwardHome(req, res);
  const starts = req.method === "POST" && /^\/api\/(info|download|playlist)$/.test(req.path);
  if (starts && homeOnline() && prefersHome(req.body?.url)) return forwardHome(req, res);
  return next();
}

// ── مسارات الجهاز ──
export const homeRoutes = express.Router();

homeRoutes.use("/helper", (req, res, next) => {
  if (!helperRequestOk({ method: req.method, path: req.originalUrl.split("?")[0], headers: req.headers })) return res.sendStatus(403);
  lastSeen = Date.now();
  next();
});

homeRoutes.get("/helper/next", (req, res) => {
  const task = queue.shift();
  if (task) return res.json(task);
  const worker = { res, timer: null };
  const leave = () => {
    clearTimeout(worker.timer);
    const i = workers.indexOf(worker);
    if (i !== -1) workers.splice(i, 1);
  };
  worker.timer = setTimeout(() => { leave(); lastSeen = Date.now(); res.status(204).end(); }, WAIT_FOR_WORK_MS);
  res.on("close", leave);
  workers.push(worker);
});

homeRoutes.post("/helper/reply/:id", express.raw({ type: () => true, limit: "8mb" }), async (req, res) => {
  const { id } = req.params;
  const entry = pending.get(id);
  if (!entry) return res.sendStatus(410); // غادر الزائر أو انتهت المهلة ⇒ يتوقف الجهاز عن الإرسال
  entry.extend();
  try {
    if (req.headers["x-reply-failed"]) throw Object.assign(new Error(OFFLINE), { status: 502, expose: true });
    if (req.headers["x-reply-status"]) {
      const headers = JSON.parse(Buffer.from(String(req.headers["x-reply-headers"] || ""), "base64").toString("utf8") || "{}");
      entry.sink.start(Number(req.headers["x-reply-status"]) || 502, headers);
    }
    if (Buffer.isBuffer(req.body) && req.body.length) await entry.sink.write(req.body);
    if (req.headers["x-reply-last"]) settle(id)?.resolve();
    res.sendStatus(204);
  } catch (e) {
    settle(id)?.reject(e);
    res.sendStatus(410);
  }
});
