// ─────────────────────────────────────────────
// services/paths.js — المصدر الوحيد لمجلد الملفات
// كان معرّفاً في ffmpegService وytdlpService معاً ⇒ تعديل في أحدهما ينسى الآخر.
// ─────────────────────────────────────────────
import fs from "fs";
import path from "path";

// مسار مطلق: خادم /files وyt-dlp وFFmpeg يجب أن يتفقوا على المجلد نفسه
// مهما كان مجلد التشغيل (كان /files يقرأ ./downloads ويتجاهل DOWNLOAD_DIR).
export const DOWNLOAD_DIR = path.resolve(process.env.DOWNLOAD_DIR || "./downloads");

if (!fs.existsSync(DOWNLOAD_DIR)) fs.mkdirSync(DOWNLOAD_DIR, { recursive: true });