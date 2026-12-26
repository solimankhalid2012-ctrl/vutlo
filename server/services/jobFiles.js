// ─────────────────────────────────────────────
// services/jobFiles.js — ملفات المهمة على القرص (مصدر واحد لـyt-dlp وFFmpeg)
//
// yt-dlp قد يترك للمهمة الواحدة عدة ملفات: job_x.mp4 وjob_x.ar.vtt
// وjob_x.f137.mp4 وjob_x.mp4.part… الاختيار الأبجدي كان يعيد ملف ترجمة
// بدل الفيديو، فيستلم المستخدم ملف .vtt. هنا نختار الوسائط النهائية فقط.
// ─────────────────────────────────────────────
import fs from "fs";
import path from "path";
import { DOWNLOAD_DIR } from "./paths.js";

const MEDIA_EXTS = new Set([
  "mp4", "webm", "mkv", "mov", "avi", "flv", "ts", "3gp", "m4v",
  "mp3", "m4a", "opus", "ogg", "aac", "wav", "flac", "gif",
]);

/**
 * يختار ملف الوسائط النهائي للمهمة من قائمة أسماء (دالة نقية للاختبار).
 * الأولوية: الامتداد المطلوب، ثم أي ملف نهائي (job_x.ext)، ثم مقطع غير
 * مدموج (job_x.f137.mp4) كملاذ أخير. الترجمات والملفات الجزئية لا تُختار أبداً.
 */
export function pickMediaFile(names, jobId, format = "") {
  const prefix = `${jobId}.`;
  const media = names
    .filter((name) => name.startsWith(prefix))
    .map((name) => ({ name, parts: name.slice(prefix.length).toLowerCase().split(".") }))
    .filter(({ parts }) => MEDIA_EXTS.has(parts.at(-1)))
    .sort((a, b) => a.name.localeCompare(b.name));
  const finals = media.filter(({ parts }) => parts.length === 1);
  const wanted = format === "gif" ? "mp4" : format;
  return (finals.find(({ parts }) => parts[0] === wanted) || finals[0] || media[0])?.name || null;
}

/** المسار الكامل لملف وسائط المهمة، أو null. */
export function findJobMedia(jobId, format = "") {
  try {
    const name = pickMediaFile(fs.readdirSync(DOWNLOAD_DIR), jobId, format);
    return name ? path.join(DOWNLOAD_DIR, name) : null;
  } catch {
    return null;
  }
}

const MIN_MEDIA_BYTES = 2048;

/**
 * ملف وهمي؟ بعض المواقع (تيك توك مع عناوين الاستضافة) تردّ بنجاح على رابط
 * الفيديو لكن بحشو من 20 حرفاً مكرراً، فكان المستخدم يستلم «اكتمل» وملفاً لا يعمل.
 */
export function isJunkMedia(file) {
  let fd;
  try {
    if (fs.statSync(file).size < MIN_MEDIA_BYTES) return true;
    fd = fs.openSync(file, "r");
    const head = Buffer.alloc(64);
    const n = fs.readSync(fd, head, 0, head.length, 0);
    return head.subarray(0, n).every((byte) => byte === head[0]); // لا ترويسة حاوية كهذه
  } catch {
    return false; // تعذّرت القراءة: لا نحكم على ملف قد يكون سليماً
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

/** يحذف كل ملفات التنزيل لمهمة أُلغيت أو فشلت (لا يمسّ نواتج الأدوات _converted…). */
export function removeJobFiles(jobId) {
  try {
    for (const name of fs.readdirSync(DOWNLOAD_DIR)) {
      if (!name.startsWith(`${jobId}.`)) continue;
      try { fs.unlinkSync(path.join(DOWNLOAD_DIR, name)); } catch { /* مقفل: يتكفّل به منظّف الاستبقاء */ }
    }
  } catch { /* المجلد غير موجود */ }
}
