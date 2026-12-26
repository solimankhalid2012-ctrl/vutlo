// ─────────────────────────────────────────────
// config/limits.js — حدود طلبات عادلة: لكل زائر، مع سقف أعلى لكل عنوان
//
// خلف Vercel ثم Render يصل كل الزوار من عناوين وسيطة قليلة. حدّ واحد على
// العنوان كان يعني 15 تحميلاً في الدقيقة للموقع كله: بضعة مستخدمين (الاستطلاع
// وحده 40 طلباً/دقيقة لكل تحميل) كانوا يوقفون الموقع عن الجميع بـ429.
//   • الحدّ الأول لكل زائر (معرّف التبويب، وإلا عنوانه المعلن).
//   • السقف الثاني على العنوان الموثوق: من يبدّل معرّفه أو يزوّر عنوانه يصطدم به.
// ─────────────────────────────────────────────
import rateLimit from "express-rate-limit";
import { ipKey, visitorKey } from "./rateKeys.js";

/** رقم موجب من البيئة أو الافتراضي (قيمة تالفة لا تُعطّل الحدّ ولا الموقع). */
export function envNumber(name, fallback) {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export const LIMITS = {
  apiPerMin: envNumber("API_MAX_PER_MIN", 240),
  heavyPerMin: envNumber("HEAVY_MAX_PER_MIN", 30),
  contactPerHour: envNumber("CONTACT_MAX_PER_HOUR", 5),
  clientErrorPer10Min: envNumber("CLIENT_ERROR_MAX", 30),
  ratingPer10Min: envNumber("RATING_MAX_PER_10MIN", 30),
  uploadPerHour: envNumber("UPLOAD_MAX_PER_HOUR", 30),
  gifPerHour: envNumber("GIF_LOCAL_MAX_PER_HOUR", 20),
  scanPerHour: envNumber("LAB_SCAN_MAX_PER_HOUR", 120),
};
/** سقف العنوان الواحد = حدّ الزائر × هذا الرقم */
const SHARED_FACTOR = envNumber("SHARED_IP_FACTOR", 12);

/** زوج middleware: سقف العنوان ثم حدّ الزائر. */
export function fairLimiter({ windowMs, max, message }) {
  const common = { windowMs, legacyHeaders: false, message: { error: message } };
  return [
    rateLimit({ ...common, max: max * SHARED_FACTOR, keyGenerator: ipKey, standardHeaders: false }),
    rateLimit({ ...common, max, keyGenerator: visitorKey, standardHeaders: true }),
  ];
}
