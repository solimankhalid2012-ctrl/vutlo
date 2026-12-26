// ─────────────────────────────────────────────
// services/retention.js — تنظيف ملفات التحميل منتهية الأجل
//
// الثغرة: سجل المهمة (job) يُحذف بعد ساعة (JOB_TTL) لكن الملف على القرص
// كان يبقى للأبد. أثران:
//   1) نموّ بلا حدّ للقرص — 15 طلب/دقيقة مسموحة، وكل ملف قد يكلّف مئات
//      الميغابايت، فيكفي مهاجم واحد لملء القرص.
//   2) بقاء كل ملف رابطاً عاماً مفتوحاً للأبد عبر /files (express.static
//      بلا مصادقة) ⇒ أي رابط يتسرّب مرة (سجل متصفح، CDN، referer) يمنح
//      وصولاً مجهولاً دائماً إلى ذلك الملف.
// الحل: حذف ما تجاوز عمره FILE_TTL_HOURS على أن يُستثنى ملفٌ قيد الكتابة.
// ─────────────────────────────────────────────
import fs from "fs";
import path from "path";
import { DOWNLOAD_DIR } from "./paths.js";
import { db } from "./db.js";
import { pruneExpiredUploads } from "./uploadStore.js";

/** عمر الملف بعد آخر تعديل قبل حذفه. 6 ساعات افتراضياً: وقت كافٍ ليضغط
 *  المستخدم رابط التنزيل أو ينسخ الملف، وسقف معقول للملفات الكبيرة.
 *  قيمة صفرية/سالبة/NaN تُرفض وتعود للافتراضي 6 ساعات: حدٌّ صفري يجعل
 *  كل عملية تنظيف تمسح الملفات فيُفقد المستخدم ما نزّله للتوّ. */
const DEFAULT_TTL_MS = 6 * 3600_000;
function resolveTtlMs() {
  const n = Number(process.env.FILE_TTL_HOURS);
  if (!Number.isFinite(n) || n <= 0) return DEFAULT_TTL_MS;
  return n * 3600_000;
}
export const FILE_TTL_MS = resolveTtlMs();
const SWEEP_EVERY_MS = 15 * 60_000;
const PRIVACY_EVERY_MS = 24 * 3600_000;

/** مدة بقاء الملفات المرفوعة: 7 أيام افتراضياً، قابلة للضبط بالبيئة. */
const DEFAULT_UPLOAD_TTL_MS = 7 * 86400_000;
export const UPLOAD_TTL_MS = (() => {
  const n = Number(process.env.UPLOAD_TTL_HOURS);
  return Number.isFinite(n) && n > 0 ? n * 3600_000 : DEFAULT_UPLOAD_TTL_MS;
})();

let sweeper = null;
let privacySweeper = null;

/** تنظيف الملفات المرفوعة (مستقل عن منظّف job_*). */
export function sweepExpiredUploads(now = Date.now()) {
  try { return pruneExpiredUploads(now, UPLOAD_TTL_MS); } catch { return { removed: 0, bytes: 0 }; }
}

/** تنظيف صفوف السجل/الجدولة/التقييم حسب جدول الاستبقاء في LEGAL.md. */
export function sweepExpiredRows(now = Date.now()) {
  return db.pruneExpired(now);
}

/**
 * هل هذا الملف من مخرجات التطبيق (ويُسمح بحذفه)؟
 *
 *كان التنظيف يحذف **كل** ملف تجاوز الأجل في المجلد، فحذف `downloads/.gitkeep`
 * (ملف متتبَّع في git) وأي ملف آخر لا علاقة له بالتنزيل.
 * كل مخرجات yt-dlp وFFmpeg تبدأ بـ`job_` (بما فيها الملفات الجزئية `.part`
 * من التنزيلات الفاشلة) ⇒ نقصر الحذف على نطاق التطبيق وحده.
 */
export function isJobArtifact(name) {
  return /^job_[A-Za-z0-9][A-Za-z0-9._-]*$/.test(String(name));
}

/** ملفات GIF المؤقتة تُنظَّف في finally، لكن إنهاءً قسرياً (crash/kill)
 *  يتركها بلا مالك. نطاقها معروف ⇒ نضيفها للتنظيف بأجل قصير. */
const TEMP_ARTIFACT = /^\.(gifpalette|gifsrc)_[A-Za-z0-9._-]+$/;
export const isTempArtifact = (name) => TEMP_ARTIFACT.test(String(name));
const TEMP_TTL_MS = 60 * 60_000;

/** حذف الملفات المنتهية الأجل. يُرجع { removed, bytes } أو {0,0} إن لم
 *  يوجد المجلد (لا نرمي: التنظيف عملية صيانة لا يجب أن تُسقط الخادم). */
export function sweepOldFiles(now = Date.now()) {
  let removed = 0;
  let bytes = 0;
  let entries;
  try {
    entries = fs.readdirSync(DOWNLOAD_DIR, { withFileTypes: true });
  } catch {
    return { removed: 0, bytes: 0 };
  }
  for (const ent of entries) {
    if (!ent.isFile()) continue; // لا نلمس المجلدات
    const temp = isTempArtifact(ent.name);
    if (!isJobArtifact(ent.name) && !temp) continue; //لا نحذف ما ليس من مخرجاتنا
    const full = path.join(DOWNLOAD_DIR, ent.name);
    try {
      const st = fs.statSync(full);
      if (now - st.mtimeMs <= (temp ? TEMP_TTL_MS : FILE_TTL_MS)) continue;
      fs.unlinkSync(full);
      removed += 1;
      bytes += st.size;
    } catch {
      /* ملف يحذفه آخر أو permissions ⇒ نتخطّاه ونكمل */
    }
  }
  return { removed, bytes };
}

/** يشغّل المنظّف دورياً (وعند الإقلاع: يتخلّص من تراكم النسخ السابقة). */
export function startRetention() {
  sweepOldFiles();
  const uploads = sweepExpiredUploads();
  if (uploads.removed) console.log(`[retention] حُذف ${uploads.removed} رفع منتهٍ`);
  sweepExpiredRows().then((r) => {
    if (r.downloads || r.schedules || r.ratings) console.info("[retention] صفوف منتهية:", r);
  }).catch(() => {});
  if (sweeper && privacySweeper) return;
  if (!sweeper) {
    sweeper = setInterval(() => {
      const { removed, bytes } = sweepOldFiles();
      if (removed) {
        console.log(`[retention] حُذف ${removed} ملفاً منتهياً (${(bytes / 1048576).toFixed(1)}MB)`);
      }
      // مع كل دورة لا مرة يومياً: رفع منتهٍ كان يبقى متاحاً حتى 24 ساعة إضافية
      const u = sweepExpiredUploads();
      if (u.removed) console.info(`[retention] حُذف ${u.removed} رفع منتهٍ`);
    }, SWEEP_EVERY_MS);
    sweeper.unref?.(); // لا يمنع إغلاق العملية
  }
  if (!privacySweeper) {
    privacySweeper = setInterval(() => {
      sweepExpiredRows().catch(() => {});
    }, PRIVACY_EVERY_MS);
    privacySweeper.unref?.();
  }
}