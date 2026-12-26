// ─────────────────────────────────────────────
// services/uploadStore.js — تخزين الملفات المرفوعة برابط مؤقت (7 أيام)
//
// لماذا هذا الملف؟ الرفع يحتاج ثلاث صفات لا يوفّرها مجلد التحميلات:
//   1) رابط ثابت لمدة UPLOAD_TTL_HOURS (مهمة التحميل تُحذف بعد ساعات)؛
//   2) اسم قرص لا يُشتق من اسم المستخدم إطلاقاً (لا path traversal ولا
//      تنفيذ عبر .htaccess وما شابه)؛
//   3) بيانات وصفية (الاسم الأصلي، الحجم، تقرير المسح) تنجو من إعادة التشغيل.
//
// Location: downloads/uploads/ داخل مجلد التحميلات. منظّف الاستبقاء
// (retention.js) يمرّ على الملفات في المستوى الأعلى فقط وباسم job_*
// ويتخطّى المجلدات ⇒ تنظيف الرفع يتم هنا عبر pruneExpiredUploads().
// ─────────────────────────────────────────────
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { DOWNLOAD_DIR } from "./paths.js";
import { safeName, extsOf, scan, canHost } from "../../shared/fileScan.js";

//مسار مطلق: res.sendFile في Express يرفض المسارات النسبية
// (TypeError: path must be absolute) ⇒ كل رابط مؤقت كان 500 فعلياً.
export const UPLOAD_DIR = path.resolve(DOWNLOAD_DIR, "uploads");

/** سقف واحد للجميع: لا حسابات ⇒ لا فرق بين زائر ومسجَّل.
 *  `user` باقٍ كاسم توافقي للبيئة القديمة لكنه يساوي سقف الضيف. */
const MB = 1048576;
export const UPLOAD_LIMITS = {
  guest: Math.max(1, Number(process.env.UPLOAD_MAX_MB_GUEST || process.env.UPLOAD_MAX_MB_USER) || 50) * MB,
  user: Math.max(1, Number(process.env.UPLOAD_MAX_MB_GUEST || process.env.UPLOAD_MAX_MB_USER) || 50) * MB,
};
/** الحدّ الأقصى الذي يسمح به محلل الجسم */
export const UPLOAD_MAX_BYTES = UPLOAD_LIMITS.guest;

/** معرّف عام قصير: لا يُشتق من اسم الملف ولا من وقت الرفع (تفادي التخمين) */
const newId = () => crypto.randomBytes(9).toString("base64url");

/**معرّف صالح للاستخدام في مسار: alphanumerics فقط بطول محدود */
export function isValidId(id) {
  return /^[A-Za-z0-9_-]{8,24}$/.test(String(id || ""));
}

/** يضمن وجود مجلد الرفع. */
export function ensureUploadDir() {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true, mode: 0o755 });
}

/** الامتداد الذي يُحفظ على القرص: من الاسم المُنقّى، أو من الصيغة المكتشفة */
function diskExt(name, report) {
  const fromName = extsOf(name).pop() || "";
  if (fromName) return `.${fromName}`;
  const detected = report?.detected?.ext || "";
  return detected ? `.${detected}` : "";
}

//SEC-13: نوع الاستجابة يُشتق من توقيع الملف + خريطة امتدادات آمنة فقط.
// ترويسة Content-Type التي يرسلها الرفاع لا تُخزَّن ولا تُعاد في رابط عام.
const OCTET = "application/octet-stream";
const MIME_BY_EXT = new Map([
  ["png", "image/png"],
  ["jpg", "image/jpeg"],
  ["jpeg", "image/jpeg"],
  ["gif", "image/gif"],
  ["webp", "image/webp"],
  ["avif", "image/avif"],
  ["bmp", "image/bmp"],
  ["ico", "image/x-icon"],
  ["mp4", "video/mp4"],
  ["webm", "video/webm"],
  ["mov", "video/quicktime"],
  ["m4v", "video/x-m4v"],
  ["mp3", "audio/mpeg"],
  ["wav", "audio/wav"],
  ["ogg", "audio/ogg"],
  ["pdf", "application/pdf"],
]);

/** النوع الآمن للعرض: تطابق صارم بين التوقيع المكتشف والامتداد، وإلا تنزيل خام.
 *  تعمل أيضاً على سجلات قديمة قد تحوي MIME مسموماً من رافع سابق. */
export function safeServeMime(meta) {
  const ext = String(meta?.ext || "").toLowerCase().replace(/^\./, "");
  const fromExt = MIME_BY_EXT.get(ext) || null;
  const detected = String(meta?.scan?.detected?.mime || "").toLowerCase();
  if (detected) return detected === fromExt ? detected : OCTET;
  return fromExt || OCTET;
}

/** هل يُسمح بعرض النوع inline؟ الصور/الفيديو/الصوت/PDF فقط. */
const inlineMime = (mime) => mime !== OCTET;

const metaPath = (id) => path.join(UPLOAD_DIR, `${id}.meta.json`);

/**
 * فحص + حفظ. يرمي خطأً موسوماً بـ{ status, expose } عند الرفض.
 * @returns {{ id, name, url, size, mime, mode, scan }}
 */
export function saveUpload({ name, bytes, contentType: _contentType = "", userId = null } = {}) {
  ensureUploadDir();
  const buf = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || 0);
  const clean = safeName(name);

  if (!buf.length) throw badRequest("الملف فارغ");

  const report = scan({ name: clean, bytes: buf, size: buf.length });

  //خطير ⇒ لا يُكتب على القرص إطلاقاً (الامتداد الخطر أو المحتوى التنفيذي)
  const host = canHost(clean, report);
  if (!host.ok) throw blocked(host.reason, report, 415);

  const id = newId();
  const file = `${id}${diskExt(clean, report)}`;
  const target = path.join(UPLOAD_DIR, file);
  // اسم القرص من المُعرّف + الامتداد فقط ⇒ لا حقن مسار مهما كان الاسم الأصلي
  fs.writeFileSync(target, buf, { mode: 0o644 });

  const ext = diskExt(clean, report).replace(".", "");
  const meta = {
    id,
    file,
    name: clean,
    ext,
    size: buf.length,
    // `_contentType` مُستَقبل للتوافق مع المتصلين القدامى لكنه مُهمَل عمداً:
    // الثقة بالتوقيع المكتشف وحدها تمنع تحويل رابط مشاركة إلى HTML/JS.
    mime: safeServeMime({ ext, scan: { detected: report.detected } }),
    userId,
    createdAt: new Date().toISOString(),
    scan: { score: report.score, verdict: report.verdict, detected: report.detected, reasons: report.reasons, language: report.language, agreement: report.agreement },
  };
  fs.writeFileSync(metaPath(id), JSON.stringify(meta, null, 2), "utf8");

  return { id, name: clean, url: publicUrl(id), file, size: meta.size, mime: meta.mime, mode: inlineMime(meta.mime) ? "inline" : "attachment", scan: meta.scan };
}

export const publicUrl = (id) => `/u/${id}`;

/** يقرأ بيانات الملف. يرمي 404 إن لم يوجد أو تلف. */
export function getUpload(id) {
  if (!isValidId(id)) return null;
  let meta;
  try {
    meta = JSON.parse(fs.readFileSync(metaPath(id), "utf8"));
  } catch {
    return null;
  }
  if (!meta?.file || meta.file !== path.basename(meta.file)) return null;
  const full = path.join(UPLOAD_DIR, meta.file);
  try {
    if (!fs.statSync(full).isFile()) return null;
  } catch {
    return null;
  }
  return { ...meta, full };
}

/**ترويسات العرض: النوع من التوقيع لا من ترويسة الرفاع، ونطاق معزول
 *  يمنع تنفيذ أي محتوى نشط حتى لو تسلّل إلى ملف مرفوع. */
export function serveHeaders(meta) {
  const mime = safeServeMime(meta);
  return {
    "Content-Type": mime,
    "Content-Disposition": `${inlineMime(mime) ? "inline" : "attachment"}; filename="${asciiName(meta.name)}"; filename*=UTF-8''${rfc5987(meta.name)}`,
    "X-Content-Type-Options": "nosniff",
    // الرابط صُنع ليُضمَّن في مواقع أخرى (<img>/<video>)؛ سياسة الموقع العامة
    // same-site كانت تجعل كود التضمين الذي نعرضه للمستخدم صورة مكسورة.
    "Cross-Origin-Resource-Policy": "cross-origin",
    "Content-Security-Policy": "sandbox; default-src 'none'; base-uri 'none'; form-action 'none'",
    // الرابط مؤقت بمدة UPLOAD_TTL_HOURS ⇒ لا نعلن أنّه غير قابل للتغيير
    "Cache-Control": "private, max-age=3600",
  };
}

/** اسم ASCII آمن لترويسة Content-Disposition (المتصفحات القديمة لا تفهم UTF-8) */
function asciiName(name) {
  return String(name || "file").replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_").slice(0, 80) || "file";
}

/** ترميز RFC 5987: محارف مثل ' و( و) تكسر filename* إن تُركت، ونصف زوج
 *  Unicode منفرد يجعل encodeURIComponent يرمي فيفشل الرابط كله. */
function rfc5987(name) {
  const text = String(name || "file").replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, "_");
  return encodeURIComponent(text).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

/** رابط GIF مشتق من ملف مرفوع: يُخزَّن بنفس الآلية فيأخذ رابطاً دائماً */
export function saveGif({ name, bytes, sourceId = null, userId = null } = {}) {
  const out = saveUpload({ name, bytes, contentType: "image/gif", userId });
  try {
    const meta = JSON.parse(fs.readFileSync(metaPath(out.id), "utf8"));
    meta.sourceId = sourceId;
    fs.writeFileSync(metaPath(out.id), JSON.stringify(meta, null, 2), "utf8");
  } catch { /* البيانات الوصفية ثانوية: فشلها لا يُفشل العملية */ }
  return out;
}

/* ── حذف الاستبقاء وحق الحذف (GDPR) ─────────────────────────────────── */

/** حذف ملف واحد وبياناته الوصفية. يُرجع عدد العناصر المحذوفة (0 أو 2). */
export function deleteUpload(id) {
  if (!isValidId(id)) return 0;
  let meta;
  try { meta = JSON.parse(fs.readFileSync(metaPath(id), "utf8")); } catch { return 0; }
  let removed = 0;
  if (meta?.file && meta.file === path.basename(meta.file)) {
    try { fs.unlinkSync(path.join(UPLOAD_DIR, meta.file)); removed += 1; } catch { /* غير موجود */ }
  }
  try { fs.unlinkSync(metaPath(id)); removed += 1; } catch { /* غير موجود */ }
  return removed;
}

const ORPHAN_TTL_MS = 60 * 60_000;

/** حذف الملفات المرفوعة التي تجاوزت مدة الاستبقاء المسموحة، والبقايا اليتيمة. */
export function pruneExpiredUploads(now = Date.now(), ttlMs = 7 * 86400_000) {
  ensureUploadDir();
  let removed = 0;
  let bytes = 0;
  const names = fs.readdirSync(UPLOAD_DIR);
  const isMeta = (name) => /^[A-Za-z0-9_-]{8,24}\.meta\.json$/.test(name);
  const drop = (name, maxAge) => {
    const full = path.join(UPLOAD_DIR, name);
    try {
      const st = fs.statSync(full);
      if (!st.isFile() || now - st.mtimeMs <= maxAge) return;
      fs.unlinkSync(full);
      removed += 1;
      bytes += st.size;
    } catch { /* حذفه غيرنا أو مقفل */ }
  };
  for (const name of names) {
    if (!isMeta(name)) continue;
    let meta = null;
    try { meta = JSON.parse(fs.readFileSync(path.join(UPLOAD_DIR, name), "utf8")); } catch { /* تالف */ }
    const created = Date.parse(meta?.createdAt || "") || 0;
    // بيانات تالفة أو بلا تاريخ: العمر من القرص، وإلا بقيت (وملفها) للأبد
    if (!created) { drop(name, ttlMs); continue; }
    if (now - created <= ttlMs) continue;
    bytes += Number(meta.size) || 0;
    removed += deleteUpload(name.slice(0, -".meta.json".length));
  }
  // انهيار بين كتابة الملف وبياناته، أو أثناء تحويل GIF، يترك ملفات بلا مالك
  // لا يصلها أي رابط ولا يحذفها المسار أعلاه.
  const owned = new Set(names.filter(isMeta).map((name) => name.slice(0, -".meta.json".length)));
  for (const name of names) {
    if (isMeta(name)) continue;
    if (/^\.gif(src|palette)_/.test(name)) drop(name, ORPHAN_TTL_MS);
    else if (/^[A-Za-z0-9_-]{8,24}(\.[A-Za-z0-9]+)?$/.test(name) && !owned.has(name.split(".")[0])) drop(name, ORPHAN_TTL_MS);
  }
  return { removed, bytes };
}

/* ── أخطاء موسومة تُترجم إلى استجابات HTTP نظيفة ───────────────────── */
function badRequest(message, status = 400) {
  const e = new Error(message);
  e.status = status;
  e.expose = true;
  return e;
}
/** reason من الماسح كائن { ar, en }؛ تمريره كما هو إلى Error كان يعطي «[object Object]». */
function blocked(reason, report, status = 415) {
  const e = badRequest(reason?.ar || String(reason), status);
  e.messages = typeof reason === "object" ? reason : null;
  e.report = report;
  return e;
}

export { badRequest };