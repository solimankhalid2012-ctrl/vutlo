// ─────────────────────────────────────────────
// ytdlpService — محرك التحميل الحقيقي (yt-dlp)
// - بناء أوامر حقيقية: جودة/صيغة/كلمة سر/قص/ترجمة/خيوط/استئناف
// - تتبع تقدم حي عبر --newline + تحليل أسطر [download] %
// - قوائم التشغيل عبر --flat-playlist -J
// - أخطاء مفهومة بالعربية (stderr يُقرأ ويُترجم) بدل "انتهى بالكود 1"
// يتطلب على السيرفر: yt-dlp + ffmpeg في PATH (أو YTDLP_BIN في .env)
// ─────────────────────────────────────────────
import { execFile, spawn, spawnSync } from "child_process";
import { promisify } from "util";
import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";
import { videoToGif, FFMPEG, clampGifArgs } from "./ffmpegService.js";
import { DOWNLOAD_DIR } from "./paths.js";
import { findJobMedia, isJunkMedia, removeJobFiles } from "./jobFiles.js";
import { IS_HOME } from "./homeLink.js";
import { assertSafeHttpUrl } from "../config/ssrfGuard.js";
import { getSsrfProxyUrl } from "../config/ssrfProxy.js";

const exec = promisify(execFile);
const YTDLP = process.env.YTDLP_BIN || "yt-dlp";
// لا نمرّر --cookies-from-browser: يقرأ جلسات متصفح صاحب الجهاز كاملة،
// بينما المطلوب ملف كوكيز واحد يختاره المشغّل صراحةً.
// اختياري: كوكيز يوتيوب تتجاوز حظر الـIP.
// المدخلان متاحان (اختر واحداً):
//   YTDLP_COOKIES      = مسار ملف cookies.txt داخل الصورة (يَنْشُر حسابك في
//                        المستودع العام إن وُضع فيه — غير محبّذ!)
//   YTDLP_COOKIES_B64  = محتوى cookies.txt معرفاً base64 — الآمن: يُفك إلى
//                        ملف في /tmp عند الإقلاع، فلا تُنشر بيانات جلستك أبداً.
const COOKIES = (() => {
  const raw = (process.env.YTDLP_COOKIES_B64 || "").replace(/\s+/g, "");
  if (raw) {
    try {
      const f = path.join(os.tmpdir(), `vutlo-cookies-${process.pid}.txt`);
      // كوكيز حساسة: لا يقرأها إلا مالك العملية، وتُمسح عند خروجها.
      fs.writeFileSync(f, Buffer.from(raw, "base64").toString("utf8"), { encoding: "utf8", mode: 0o600 });
      try { fs.chmodSync(f, 0o600); } catch { /* أنظمة لا تدعم chmod */ }
      process.once("exit", () => { try { fs.unlinkSync(f); } catch { /* الملف مُحذوف أصلاً */ } });
      return f;
    } catch {
      console.error("[yt-dlp] تعذّر فك YTDLP_COOKIES_B64 — تابع بلا كوكيز");
      return "";
    }
  }
  return process.env.YTDLP_COOKIES || "";
})();
// محرّك JavaScript الذي يستخدمه yt-dlp لفك تشفير التواقيع (n-sig).
// بدونه يفشل يوتيوب برسالة "The page needs to be reloaded".
// Node مثبّت عادةً؛ يمكن تغييره أو تعطيله عبر YTDLP_JS_RUNTIME=none
const JS_RUNTIME = (process.env.YTDLP_JS_RUNTIME || "node").trim();
const jsRuntimeArgs = () =>
  !JS_RUNTIME || JS_RUNTIME.toLowerCase() === "none" ? [] : ["--js-runtimes", JS_RUNTIME];

//كل طلبات yt-dlp تمرّ بالوكيل المحلي المُتحقِّق (ssrfProxy) حتى بعد 302
//وبعد أي حلّ DNS جديد. وكيل المشغّل YTDLP_PROXY إن وُجد يعمل كمرحلة عليا
//داخل هذا الوكيل، فتبقى ميزة تجاوز حظر مراكز البيانات دون فتح ثغرة SSRF.
const SSRF_PROXY_URL = await getSsrfProxyUrl();
const proxyArgs = () => ["--proxy", SSRF_PROXY_URL];

//aria2c: سكربت تنزيل خارجي يجزّئ الملف إلى اتصالات متوازية (-x / -s 16).
// متوفّر محلياً في bin/aria2c (يُشحن مع المشروع) أو في PATH. يضاعف سرعة
// التحميلات التي ترسلها المنصات كملفٍ واحد — الحالة التي لا يساعدها
// --concurrent-fragments (خاصّ بمقاطع HLS/DASH المجزّأة فقط).
let _aria2c;
export function aria2cCommand() {
  if (_aria2c !== undefined) return _aria2c;
  const local = path.join(process.cwd(), "bin", "aria2c", process.platform === "win32" ? "aria2c.exe" : "aria2c");
  const ok = (cmd) => {
    try { return spawnSync(cmd, ["--version"], { windowsHide: true, stdio: "ignore" }).status === 0; }
    catch { return false; }
  };
  _aria2c = ok(local) ? local : (ok("aria2c") ? "aria2c" : "");
  return _aria2c;
}
/** وسائط aria2c: تجزئة الملف إلى n اتصالاً (مع حد أدنى للجزء كي لا يفشل على الملفات الصغيرة).
 *  نمرّر المسار الفعلي لا الاسم: النسخة المرفقة في bin/ ليست في PATH، فكان
 *  yt-dlp يتجاهلها بصمت ويعود إلى اتصال واحد. */
const aria2Args = (cmd, n) => ["--downloader", cmd, "--downloader-args", `aria2c:-x ${n} -s ${n} --min-split-size=1M`];

// عملاء يوتيوب تُجرَّب بالترتيب عند فشل يوتيوب (bot check / 429 / 403).
// الأول هو الافتراضي (بلا تحديد). الأسماء من INNERTUBE_CLIENTS في yt-dlp:
// اسم غير معروف (android_embedded سابقاً) يُتجاهل بصمت فتضيع محاولة كاملة.
const YT_FALLBACKS = [
  [],
  ["--extractor-args", "youtube:player_client=web_embedded"],
  ["--extractor-args", "youtube:player_client=tv"],
  ["--extractor-args", "youtube:player_client=web_safari"],
];

/** عملاء يوتيوب لا معنى لهم مع بقية المواقع: إعادة محاولة واحدة عادية تكفي. */
const PLAIN_RETRIES = [[], []];

export function isYouTubeUrl(url) {
  try {
    return /(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com)$/i.test(new URL(url).hostname);
  } catch {
    return false;
  }
}

const clientsFor = (url) => (isYouTubeUrl(url) ? YT_FALLBACKS : PLAIN_RETRIES);

/** لغات الترجمة المدمجة: لغات الموقع + المسار الأصلي. "all" كان يطلب مئات
 *  الترجمات الآلية من يوتيوب فيردّ 429 ويفشل التحميل كله. */
const SUB_LANGS = (process.env.YTDLP_SUB_LANGS || "ar,en,he,iw,fr,es,de,tr,fa,ur,id,.*-orig,-live_chat").trim();

/** هل هذا خطأ حظر من يوتيوب (يستحق إعادة المحاولة بعميل آخر)؟ */
export function isUpstreamBlock(raw) {
  // ملاحظة: لا نضع "unavailable" هنا عن قصد — فيديو محذوف/خاص خطأ دائم،
  // وإعادة المحاولة عليه تضيّع ~45 ثانية قبل إعطاء نفس النتيجة النهائية.
  return /429|Too Many Requests|HTTP Error 403|Forbidden|not a bot|Sign in to confirm|nsig|PO Token|The page needs to be reloaded|Unable to extract (player|initial data|video)|Failed to extract (any )?player/i.test(String(raw || ""));
}

// (إنشاء مجلد التنزيل يتم في services/paths.js — مصدر واحد للجميع)

// مخزن المهام في الذاكرة (الإنتاج: Redis/BullMQ + PostgreSQL)
const jobs = new Map();
const JOB_TTL = 1000 * 60 * 60; // ساعة بعد الانتهاء — ثم تُنظَّف
const JOB_MAX_RUNTIME = 1000 * 60 * 60; // سقف زمن المحاولة الواحدة
const MAX_JOBS = 200;
/** حاوية صغيرة (خطة مجانية 512MB وعُشر معالج)؟ التوازي الزائد فيها يُبطئ الكل
 *  حتى تنتهي مهلهم جميعاً بدل أن ينجزوا بالتتابع. */
const containerMemory = Number(process.constrainedMemory?.()) || 0;
const SMALL_HOST = containerMemory > 0 && containerMemory < 1024 ** 3;
/** أقصى عدد تحميلات yt-dlp متزامنة */
const MAX_CONCURRENT = Math.max(1, Number(process.env.MAX_CONCURRENT) || (SMALL_HOST ? 2 : 4));

// الجودة ← أقصى ارتفاع
const HEIGHT = {
  "144p": 144, "240p": 240, "360p": 360, "480p": 480,
  "720p": 720, "1080p": 1080, "1440p": 1440,
  "2160p (4K)": 2160, "2160p": 2160, "4K": 2160,
  "4320p (8K)": 4320, "4320p": 4320, "8K": 4320,
};

/** ارتفاع الجودة بالأرقام */
export function qualityHeight(quality) {
  return HEIGHT[quality] ?? 1080;
}

/**
 * اختيار الصيغة: محدد يقبل أي مصدر + ترتيب تفضيل (-S) بدل شروط إقصاء.
 *
 * الشروط القديمة [height<=H][vcodec^=avc1] كانت تعطي نتائج خاطئة بصمت:
 *  • موقع بلا مسار m4a منفصل (تيك توك، X…) ⇒ ملف صوت فقط بدل الفيديو.
 *  • طلب 1440p/4K بصيغة MP4 من يوتيوب ⇒ 1080p، لأن H.264 هناك لا يتجاوزها.
 *  • فيديو عمودي 1080×1920 ⇒ نسخة 608×1080، لأن الارتفاع هو البعد الأكبر.
 * res في -S تقيس البعد الأصغر، وتأخذ الأقرب إن لم توجد الجودة المطلوبة.
 */
const VIDEO_SELECTOR = "bv*+ba/b/bv*/ba"; // مع صوت، ثم مدمج، ثم صامت، ثم صوت فقط

export function formatSort(format, height) {
  if (format === "webm") return `res:${height},vcodec:vp9,acodec:opus`;
  if (format !== "mp4") return `res:${height}`;
  // حتى 1080p يتقدّم H.264: يعمل على كل جهاز، بخلاف AV1/HEVC على كثير من
  // حواسيب Windows. فوقها لا يوجد H.264 غالباً، فالجودة المطلوبة هي الأولى.
  return height <= 1080
    ? `vcodec:h264,res:${height},acodec:aac,ext:mp4:m4a`
    : `res:${height},vcodec:h264,acodec:aac,ext:mp4:m4a`;
}

/** الوسائط نفسها بلا تفضيل H.264 (نسخة أخرى من الفيديو)، أو null إن جُرّبت. */
export function otherCodecArgs(args) {
  const i = args.indexOf("-S");
  const keys = i === -1 ? [] : args[i + 1].split(",");
  if (!keys.includes("vcodec:h264")) return null;
  const next = [...args];
  next[i + 1] = keys.filter((key) => key !== "vcodec:h264").join(",");
  return next;
}

/**
 * يستخرج نسبة التقدّم من سطر yt-dlp ويمنع التراجع.
 * يلتقط أيضاً الحجم/السرعة/المتبقّي (progressInfo) ليُعرض حيّاً للمستخدم —
 * فعندما لا يتحرك الشريط يرى أن البيانات تنساب فعلاً (أو يتوقف الحارس).
 *
 * تنزيل الفيديو والصوت يتم كتدفّقين منفصلين، وكلٌّ يطبع نسبته من 0% ⇒ بلا
 * حارس الرتابة تقفز النسبة إلى الخلف (81% ثم 61%) وتبدو للمستخدم معطوبة.
 * يبقى السقف 99% لأن 100% تُضبط في finishJob بعد اكتمال الدمج فعلياً.
 */
const YTDLP_LINE = /\[download\]\s*(\d+(?:\.\d+)?)%(?: of\s+(?:~\s*)?([\d.]+\s*\S+))?(?: at\s+([\d.]+\s*\S+))?(?:\s+ETA\s+(\d{1,2}(?::\d{2}){1,2}))?/;
// aria2c يطبع صيغته الخاصة: [#f01da2 4.0MiB/12MiB(33%) CN:8 DL:4.5MiB ETA:1s]
// بلا قراءتها كان الشريط يبقى عند 0% طوال التحميل ثم يقفز إلى 99%.
const ARIA2_LINE = /\[#\w+\s+[\d.]+\w*B\/([\d.]+\w*B)\((\d+)%\)(?:[^\]]*?\sDL:([\d.]+\w*B))?(?:[^\]]*?\sETA:(\w+))?/;

export function parseProgress(job, line) {
  const text = String(line);
  let pct, size, speed, eta;
  const y = YTDLP_LINE.exec(text);
  if (y) [, pct, size, speed, eta] = y;
  else {
    const a = ARIA2_LINE.exec(text);
    if (!a) return false;
    [, size, pct, speed, eta] = a;
    if (speed) speed += "/s";
  }
  const p = Math.min(99, parseFloat(pct));
  if (p > job.progress) job.progress = p;
  job.progressInfo = job.progressInfo || {};
  if (size) job.progressInfo.size = size;
  if (speed) job.progressInfo.speed = speed;
  if (eta) job.progressInfo.eta = eta;
  if (p > job.progressInfo.pct || job.progressInfo.pct === undefined) job.progressInfo.pct = p;
  return true;
}

/**
 * توحيد صيغة وقت القص إلى ثوانٍ.
 * يقبل: "12" أو 12 أو "1:05" أو "01:02:03" ← يُرجع دائماً ثوانٍ.
 * يرجع null عند صيغة غير صالحة (فيُرفض بـ 400 بدل تمريرها لـ yt-dlp).
 */
export function toSeconds(value) {
  if (value === "" || value === null || value === undefined) return "";
  const s = String(value).trim();
  if (s === "") return "";
  if (/^\d+$/.test(s)) return String(parseInt(s, 10));
  const m = /^(\d{1,3}):([0-5]?\d)(?::([0-5]?\d))?$/.exec(s);
  if (!m) return null;
  const [_, a, b, c] = m;
  // صيغة hh:mm:ss أو mm:ss
  const total = c !== undefined
    ? parseInt(a, 10) * 3600 + parseInt(b, 10) * 60 + parseInt(c, 10)
    : parseInt(a, 10) * 60 + parseInt(b, 10);
  return String(total);
}

/**
 * روابط http/https فقط + حارس SSRF (انظر config/ssrfGuard.js):
 * - يمنع loopback/الشبكة الداخلية/الميتاداتا مهما كان شكل التهريب.
 * - fail-closed: الرابط الذي لا يمكن التحقق منه يُرفض.
 * الواجهة غير متزامنة لأن التحقق يتطلب حلّ DNS.
 */
export async function assertUrl(url) {
  const u = String(url || "").trim();
  if (!u) throw httpError(400, "رابط مفقود");
  try {
    return await assertSafeHttpUrl(u);
  } catch (e) {
    throw httpError(400, e?.expose ? e.message : "رابط غير مسموح");
  }
}

function httpError(status, message) {
  const e = new Error(message);
  e.status = status;
  // كل رسائل httpError مكتوبة بيدنا ومترجَمة ⇒ آمنة للعرض.
  // ما ليس منها (أخطاء exec/Prisma) يبقى في السجل (expose غير مضبوط).
  e.expose = true;
  return e;
}

/** ترجمة أخطاء yt-dlp الشائعة إلى رسائل مفهومة + سبب الحل */
export function explainFailure(raw, code) {
  const t = String(raw || "");
  const pick = (re, msg) => (re.test(t) ? msg : null);
  return (
    pick(/Sign in to confirm you'?re not a bot|confirm your age/i,
      "يوتيوب طلب تحقق (Bot Check) — جرّب لاحقاً أو رابطاً من موقع آخر") ||
    pick(/429|Too Many Requests/i,
      "الموقع حدّ من طلبات الخادم مؤقتاً (429) — انتظر 10-30 دقيقة ثم أعد المحاولة") ||
    pick(/Video unavailable|This video is private|Private video/i,
      "الفيديو غير متاح أو خاص") ||
    pick(/members-only|Join this channel/i, "الفيديو للأعضاء فقط — يحتاج اشتراك القناة") ||
    pick(/age.?restricted|inappropriate for some users/i, "الفيديو مقيّد بالعمر — يحتاج كلمة سر أو حساب") ||
    pick(/Requested format is not available/i, "الجودة/الصيغة المطلوبة غير متاحة لهذا الفيديو — جرّب جودة أقل") ||
    pick(/Account authentication is required|only works when logged.in|login required|requires? (?:a )?login|Use --cookies/i,
      "هذا المحتوى يتطلب تسجيل الدخول في الموقع المصدر — جرّب رابطاً عاماً") ||
    pick(/attempting impersonation|impersonate target/i,
      "هذا الموقع يرفض الاتصال من خوادم الاستضافة — جرّب رابطاً من موقع آخر") ||
    pick(/No video could be found/i, "لا يوجد فيديو في هذا الرابط") ||
    pick(/Unsupported URL|No video formats found/i, "الرابط غير مدعوم أو لا يحتوي فيديو قابل للتحميل") ||
    pick(/is not a valid URL|Unable to parse URL/i, "الرابط غير صالح") ||
    pick(/ffmpeg (is )?not (installed|found)|ffmpeg.*not found/i,
      "FFmpeg غير مثبّت على السيرفر — ضروري للدمج وتحويل MP3/GIF") ||
    pick(/The page needs to be reloaded|unable to extract yt initial data/i,
      "فشل فك تشفير يوتيوب (يلزم محرّك JS) — تأكد من ضبط YTDLP_JS_RUNTIME=node في .env") ||
    pick(/Unable to extract (player|initial data|video)/i,
      "تعذّر استخراج بيانات الفيديو من الموقع — جرّب لاحقاً") ||
    pick(/HTTP Error 403|Forbidden/i,
      "رفض الموقع الطلب (403) — قد يكون المحتوى محمياً أو مقيّداً؛ جرّب رابطاً آخر") ||
    pick(/HTTP Error 404|Not Found/i, "الصفحة غير موجودة (404) — تحقق من الرابط") ||
    pick(/DNS|name or service not known|getaddrinfo/i, "تعذّر الوصول للموقع — تحقق من الإنترنت على السيرفر") ||
    pick(/No space left on device/i, "لا توجد مساحة كافية على قرص السيرفر") ||
    pick(/readable files|Could not find.*js runtime/i, "يلزم JS runtime (Deno) لاستخراج يوتيوب بثبات") ||
    (code === 1 ? "فشل التحميل — " + lastMeaningfulLine(t) : "") ||
    (Number.isInteger(code) && code !== 0 ? `انتهى yt-dlp بالكود ${code}` : "فشل التحميل")
  );
}

function lastMeaningfulLine(text) {
  const lines = String(text).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const err = lines.filter((l) => /^error|^ERROR|^\[error/i.test(l)).pop();
  // stderr قد يحوي مسارات الخادم أو روابط داخلية: نُطهّره قبل عرضه للمستخدم.
  return (err || lines.pop() || "سبب غير معروف")
    .replace(/https?:\/\/\S+/gi, "[رابط]")
    .replace(/(?:[A-Za-z]:\\|\/)[^\s'"]+/g, "[مسار]")
    .slice(0, 160);
}

/** حالة المحرك بلا انتظار: آخر نتيجة معروفة، والتحديث يجري في الخلفية. */
export function ytdlpHealth() {
  ytdlpStatus().catch(() => { /* الحالة نفسها تحمل السبب */ });
  return statusCache.value || { ok: null, version: null, reason: "قيد التحقق" };
}

/** هل الأداة متاحة ونشطة؟ (لعرض حالة واضحة بدل الأخطاء الغامضة) */
let statusCache = { at: 0, value: null };
const STATUS_TTL = 5 * 60_000;
const STATUS_FAIL_TTL = 20_000; // فشل عابر (خادم مشغول) لا يُعلَن خمس دقائق
export async function ytdlpStatus(force = false) {
  // فحص الصحة يتكرر كل ثوانٍ؛ لا داعي لتشغيل yt-dlp في كل مرة.
  const ttl = statusCache.value?.ok ? STATUS_TTL : STATUS_FAIL_TTL;
  if (!force && statusCache.value && Date.now() - statusCache.at < ttl) return statusCache.value;
  if (statusCheck) return statusCheck;
  statusCheck = checkYtdlp().finally(() => { statusCheck = null; });
  return statusCheck;
}

let statusCheck = null;
async function checkYtdlp() {
  let value;
  try {
    const { stdout } = await exec(YTDLP, ["--version"], { timeout: 45_000 });
    // لا نكشف مسار التنفيذ الداخلي؛ الإصدار وحده كافٍ للتشخيص.
    value = { ok: true, version: String(stdout).trim() };
  } catch (e) {
    value = { ok: false, version: null, reason: e.code === "ENOENT" ? "غير مثبّت/غير موجود في PATH" : "تعذّر التحقق من الإصدار" };
  }
  statusCache = { at: Date.now(), value };
  return value;
}

/** كلمة سر الرابط المحمي: نص قصير بلا محارف تحكم. محرف NUL كان يُفشل
 *  spawn بعد حجز خانة تزامن ⇒ أربعة طلبات كهذه توقف طابور التحميل كله. */
function normalizePassword(value) {
  if (value === null || value === undefined || value === "") return "";
  const text = typeof value === "number" ? String(value) : value;
  // eslint-disable-next-line no-control-regex
  if (typeof text !== "string" || text.length > 256 || /[\x00-\x1F\x7F]/.test(text))
    throw httpError(400, "كلمة سر الرابط غير صالحة");
  return text;
}

/**
 * بناء وسائط yt-dlp الحقيقية من خيارات المستخدم
 * @returns {string[]} مصفوفة الوسائط (بدون الرابط)
 */
export function buildYtdlpArgs(jobId, {
  quality = "1080p", format = "mp4",
  password = "", trimStart = "", trimEnd = "",
  subs = false, threads = 16,
} = {}) {
  const h = HEIGHT[quality] ?? 1080;
  if (!["mp4", "webm", "mkv", "mp3", "gif"].includes(format))
    throw httpError(400, `صيغة غير مدعومة: ${format}`);
  const out = path.join(DOWNLOAD_DIR, `${jobId}.%(ext)s`);
  const n = Math.min(Math.max(Math.trunc(Number(threads)) || 8, 1), 16);
  const videoPassword = normalizePassword(password);
  const aria2 = aria2cCommand();
  const args = [
    "--newline", "--progress", "--no-warnings", "--no-playlist",
    "--concurrent-fragments", String(n),
    ...(aria2 ? aria2Args(aria2, n) : []),
    "--retries", "10", "--fragment-retries", "10",
    "--extractor-retries", "5", "--retry-sleep", "linear=1::5",
    "--socket-timeout", "30",
    "--continue", // استئناف التحميل بعد الانقطاع
    // بلا محرّك JS يفشل يوتيوب برسالة "The page needs to be reloaded"
    ...jsRuntimeArgs(),
    ...proxyArgs(),
    "-o", out,
  ];
  //كوكيز يوتيوب (اختياري) — تساعد على تجاوز حظر الـIP
  if (COOKIES) args.push("--cookies", COOKIES);
  //مرّر مسار ffmpeg صراحةً: الدمج (bv*+ba) و MP3/GIF يعتمدان عليه،
  // وقد لا يكون ffmpeg في PATH عند تشغيل السيرفر كخدمة Windows.
  if (FFMPEG && FFMPEG !== "ffmpeg") args.push("--ffmpeg-location", FFMPEG);

  if (format === "mp3") {
    //استخراج الصوت 320kbps — تحميل الصوت فقط (لا تنزيل الفيديو كاملاً)
    args.push("-f", "ba/b", "-x", "--audio-format", "mp3", "--audio-quality", "320K");
  } else if (format === "gif") {
    // نسخة صغيرة بلا حاجة للصوت، ثم تتحوّل إلى GIF عبر FFmpeg بعد الانتهاء
    args.push("-f", "bv*/b", "-S", `res:${Math.min(h, 480)},vcodec:h264`);
  } else {
    args.push("-f", VIDEO_SELECTOR, "-S", formatSort(format, h));
    // حاوية لا تقبل ترميز المصدر (H.264 داخل webm) كانت تُفشل الدمج ⇒ mkv بديل
    args.push("--merge-output-format", format === "webm" ? "webm/mkv" : format);
  }

  if (videoPassword) args.push("--video-password", videoPassword); // روابط محمية
  if (trimStart !== "" || trimEnd !== "") {
    //قص قبل التحميل: --download-sections "*10-60"
    const s = toSeconds(trimStart);
    const e = toSeconds(trimEnd);
    if (s === null || e === null) throw httpError(400, "أوقات القص يجب أن تكون أرقاماً (بالثواني أو بصيغة mm:ss)");
    if (s !== "" && e !== "" && Number(s) >= Number(e)) throw httpError(400, "بداية القص يجب أن تكون قبل نهايته");
    args.push("--download-sections", `*${s}-${e}`);
  }
  if (subs && format !== "mp3") {
    // دمج الترجمة داخل الفيديو. no-keep-subs يحذف ملفات .vtt بعد دمجها،
    // و--ignore-errors يمنع فشل لغة واحدة (429) من إسقاط التحميل كله.
    args.push(
      "--write-subs", "--write-auto-subs", "--sub-langs", SUB_LANGS, "--embed-subs",
      "--compat-options", "no-keep-subs", "--ignore-errors",
    );
  }
  return args;
}

/**
 * جلب معلومات فيديو — مع كاش 10 دقائق وتبديل عميل يوتيوب عند فشل yt-dlp
 * الكاش يخفّض الضغط على يوتيوب ويمنع أخطاء 429 الناتجة عن تكرار الطلبات
 */
const infoCache = new Map();
const INFO_TTL = 10 * 60_000;
const INFO_CACHE_MAX = 200;

/** نمط حاجز "إثبات إنسان" على يوتيوب (شائع جداً من عناوين مراكز البيانات). */
/** زمن كامل للتحليل بما فيه الانتظار — أقل من مهلة Vercel (120 ثانية) ليصل ردّنا نحن. */
const LOOKUP_BUDGET_MS = 100_000;
const LOOKUP_ATTEMPT_MS = 60_000;
const MAX_LOOKUPS = Math.max(1, Number(process.env.MAX_INFO_CONCURRENT) || 2);
const MAX_LOOKUPS_WAITING = 40;
const BUSY_MESSAGE = "الخادم مشغول الآن — أعد المحاولة بعد لحظات";
let lookups = 0;
const lookupQueue = [];

/**
 * تشغيل yt-dlp للتحليل بالدور. بلا طابور كانت ثمانية تحليلات متزامنة تتقاسم
 * معالجاً واحداً صغيراً، فتتجاوز كلها المهلة وتفشل معاً رغم أن كل واحد منها
 * يحتاج 5 ثوانٍ فقط.
 */
async function lookup(args, { deadline, maxBuffer }) {
  if (lookups >= MAX_LOOKUPS) {
    if (lookupQueue.length >= MAX_LOOKUPS_WAITING) throw httpError(503, BUSY_MESSAGE);
    await new Promise((resolve, reject) => {
      const entry = { resolve };
      entry.timer = setTimeout(() => {
        lookupQueue.splice(lookupQueue.indexOf(entry), 1);
        reject(httpError(503, BUSY_MESSAGE));
      }, Math.max(0, deadline - Date.now() - 5000));
      lookupQueue.push(entry);
    });
  } else lookups += 1;
  try {
    const timeout = Math.max(5000, Math.min(LOOKUP_ATTEMPT_MS, deadline - Date.now()));
    return (await exec(YTDLP, args, { timeout, maxBuffer, windowsHide: true })).stdout;
  } catch (e) {
    if (e?.killed && e.code !== "ERR_CHILD_PROCESS_STDIO_MAXBUFFER")
      throw httpError(504, "تأخر الموقع المصدر في الرد — أعد المحاولة بعد لحظات");
    throw e;
  } finally {
    const next = lookupQueue.shift();
    if (next) { clearTimeout(next.timer); next.resolve(); } // الخانة تنتقل إليه مباشرة
    else lookups -= 1;
  }
}

const WALL_RE = /Sign in to confirm|not a bot|Failed to extract (any )?player/i;
const WALL_MESSAGE = "يوتيوب يحجب عنوان خادمنا حالياً (فحص «لست روبوت») — جرّب لاحقاً أو رابطاً من موقع آخر؛ بقية المواقع تعمل.";
/** تلميح للمشغّل في السجل فقط: الزائر لا يستطيع ضبط بيئة الخادم. */
const wallHint = () => console.warn(
  COOKIES
    ? "[yt-dlp] يوتيوب رفض الكوكيز الحالية — أعد تصدير ملف كوكيز جديد"
    : "[yt-dlp] حاجز يوتيوب — اضبط YTDLP_COOKIES_B64 (أو YTDLP_PROXY) لتجاوزه",
);

/** تحليلات جارية: ضغطتان على نفس الرابط تتشاركان عملية واحدة. */
const pendingInfo = new Map();

export async function getVideoInfo(url) {
  const safe = await assertUrl(url);
  const hit = infoCache.get(safe);
  if (hit && Date.now() - hit.at < INFO_TTL) return hit.data;
  if (!pendingInfo.has(safe)) pendingInfo.set(safe, readInfo(safe).finally(() => pendingInfo.delete(safe)));
  return pendingInfo.get(safe);
}

async function readInfo(safe) {
  const deadline = Date.now() + LOOKUP_BUDGET_MS;
  let lastErr = null;
  let wallFlagged = false;
  let attempt = 0;
  for (const extra of clientsFor(safe)) {
    //عند حاجز IP مُسجَّل (not a bot): فشلت المحاولتان الأوليان وسيفشل
    // الباقي بالمثل — لا نحرق 5× 20ث+ (كان التحليل يعلق ~2 دقيقة). نوقف فوراً
    // ونُعطي رسالة واضحة. أما الأعطال المؤقتة العادية فنُكمل الشلال كاملاً.
    if (attempt >= 2 && wallFlagged) break;
    if (attempt > 0 && deadline - Date.now() < 15_000) break; // لا وقت لمحاولة كاملة
    attempt++;
    try {
      const args = ["--dump-json", "--no-playlist", "--no-warnings", "--socket-timeout", "10", ...jsRuntimeArgs(), ...proxyArgs(), ...(COOKIES ? ["--cookies", COOKIES] : []), ...extra, safe];
      const stdout = await lookup(args, { deadline, maxBuffer: 32 * 1024 * 1024 });
      const data = JSON.parse(stdout.split("\n").filter(Boolean)[0]);
      const info = {
        id: data.id, title: data.title || "Untitled",
        uploader: data.uploader || data.channel || "",
        duration: formatDuration(data.duration), durationSec: data.duration || 0,
        thumbnail: data.thumbnail || "", extractor: data.extractor || "",
        formats: (data.formats || []).slice(-12).map((f) => ({ id: f.format_id, ext: f.ext, height: f.height, filesize: f.filesize })),
        isPlaylist: false,
      };
      if (infoCache.size >= INFO_CACHE_MAX) infoCache.delete(infoCache.keys().next().value);
      infoCache.set(safe, { at: Date.now(), data: info });
      return info;
    } catch (e) {
      if (e.expose) throw e; // مشغول أو تأخر المصدر: رسالته جاهزة، والإعادة تزيد الحمل
      lastErr = e;
      // لا نُعيد المحاولة إلا لأخطاء يوتيوب المؤقتة
      if (!isUpstreamBlock(e.stderr)) break;
      if (WALL_RE.test(e.stderr || "")) wallFlagged = true;
    }
  }
  const stderr = lastErr?.stderr || "";
  let message;
  if (lastErr?.code === "ENOENT") {
    message = "محرك التحميل غير مثبّت على الخادم";
  } else if (wallFlagged) {
    wallHint();
    message = WALL_MESSAGE;
  } else {
    message = explainFailure(stderr, lastErr?.code);
  }
  console.error("[yt-dlp info] failed:", message);
  throw httpError(422, message);
}

/** سقف عناصر القائمة: قناة بآلاف الفيديوهات كانت تتجاوز ذاكرة الرد فيفشل الطلب كله. */
const MAX_PLAYLIST = Math.max(1, Number(process.env.PLAYLIST_MAX_ITEMS) || 500);

/** معلومات قائمة تشغيل/قناة (سريع عبر flat-playlist) */
export async function getPlaylist(url) {
  const safe = await assertUrl(url);
  try {
    const stdout = await lookup(
      ["--flat-playlist", "-J", "--no-warnings", "--playlist-end", String(MAX_PLAYLIST + 1), ...jsRuntimeArgs(), ...proxyArgs(), ...(COOKIES ? ["--cookies", COOKIES] : []), safe],
      { deadline: Date.now() + LOOKUP_BUDGET_MS, maxBuffer: 32 * 1024 * 1024 }
    );
    const data = JSON.parse(stdout);
    const found = (data.entries || []).filter(Boolean);
    const entries = found.slice(0, MAX_PLAYLIST).map((e) => ({
      id: e.id, title: e.title || e.id,
      url: e.url || e.webpage_url || (e.id ? `https://www.youtube.com/watch?v=${e.id}` : ""),
      duration: e.duration || 0,
    }));
    if (!entries.length) throw httpError(422, "لم يُعثر على فيديوهات في هذا الرابط");
    return { title: data.title || "Playlist", count: entries.length, truncated: found.length > MAX_PLAYLIST, entries };
  } catch (e) {
    if (e.status) throw e;
    const message = e.code === "ENOENT"
      ? "محرك التحميل غير مثبّت على الخادم"
      : explainFailure(e.stderr || "", e.code);
    console.error("[yt-dlp playlist] failed:", message);
    throw httpError(422, message);
  }
}

/** بدء مهمة تحميل حقيقية (تعمل في الخلفية، تُراقب عبر GET /api/job/:id) */
export async function queueDownload(url, opts = {}) {
  const safe = await assertUrl(url);
  if (activeCount >= MAX_CONCURRENT && waiting.length >= MAX_WAITING)
    throw httpError(503, "الطابور ممتلئ — جرّب بعد قليل");
  // المعرّف هو السرّ الوحيد لرابط /files العام ⇒ عشوائية تعمية لا Math.random.
  // علامة h: مهمة على الخادم المنزلي، فيعرف الموقع أين يسأل عنها (homeLink.js)
  const jobId = `job_${IS_HOME ? "h" : ""}${Date.now().toString(36)}_${crypto.randomBytes(9).toString("hex")}`;
  const args = buildYtdlpArgs(jobId, opts);
  const job = {
    jobId, url: safe, status: "queued", stage: "queued", progress: 0,
    quality: opts.quality || "1080p", format: opts.format || "mp4",
    // خيارات GIF التي اختارها المستخدم — تُستخدم بعد انتهاء التنزيل.
    gif: opts.format === "gif" ? clampGifArgs(opts.gif || {}) : null,
    fileName: null, fileUrl: null, size: 0, error: null, notice: null,
    progressInfo: { pct: 0, size: null, speed: null, eta: null },
    userId: opts.userId || null, createdAt: Date.now(),
  };
  jobs.set(jobId, job);
  pruneJobs();
  runJob(job, args); // fire-and-forget
  return {
    jobId, status: job.status, quality: job.quality, format: job.format,
    message: job.format === "mp3"
      ? "سيُستخرج الصوت بجودة 320kbps عبر FFmpeg"
      : job.format === "gif"
        ? "سيُحمّل مقطع قصير ثم يتحول إلى GIF"
        : "سيُحمّل الفيديو بجودة المصدر المتاحة دون تعديل علامته المائية",
  };
}

/**
 * طابور تنفيذ بحدّ تزامن حقيقي.
 * MAX_CONCURRENT كان معرّفاً في .env لكنه غير مستخدم إطلاقاً — أي عدد غير
 * محدود من عمليات yt-dlp كان ينطلق دفعةً واحدة (استنزاف CPU/ذاكرة + حظر IP من يوتيوب).
 */
let activeCount = 0;
const waiting = [];
const MAX_WAITING = Number(process.env.YTDLP_MAX_WAITING || 100);

function pumpQueue() {
  while (activeCount < MAX_CONCURRENT && waiting.length) {
    const next = waiting.shift();
    activeCount++;
    _slots.add(next.job.jobId);
    runAttempt(next.job, next.args, 0);
  }
}

export function queueDepth() {
  return { active: activeCount, waiting: waiting.length, max: MAX_CONCURRENT };
}

/**
 * يحرّر خانة التزامن لمهمة انتهت (نجاح/خطأ/إلغاء) ويشغّل التالي في الطابور.
 * _slots تمنع التحرير المزدوج (خطأ ثم close مثلاً) ⇒ لا يبقى العدّاد خاطئاً.
 */
const _slots = new Set();
function releaseSlot(jobId) {
  if (!jobId || !_slots.delete(jobId)) return;
  activeCount = Math.max(0, activeCount - 1);
  pumpQueue();
}

/** الطابور ينتظر: نُبقي المهمة فيه حتى تحرّر خانة */
function enqueue(job, args) {
  // سقف الطابور: بلا حدّ يستطيع زائر واحد ملء الذاكرة بمئات المهام المعلّقة.
  if (waiting.length >= MAX_WAITING) {
    failJob(job, "الطابور ممتلئ — جرّب بعد قليل");
    return;
  }
  job.status = "queued";
  job.stage = "waiting";
  waiting.push({ job, args });
}

function runJob(job, args) {
  if (activeCount >= MAX_CONCURRENT) return enqueue(job, args);
  activeCount++;
  _slots.add(job.jobId);
  runAttempt(job, args, 0);
}

/** التراجع (بالميلي ثانية) قبل كل محاولة */
const BACKOFF = [0, 4_000, 12_000, 30_000];
const EMPTY_PROGRESS = () => ({ pct: 0, size: null, speed: null, eta: null });
const FINISHED = new Set(["done", "error", "cancelled"]);

function stopTimers(job) {
  for (const key of ["stallTimer", "deadline", "retryTimer"]) {
    if (!job[key]) continue;
    clearTimeout(job[key]); // clearTimeout يُلغي setInterval أيضاً في Node
    delete job[key];
  }
}

/** نهاية فاشلة واحدة لكل المسارات: تحرّر الخانة دائماً فلا يتجمّد الطابور. */
function failJob(job, message) {
  stopTimers(job);
  job.status = "error";
  job.stage = "error";
  job.error = message;
  job.notice = null;
  job.finishedAt = Date.now();
  releaseSlot(job.jobId);
}

function markCancelled(job) {
  stopTimers(job);
  job.status = "cancelled";
  job.stage = "cancelled";
  job.error = "أُلغيت المهمة";
  job.notice = null;
  job.finishedAt = Date.now();
}

/** جدولة محاولة تالية مع إعادة ضبط التقدّم. */
function retryLater(job, args, attempt, waitMs, notice) {
  job.stage = "retrying";
  job.progress = 0;
  job.progressInfo = EMPTY_PROGRESS();
  job.error = null;
  job.notice = notice;
  job.retryTimer = setTimeout(() => {
    delete job.retryTimer;
    if (job.status !== "cancelled") runAttempt(job, args, attempt);
  }, waitMs);
}

/**
 * إنهاء العملية وكل أبنائها. yt-dlp يشغّل aria2c وffmpeg كعمليات منفصلة؛
 * قتله وحده كان يتركهما يكملان التنزيل بعد أن يرى المستخدم «أُلغيت المهمة».
 */
function killTree(child, signal = "SIGTERM") {
  if (!child?.pid || child.exitCode !== null || child.signalCode !== null) return;
  const direct = () => { try { child.kill(signal); } catch { /* انتهت أصلاً */ } };
  if (process.platform === "win32") {
    try {
      spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" }).on("error", direct);
    } catch { direct(); }
    return;
  }
  try { process.kill(-child.pid, signal); } catch { direct(); }
}

/** إيقاف كل التحميلات الجارية — عند إغلاق الخادم حتى لا تبقى عمليات يتيمة. */
export function stopAllJobs() {
  waiting.length = 0;
  for (const job of jobs.values()) {
    stopTimers(job);
    if (job.child) killTree(job.child, "SIGKILL");
  }
}

/**
 * محاولة واحدة: تشغيل yt-dlp بعميل يوتيوب محدد.
 * عند فشل بسبب حظر يوتيوب (403/429/bot check) نعيد المحاولة
 * بعميل بديل مع تراجع تصاعدي بدل إظهار الخطأ للمستخدم مباشرة.
 */
function runAttempt(job, args, attempt) {
  job.status = "downloading";
  job.stage = "downloading";
  job.attempt = attempt + 1;
  job.notice = null;
  job.progressInfo = EMPTY_PROGRESS();
  const clients = clientsFor(job.url);
  const site = isYouTubeUrl(job.url) ? "يوتيوب" : "الموقع";
  const stderrTail = [];
  let child;
  try {
    // "--" يمنع تفسير الرابط كخيار إن بدأ بشرطة
    child = spawn(YTDLP, [...args, ...(clients[attempt] || []), "--", job.url], {
      windowsHide: true,
      // مجموعة عمليات مستقلة على Linux/macOS ⇒ killTree يصل إلى الأبناء
      detached: process.platform !== "win32",
    });
  } catch (e) {
    // spawn يرمي فوراً على وسيطة غير صالحة: بلا تحرير الخانة هنا يتجمّد الطابور.
    console.error(`[job ${job.jobId}] spawn:`, e?.message || e);
    failJob(job, "تعذّر تشغيل محرك التحميل — تحقّق من الخيارات المدخلة");
    return;
  }
  job.child = child;
  job.deadline = setTimeout(() => {
    job.timedOut = true;
    killTree(child, "SIGKILL");
  }, JOB_MAX_RUNTIME);
  job.deadline.unref?.();

  /*حارس التجمّد: يوتيوب أحياناً يقطع الاتصال بصمت بلا أي سطر خروج —
     كان التحميل يعلق "جارٍ التحميل" بنسبة 0% حتى ساعة كاملة بلا تفسير.
     إذا مرّ STALL_MS بلا أي إخراج (نحن في مرحلة التنزيل فقط، لا المعالجة
     لأن الدمج/التحويل يعمل بصمت وقد يطول) → نوقفه ونعيد المحاولة بعميل بديل. */
  const STALL_MS = 120000;
  let lastLineAt = Date.now();
  job.stallTimer = setInterval(() => {
    if (job.child !== child || job.status !== "downloading") return;
    if (job.stage !== "downloading") return;
    if (Date.now() - lastLineAt <= STALL_MS) return;
    job.stalled = true;
    console.warn(`[job ${job.jobId}] لا بيانات من الموقع منذ ${STALL_MS / 1000}s — إيقاف ومحاولة عميل بديل`);
    killTree(child, "SIGKILL");
  }, 10000);
  job.stallTimer.unref?.();

  // الدفعة قد تنتهي وسط سطر، وaria2c يفصل تحديثاته بـ\r لا \n ⇒ نحتفظ بالبقية.
  const lineReader = () => {
    let rest = "";
    return (chunk) => {
      const lines = (rest + String(chunk)).split(/[\r\n]+/);
      rest = lines.pop().slice(-4000);
      onLines(rest ? [...lines, rest] : lines);
    };
  };
  const onLines = (lines) => {
    lastLineAt = Date.now();
    for (const line of lines) {
      if (parseProgress(job, line)) continue;
      if (/\[Merger\]|\[ExtractAudio\]|\[Metadata\]|\[Fixups\]|\[EmbedSubtitle\]|\[VideoConvertor\]/.test(line)) {
        job.stage = "processing"; // مرحلة ما بعد التحميل (دمج/صوت/ترجمة)
        continue;
      }
      const text = line.trim();
      if (/^(ERROR|WARNING):/.test(text) && stderrTail.at(-1) !== text) {
        // سطر وصل على دفعتين: النسخة الأطول تستبدل المبتورة
        if (stderrTail.length && text.startsWith(stderrTail.at(-1))) stderrTail.pop();
        stderrTail.push(text);
        if (stderrTail.length > 40) stderrTail.shift();
      }
    }
  };
  child.stdout?.on("data", lineReader());
  child.stderr?.on("data", lineReader());

  child.on("error", (e) => {
    console.error(`[job ${job.jobId}] yt-dlp:`, e?.message || e);
    delete job.child;
    failJob(job, e.code === "ENOENT" ? "محرك التحميل غير مثبّت على الخادم" : "تعذّر تشغيل محرك التحميل");
  });

  child.on("close", (code, signal) => {
    delete job.child;
    stopTimers(job);
    if (job.status === "cancelled") { removeJobFiles(job.jobId); releaseSlot(job.jobId); return; }
    if (job.status === "error") { releaseSlot(job.jobId); return; }
    if (code === 0) {
      const produced = findJobMedia(job.jobId, job.format);
      if (produced && isJunkMedia(produced)) {
        removeJobFiles(job.jobId);
        const other = otherCodecArgs(args);
        console.warn(`[job ${job.jobId}] ملف وهمي من المصدر${other ? " — إعادة المحاولة بترميز آخر" : ""}`);
        if (other) retryLater(job, other, attempt, 300, "أعاد الموقع ملفاً فارغاً — إعادة المحاولة بنسخة أخرى من الفيديو");
        else failJob(job, "أعاد الموقع المصدر ملفاً فارغاً — جرّب جودة أو صيغة أخرى");
        return;
      }
      finishJob(job, stderrTail)
        .catch((e) => {
          console.error(`[job ${job.jobId}] finish:`, e?.message || e);
          failJob(job, "فشل إنهاء الملف");
        })
        .finally(() => releaseSlot(job.jobId));
      return;
    }
    // العلَم يسبق فحص الإشارة: taskkill على Windows يُنهي بلا signal أصلاً.
    if (job.timedOut) {
      delete job.timedOut;
      removeJobFiles(job.jobId);
      failJob(job, "تجاوز التحميل المدة القصوى — جرّب جودة أقل أو مقطعاً أقصر");
      return;
    }
    if (job.stalled) {
      delete job.stalled;
      if (attempt + 1 < clients.length) {
        retryLater(job, args, attempt + 1, 2000,
          `التحميل تجمّد (الموقع توقف عن الإرسال) — إعادة محاولة (${attempt + 2}/${clients.length})`);
        return;
      }
      failJob(job, "توقّف مصدر الفيديو عن إرسال البيانات ولم تنجح المحاولات — جرّب لاحقاً أو رابطاً آخر");
      return;
    }
    if (signal) { failJob(job, "توقّف التحميل قبل اكتماله"); return; }

    //يوتيوب رفض العميل الحالي؟ جرّب عميلاً بديلاً قبل إظهار الخطأ
    const raw = stderrTail.join("\n");

    //حاجز "لست روبوت" (IP مُسجَّل): بعد محاولتين سيفشل الباقي بالمثل —
    // ننهي بسرعة برسالة واضحة بدل دقائق من الانتظار بلا فائدة.
    if (attempt >= 2 && WALL_RE.test(raw)) {
      wallHint();
      failJob(job, WALL_MESSAGE);
      return;
    }

    if (attempt + 1 < clients.length && isUpstreamBlock(raw)) {
      const wait = BACKOFF[Math.min(attempt + 1, BACKOFF.length - 1)];
      console.warn(`[job ${job.jobId}] ${site} رفض المحاولة ${attempt + 1} — إعادة محاولة بعد ${wait / 1000}s`);
      retryLater(job, args, attempt + 1, wait,
        `${site} رفض المحاولة ${attempt + 1} — إعادة محاولة بعد ${Math.round(wait / 1000)} ثانية`);
      return;
    }

    failJob(job, explainFailure(raw, code));
    console.error(`[job ${job.jobId}] failed (${code}):`, job.error);
  });
}

/** إنهاء المهمة: يجد الملف، ويحوّله إلى GIF إن لزم، ويسجّل الحجم */
async function finishJob(job, stderrTail) {
  let file = findJobMedia(job.jobId, job.format);
  if (!file) {
    failJob(job, explainFailure(stderrTail.join("\n"), 0));
    return;
  }
  if (job.format === "gif") {
    job.stage = "processing";
    try {
      //نحوّل المقطع المنزَّل إلى GIF بنفس خيارات المستخدم (start/duration/
      // width/fps/dither/loop/speed) — مُقيَّدة بـ clampGifArgs عند إنشاء المهمة.
      const g = await videoToGif(job.jobId, job.gif || {});
      file = path.join(DOWNLOAD_DIR, g.file);
    } catch (e) {
      if (job.status !== "cancelled")
        failJob(job, "تعذّر تحويل الفيديو إلى GIF: " + (e?.expose ? e.message : "خطأ FFmpeg"));
      return;
    }
    // أُلغيت أثناء التحويل: لا نعيد إحياء مهمة قال المستخدم إنها انتهت.
    if (job.status === "cancelled") {
      try { fs.unlinkSync(file); } catch { /* حُذف */ }
      removeJobFiles(job.jobId);
      return;
    }
  }
  let size = 0;
  try { size = fs.statSync(file).size; } catch {}
  job.status = "done";
  job.stage = "done";
  job.progress = 100;
  job.notice = null;
  job.finishedAt = Date.now();
  job.fileName = path.basename(file);
  job.fileUrl = `/files/${path.basename(file)}`;
  job.size = size;
  // لا نقاط ولا سجل مركزي: السجل والعنوان يبقيان في تبويب المستخدم فقط.
}

/**إلغاء مهمة جارية (أثناء التنزيل أو أثناء انتظار إعادة المحاولة) */
export function cancelJob(id) {
  const j = jobs.get(id);
  if (!j) return false;
  if (FINISHED.has(j.status)) return false;
  // إن كانت في طابور الانتظار ⇒ أخرجها منه (وإلا شغلتها الخانة لاحقاً)
  const qi = waiting.findIndex((w) => w.job.jobId === id);
  if (qi !== -1) {
    waiting.splice(qi, 1);
    markCancelled(j);
    return true;
  }
  markCancelled(j);
  if (j.child) {
    // حدث close يحذف الملفات ويحرّر الخانة بعد موت العملية فعلاً
    // (على Windows تبقى الملفات مقفلة حتى ذلك الحين).
    killTree(j.child, "SIGTERM");
    setTimeout(() => killTree(j.child, "SIGKILL"), 3000).unref?.();
    return true;
  }
  removeJobFiles(j.jobId);
  releaseSlot(j.jobId);
  return true;
}

/** الإصدار العام للمهمة — نقطة واحدة للتسلسل.
 *  نستبعد: child (عملية yt-dlp حيّة)، والمؤقّتات (كائنات Node حيّة،
 *  و JSON.stringify عليها يرمي "Converting circular structure to JSON" فيفشل
 *  /api/job/:id و /api/admin/jobs)، و userId (لا يُعرض للعملاء). */
export function publicJob(j) {
  const { child, retryTimer, stallTimer, deadline, userId, ...pub } = j;
  return pub;
}

/** ينتظر انتهاء مهمة (للبوتات التي لا تستطلع التقدّم بنفسها). null عند المهلة. */
export function waitForJob(id, { timeoutMs = JOB_MAX_RUNTIME, everyMs = 2000 } = {}) {
  const until = Date.now() + timeoutMs;
  return new Promise((resolve) => {
    const check = () => {
      const j = jobs.get(id);
      if (!j || FINISHED.has(j.status)) return resolve(j ? publicJob(j) : null);
      if (Date.now() >= until) return resolve(null);
      setTimeout(check, everyMs).unref?.();
    };
    check();
  });
}

/** حالة مهمة */
export function getJob(id) {
  const j = jobs.get(id);
  return j ? publicJob(j) : null;
}

/**
 * السجل الداخلي (يحتوي userId) — للتحقق من الملكية داخل السيرفر فقط.
 * لا يُرسل للعميل أبداً؛ للرد العام استخدم getJob.
 */
export function getJobRecord(id) {
  return jobs.get(id) || null;
}

/** قائمة كل المهام (للوحة الإدارة) — عبر publicJob حتى لا يتسرّب retryTimer */
export function listJobs() {
  return [...jobs.values()].map(publicJob);
}

/** منع تسريب الذاكرة: حذف المهام المنتهية القديمة.
 *  المهمة الجارية أو المنتظرة لا تُحذف أبداً، والعمر يُحسب من الانتهاء لا البدء
 *  (تحميل طويل كان سجلّه يختفي فور اكتماله). */
function pruneJobs(now = Date.now()) {
  const finished = [...jobs.values()]
    .filter((j) => FINISHED.has(j.status))
    .sort((a, b) => (a.finishedAt || a.createdAt) - (b.finishedAt || b.createdAt));
  let excess = jobs.size - MAX_JOBS;
  for (const j of finished) {
    if (excess <= 0 && now - (j.finishedAt || j.createdAt) <= JOB_TTL) break;
    jobs.delete(j.jobId);
    excess -= 1;
  }
}

export function formatDuration(sec) {
  if (!sec) return "--:--";
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = Math.floor(sec % 60);
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
}
