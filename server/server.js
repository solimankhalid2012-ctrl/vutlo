// ─────────────────────────────────────────────
// Vutlo — Backend (Node + Express + yt-dlp + FFmpeg)
// Endpoints: info | download | job | playlist | schedule | convert | compress | gif | docs | bot
// ─────────────────────────────────────────────
// يجب أن يكون أول استيراد — وإلا قُرئ YTDLP_BIN فارغاً (ESM hoisting)
import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import { CSP_DIRECTIVES } from "./config/csp.js";
import rateLimit from "express-rate-limit";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import {
  getVideoInfo, getPlaylist, queueDownload, getJob, getJobRecord, cancelJob,
  ytdlpHealth, queueDepth, buildYtdlpArgs, stopAllJobs,
} from "./services/ytdlpService.js";
import { convertTo, compressVideo, videoToGif, clampGifArgs, ffmpegDepth } from "./services/ffmpegService.js";
import { scheduleDownload, cancelSchedule, listSchedules, listSchedulesFor, restoreSchedules, stopSchedules } from "./services/schedulerService.js";
import { handleTelegramUpdate } from "./services/telegramBot.js";
import { initDb, closeDb, db } from "./services/db.js";
import adminRoutes from "./routes/adminRoutes.js";
import ratingRoutes from "./routes/ratingRoutes.js";
import { optionalAdmin } from "./middleware/adminAuth.js";
import { guestId } from "./middleware/guest.js";
import { securityReport } from "./config/security.js";
import { verifyWhatsappWebhook, handleWhatsappUpdate } from "./services/whatsappService.js";
import { validateEmail } from "./config/passwords.js";
import { telegramWebhookOk, whatsappPostOk } from "./config/webhooks.js";
import { localizeErrors } from "./middleware/localize.js";
import { IS_HOME, homeRoutes, homeGateway, homeOnline, rememberHome, forwardHome } from "./services/homeLink.js";
import { ipKey, loginKey } from "./config/rateKeys.js";
import { fairLimiter, LIMITS } from "./config/limits.js";
import { startRetention } from "./services/retention.js";
import { DOWNLOAD_DIR } from "./services/paths.js";
import { saveToDesktop, jobIdFromFileName, desktopSaveAllowed } from "./services/desktopSave.js";
import { resolveTrustedHops, clientIpFromRequest } from "./config/trustProxy.js";
import { uploadApiRoutes, uploadPublicRoutes, uploadDocs } from "./routes/uploadRoutes.js";
import { labScanRoutes } from "./routes/labScanRoutes.js";
import { ensureUploadDir } from "./services/uploadStore.js";

/**
 * رسالة خطأ آمنة للعميل.
 * الخدمات تعلّم الأخطاء المفيدة للمستخدم بـexpose=true؛ ما عدا ذلك (مسارات
 * داخلية، stderr من yt-dlp/ffmpeg، أخطاء Prisma) يبقى في السجل فقط.
 */
const publicError = (e, fallback = "فشل الطلب") =>
  e?.expose ? String(e.message) : fallback;

//لا توجد خطط ولا حسابات ولا مستخدمون: الجودات المتاحة من المصدر (حتى 8K إن
// وُجدت) للجميع بالتساوي. الهوية الوحيدة هي توكن الأدمن المنفصل.

// رسائل التواصل: ذاكرة فقط (لا قاعدة، لا سجل دائم)
const messages = [];

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.locals.messages = messages; // لوحة الأدمن تقرأ الرسائل من هنا بلا استيراد دوري
//الافتراضي كان 4000 بينما proxy في vite.config.js يشير إلى 4001 ⇒ مع .env
// مفقود كانت الواجهة لا تصل للـAPI إطلاقاً.
const PORT = process.env.PORT || 4001;

let safetyLogs = 0;
const safetyNet = (label) => (err) => {
  safetyLogs += 1;
  // أول 20 كاملة ثم عيّنة: الصمت بعد خمسة أخطاء كان يخفي أعطالاً مستمرة
  if (safetyLogs <= 20 || safetyLogs % 100 === 0)
    console.error(`[safety #${safetyLogs}] ${label}:`, err?.stack || err?.message || err);
  if (safetyLogs > 2000) process.exit(1);
};
process.on("unhandledRejection", safetyNet("unhandledRejection"));
process.on("uncaughtException", safetyNet("uncaughtException"));

// عدد الـproxies الموثوقة. الافتراضي 0 = لا نثق بأي ترويسة (نشر مباشر).
// مع proxy محلي (nginx على نفس الجهاز) ⇒ TRUSTED_HOPS=1.
// الإعداد وحده ليس كافياً: نصحّح req.ip بأنفسنا أدناه، لأن إعداد Express
// الجاهز يُعيد عنواناً يمكن للعميل تزويره (انظر config/trustProxy.js).
const TRUSTED_HOPS = resolveTrustedHops(process.env.TRUST_PROXY);
app.set("trust proxy", TRUSTED_HOPS);
app.disable("x-powered-by");

//تصحيح req.ip على مستوى الطلب قبل أي مستهلك (حدود، سجل، تقارير خطأ):
// نأخذ trustedHops عنصراً من الطرف الأيمن فقط، فأي قيمة زرعها العميل في
// X-Forwarded-For تقع على يسار عنوانه الحقيقي وتُهمَل.
app.use((req, _res, next) => {
  Object.defineProperty(req, "ip", {
    value: clientIpFromRequest(req, TRUSTED_HOPS),
    configurable: true,
    writable: true,
  });
  next();
});

/** سياسة أمان المحتوى رؤوس الأمان — انظر server/config/csp.js لسياسة المحتوى.
 *  (استخدمنا useDefaults:false للـCSP فنضيف صراحة رؤوس الحماية الأخرى التي
 *  كانت تختفي مع إبطال الافتراضيات: HSTS، nosniff، Referrer-Policy، X-Frame-Options.) */
app.use(helmet({
  crossOriginResourcePolicy: { policy: "same-site" }, // منع قراءة ملفاتنا من مواقع أخرى
  contentSecurityPolicy: {
    useDefaults: false,
    directives: CSP_DIRECTIVES,
  },
  //HSTS: القوى المتصفح بأن يطلب https فقط (فعّال خلف TLS؛ يجعل التجاهل سهلاً لاحقاً)
  hsts: {
    maxAge: 63072000, // سنتان
    includeSubDomains: true,
    preload: false,
  },
  nosniff: true,                       // X-Content-Type-Options: nosniff
  referrerPolicy: { policy: "no-referrer" }, // لا نسرّب أي معلومات عبر Referer
  crossOriginEmbedderPolicy: false,    // يبقى الإنتاج بدون COEP (blob/media)
  frameguard: { action: "sameorigin" }, // X-Frame-Options: SAMEORIGIN
}));
// لا تستخدم الواجهة أياً من هذه الصلاحيات ⇒ نغلقها لأي سكربت أو إطار
app.use((_req, res, next) => {
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=()");
  next();
});
app.use(cors({
  origin: (process.env.CLIENT_URL || "http://localhost:5173").split(",").map((s) => s.trim()).filter(Boolean),
  credentials: true,
  methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
}));

// الخادم المنزلي: قبل حدود الزوار (طلباته موقّعة) وقبل express.json (ردوده بايتات)
app.use("/api", homeRoutes);

// رسائل الخطأ بلغة الواجهة (X-Lang) — العربية هي الأصل
app.use("/api", localizeErrors);

// حد عام خفيف لكل الـAPI — قبل كل المسارات، وإلا بقي تقرير الرفع بلا حدّ
// فحص الصحة مستثنى: رفضه بـ429 يجعل المنصة تعيد تشغيل خادم سليم.
const apiLimiter = fairLimiter({ windowMs: 60_000, max: LIMITS.apiPerMin, message: "طلبات كثيرة — تمهّل قليلاً" })
  .map((limit) => (req, res, next) => (req.path === "/health" ? next() : limit(req, res, next)));
app.use("/api", apiLimiter);

// الرفع + الرابط المؤقت: تُركَّب **قبل** express.json عمداً.
// لو كانت بعده لأمرر express.json أي ملف مرفوع نوعه application/json
// (فيلتهمه ويحوّله إلى كائن بدل Buffer، فيضيع الملف ويُرفض صامتاً).
app.use("/api", uploadApiRoutes);
// فحص الملفات بمحرك Python+C++ — قبل express.json العام بتحليل JSON خاص به
// (سقف أكبر من base64 لرأس 256KB).
app.use("/api", labScanRoutes);
app.use(uploadPublicRoutes);
app.use(express.json({
  limit: "256kb",
  // توقيع Meta يُحسب على الجسم الخام لا على JSON بعد تحليله
  verify: (req, _res, buf) => { if (req.originalUrl.startsWith("/api/bot/whatsapp")) req.rawBody = buf; },
}));

/** ينظّف أي نص قادم من المستخدم قبل تسجيله أو عرضه (يمنع حقن السجل).
 *  نستعمل [\x00-\x1F] بالأساس السداسي، فمحرّك lint يرفض \u في regex. */
const CTRL = /[\x00-\x1F\x7F]/g; // eslint-disable-line no-control-regex
const clean = (v, max = 300) => String(v ?? "").replace(CTRL, " ").slice(0, max);

/** دخول: 5 محاولات فاشلة / 15 دقيقة لكل (IP + بريد) — انظر config/rateKeys.js
 * كان لكل IP وحده ⇒ 5 محاولات فاشلة كانت تُقفل الحسابات لكل مستخدم
 *  خلف نفس الـNAT/شبكة الجوال (CGNAT) لمدة 15 دقيقة. */
const loginLimiter = rateLimit({
  windowMs: 15 * 60_000,
  max: Number(process.env.LOGIN_MAX_ATTEMPTS || 5),
  keyGenerator: loginKey,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: { error: "محاولات دخول كثيرة — انتظر 15 دقيقة ثم أعد المحاولة" },
});

/** سقف ثانٍ على الـIP وحده بسقف أعلى: يمنع تخمين *عناوين بريد مختلفة* من IP
 *  واحد (الحدّ الأول يسمح بذلك لأن كل بريد له مفتاح مستقل). */
const loginIpLimiter = rateLimit({
  windowMs: 15 * 60_000,
  max: Number(process.env.LOGIN_IP_MAX_ATTEMPTS || 25),
  keyGenerator: ipKey,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: { error: "محاولات دخول كثيرة من هذا الجهاز — انتظر 15 دقيقة" },
});

// تسجيل الدخول الوحيد المتبقي هو الأدمن (الجمهور ضيوف بلا حسابات).
app.use("/api/admin/login", loginIpLimiter, loginLimiter);

// حد أضيق على المسارات التي تشغّل yt-dlp أو FFmpeg (كل واحد عملية + شبكة/معالج)
const heavyLimiter = fairLimiter({ windowMs: 60_000, max: LIMITS.heavyPerMin, message: "طلبات تحميل كثيرة — انتظر دقيقة" })
  .map((limit) => (req, res, next) => (req.method === "POST" ? limit(req, res, next) : next()));
// POST فقط: المسار نفسه يطابق DELETE /api/schedule/:id، والإلغاء لا يشغّل شيئاً
app.use(
  ["/api/info", "/api/download", "/api/playlist", "/api/schedule", "/api/convert", "/api/compress", "/api/gif"],
  heavyLimiter,
);

// بعد الحدود: ما تحجبه الاستضافة يُنفَّذ على الخادم المنزلي إن كان متصلاً
app.use(homeGateway);

/** رفضه المصدر من هنا؟ نجرّب المنزل، ونتذكر ذلك لبقية طلبات الرابط نفسه. */
function retryAtHome(req, res, error, startedAt) {
  if (!homeOnline() || ![422, 504].includes(error?.status) || Date.now() - startedAt > 60_000) return false;
  rememberHome(req.body?.url);
  forwardHome(req, res);
  return true;
}

//نموذج التواصل: حد منفصل (spam)
const contactLimiter = fairLimiter({ windowMs: 60 * 60_000, max: LIMITS.contactPerHour, message: "رسائل كثيرة — جرّب لاحقاً" });

//تشخيص: حد منفصل حتى لا يستنزف الحد العام للـAPI
const clientErrorLimiter = fairLimiter({ windowMs: 10 * 60_000, max: LIMITS.clientErrorPer10Min, message: "تم استلام بلاغات كثيرة — جرّب لاحقاً" });

// ── POST /api/info — معاينة الفيديو ──
app.post("/api/info", async (req, res) => {
  const startedAt = Date.now();
  try {
    // لا نسجّل روابط المستخدمين في قاعدة مركزية: السجل محلي في المتصفح فقط.
    const info = await getVideoInfo(req.body?.url);
    res.json(info);
  } catch (e) {
    if (retryAtHome(req, res, e, startedAt)) return;
    console.error("[info]", e.message);
    res.status(e.status || 422).json({ error: publicError(e, "تعذّر تحليل الرابط — تأكد أنه عام وغير محمي") });
  }
});

// ── POST /api/download — بدء التحميل (خيارات متقدمة كاملة) ──
app.post("/api/download", async (req, res) => {
  try {
    const { url, quality = "1080p", format = "mp4", password = "", trimStart = "", trimEnd = "", subs = false, threads = 8, gif } = req.body || {};
    if (!url) return res.status(400).json({ error: "رابط مفقود" });
    if (!["mp4", "mp3", "webm", "mkv", "gif"].includes(format))
      return res.status(400).json({ error: "صيغة غير مدعومة" });
    //خيارات GIF تُقصَّى هنا (وليس في ffmpeg) ⇒ ملف مهمّة واحد لكل تركيبة
    const gifOpts = format === "gif" ? clampGifArgs(gif || {}) : null;
    res.json(await queueDownload(url, {
      quality, format, password, trimStart, trimEnd, subs, threads,
      gif: gifOpts, userId: guestId(req), // معرّف تبويب الضيف، لا حساب
    }));
  } catch (e) {
    console.error("[download]", e.message);
    res.status(e.status || 500).json({ error: publicError(e, "فشل بدء التحميل") });
  }
});

// ── GET /api/job/:id — حالة مهمة + تقدم حي ──
// كان يعرض أي مهمة بالمعرّف فقط ⇒ IDOR. الآن صاحب التبويب (X-Guest-Id) أو
// الأدمن فقط. المهام القديمة بلا مالك تبقى للأدمن وحده حتى تنتهي صلاحيتها.
const ownsJob = (job, req) => {
  if (!job) return false;
  if (optionalAdmin(req)) return true;
  const owner = guestId(req);
  return !!owner && !!job.userId && job.userId === owner;
};

const denyJob = (res) =>
  res.status(403).json({ error: "هذه المهمة بدأت في تبويب آخر — أعد التحميل من هذه الصفحة" });

app.get("/api/job/:id", (req, res) => {
  const job = getJobRecord(req.params.id);
  if (!job) return res.status(404).json({ error: "المهمة غير موجودة أو انتهت صلاحيتها" });
  if (!ownsJob(job, req)) return denyJob(res);
  res.json(getJob(req.params.id));
});

// ── DELETE /api/job/:id — إلغاء مهمة جارية ──
app.delete("/api/job/:id", (req, res) => {
  const job = getJobRecord(req.params.id);
  if (!job) return res.status(404).json({ error: "المهمة غير موجودة أو انتهت صلاحيتها" });
  if (!ownsJob(job, req)) return denyJob(res);
  if (!cancelJob(req.params.id)) return res.status(409).json({ error: "لا يمكن إلغاء مهمة منتهية" });
  res.json({ ok: true });
});

// ──POST /api/save-desktop — نسخ الملف المكتمل إلى سطح مكتب المستخدم
// التطبيق محلي ⇒ السيرفر هو من يملك صلاحية الكتابة على القرص.
//لا يكفي اسم الملف: أي زائر كان يمرّر /api/convert/:file ثم يحفظ ملف
// غيره. نستخرج معرّف المهمة من الاسم ونطلب نفس شرط الملكية في ownsJob.
const saveDesktopLimiter = rateLimit({
  windowMs: 60_000,
  max: Number(process.env.SAVE_DESKTOP_MAX_PER_MIN || 30),
  standardHeaders: true,
});

app.post("/api/save-desktop", saveDesktopLimiter, (req, res) => {
  if (!desktopSaveAllowed(req.ip))
    return res.status(403).json({ error: "الحفظ على سطح المكتب متاح فقط عند تشغيل Vutlo على جهازك" });
  const fileName = String(req.body?.file || "");
  const jobId = jobIdFromFileName(fileName);
  if (!jobId) return res.status(400).json({ error: "اسم ملف غير صالح" });
  const job = getJobRecord(jobId);
  if (!job) return res.status(404).json({ error: "المهمة غير موجودة أو انتهت صلاحيتها" });
  if (!ownsJob(job, req)) return denyJob(res);
  try {
    res.json(saveToDesktop(fileName));
  } catch (e) {
    res.status(e.status || 500).json({ error: publicError(e, "تعذّر الحفظ على سطح المكتب") });
  }
});

// ── POST /api/playlist — معلومات قائمة تشغيل/قناة ──
app.post("/api/playlist", async (req, res) => {
  const startedAt = Date.now();
  try {
    res.json(await getPlaylist(req.body?.url));
  } catch (e) {
    if (retryAtHome(req, res, e, startedAt)) return;
    console.error("[playlist]", e.message);
    res.status(e.status || 422).json({ error: publicError(e, "تعذّر قراءة القائمة") });
  }
});

// ──الجدولة ──
app.post("/api/schedule", async (req, res) => {
  try {
    const { url, runAt, quality = "1080p", format = "mp4", ...rest } = req.body || {};
    if (!["mp4", "mp3", "webm", "mkv", "gif"].includes(format))
      return res.status(400).json({ error: "صيغة غير مدعومة" });
    if (!["144p", "240p", "360p", "480p", "720p", "1080p", "1440p", "2160p (4K)", "4320p (8K)"].includes(quality))
      return res.status(400).json({ error: "جودة غير مدعومة" });
    // لا نمرّر جسم الطلب كاملاً إلى خيارات yt-dlp — فقط الحقول المعروفة.
    const ADV_KEYS = ["password", "trimStart", "trimEnd", "subs", "threads"];
    const options = { quality, format };
    for (const k of ADV_KEYS) if (rest[k] !== undefined) options[k] = rest[k];
    buildYtdlpArgs("job_check", options); // يرفض قصاً/كلمة سر غير صالحة الآن لا وقت التنفيذ
    const rec = await scheduleDownload({
      url, runAt, options, userId: guestId(req),
      idempotencyKey: req.get("idempotency-key") || "",
    });
    res.json(rec);
  } catch (e) {
    res.status(e.status || 400).json({ error: publicError(e, "تعذّر حفظ الجدولة") });
  }
});
// صاحب التبويب يرى جدولاته فقط، والأدمن يرى الكل.
app.get("/api/schedules", async (req, res) => {
  const isAdmin = !!optionalAdmin(req);
  const owner = guestId(req);
  if (!isAdmin && !owner) return res.json([]);
  // ندمج الذاكرة (المؤقّتات النشطة) مع القاعدة (ما حُفظ قبل إعادة التشغيل)
  const rows = await db.listSchedules(isAdmin ? {} : { userId: owner }).catch(() => []);
  const merged = new Map(rows.map((r) => [r.id, r]));
  for (const r of isAdmin ? listSchedules() : listSchedulesFor(owner)) merged.set(r.id, { ...merged.get(r.id), ...r });
  res.json([...merged.values()]);
});
app.delete("/api/schedule/:id", async (req, res) => {
  const actor = optionalAdmin(req) ? undefined : (guestId(req) || "");
  if (!(await cancelSchedule(req.params.id, actor))) {
    return res.status(404).json({ error: "غير موجودة" });
  }
  res.json({ ok: true });
});

// ──تحويل / ضغط / GIF (FFmpeg على ملف مهمة موجودة) ──
//كلها كانت تقبل أي jobId ⇒ أي زائر يشغّل FFmpeg على ملفتحميل شخص آخر.
const ownJobOr403 = (req, jobId, res) => {
  const job = getJobRecord(jobId);
  if (!job) { res.status(404).json({ error: "المهمة غير موجودة" }); return false; }
  if (!ownsJob(job, req)) { denyJob(res); return false; }
  return true;
};

app.post("/api/convert", async (req, res) => {
  try {
    const { jobId, target } = req.body || {};
    if (!jobId || !target) return res.status(400).json({ error: "jobId و target مطلوبان" });
    if (!ownJobOr403(req, jobId, res)) return;
    res.json(await convertTo(jobId, target));
  } catch (e) { res.status(e.status || 400).json({ error: publicError(e, "فشل التحويل") }); }
});
app.post("/api/compress", async (req, res) => {
  try {
    const { jobId, crf = 28 } = req.body || {};
    if (!jobId) return res.status(400).json({ error: "jobId مطلوب" });
    if (!ownJobOr403(req, jobId, res)) return;
    res.json(await compressVideo(jobId, crf));
  } catch (e) { res.status(e.status || 400).json({ error: publicError(e, "فشل الضغط") }); }
});
app.post("/api/gif", async (req, res) => {
  try {
    const { jobId, gif } = req.body || {};
    if (!jobId) return res.status(400).json({ error: "jobId مطلوب" });
    if (!ownJobOr403(req, jobId, res)) return;
    // يقبل إمّا { jobId, ...خيارات } أو { jobId, gif: {...} } — والتقييد داخل clampGifArgs
    res.json(await videoToGif(jobId, gif || req.body || {}));
  } catch (e) { res.status(e.status || 400).json({ error: publicError(e, "فشل إنشاء GIF") }); }
});

// ──Telegram webhook ──
//كان مفتوحاً لأي حدّ ⇒ أي شخص يستدعي handleTelegramUpdate ويشغّل البوت.
// التحقق: ترويسة X-Telegram-Bot-Api-Secret-Token (المعتمدة من تيليجرام).
app.post("/api/bot/telegram", (req, res) => {
  if (!telegramWebhookOk(req.headers["x-telegram-bot-api-secret-token"])) return res.sendStatus(403);
  // نؤكد الاستلام فوراً: تحليل yt-dlp قد يتجاوز مهلة تيليجرام فيعيد إرسال
  // الرسالة نفسها، وكل إعادة كانت تبدأ تحميلاً مكرراً.
  res.json({ ok: true });
  handleTelegramUpdate(req.body || {}).catch((e) => console.error("[telegram]", e?.message || e));
});

// ──التقاط أخطاء المتصفح (تشخيص) — بلا مصادقة عمداً ──
//كان ينسخ أي نص يمرّره المهاجم إلى السجل بلا تنظيف ولا حدّ: طلب واحد
// محسوب كان يكفي لتلويث سجل الأخطاء (log forging) أو ملء القرص.
// الآن: حدّ 30/10د + إزالة محارف التحكم + اقتطاع.
app.post("/api/client-error", clientErrorLimiter, (req, res) => {
  const b = req.body || {};
  const kind = clean(b.kind, 40);
  if (!kind) return res.status(204).end();
  console.error(
    `[client-error] ${kind}: ${clean(b.message, 500)}\n` +
    `  url: ${clean(b.url, 300)}\n` +
    `  stack: ${clean(b.stack, 2000)}` +
    (b.build ? `\n  build: ${clean(b.build, 40)}` : "") +
    (b.data ? `\n  data: ${clean(b.data, 500)}` : "")
  );
  res.status(204).end();
});

// ──توثيق API العام (REST) ──
app.get("/api/docs", (req, res) => res.json({
  name: "Vutlo Public API",
  version: "2.0.0-guest",
  base: "/api",
  auth: "الجمهور ضيوف بلا حساب: أرسل X-Guest-Id (uuid من sessionStorage) لملكية المهام. Authorization: Bearer <admin token> للوحة الإدارة فقط.",
  rateLimits: {
    scope: "لكل زائر (X-Guest-Id أو عنوانه)، مع سقف أعلى لكل عنوان IP",
    "/api": `${LIMITS.apiPerMin}/min`,
    "POST /api/info|download|playlist|schedule|convert|compress|gif": `${LIMITS.heavyPerMin}/min`,
    "/api/admin/login": `${Number(process.env.LOGIN_MAX_ATTEMPTS || 5)}/15min`,
    "/api/contact": `${LIMITS.contactPerHour}/hour`,
    "/api/rating": `${LIMITS.ratingPer10Min}/10min`,
    "/api/bot/*": "لا حد مستقل — حد /api/* العام + BOT_MAX_PER_MIN لكل محادثة",
  },
  access: "لا تسجيل ولا خطط — جودة المصدر متاحة للجميع؛ ملكية المهام مرتبطة بتبويب الضيف فقط",
  endpoints: [
    { method: "POST", path: "/info", body: { url: "string" }, desc: "Video preview (title, thumbnail, duration)" },
    { method: "POST", path: "/download", body: { url: "string", quality: "1080p", format: "mp4|mp3|webm|mkv|gif", password: "?", trimStart: "?", trimEnd: "?", subs: "bool", threads: "1-16", gif: "GIF_OPTS?" }, desc: "Start a download job" },
    { method: "GET", path: "/job/:id", desc: "Job status + progress + fileUrl (صاحب التبويب أو الأدمن فقط)" },
    { method: "DELETE", path: "/job/:id", desc: "Cancel a running job" },
    { method: "POST", path: "/save-desktop", body: { file: "job_x.mp4" }, desc: "نسخ ملف مكتمل إلى سطح مكتب مستخدم هذا الجهاز (يتطلب ملكية المهمة)" },
    { method: "POST", path: "/playlist", body: { url: "string" }, desc: "Playlist/channel entries" },
    { method: "POST", path: "/schedule", body: { url: "string", runAt: "ISO datetime" }, desc: "Schedule a download" },
    { method: "GET", path: "/schedules", desc: "List scheduled tasks (تبويب الضيف: مهامه فقط)" },
    { method: "DELETE", path: "/schedule/:id", desc: "Cancel a scheduled task" },
    { method: "POST", path: "/convert", body: { jobId: "string", target: "mp4|mkv|webm|avi|mp3" }, desc: "Convert format (FFmpeg)" },
    { method: "POST", path: "/compress", body: { jobId: "string", crf: "18-40" }, desc: "Compress video" },
    { method: "POST", path: "/gif", body: { jobId: "string", start: "sec 0-21600", duration: "sec 1-30", width: "px 120-720", fps: "5-30", dither: "انظر gifOptions.dither", loop: "0=∞|1-10", speed: "0.25-4" }, desc: "Video → animated GIF" },
    { method: "POST", path: "/contact", body: { name: "string", email: "string", message: "string" }, desc: "نموذج التواصل (5 رسائل/ساعة لكل زائر)" },
    { method: "GET", path: "/rating", desc: "إحصاء نجوم التقييم: { count, average, by: 1..5 }" },
    { method: "POST", path: "/rating", body: { stars: "1-5", clientId: "8-64 chars" }, desc: "تصويت الزائر — صوت واحد لكل معرّف متصفح (upsert)" },
    { method: "DELETE", path: "/rating", body: { clientId: "8-64 chars" }, desc: "سحب تقييم هذا المتصفح" },
    { method: "GET", path: "/bot/whatsapp", desc: "GET verification لـ Meta (hub.mode=subscribe)" },
    { method: "POST", path: "/bot/whatsapp", desc: "رسائل WhatsApp (يتطلب توقيع X-Hub-Signature-256)" },
    { method: "POST", path: "/bot/telegram", desc: "Telegram webhook (يتطلب X-Telegram-Bot-Api-Secret-Token)" },
    { method: "GET", path: "/health", desc: "Health check" },
    ...uploadDocs.routes,
  ],
  uploads: uploadDocs.limits,
  gifOptions: { defaults: uploadDocs.gif.defaults, dither: uploadDocs.gif.dither },
}));

// أُزيل /api/history بالكامل: السجل الآن محلي في المتصفح (vv-history)،
// فلا نحتفظ بعناوين روابط المستخدمين في قاعدة مركزية إطلاقاً.

// ردّ فوري دائماً: المنصة تعيد تشغيل الخادم إن تأخر، فتُقطع كل التحميلات.
app.get("/api/health", (req, res) => {
  res.json({
    ok: true,
    time: new Date().toISOString(),
    db: db.mode(),
    ytdlp: ytdlpHealth(),
    desktopSave: desktopSaveAllowed(req.ip),
    home: homeOnline(),
    queue: queueDepth(),
    ffmpeg: ffmpegDepth(),
  });
});

// ── لوحة الإدارة (الهوية الوحيدة المتبقية) ──
app.use("/api/admin", adminRoutes);
//التقييم بالنجوم: GET مفتوح للجميع، وPOST له حدّ خاص به (ratingRoutes)
app.use("/api/rating", ratingRoutes);

// ──نموذج التواصل ──
//messages كانت مصفوفة بلا حدّ ⇒ spam بلا حدود يستنزف الذاكرة،
// ومحتواها يُعرض للأدمن ⇒ XSS محتمل لو عُرض كـHTML لاحقاً.
const MAX_MESSAGES = 500;
app.post("/api/contact", contactLimiter, (req, res) => {
  const name = clean(req.body?.name, 80).trim();
  const email = clean(req.body?.email, 254).trim();
  const message = clean(req.body?.message, 4000).trim();
  const mail = validateEmail(email);
  if (!mail.ok || message.length < 5)
    return res.status(400).json({ error: "بريد ورسالة صالحة مطلوبة" });
  messages.unshift({ id: `m_${Date.now().toString(36)}`, name, email, message, at: Date.now() });
  if (messages.length > MAX_MESSAGES) messages.length = MAX_MESSAGES;
  res.json({ ok: true });
});
// ──WhatsApp webhook ──
//POST كان مفتوحاً ⇒ أي حدّ يحوّل رابطاً عبر البوت ويشغّل yt-dlp.
app.get("/api/bot/whatsapp", (req, res) => {
  const v = verifyWhatsappWebhook(req.query);
  if (!v.ok) return res.sendStatus(403);
  res.status(200).send(v.challenge);
});
app.post("/api/bot/whatsapp", (req, res) => {
  if (!whatsappPostOk(req)) return res.sendStatus(403);
  res.json({ ok: true }); // نفس سبب Telegram: Meta تعيد الإرسال إن تأخر الرد
  handleWhatsappUpdate(req.body || {}).catch((e) => console.error("[whatsapp]", e?.message || e));
});

// ملفات التحميل — مخرجات المهام المكتملة في المستوى الأعلى فقط.
// بلا هذا الشرط كان /files/uploads/<id>.meta.json يكشف معرّف الضيف صاحب
// الملف لأي شخص لديه رابط المشاركة، وهو مفتاح مهامه وجدولاته.
const PUBLIC_FILE = /^\/job_[A-Za-z0-9][A-Za-z0-9._-]*\.[a-z0-9]{2,5}$/;
const PARTIAL_FILE = /\.(part|ytdl|aria2|temp)$/i;
const fileNotFound = (_req, res) => res.status(404).json({ error: "الملف غير موجود أو انتهت صلاحيته" });
app.use("/files", (req, res, next) =>
  (PUBLIC_FILE.test(req.path) && !PARTIAL_FILE.test(req.path) ? next() : fileNotFound(req, res)));
app.use("/files", express.static(DOWNLOAD_DIR, {
  index: false,
  dotfiles: "deny",
  // روابط التحميل مؤقتة ولا ينبغي تخزينها في ذاكرة التخزين الوسيطة/المتصفح.
  setHeaders: (res, filePath) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "private, no-store, max-age=0");
    res.setHeader("Content-Disposition", `attachment; filename="${path.basename(filePath).replace(/[^\x20-\x7e]/g, "_").slice(0, 80) || "download"}"`);
  },
}), fileNotFound);

// ──الواجهة المبنية (dist) ──
// في التطوير تعمل الواجهة على Vite (5173) وهذا السطر لا يُستخدم.
// في الإنتاج/خدمة Windows: عملية واحدة تخدم الواجهة والـAPI معاً، فيكفي
// منفذ واحد. المسارات غير المعروفة ترجع index.html (توجيه SPA) —
// أما /api فترجع JSON 404 لأن /api مُعالَج أعلاه.
const DIST_DIR = path.join(__dirname, "../dist");
if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR, {
    index: "index.html",
    maxAge: "1h",
    setHeaders: (res, p) => {
      // الأصول المبنية بالهاش ⇒ تخزين طويل وآمن
      if (p.includes(`${path.sep}assets${path.sep}`)) {
        res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      } else {
        res.setHeader("Cache-Control", "no-cache");
      }
    },
  }));
  app.get("*", (req, res, next) => {
    if (req.path.startsWith("/api") || req.path.startsWith("/files") || req.path.startsWith("/u/")) return next();
    res.sendFile(path.join(DIST_DIR, "index.html"));
  });
}

// ──404 + معالج أخطاء موحّد (JSON دائماً تحت /api) ──
app.use("/api", (req, res) =>
  res.status(404).json({ error: `المسار غير موجود: ${req.method} ${clean(req.path, 120)}` })
);
app.use((err, req, res, _next) => {
  //كان يردّ err.message دائماً ⇒ تسريب مسارات داخلية وأخطاء yt-dlp/ffmpeg.
  // في الإنتاج: رسالة عامة. التفاصيل تبقى في السجل للمطوّر.
  const status = err?.status && err.status < 500 ? err.status : 500;
  if (status >= 500) console.error("[unhandled]", err?.stack || err?.message || err);
  if (res.headersSent) return res.destroy();
  const msg = status >= 500 ? "خطأ داخلي في السيرفر"
    : status === 413 ? "حجم الطلب يتجاوز الحد المسموح"
      : "طلب غير صالح";
  res.status(status).json({ error: msg });
});

try {
  await initDb();
  await restoreSchedules().catch((e) => console.error("[scheduler] فشل الاستعادة:", e.message));
  ensureUploadDir(); // مجلد الرفع (يخضع لمدة UPLOAD_TTL_HOURS)
} catch (e) {
  // شبكة الأمان أعلاه تبتلع الرفض، فكانت العملية تنتهي بكود 0 «نجاح»
  // ولا يعرف Docker/systemd أن الإقلاع فشل.
  console.error("[boot]", e?.message || e);
  process.exit(1);
}
startRetention(); // حذف الملفات والصفوف المنتهية حسب جدول الاستبقاء
if (!IS_HOME) securityReport(); // لوحة إدارة وأسرار نشر لا وجود لها على الجهاز المنزلي
// 127.0.0.1 افتراضياً: مع nginx على نفس الجهاز لا داعي لفتح المنفذ للعالم.
//    فتحه على 0.0.0.0 يتجاوز TLS وحدود الطلبات وإعدادات الـproxy كلها، فأي اتصال
//    مباشر يتخطّى nginx. ضع HOST=0.0.0.0 فقط داخل Docker/WSL الذي لا يشارك
//    شبكة المضيف مع الـproxy.
const HOST = process.env.HOST || "127.0.0.1";
const server = app.listen(PORT, HOST, () =>
  console.log(`Vutlo API on http://${HOST}:${PORT} (db: ${db.mode()})`));
server.on("error", (e) => {
  console.error(e.code === "EADDRINUSE"
    ? `[boot] المنفذ ${PORT} مستخدم — أوقف العملية الأخرى أو غيّر PORT`
    : `[boot] ${e.message}`);
  process.exit(1);
});

/** إغلاق منظّم: كل نشر جديد كان يترك yt-dlp/ffmpeg يتيمين ويقطع الردود الجارية. */
let closing = false;
async function shutdown(signal) {
  if (closing) return;
  closing = true;
  console.log(`[shutdown] ${signal}`);
  setTimeout(() => process.exit(0), 8000).unref();
  stopSchedules();
  stopAllJobs();
  server.closeIdleConnections?.();
  await new Promise((resolve) => server.close(resolve));
  await closeDb();
  process.exit(0);
}
for (const signal of ["SIGTERM", "SIGINT"]) process.on(signal, () => shutdown(signal));
// الخادم المنزلي ابن لـscripts/home-helper.mjs: لا يبقى يعمل وحده بعد إغلاقه
if (IS_HOME && process.send) process.on("disconnect", () => shutdown("disconnect"));
