// ─────────────────────────────────────────────
// config/webhooks.js — تحقّق هوية webhook للناشرين
// Telegram وWhatsApp: أي حدّ بلا تحقق = واجهة عامة تشغّل البوت بلا حدود.
// ─────────────────────────────────────────────
import crypto from "crypto";
import { TELEGRAM_WEBHOOK_SECRET, WHATSAPP_APP_SECRET, WHATSAPP_VERIFY_TOKEN, PROD } from "./security.js";
import { safeEqual } from "./passwords.js";

/**
 * مبدأ: fail-closed افتراضياً.
 * إن لم يُضبط السر نرفض الطلب (حتى لو كان التطوير) — لأن نقطة webhook مفتوحة
 * تعني تشغيل yt-dlp لأي شخص. التطوير الطفيف متاح عبر
 * ALLOW_UNVERIFIED_WEBHOOKS=1 صراحةً.
 */
const DEV_ALLOW = process.env.ALLOW_UNVERIFIED_WEBHOOKS === "1";

/**
 * تيليجرام: عند ضبط Webhook مع secret_token ترسل تيليجرام
 * الترويسة X-Telegram-Bot-Api-Secret-Token مع كل طلب.
 */
export function telegramWebhookOk(header) {
  if (!TELEGRAM_WEBHOOK_SECRET) return !PROD && DEV_ALLOW;
  return safeEqual(String(header || ""), TELEGRAM_WEBHOOK_SECRET);
}

/** توقيع Meta: ‏HMAC-SHA256 لجسم الطلب الخام بمفتاح App Secret. */
export function whatsappSignatureOk(rawBody, header, secret = WHATSAPP_APP_SECRET) {
  if (!secret || !rawBody) return false;
  const expected = `sha256=${crypto.createHmac("sha256", secret).update(rawBody).digest("hex")}`;
  return safeEqual(String(header || ""), expected);
}

/**
 * رسالة WhatsApp واردة (POST): Meta توقّع كل طلب في X-Hub-Signature-256 ولا
 * ترسل hub.verify_token فيه. مع ضبط WHATSAPP_APP_SECRET لا نقبل إلا التوقيع؛
 * وبدونه يبقى التوكن في رابط الـcallback مساراً احتياطياً.
 */
export function whatsappPostOk(req) {
  if (WHATSAPP_APP_SECRET) return whatsappSignatureOk(req.rawBody, req.headers?.["x-hub-signature-256"]);
  return whatsappWebhookOk(req.query);
}

/** WhatsApp: توكن الربط hub.verify_token (GET وقت الإعداد). */
export function whatsappWebhookOk(query) {
  if (!WHATSAPP_VERIFY_TOKEN) return !PROD && DEV_ALLOW;
  return safeEqual(String(query?.["hub.verify_token"] || ""), WHATSAPP_VERIFY_TOKEN);
}
